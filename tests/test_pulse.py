"""Pulse indicators: questionnaire, responses, indicators, protection and output."""

import copy
import hashlib
import json
from pathlib import Path

import pandas as pd
import pytest

from cci.cli import main
from cci.origin import ORIGIN_COLUMN, OriginError, tag_origin
from cci.pulse import (
    DONT_KNOW,
    Area,
    DimensionMethod,
    DontKnowMode,
    PulseConfig,
    PulseError,
    QuestionCounts,
    aggregate,
    dimension_percent,
    load_areas,
    load_questionnaire,
    protected_areas,
    question_counts,
    responses_frame,
    run_pulse,
    simulate_responses,
    validate_response,
)
from cci.storage import DataLayout, Origin

ROOT = Path(__file__).resolve().parents[1]
QUESTIONNAIRE = ROOT / "shared" / "pulse" / "questionnaire-v2.json"


@pytest.fixture(scope="module")
def questionnaire():
    return load_questionnaire(QUESTIONNAIRE)


AREAS = (Area("a", "Área A", headcount=24), Area("b", "Área B", headcount=20), Area("c", "Área C", headcount=4))


def _response(area, value="3", **overrides):
    response = {"area": area, **{f"P{i:02d}": value for i in range(1, 13)}, "comment": ""}
    response.update(overrides)
    return response


# --- questionnaire (1.1, 1.2) ----------------------------------------------------------------


def test_questionnaire_v2_structure(questionnaire):
    assert questionnaire.version == "pulse-v2"
    assert len(questionnaire.questions) == 12
    assert len(questionnaire.dimensions) == 8
    assert all(len(q.options) == 4 for q in questionnaire.questions)
    frequency = [q.options for q in questionnaire.questions if q.id in {"P03", "P04", "P05", "P09", "P11", "P12"}]
    assert len({tuple(options) for options in frequency}) == 1, "frequency questions share the same labels"
    assert frequency[0] == ("Nunca o casi nunca", "A veces", "A menudo", "Siempre o casi siempre")
    assert questionnaire.dont_know_label == "No lo sé"
    assert "no es un canal de denuncias" in questionnaire.open_question["notice"]


def test_questionnaire_matches_the_client_document(questionnaire):
    document = (ROOT / "docs" / "pulse" / "cuestionario-v2.md").read_text(encoding="utf-8")
    for question in questionnaire.questions:
        assert question.text in document, question.id


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda d: d["questions"][0].update(options=["a", "b", "c"]), "P01.*four options"),
        (lambda d: d["questions"][1].update(dimension="otra"), "P02.*unknown dimension"),
        (lambda d: d["questions"][2].update(id="P01"), "repeated"),
        (lambda d: d["open_question"].update(notice=""), "ethics channel"),
    ],
)
def test_incoherent_questionnaire_fails(tmp_path, change, message):
    data = json.loads(QUESTIONNAIRE.read_text(encoding="utf-8"))
    change(data)
    path = tmp_path / "q.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(PulseError, match=message):
        load_questionnaire(path)


# --- responses (2.1, 2.2) ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (_response("a", email="ana@example.org"), "email"),
        (_response("a", name="Ana", ip_address="10.0.0.1"), "ip_address, name"),
        (_response("zz"), "unknown area"),
        (_response("a", P05="5"), "P05"),
        (_response("a", P07=""), "P07"),
        (_response("a", comment="x" * 601), "comment"),
    ],
)
def test_invalid_responses_are_rejected(questionnaire, response, message):
    with pytest.raises(PulseError, match=message):
        validate_response(response, questionnaire, AREAS)


def test_valid_response_with_dont_know(questionnaire):
    clean = validate_response(_response("a", P01=DONT_KNOW), questionnaire, AREAS)
    assert clean["P01"] == DONT_KNOW and clean["area"] == "a"


