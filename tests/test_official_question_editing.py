"""Editing the official questions of a campaign (REQ-27, add-campaign-questionnaire-editing 2.1-2.3).

A rewritten or removed official question measures something else: it and its dimension stay out of
the indicators, the evolution, the findings, the report and the portal of that campaign, and the
comparison between campaigns only uses what was asked as written in all of them.
"""

import json
import random
import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from cci import pilot
from cci.analytics import campaign_evolution
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.findings import Resources, build_catalog, findings_report
from cci.pulse import (
    DONT_KNOW, EXCLUDED, MODIFIED, REMOVED, PulseError, aggregate, load_areas, load_questionnaire, responses_frame,
    simulate_responses,
)

QUESTIONNAIRE = load_questionnaire()
QUESTIONS = QUESTIONNAIRE.question_ids
DIMENSION = {q.id: q.dimension for q in QUESTIONNAIRE.questions}
AREAS = load_areas()
CONSULTANT, CORPORATE, OTHER, APPROVER = "consultora-e1", "corporativo-e1", "consultor-e2", "alejandro"
NUMBERS = ("strength_percent", "improvement_percent", "valid", "dont_know_percent", "company_strength_percent",
           "difference_points")


def frame(seed=7):
    return responses_frame(simulate_responses(QUESTIONNAIRE, AREAS, seed), QUESTIONNAIRE, AREAS)


def groups(output):
    yield output["company"]
    yield from (a for a in output["areas"] if a["status"] == "published")


def random_exclusions(generator):
    chosen = generator.sample(QUESTIONS, generator.randint(1, 6))
    return {q: generator.choice((MODIFIED, REMOVED)) for q in chosen}


# --- calculation: properties over many random exclusions ----------------------------------


@pytest.mark.parametrize("seed", range(60))
def test_no_official_figure_uses_a_modified_question(seed):
    """Property: whatever the answers to the excluded questions, every figure stays the same."""
    generator = random.Random(seed)
    excluded = random_exclusions(generator)
    base = frame(seed)
    output = aggregate(base, QUESTIONNAIRE, AREAS, excluded=excluded)
    scrambled = base.copy()
    for question in excluded:
        scrambled[question] = [generator.choice(("1", "2", "3", "4", DONT_KNOW)) for _ in range(len(scrambled))]
    assert aggregate(scrambled, QUESTIONNAIRE, AREAS, excluded=excluded) == output


@pytest.mark.parametrize("seed", range(60))
def test_excluded_questions_and_their_dimensions_carry_no_figure_and_the_rest_do_not_change(seed):
    generator = random.Random(1000 + seed)
    excluded = random_exclusions(generator)
    base = frame(seed)
    intact = aggregate(base, QUESTIONNAIRE, AREAS)
    output = aggregate(base, QUESTIONNAIRE, AREAS, excluded=excluded)
    left_out = {DIMENSION[q] for q in excluded}
    assert output["questionnaire_intact"] is False
    assert output["excluded_questions"] == [{"id": q, "dimension": DIMENSION[q], "reason": excluded[q]}
                                            for q in QUESTIONS if q in excluded]
    # Protection of areas does not depend on the exclusions.
    assert [(a["id"], a["status"]) for a in output["areas"]] == [(a["id"], a["status"]) for a in intact["areas"]]
    for group, reference in zip(groups(output), groups(intact)):
        for question, before in zip(group["questions"], reference["questions"]):
            if question["id"] in excluded:
                assert question == {"id": question["id"], "dimension": DIMENSION[question["id"]],
                                    "status": EXCLUDED, "reason": excluded[question["id"]]}
            else:
                assert question == before
        for dimension, before in zip(group["dimensions"], reference["dimensions"]):
            if dimension["id"] in left_out:
                assert dimension["status"] == EXCLUDED and not set(NUMBERS) & set(dimension)
            else:
                assert dimension == before


def test_an_intact_campaign_is_calculated_as_before():
    output = aggregate(frame(), QUESTIONNAIRE, AREAS, excluded={})
    assert output["questionnaire_intact"] is True and output["excluded_questions"] == []
    assert f'"status": "{EXCLUDED}"' not in json.dumps(output)


