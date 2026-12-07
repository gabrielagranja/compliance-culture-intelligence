"""Central privacy rules (OpenSpec change ``harden-privacy-controls``)."""

import json
import random
from pathlib import Path

import pytest

from cci.privacy import (
    COMPLEMENTARY,
    GROUPING_ALERT,
    NO_RESPONSES,
    PRIVACY_RULES,
    SMALL_GROUP,
    PrivacyError,
    PrivacyRules,
    is_safe_residue,
    small_area_alerts,
    suppress_partition,
)
from cci.pulse import DONT_KNOW, Area, aggregate, load_questionnaire, responses_frame

ROOT = Path(__file__).resolve().parents[1]
MINIMUM = PRIVACY_RULES.minimum_publication


@pytest.fixture(scope="module")
def questionnaire():
    return load_questionnaire(ROOT / "shared" / "pulse" / "questionnaire-v2.json")


def _response(area, value="3", comment="", **overrides):
    response = {"area": area, **{f"P{i:02d}": value for i in range(1, 13)}, "comment": comment}
    response.update(overrides)
    return response


# --- 1.1 central configuration ---------------------------------------------------------------


def test_approved_values_and_pending_threshold():
    assert PRIVACY_RULES.to_dict() == {
        "minimum_publication": 5,
        "minimum_publication_status": "pendiente_de_decision",
        "small_area_alert": 10,
        "allowed_crossings": [],
    }


@pytest.mark.parametrize("kwargs", [{"minimum_publication": 0}, {"minimum_publication": 6, "small_area_alert": 5}])
def test_inconsistent_rules_are_rejected(kwargs):
    with pytest.raises(PrivacyError):
        PrivacyRules(**kwargs)


def test_no_other_module_hard_codes_the_thresholds():
    """The minimum and the alert are read from cci.privacy, never re-declared."""
    offenders = []
    for path in (ROOT / "src" / "cci").glob("*.py"):
        if path.name == "privacy.py":
            continue
        text = path.read_text(encoding="utf-8")
        if "minimum_group_size" in text or "small_area_alert =" in text:
            offenders.append(path.name)
    for path in (ROOT / "frontend" / "react" / "src").glob("*.tsx"):
        text = path.read_text(encoding="utf-8")
        if "menos de cinco" in text or "minimum_group_size" in text:
            offenders.append(path.name)
    assert offenders == []


# --- 1.2 suppression by difference -----------------------------------------------------------


def test_two_small_areas_hide_the_next_one():
    """Spec scenario: 10/2/2 with a published total also hides the area of 10."""
    assert suppress_partition({"a": 10, "b": 2, "c": 2}, 5) == {"b": SMALL_GROUP, "c": SMALL_GROUP, "a": COMPLEMENTARY}


def test_hidden_groups_reaching_the_minimum_need_nothing_else():
    assert suppress_partition({"a": 10, "b": 3, "c": 2}, 5) == {"b": SMALL_GROUP, "c": SMALL_GROUP}


def test_several_complementary_cells_when_needed():
    hidden = suppress_partition({"a": 20, "b": 1, "c": 1, "d": 1, "e": 30}, 5)
    assert hidden == {"b": SMALL_GROUP, "c": SMALL_GROUP, "d": SMALL_GROUP, "a": COMPLEMENTARY}


def test_empty_cells_do_not_trigger_complementary_suppression():
    assert suppress_partition({"a": 10, "b": 7, "c": 0}, 5) == {"c": NO_RESPONSES}


def test_question_hidden_in_one_area_is_hidden_in_another(questionnaire):
    """Spec scenario: a question with too few valid answers in one area cannot be deduced."""
    areas = (Area("a", "A", 30), Area("b", "B", 30), Area("c", "C", 30))
    rows = [_response("a", P03=DONT_KNOW) for _ in range(4)] + [_response("a") for _ in range(4)]
    rows += [_response("b") for _ in range(6)] + [_response("c") for _ in range(9)]
    output = aggregate(responses_frame(rows, questionnaire, areas), questionnaire, areas)
    by_area = {area["id"]: area for area in output["areas"]}
    p03 = {area_id: next(q for q in area["questions"] if q["id"] == "P03") for area_id, area in by_area.items()}
    assert p03["a"]["status"] == "insufficient"
    assert p03["b"] == {"id": "P03", "dimension": "congruencia_mando", "status": "protected", "reason": COMPLEMENTARY}
    assert p03["c"]["status"] == "published"
    company = next(q for q in output["company"]["questions"] if q["id"] == "P03")
    assert company["status"] == "published"
    mando_b = next(d for d in by_area["b"]["dimensions"] if d["id"] == "congruencia_mando")
    assert mando_b["status"] == "insufficient", "a dimension with a hidden question is not published"


