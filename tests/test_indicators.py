import pandas as pd
import pytest

from cci.contract import DataContract
from cci.evaluation import CRITERIA, CandidateEvaluation, CriterionAssessment
from cci.indicators import (
    DIMENSIONS,
    NOT_CALCULABLE_MESSAGE,
    FavorableIndicatorDefinition,
    IndicatorDefinition,
    IndicatorError,
    IndicatorStatus,
    ParticipationDenominator,
    ParticipationStatus,
    compute_favorable_indicator,
    compute_participation,
)
from cci.origin import ORIGIN_COLUMN, OriginError, tag_origin
from cci.storage import Origin
from cci.validation import ValidationFailed, select_valid_rows, validate_frame

SOURCE = "synthetic_survey"

CONTRACT = DataContract.from_dict(
    {
        "source_id": SOURCE,
        "id_column": "ID",
        "columns": [
            {"name": "ID", "type": "string", "unique": True},
            {"name": "Q1", "type": "integer", "allowed": [1, 2, 3, 4, 5, 9], "nullable": True},
        ],
        "invalid_value_rules": [
            {
                "id": "drop-out-of-scale",
                "column": "Q1",
                "codes": ["not_allowed"],
                "justification": "Outside the declared answer scale.",
            }
        ],
    }
)

DEFINITION = FavorableIndicatorDefinition(
    indicator_id="q1_favorable",
    source_id=SOURCE,
    column="Q1",
    question="Q1. My supervisor explains what is expected of me.",
    favorable_values=(4, 5),
    non_substantive_values=(9,),
)

# 10 records: one out of scale (excluded by rule), one blank, one "don't know" (9).
# Remaining 7 substantive answers: 5, 4, 4, 3, 2, 5, 1 -> 4 favourable.
ANSWERS = ["5", "4", "4", "3", "2", "7", "", "9", "5", "1"]


def _evaluation(approved=True):
    criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
    evaluation = CandidateEvaluation(SOURCE, "Synthetic", "https://example.org", "2026-12-03", criteria)
    return evaluation.approve("ok") if approved else evaluation


def _prepared(answers=ANSWERS):
    frame = pd.DataFrame({"ID": [f"R{i:03d}" for i in range(1, len(answers) + 1)], "Q1": answers}, dtype=str)
    validation = validate_frame(frame, CONTRACT)
    public = tag_origin(select_valid_rows(frame, validation), Origin.PUBLIC)
    return public, validation


def test_favorable_indicator_formula_counts_and_denominator():
    frame, validation = _prepared()
    assert (validation.rows_received, validation.rows_valid, validation.rows_excluded_by_rule) == (10, 9, 1)
    result = compute_favorable_indicator(frame, DEFINITION, _evaluation(), validation)
    assert result.status is IndicatorStatus.AVAILABLE
    assert result.records_used == 9
    assert result.blank_responses == 1
    assert result.non_substantive_responses == 1
    assert result.valid_responses == 7
    assert result.favorable_responses == 4
    assert result.value_percent == pytest.approx(4 / 7 * 100)
    assert result.to_dict()["denominator"] == "valid_responses"


def test_answers_are_matched_regardless_of_leading_zeros():
    frame, validation = _prepared(["04", "5", "2"])
    result = compute_favorable_indicator(frame, DEFINITION, _evaluation(), validation)
    assert (result.favorable_responses, result.valid_responses) == (2, 3)


def test_no_valid_responses_gives_no_value():
    frame, validation = _prepared(["", "9"])
    result = compute_favorable_indicator(frame, DEFINITION, _evaluation(), validation)
    assert result.status is IndicatorStatus.NO_VALID_RESPONSES
    assert result.value_percent is None
    assert result.valid_responses == 0


def test_summary_reports_favourable_share_without_participation():
    frame, validation = _prepared()
    result = compute_favorable_indicator(frame, DEFINITION, _evaluation(), validation)
    assert result.summary() == "57.1 % de respuestas favorables (4 de 7 respuestas válidas)."
    assert "participation" not in result.to_dict(), "participation belongs to the source fact sheet"


def test_participation_is_not_calculable_without_denominator():
    participation = compute_participation(10, 9, None)
    assert participation.status is ParticipationStatus.NOT_CALCULABLE
    assert participation.rate_percent is None
    assert (participation.respondents, participation.valid) == (10, 9)
    assert NOT_CALCULABLE_MESSAGE in participation.message
    assert "Respuestas válidas: 9" in participation.message


def test_participation_is_calculated_with_a_valid_denominator():
    denominator = ParticipationDenominator(40, "personas invitadas", "Invitation log, p. 3")
    participation = compute_participation(10, 9, denominator)
    assert participation.status is ParticipationStatus.CALCULATED
    assert participation.denominator == 40
    assert participation.rate_percent == pytest.approx(25.0)
    assert participation.valid_rate_percent == pytest.approx(22.5)


