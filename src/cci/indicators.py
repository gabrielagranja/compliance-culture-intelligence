"""First aggregate indicator (tasks 3.2 and 3.3 of ``add-survey-ingestion``).

The favourable indicator is ``favourable / valid responses * 100`` for one item.
Valid responses are the substantive answers to that item among records that
passed validation; blanks and declared non-substantive answers (for example
"don't know") are reported but excluded from the denominator.

Participation is a separate field. It is only calculated when the manifest
declares a valid denominator (eligible or invited population); otherwise the
result shows the number of respondents and states that the rate cannot be
calculated. The total number of rows is never used as that denominator.

An indicator is only computed for a source whose evaluation is approved, from
a non-blocking validation, and from records that all declare a public origin.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Any, Mapping

import pandas as pd

from cci.evaluation import CandidateEvaluation
from cci.origin import ORIGIN_COLUMN, require_origin
from cci.storage import Origin
from cci.validation import ValidationResult

NOT_CALCULABLE_MESSAGE = (
    "La tasa de participación no se puede calcular: la fuente no ofrece un denominador válido."
)


class IndicatorError(ValueError):
    """Raised when an indicator definition or its inputs are not usable."""


class IndicatorStatus(StrEnum):
    AVAILABLE = "available"
    NO_VALID_RESPONSES = "no_valid_responses"


class ParticipationStatus(StrEnum):
    CALCULATED = "calculated"
    NOT_CALCULABLE = "not_calculable"


def _normalise(value: Any) -> str:
    """Compare answers as text so that 4, "4" and "04" match."""
    text = str(value).strip()
    try:
        number = float(text)
    except ValueError:
        return text
    return str(int(number)) if number.is_integer() else str(number)


@dataclass(frozen=True)
class FavorableIndicatorDefinition:
    indicator_id: str
    source_id: str
    column: str
    question: str
    favorable_values: tuple[Any, ...]
    non_substantive_values: tuple[Any, ...] = ()

    def __post_init__(self) -> None:
        if not self.indicator_id or not self.column or not self.question.strip():
            raise IndicatorError("An indicator needs an id, a column and the question it represents.")
        if not self.favorable_values:
            raise IndicatorError(f"Indicator '{self.indicator_id}': declare its favourable values.")
        overlap = {_normalise(v) for v in self.favorable_values} & {
            _normalise(v) for v in self.non_substantive_values
        }
        if overlap:
            raise IndicatorError(
                f"Indicator '{self.indicator_id}': values both favourable and non-substantive: "
                f"{', '.join(sorted(overlap))}"
            )

    @classmethod
    def from_dict(cls, source_id: str, data: Mapping[str, Any]) -> FavorableIndicatorDefinition:
        return cls(
            indicator_id=str(data.get("id") or ""),
            source_id=source_id,
            column=str(data.get("column") or ""),
            question=str(data.get("question") or ""),
            favorable_values=tuple(data.get("favorable_values") or ()),
            non_substantive_values=tuple(data.get("non_substantive_values") or ()),
        )


@dataclass(frozen=True)
class ParticipationDenominator:
    """Eligible or invited population declared by the source."""

    value: int
    description: str
    evidence: str

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> ParticipationDenominator | None:
        if not data:
            return None
        return cls(
            value=data.get("value"),
            description=str(data.get("description") or ""),
            evidence=str(data.get("evidence") or ""),
        )


@dataclass(frozen=True)
class Participation:
    status: ParticipationStatus
    respondents: int
    denominator: int | None = None
    rate_percent: float | None = None
    reason: str = ""

    @property
    def message(self) -> str:
        if self.status is ParticipationStatus.CALCULATED:
            return f"Participación: {self.rate_percent:.1f} % ({self.respondents} de {self.denominator})."
        return f"{NOT_CALCULABLE_MESSAGE} Respuestas recibidas: {self.respondents}."

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status.value,
            "respondents": self.respondents,
            "denominator": self.denominator,
            "rate_percent": self.rate_percent,
            "reason": self.reason,
            "message": self.message,
        }


def compute_participation(respondents: int, denominator: ParticipationDenominator | None) -> Participation:
    def not_calculable(reason: str) -> Participation:
        return Participation(ParticipationStatus.NOT_CALCULABLE, respondents, reason=reason)

    if denominator is None:
        return not_calculable("The source declares no eligible or invited population.")
    value = denominator.value
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        return not_calculable(f"Declared denominator {value!r} is not a positive integer.")
    if not denominator.description.strip() or not denominator.evidence.strip():
        return not_calculable("The denominator lacks a description or evidence of its origin.")
    if value < respondents:
        return not_calculable(f"Declared denominator {value} is smaller than the {respondents} respondents.")
    return Participation(
        ParticipationStatus.CALCULATED,
        respondents,
        denominator=value,
        rate_percent=respondents / value * 100,
    )


@dataclass(frozen=True)
class IndicatorResult:
    indicator_id: str
    source_id: str
    column: str
    question: str
    status: IndicatorStatus
    value_percent: float | None
    favorable_responses: int
    valid_responses: int
    non_substantive_responses: int
    blank_responses: int
    records_used: int
    participation: Participation

    def summary(self) -> str:
        """Plain-language summary for the dashboard."""
        if self.status is IndicatorStatus.AVAILABLE:
            headline = (
                f"{self.value_percent:.1f} % de respuestas favorables "
                f"({self.favorable_responses} de {self.valid_responses} respuestas válidas)."
            )
        else:
            headline = "Indicador no disponible: 0 respuestas válidas."
        return f"{headline} {self.participation.message}"

    def to_dict(self) -> dict[str, Any]:
        return {
            "indicator_id": self.indicator_id,
            "source_id": self.source_id,
            "column": self.column,
            "question": self.question,
            "status": self.status.value,
            "value_percent": self.value_percent,
            "favorable_responses": self.favorable_responses,
            "valid_responses": self.valid_responses,
            "denominator": "valid_responses",
            "non_substantive_responses": self.non_substantive_responses,
            "blank_responses": self.blank_responses,
            "records_used": self.records_used,
            "participation": self.participation.to_dict(),
            "summary": self.summary(),
        }


def compute_favorable_indicator(
    frame: pd.DataFrame,
    definition: FavorableIndicatorDefinition,
    evaluation: CandidateEvaluation,
    validation: ValidationResult,
    participation_denominator: ParticipationDenominator | None = None,
) -> IndicatorResult:
    """Compute the favourable indicator from validated public records.

    ``frame`` must be the output of ``select_valid_rows`` for ``validation``,
    tagged with ``tag_origin(..., Origin.PUBLIC)``.
    """
    if not evaluation.usable_for_indicators:
        raise IndicatorError(
            f"Source '{evaluation.source_id}' is not approved for indicators "
            f"(status {evaluation.status.value})."
        )
    if len({definition.source_id, evaluation.source_id, validation.source_id}) != 1:
        raise IndicatorError("Indicator, evaluation and validation refer to different sources.")
    validation.raise_if_blocking()
    require_origin(frame, Origin.PUBLIC)
    if len(frame) != validation.rows_valid:
        raise IndicatorError(
            f"Expected the {validation.rows_valid} valid records of the validation, got {len(frame)}."
        )
    if definition.column not in frame.columns or definition.column == ORIGIN_COLUMN:
        raise IndicatorError(f"Column '{definition.column}' is not in the validated records.")

    answers = frame[definition.column].fillna("").astype(str).str.strip()
    blank = answers == ""
    normalised = answers[~blank].map(_normalise)
    favorable_set = {_normalise(v) for v in definition.favorable_values}
    non_substantive_set = {_normalise(v) for v in definition.non_substantive_values}

    non_substantive = int(normalised.isin(non_substantive_set).sum())
    valid = int(len(normalised) - non_substantive)
    favorable = int(normalised.isin(favorable_set).sum())
    value = favorable / valid * 100 if valid else None

    return IndicatorResult(
        indicator_id=definition.indicator_id,
        source_id=definition.source_id,
        column=definition.column,
        question=definition.question,
        status=IndicatorStatus.AVAILABLE if valid else IndicatorStatus.NO_VALID_RESPONSES,
        value_percent=value,
        favorable_responses=favorable,
        valid_responses=valid,
        non_substantive_responses=non_substantive,
        blank_responses=int(blank.sum()),
        records_used=len(frame),
        participation=compute_participation(validation.rows_received, participation_denominator),
    )