# --- 1.3 open question -----------------------------------------------------------------------


def test_comment_counts_below_the_minimum_are_not_published(questionnaire):
    """Spec scenario: a publishable area with 3 comments does not show the count."""
    areas = (Area("a", "A", 30), Area("b", "B", 30))
    rows = [_response("a", comment="texto") for _ in range(3)] + [_response("a") for _ in range(5)]
    rows += [_response("b", comment="texto") for _ in range(6)] + [_response("b") for _ in range(2)]
    output = aggregate(responses_frame(rows, questionnaire, areas), questionnaire, areas)
    by_area = {area["id"]: area for area in output["areas"]}
    assert "comments" not in by_area["a"]
    assert "comments" not in by_area["b"], "otherwise 9 - 6 would reveal the 3 comments of area A"
    assert output["company"]["comments"] == 9
    assert "texto" not in json.dumps(output, ensure_ascii=False)


# --- 1.4 small-area alert --------------------------------------------------------------------


def test_small_area_alert_does_not_change_publication(questionnaire):
    """Spec scenario: an area with headcount 8 raises an alert and is still published."""
    areas = (Area("a", "A", 8), Area("b", "B", 30))
    rows = [_response("a") for _ in range(6)] + [_response("b") for _ in range(7)]
    output = aggregate(responses_frame(rows, questionnaire, areas), questionnaire, areas)
    assert output["alerts"] == [{"area": "a", "type": GROUPING_ALERT, "below": 10}]
    assert next(area for area in output["areas"] if area["id"] == "a")["status"] == "published"
    assert small_area_alerts({"x": 10}) == []


# --- property test: nothing hidden can be rebuilt --------------------------------------------


def _random_rows(generator, areas):
    rows = []
    for area in areas:
        for _ in range(generator.choice([0, 1, 2, 3, 4, 5, 6, 8, 12, 20])):
            answers = {
                f"P{i:02d}": DONT_KNOW if generator.random() < 0.35 else generator.choice("1234") for i in range(1, 13)
            }
            comment = "texto" if generator.random() < 0.4 else ""
            rows.append({"area": area.id, **answers, "comment": comment})
    return rows


def _assert_nothing_deducible(output, rows, questionnaire):
    published = [area for area in output["areas"] if area["status"] == "published"]
    company = output["company"]
    if company["status"] != "published":
        assert published == []
        return
    residue = company["responses"] - sum(area["responses"] for area in published)
    assert is_safe_residue(residue, MINIMUM)
    for area in published:
        assert area["responses"] >= MINIMUM
    if "comments" in company:
        shown = [area["comments"] for area in published if "comments" in area]
        assert all(n >= MINIMUM for n in shown)
        assert is_safe_residue(company["comments"] - sum(shown), MINIMUM)
    else:
        assert all("comments" not in area for area in published)
    for index, question in enumerate(questionnaire.questions):
        total = next(q for q in company["questions"] if q["id"] == question.id)
        cells = [area["questions"][index] for area in published]
        if total["status"] != "published":
            assert all(cell["status"] != "published" for cell in cells)
            continue
        shown = [cell["valid"] for cell in cells if cell["status"] == "published"]
        assert all(n >= MINIMUM for n in shown)
        assert is_safe_residue(total["valid"] - sum(shown), MINIMUM), question.id
    for area in published:
        hidden_questions = {q["id"] for q in area["questions"] if q["status"] != "published"}
        for dimension in area["dimensions"]:
            members = {q.id for q in questionnaire.questions_of(dimension["id"])}
            if members & hidden_questions:
                assert dimension["status"] != "published"


@pytest.mark.parametrize("seed", range(300))
def test_no_hidden_group_can_be_rebuilt(questionnaire, seed):
    generator = random.Random(seed)
    areas = tuple(Area(f"a{i}", f"Área {i}", 40) for i in range(generator.randint(1, 6)))
    rows = _random_rows(generator, areas)
    if not rows:
        return
    output = aggregate(responses_frame(rows, questionnaire, areas), questionnaire, areas)
    _assert_nothing_deducible(output, rows, questionnaire)