def test_simulation_is_deterministic_and_tagged(questionnaire):
    areas = load_areas()
    first = simulate_responses(questionnaire, areas, seed=1)
    assert first == simulate_responses(questionnaire, areas, seed=1)
    assert first != simulate_responses(questionnaire, areas, seed=2)
    frame = responses_frame(first, questionnaire, areas)
    assert set(frame[ORIGIN_COLUMN]) == {Origin.PULSE_SIMULATED.value}


def test_public_records_are_rejected(questionnaire):
    frame = pd.DataFrame([validate_response(_response("a"), questionnaire, AREAS)] * 6)
    with pytest.raises(OriginError, match="public=6"):
        aggregate(tag_origin(frame, Origin.PUBLIC), questionnaire, AREAS)


# --- indicators (3.1, 3.2, 3.3) ----------------------------------------------------------------


def test_question_indicator_and_dont_know_spec_case():
    # 6 strengths, 2 improvement opportunities, 2 "No lo sé".
    frame = pd.DataFrame({"P01": ["3", "4", "3", "4", "3", "4", "1", "2", DONT_KNOW, DONT_KNOW]})
    counts = question_counts(frame, "P01", ("3", "4"))
    assert counts.strength_percent == pytest.approx(75.0)
    assert counts.dont_know / counts.received * 100 == pytest.approx(20.0)


def test_dimension_pooled_versus_mean_spec_case():
    counts = [QuestionCounts(received=8, valid=8, strength=6, dont_know=0),
              QuestionCounts(received=4, valid=4, strength=2, dont_know=0)]
    assert dimension_percent(counts, DimensionMethod.POOLED) == pytest.approx(200 / 3)
    assert dimension_percent(counts, DimensionMethod.MEAN_OF_QUESTIONS) == pytest.approx(62.5)


def _frame(questionnaire, per_area):
    rows = []
    for area, values in per_area.items():
        rows += [_response(area, value) for value in values]
    return responses_frame(rows, questionnaire, AREAS)


def test_participation_is_separate_from_indicators(questionnaire):
    frame = _frame(questionnaire, {"a": ["3"] * 18, "b": ["3"] * 6})
    output = aggregate(frame, questionnaire, AREAS)
    area_a = next(area for area in output["areas"] if area["id"] == "a")
    assert area_a["participation_percent"] == pytest.approx(75.0)
    assert area_a["questions"][0]["strength_percent"] == pytest.approx(100.0)


def test_dont_know_mode_hidden_removes_the_share(questionnaire):
    frame = _frame(questionnaire, {"a": ["3"] * 6, "b": [DONT_KNOW] + ["3"] * 6})
    output = aggregate(frame, questionnaire, AREAS, PulseConfig(dont_know=DontKnowMode.HIDDEN))
    assert "dont_know_percent" not in output["company"]["questions"][0]


# --- protection and output (4.1, 4.2) -------------------------------------------------------------


def test_small_area_and_complementary_suppression(questionnaire):
    frame = _frame(questionnaire, {"a": ["3"] * 18, "b": ["4"] * 14, "c": ["2"] * 3})
    output = aggregate(frame, questionnaire, AREAS)
    status = {area["id"]: area for area in output["areas"]}
    assert status["c"] == {"id": "c", "label": "Área C", "status": "protected", "reason": "grupo_pequeno"}
    assert status["b"]["status"] == "protected" and status["b"]["reason"] == "supresion_complementaria"
    assert status["a"]["status"] == "published"
    assert set(status["b"]) == {"id", "label", "status", "reason"}, "no counts for protected areas"


def test_protected_areas_rule():
    assert protected_areas({"a": 10, "b": 7, "c": 3}, 5) == {"c": "grupo_pequeno", "b": "supresion_complementaria"}
    assert protected_areas({"a": 10, "b": 3, "c": 2}, 5) == {"b": "grupo_pequeno", "c": "grupo_pequeno"}
    assert protected_areas({"a": 10, "b": 7}, 5) == {}
    # No responses: nothing to protect, so no complementary suppression.
    assert protected_areas({"a": 10, "b": 7, "c": 0}, 5) == {"c": "sin_respuestas"}


