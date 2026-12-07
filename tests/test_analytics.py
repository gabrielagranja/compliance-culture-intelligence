"""Aggregated comparison between campaigns (add-consultancy-mvp 2.2)."""

import json

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.analytics import NOT_COMPARABLE, PROTECTED_IN_SOME_CAMPAIGN, campaign_evolution
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.pulse import aggregate, load_questionnaire

CAMPAIGNS = [{"id": "c1", "label": "Uno"}, {"id": "c2", "label": "Dos"}]


def _output(version="pulse-v2", area_status="published", value=50.0, dimension_status="published"):
    dimension = {"id": "claridad", "label": "Claridad", "status": dimension_status}
    if dimension_status == "published":
        dimension["strength_percent"] = value
    group = {"status": "published", "participation_percent": 80.0, "dimensions": [dimension]}
    area = {"id": "a", "label": "A", "status": area_status}
    if area_status == "published":
        area.update(group)
    return {
        "questionnaire_version": version,
        "privacy": {"minimum_publication": 5},
        "dimensions": [{"id": "claridad", "label": "Claridad"}],
        "company": group,
        "areas": [area],
    }


def test_series_and_differences_in_points():
    result = campaign_evolution(CAMPAIGNS, [_output(value=50.0), _output(value=57.5)])
    series = result["company"]["dimensions"]["claridad"]
    assert series == {"values": [50.0, 57.5], "change_points": [7.5], "total_change_points": 7.5}


def test_different_questionnaire_versions_are_not_compared():
    """Spec scenario: the comparison is not calculated and the reason is given."""
    result = campaign_evolution(CAMPAIGNS, [_output(version="pulse-v1"), _output()])
    assert result["status"] == NOT_COMPARABLE and "pulse-v1" in result["reason"]
    assert "company" not in result and "areas" not in result


def test_group_protected_in_one_campaign_is_protected_in_all():
    """Spec scenario: protected segments do not appear in any campaign."""
    result = campaign_evolution(CAMPAIGNS, [_output(), _output(area_status="protected")])
    assert result["areas"][0] == {"id": "a", "label": "A", "status": "protected", "reason": PROTECTED_IN_SOME_CAMPAIGN}


def test_unpublished_values_are_gaps_not_numbers():
    result = campaign_evolution(CAMPAIGNS, [_output(dimension_status="insufficient"), _output(value=60.0)])
    series = result["company"]["dimensions"]["claridad"]
    assert series["values"] == [None, 60.0] and series["change_points"] == [None]
    assert series["total_change_points"] is None


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("evolution") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def _get(client, path, user):
    return client.get(API_PREFIX + path, headers={DEMO_HEADER: user})


def test_company_1_evolution_matches_each_campaign_result(client):
    body = _get(client, "/companies/empresa-1/evolution", "consultora-e1").json()
    assert body["status"] == "comparable" and [c["id"] for c in body["campaigns"]] == ["2026-02", "2026-06", "2026-11"]
    for index, campaign in enumerate(body["campaigns"]):
        results = _get(client, f"/companies/empresa-1/campaigns/{campaign['id']}/results", "consultora-e1").json()
        for dimension in results["company"]["dimensions"]:
            assert body["company"]["dimensions"][dimension["id"]]["values"][index] == dimension["strength_percent"]
    assert body["company"]["participation_percent"] == pytest.approx([72.0, 80.0, 86.0])


def test_evolution_declares_the_designed_scenario(client):
    body = _get(client, "/companies/empresa-1/evolution", "consultora-e1").json()
    assert body["scenario"]["designed"] is True and "diseñada" in body["scenario"]["notice"]
    declared = pilot.load_scenario()["dimension_trends"]
    assert body["scenario"]["declared_trends"] == {d: t["trend"] for d, t in declared.items()}


def test_evolution_contains_no_counts_of_protected_groups(client):
    body = _get(client, "/companies/empresa-1/evolution", "consultora-e1").json()
    for area in body["areas"]:
        if area["status"] == "protected":
            assert set(area) == {"id", "label", "status", "reason"}
    assert "responses" not in json.dumps(body)


def test_evolution_is_isolated_and_reserved_to_the_consultancy(client):
    assert _get(client, "/companies/empresa-1/evolution", "consultor-e2").status_code == 404
    assert _get(client, "/companies/empresa-1/evolution", "corporativo-e1").status_code == 403
    assert _get(client, "/companies/empresa-2/evolution", "consultor-e2").json()["status"] == "comparable"