def test_unknown_exclusions_are_refused():
    with pytest.raises(PulseError):
        aggregate(frame(), QUESTIONNAIRE, AREAS, excluded={"P99": MODIFIED})
    with pytest.raises(PulseError):
        aggregate(frame(), QUESTIONNAIRE, AREAS, excluded={"P01": "otra"})


# --- comparison between campaigns ---------------------------------------------------------

CAMPAIGNS = [{"id": "2026-02", "label": "Febrero"}, {"id": "2026-06", "label": "Junio"}, {"id": "2026-11", "label": "Noviembre"}]


def outputs(excluded_in_middle):
    return [aggregate(frame(seed), QUESTIONNAIRE, AREAS, excluded=excluded_in_middle if i == 1 else None)
            for i, seed in enumerate((3, 5, 9))]


def test_the_evolution_leaves_out_a_dimension_changed_in_any_campaign():
    changed = outputs({"P06": MODIFIED})
    intact = outputs({})
    dimension = DIMENSION["P06"]
    evolution = campaign_evolution(CAMPAIGNS, changed)
    reference = campaign_evolution(CAMPAIGNS, intact)
    assert evolution["status"] == "comparable" and evolution["excluded_dimensions"] == [dimension]
    series = evolution["company"]["dimensions"][dimension]
    # Left out in every campaign, also those where it was asked as written.
    assert series["status"] == EXCLUDED and series["values"] == [None, None, None]
    assert series["total_change_points"] is None
    for other, values in reference["company"]["dimensions"].items():
        if other != dimension:
            assert evolution["company"]["dimensions"][other] == values
    for area in evolution["areas"]:
        if area["status"] == "published":
            assert area["dimensions"][dimension]["status"] == EXCLUDED


def test_findings_never_cite_or_compare_a_changed_question_or_its_block():
    resources = Resources.load()
    changed = outputs({"P06": MODIFIED, "P11": REMOVED})
    left_out = {"P06", "P11", DIMENSION["P06"], DIMENSION["P11"]}
    catalog = build_catalog("empresa-1", CAMPAIGNS, changed, QUESTIONNAIRE, resources)
    for evidence_id, evidence in catalog.evidence.items():
        if evidence.kind == "cambio_pulse":
            # No change across a set of campaigns that includes the one where they were changed.
            assert evidence.indicator.id not in left_out, evidence_id
        if evidence.kind == "indicador_pulse" and "2026-06" in evidence.campaign_ids:
            assert evidence.indicator.id not in left_out, evidence_id
    report = findings_report("empresa-1", CAMPAIGNS, changed, "2026-11", QUESTIONNAIRE, resources)
    assert not [c for c in report["changes"] if c["indicator"]["id"] in left_out]
    cited = re.findall(r"cambio:[^\"]+", json.dumps(report))
    assert not [c for c in cited if c.rsplit(":", 1)[-1] in left_out]


# --- the campaign, end to end through the API -----------------------------------------------


@pytest.fixture()
def fresh(tmp_path):
    app = create_app(pilot.generate(tmp_path / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def call(client, method, path, user, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


BASE = "/companies/empresa-1/campaigns"
REWORDED = "Dispongo del tiempo y los medios necesarios para cumplir las normas en mi trabajo."


def test_changes_to_the_official_questions_are_validated_and_only_while_a_draft(fresh):
    from cci.review import audit_log

    call(fresh, "POST", BASE, CONSULTANT, {"id": "2027-05", "label": "Mayo de 2027"})
    settings = f"{BASE}/2027-05/settings"
    assert call(fresh, "GET", settings, CONSULTANT).json()["base_changes"] == {}
    assert call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {"P99": "Otra"}}).status_code == 422
    assert call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {"P06": "x"}}).status_code == 422
    assert call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {"P06": "x" * 301}}).status_code == 422
    # Each of the three parts keeps at least one official question.
    first_part = {q: None for q in QUESTIONS[:4]}
    assert call(fresh, "PUT", settings, CONSULTANT, {"base_changes": first_part}).status_code == 422
    assert call(fresh, "PUT", settings, CORPORATE, {"base_changes": {"P11": None}}).status_code == 403
    assert call(fresh, "PUT", settings, OTHER, {"base_changes": {"P11": None}}).status_code == 404
    official_p01 = next(q.text for q in QUESTIONNAIRE.questions if q.id == "P01")
    saved = call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {"P11": None, "P06": f"  {REWORDED} ", "P01": official_p01}})
    assert saved.status_code == 200
    # The official wording is no change: P01 is still asked as written.
    assert saved.json()["base_changes"] == {"P06": REWORDED, "P11": None}
    with fresh.app.state.engine.connect() as conn:
        detail = conn.execute(select(audit_log.c.detail).where(audit_log.c.action == "modificar_preguntas_base")).scalar_one()
    assert json.loads(detail) == {"campaign": "2027-05", "modified": ["P06"], "removed": ["P11"]}
    # Back to the official questionnaire with an empty object.
    assert call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {}}).json()["base_changes"] == {}
    call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {"P06": REWORDED}})
    call(fresh, "POST", f"{BASE}/2027-05/open", CONSULTANT)
    assert call(fresh, "PUT", settings, CONSULTANT, {"base_changes": {}}).status_code == 409