def test_participation_uses_documented_respondents_when_the_file_has_only_valid_records():
    # Malaysian source: 546 sent, 218 answered, 181 valid records published.
    denominator = ParticipationDenominator(546, "cuestionarios enviados", "Data in Brief 57, 110868", respondents=218)
    participation = compute_participation(181, 181, denominator)
    assert participation.rate_percent == pytest.approx(39.9, abs=0.05)
    assert participation.valid_rate_percent == pytest.approx(33.2, abs=0.05)
    assert participation.message == (
        "546 cuestionarios enviados; 218 respondidos (39.9 %) y 181 válidos (33.2 % de cuestionarios enviados)."
    )


@pytest.mark.parametrize(
    ("denominator", "reason"),
    [
        (ParticipationDenominator(0, "Invited", "log"), "positive integer"),
        (ParticipationDenominator("40", "Invited", "log"), "positive integer"),
        (ParticipationDenominator(40, "Invited", ""), "evidence"),
        (ParticipationDenominator(5, "Invited", "log"), "smaller than"),
        (ParticipationDenominator(40, "Invited", "log", respondents=8), "not smaller than"),
        (ParticipationDenominator(40, "Invited", "log", respondents=True), "positive integer"),
    ],
)
def test_invalid_denominators_are_not_used(denominator, reason):
    participation = compute_participation(10, 9, denominator)
    assert participation.status is ParticipationStatus.NOT_CALCULABLE
    assert reason in participation.reason


def test_dimension_is_validated_and_reported():
    definition = IndicatorDefinition.from_dict(
        SOURCE,
        {
            "id": "x",
            "column": "Q1",
            "question": "Q1",
            "favorable_values": [4, 5],
            "dimension": "confianza_canales",
            "limitations": ["Item caveat."],
        },
    )
    assert definition.limitations == ("Item caveat.",)
    frame, validation = _prepared()
    data = compute_favorable_indicator(frame, definition, _evaluation(), validation).to_dict()
    assert data["dimension"] == {"id": "confianza_canales", "label": DIMENSIONS["confianza_canales"]}
    with pytest.raises(IndicatorError, match="unknown dimension"):
        IndicatorDefinition.from_dict(SOURCE, {"id": "x", "column": "Q1", "question": "Q1",
                                               "favorable_values": [4], "dimension": "legal_verdict"})


def test_candidate_source_cannot_produce_indicators():
    frame, validation = _prepared()
    with pytest.raises(IndicatorError, match="not approved"):
        compute_favorable_indicator(frame, DEFINITION, _evaluation(approved=False), validation)


def test_blocking_validation_cannot_produce_indicators():
    frame = pd.DataFrame({"ID": ["R001", "R002"], "Q1": ["4", "x"]}, dtype=str)
    validation = validate_frame(frame, CONTRACT)
    assert validation.blocking
    with pytest.raises(ValidationFailed):
        compute_favorable_indicator(tag_origin(frame, Origin.PUBLIC), DEFINITION, _evaluation(), validation)


def test_frame_must_be_the_valid_records_of_the_validation():
    frame, validation = _prepared()
    with pytest.raises(IndicatorError, match="valid records"):
        compute_favorable_indicator(frame.iloc[:3], DEFINITION, _evaluation(), validation)


def test_pulse_records_are_rejected_from_public_indicator():
    frame, validation = _prepared()
    pulse = tag_origin(pd.DataFrame({"ID": ["P001"], "Q1": ["5"]}), Origin.PULSE_SIMULATED)
    mixed = pd.concat([frame.iloc[:-1], pulse], ignore_index=True)  # same length, one Pulse record
    with pytest.raises(OriginError, match="pulse_simulated=1"):
        compute_favorable_indicator(mixed, DEFINITION, _evaluation(), validation)


def test_records_without_declared_origin_are_rejected():
    frame, validation = _prepared()
    with pytest.raises(OriginError, match="do not declare their origin"):
        compute_favorable_indicator(frame.drop(columns=[ORIGIN_COLUMN]), DEFINITION, _evaluation(), validation)
    blank = frame.copy()
    blank.loc[0, ORIGIN_COLUMN] = ""
    with pytest.raises(OriginError, match="<empty>=1"):
        compute_favorable_indicator(blank, DEFINITION, _evaluation(), validation)


def test_origin_cannot_be_tagged_twice():
    frame, _ = _prepared()
    with pytest.raises(OriginError, match="already declares"):
        tag_origin(frame, Origin.PULSE_SIMULATED)


def test_mismatched_sources_are_rejected():
    frame, validation = _prepared()
    other = FavorableIndicatorDefinition("x", "other_source", "Q1", "Q1", (4, 5))
    with pytest.raises(IndicatorError, match="different sources"):
        compute_favorable_indicator(frame, other, _evaluation(), validation)


@pytest.mark.parametrize(
    ("data", "message"),
    [
        ({"id": "x", "column": "Q1", "question": "Q1"}, "favourable values"),
        ({"id": "x", "column": "Q1", "question": " ", "favorable_values": [4]}, "question"),
        (
            {"id": "x", "column": "Q1", "question": "Q1", "favorable_values": [4, 9], "non_substantive_values": [9]},
            "both favourable",
        ),
    ],
)
def test_malformed_definitions_are_rejected(data, message):
    with pytest.raises(IndicatorError, match=message):
        FavorableIndicatorDefinition.from_dict(SOURCE, data)