def test_question_with_few_valid_answers_hides_question_and_dimension(questionnaire):
    rows = [_response("a", "3", P03=DONT_KNOW) for _ in range(6)] + [_response("a", "3") for _ in range(2)]
    rows += [_response("b", "3") for _ in range(8)]
    output = aggregate(responses_frame(rows, questionnaire, AREAS), questionnaire, AREAS)
    area_a = next(area for area in output["areas"] if area["id"] == "a")
    p03 = next(q for q in area_a["questions"] if q["id"] == "P03")
    assert p03 == {"id": "P03", "dimension": "congruencia_mando", "status": "insufficient"}
    mando = next(d for d in area_a["dimensions"] if d["id"] == "congruencia_mando")
    assert mando["status"] == "insufficient" and "strength_percent" not in mando


def test_area_is_compared_with_the_company(questionnaire):
    frame = _frame(questionnaire, {"a": ["4"] * 10, "b": ["1"] * 10})
    output = aggregate(frame, questionnaire, AREAS)
    area_a = next(area for area in output["areas"] if area["id"] == "a")
    question = area_a["questions"][0]
    assert question["company_strength_percent"] == pytest.approx(50.0)
    assert question["difference_points"] == pytest.approx(50.0)
    text = json.dumps(output, ensure_ascii=False)
    assert "riesgo" not in text and "rank" not in text


def test_output_has_no_individual_data(questionnaire, tmp_path):
    run = run_pulse(seed=3, layout=DataLayout(tmp_path / "data"))
    text = run.output_path.read_text(encoding="utf-8")
    assert "Comentario simulado" not in text
    assert "responses\": [" not in text
    assert "comment\":" not in text
    assert run.output["origin"] == "pulse_simulated"
    assert run.responses_path.is_relative_to(tmp_path / "data" / "pulse_simulated")
    again = run_pulse(seed=3, layout=DataLayout(tmp_path / "data"))
    assert again.output == run.output


def test_frontend_demo_output_is_in_sync_with_the_backend(tmp_path):
    exported = json.loads((ROOT / "shared" / "pulse" / "demo-aggregated.json").read_text(encoding="utf-8"))
    run = run_pulse(layout=DataLayout(tmp_path / "data"))
    assert exported == json.loads(json.dumps(run.output, default=float)), (
        "Regenerate with: uv run cci pulse --export shared/pulse/demo-aggregated.json"
    )


def test_cli_pulse(tmp_path, capsys):
    assert main(["pulse", "--seed", "5", "--data-root", str(tmp_path / "data")]) == 0
    output = capsys.readouterr().out
    assert "Dirección: protected (grupo_pequeno)" in output
    assert "Servicios: protected (supresion_complementaria)" in output


# Campaigns record only the questionnaire version, and the review panel shows the official questions of that
# version as what the staff read. That holds only while a version's wording never changes: new wording must come
# as a new version (design of add-pulse-indicators). This fingerprint makes the rule enforced, not just agreed.
PULSE_V2_WORDING = "f0b48901165d1b46a307317b4e83e31972fa39d784a3af5c5d5a701c1fbd317f"


def test_the_wording_of_a_questionnaire_version_never_changes():
    data = json.loads(QUESTIONNAIRE.read_text(encoding="utf-8"))
    wording = [[q["id"], q["dimension"], q["text"], q.get("options") or data["scales"][q["scale"]]] for q in data["questions"]]
    fingerprint = hashlib.sha256(json.dumps(wording, ensure_ascii=False).encode("utf-8")).hexdigest()
    assert data["version"] == "pulse-v2"
    assert fingerprint == PULSE_V2_WORDING, (
        "The official questions of pulse-v2 changed. Campaigns already record pulse-v2 with the previous wording: "
        "publish the new wording as a new questionnaire version instead of editing this one."
    )