def test_a_campaign_with_changed_questions_leaves_them_out_of_every_figure(fresh):
    call(fresh, "POST", BASE, CONSULTANT, {"id": "2027-05", "label": "Mayo de 2027"})
    call(fresh, "PUT", f"{BASE}/2027-05/settings", CONSULTANT, {"base_changes": {"P06": REWORDED, "P11": None}})
    code = call(fresh, "POST", f"{BASE}/2027-05/open", CONSULTANT).json()["link_code"]
    public = fresh.get(f"{API_PREFIX}/pulse/link/{code}").json()
    # The staff sees the campaign's questionnaire: the rewritten wording, without the removed question.
    assert public["base_changes"] == {"P06": REWORDED, "P11": None}
    post = lambda body: fresh.post(f"{API_PREFIX}/pulse/link/{code}/responses", json=body)
    generator = random.Random(4)
    answers = lambda: {q: generator.choice(("1", "2", "3", "4", DONT_KNOW)) for q in QUESTIONS if q != "P11"}
    first_area = public["areas"][0]["id"]
    assert post({"area": first_area, **answers(), "P11": "3"}).status_code == 422  # removed: not asked
    for area in public["areas"]:
        for _ in range(6):
            assert post({"area": area["id"], **answers()}).status_code == 201
    with fresh.app.state.engine.connect() as conn:
        stored = {r.question_id for r in conn.execute(select(pilot.answers.c.question_id).join(
            pilot.responses, pilot.responses.c.id == pilot.answers.c.response_id).where(pilot.responses.c.campaign_id == "2027-05"))}
    assert stored == set(QUESTIONS) - {"P11"}
    call(fresh, "POST", f"{BASE}/2027-05/close", CONSULTANT)

    left_out = {"P06", "P11", DIMENSION["P06"], DIMENSION["P11"]}
    results = call(fresh, "GET", f"{BASE}/2027-05/results", CONSULTANT).json()
    assert results["questionnaire_intact"] is False
    assert {q["id"] for q in results["excluded_questions"]} == {"P06", "P11"}
    for group in [results["company"], *(a for a in results["areas"] if a["status"] == "published")]:
        for item in [*group["questions"], *group["dimensions"]]:
            if item["id"] in left_out:
                assert item["status"] == EXCLUDED and not set(NUMBERS) & set(item)
            else:
                assert item["status"] != EXCLUDED

    evolution = call(fresh, "GET", "/companies/empresa-1/evolution", CONSULTANT).json()
    assert sorted(evolution["excluded_dimensions"]) == sorted({DIMENSION["P06"], DIMENSION["P11"]})

    findings = call(fresh, "GET", f"{BASE}/2027-05/findings", CONSULTANT).json()
    cited = re.findall(r"(?:pulse|cambio):[^\"]+", json.dumps(findings))
    assert not [c for c in cited if "2027-05" in c and c.rsplit(":", 1)[-1] in left_out]

    # Nothing of the left-out dimensions can reach the portal, and so the report.
    publish = f"{BASE}/2027-05/results-publications"
    selection = {"include_areas": False, "include_evolution": False}
    refused = call(fresh, "POST", publish, APPROVER, {**selection, "dimensions": [DIMENSION["P06"], "claridad"]})
    assert refused.status_code == 422 and DIMENSION["P06"] in str(refused.json())
    assert call(fresh, "POST", publish, APPROVER, {**selection, "dimensions": ["claridad"]}).status_code == 201
