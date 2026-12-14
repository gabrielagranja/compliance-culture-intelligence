"""«Prefiero no indicarlo» (#70): a response with no area counts in the total and in the protection of the areas,
and is never published as a group nor lets a hidden count be deduced by difference."""

import json
import random

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.pulse import (
    DONT_KNOW, UNSPECIFIED, Area, PulseError, aggregate, load_questionnaire, responses_frame, validate_response,
)

Q = load_questionnaire()
AREAS = [Area("a", "A", 40), Area("b", "B", 30), Area("c", "C", 20), Area("d", "D", 10)]
MIN = 5


def build(counts, seed):
    generator = random.Random(seed)
    rows = []
    for area, n in counts.items():
        for _ in range(n):
            row = {"area": area, "comment": "x" if generator.random() < 0.4 else ""}
            row.update({q: generator.choice(("1", "2", "3", "4", DONT_KNOW)) for q in Q.question_ids})
            rows.append(row)
    return responses_frame(rows, Q, AREAS)


def residue_is_safe(published, total):
    residue = total - sum(published)
    return residue == 0 or residue >= MIN


@pytest.mark.parametrize("seed", range(80))
def test_the_unspecified_cell_never_lets_a_hidden_count_be_deduced(seed):
    generator = random.Random(seed)
    counts = {a.id: generator.randint(0, 14) for a in AREAS}
    counts[UNSPECIFIED] = generator.randint(0, 9)
    output = aggregate(build(counts, seed), Q, AREAS)
    total = sum(counts.values())
    assert UNSPECIFIED not in json.dumps(output["areas"]) and [a["id"] for a in output["areas"]] == [a.id for a in AREAS]
    if output["company"]["status"] != "published":
        return
    # The company total includes the people who did not say their area.
    assert output["company"]["responses"] == total
    published = [a for a in output["areas"] if a["status"] == "published"]
    assert residue_is_safe([a["responses"] for a in published], total), (counts, output["areas"])
    # The same for every question's valid answers and for the comments.
    for question in Q.question_ids:
        company_valid = next(q for q in output["company"]["questions"] if q["id"] == question).get("valid")
        if company_valid is None:
            continue
        shown = [next(q for q in a["questions"] if q["id"] == question) for a in published]
        shown = [q["valid"] for q in shown if q["status"] == "published"]
        assert residue_is_safe(shown, company_valid), (seed, question)
    if "comments" in output["company"]:
        assert residue_is_safe([a["comments"] for a in published if "comments" in a], output["company"]["comments"])


def test_a_small_unspecified_group_hides_one_more_area_instead_of_being_deduced():
    # 3 people gave no area: subtracting the three published areas from the total would reveal them.
    counts = {"a": 12, "b": 9, "c": 8, "d": 7, UNSPECIFIED: 3}
    output = aggregate(build(counts, 1), Q, AREAS)
    states = {a["id"]: (a["status"], a.get("reason")) for a in output["areas"]}
    assert states["d"] == ("protected", "supresion_complementaria")
    assert all(states[a][0] == "published" for a in "abc")
    # With a group of five or more, nothing else is hidden.
    counts[UNSPECIFIED] = 5
    assert {a["status"] for a in aggregate(build(counts, 1), Q, AREAS)["areas"]} == {"published"}


def test_without_unspecified_responses_nothing_changes():
    counts = {"a": 12, "b": 9, "c": 8, "d": 7}
    assert aggregate(build(counts, 2), Q, AREAS)["areas"][0]["responses"] == 12


def test_validation_accepts_the_unspecified_area_and_still_rejects_unknown_ones():
    answers = {q: "3" for q in Q.question_ids}
    assert validate_response({"area": UNSPECIFIED, **answers}, Q, AREAS)["area"] == UNSPECIFIED
    with pytest.raises(PulseError):
        validate_response({"area": "otra", **answers}, Q, AREAS)


@pytest.fixture()
def opened(tmp_path):
    app = create_app(pilot.generate(tmp_path / "pilot.sqlite").path)
    with TestClient(app) as client:
        headers = {DEMO_HEADER: "consultora-e1"}
        client.post(f"{API_PREFIX}/companies/empresa-1/campaigns", headers=headers, json={"id": "2027-05", "label": "Mayo de 2027"})
        client.code = client.post(f"{API_PREFIX}/companies/empresa-1/campaigns/2027-05/open", headers=headers).json()["link_code"]
        yield client
    app.state.engine.dispose()


def test_through_the_link_the_unspecified_area_is_stored_without_being_an_area_of_the_company(opened):
    answers = {q: "3" for q in Q.question_ids}
    post = lambda area: opened.post(f"{API_PREFIX}/pulse/link/{opened.code}/responses", json={"area": area, **answers})
    assert post(UNSPECIFIED).status_code == 201 and post(UNSPECIFIED).status_code == 201
    assert post("area-inventada").status_code == 422
    link = opened.get(f"{API_PREFIX}/pulse/link/{opened.code}").json()
    assert UNSPECIFIED not in [a["id"] for a in link["areas"]]
    headers = {DEMO_HEADER: "consultora-e1"}
    company = opened.get(f"{API_PREFIX}/companies/empresa-1", headers=headers).json()
    assert UNSPECIFIED not in [a["id"] for a in company["areas"]]
    with opened.app.state.engine.connect() as conn:
        stored = [r.area_id for r in conn.execute(select(pilot.responses).where(pilot.responses.c.campaign_id == "2027-05"))]
    assert stored == [UNSPECIFIED, UNSPECIFIED]
    opened.post(f"{API_PREFIX}/companies/empresa-1/campaigns/2027-05/close", headers=headers)
    results = opened.get(f"{API_PREFIX}/companies/empresa-1/campaigns/2027-05/results", headers=headers).json()
    assert [a["id"] for a in results["areas"]] == [a["id"] for a in company["areas"]]


# --- the five shares of a question (the four options and «No lo sé») ---------------------------------------


def test_the_company_gets_the_share_of_each_option_and_no_area_does():
    output = aggregate(build({"a": 12, "b": 9, "c": 8, "d": 7, UNSPECIFIED: 5}, 4), Q, AREAS)
    for question in output["company"]["questions"]:
        shares = question["option_percent"]
        assert list(shares) == ["1", "2", "3", "4"] and abs(sum(shares.values()) - 100) < 1e-9
        # The same valid answers as the strength: options 3 and 4 add up to it.
        assert abs(shares["3"] + shares["4"] - question["strength_percent"]) < 1e-9
        assert abs(shares["1"] + shares["2"] - question["improvement_percent"]) < 1e-9
    for area in output["areas"]:
        assert not any("option_percent" in q for q in area.get("questions", []))


def test_the_split_by_option_never_reaches_the_company_portal():
    from cci.portal import _population

    output = aggregate(build({"a": 12, "b": 9, "c": 8, "d": 7}, 5), Q, AREAS)
    published = _population(output["company"], {d["id"] for d in output["dimensions"]})
    assert published["questions"] and not any("option_percent" in q for q in published["questions"])
