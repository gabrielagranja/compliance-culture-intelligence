"""Item indicators and source participation (tasks 3.2 and 3.3 of ``add-survey-ingestion``).

An indicator is ``favourable responses / valid responses * 100`` for one item.
In the panel, favourable answers are presented as strengths and the rest as
improvement opportunities (Ethical Strategists, 3 December 2026). Valid
responses are the substantive answers to that item among records that passed
validation; blanks and declared non-substantive answers (for example "don't
know") are reported but excluded from the denominator.

Every indicator may belong to one of the dimensions that answer the compliance
professional's questions (``DIMENSIONS``).

An indicator may restrict its population (for example ``isocntry == ES``) and
use a survey weight column. Weighted indicators report the weighted share and
the unweighted counts it comes from. The improvement opportunity is the rest
of the valid responses (``100 - value``).

Participation belongs to the source, not to each indicator, and is shown in the
source fact sheet. It is only calculated when the manifest declares a valid
denominator (questionnaires sent, employees invited); otherwise it states that
the rate cannot be calculated. The total number of rows is never used as that
denominator.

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

# Questions the compliance professional needs answered (governance, 3 December 2026).
DIMENSIONS: dict[str, str] = {
    "indicios_incumplimiento": "Indicios de posible incumplimiento",
    "confianza_canales": "Confianza en los canales de comunicación",
    "coherencia_valores": "Coherencia entre actuación y valores declarados",
    "marco_etico": "Marco ético: claridad, formación y rendición de cuentas",
    "viabilidad": "Viabilidad: condiciones de trabajo para actuar con integridad",
}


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
class IndicatorDefinition:
    indicator_id: str
    source_id: str
    column: str
    question: str
    favorable_values: tuple[Any, ...]
    non_substantive_values: tuple[Any, ...] = ()
    dimension: str = ""
    limitations: tuple[str, ...] = ()
    population: tuple[tuple[str, tuple[Any, ...]], ...] = ()
    population_label: str = ""
    weight_column: str = ""

    def __post_init__(self) -> None:
        if not self.indicator_id or not self.column or not self.question.strip():
            raise IndicatorError("An indicator needs an id, a column and the question it represents.")
        if self.population and not self.population_label.strip():
            raise IndicatorError(f"Indicator '{self.indicator_id}': describe its population in population_label.")
        for column, values in self.population:
            if not column or not values:
                raise IndicatorError(f"Indicator '{self.indicator_id}': each population filter needs a column and values.")
        if not self.favorable_values:
            raise IndicatorError(f"Indicator '{self.indicator_id}': declare its favourable values.")
        if self.dimension and self.dimension not in DIMENSIONS:
            raise IndicatorError(
                f"Indicator '{self.indicator_id}': unknown dimension '{self.dimension}'. "
                f"Use one of: {', '.join(DIMENSIONS)}."
            )
        overlap = {_normalise(v) for v in self.favorable_values} & {
            _normalise(v) for v in self.non_substantive_values
        }
        if overlap:
            raise IndicatorError(
                f"Indicator '{self.indicator_id}': values both favourable and non-substantive: "
                f"{', '.join(sorted(overlap))}"
            )

    @classmethod
    def from_dict(cls, source_id: str, data: Mapping[str, Any]) -> IndicatorDefinition:
        return cls(
            indicator_id=str(data.get("id") or ""),
            source_id=source_id,
            column=str(data.get("column") or ""),
            question=str(data.get("question") or ""),
            favorable_values=tuple(data.get("favorable_values") or ()),
            non_substantive_values=tuple(data.get("non_substantive_values") or ()),
            dimension=str(data.get("dimension") or ""),
            limitations=tuple(str(item) for item in data.get("limitations") or ()),
            population=tuple(
                (str(item.get("column") or ""), tuple(item.get("values") or ()))
                for item in data.get("population") or ()
            ),
            population_label=str(data.get("population_label") or ""),
            weight_column=str(data.get("weight_column") or ""),
        )

    @property
    def referenced_columns(self) -> tuple[str, ...]:
        extra = tuple(column for column, _ in self.population)
        return (self.column, *extra, *((self.weight_column,) if self.weight_column else ()))


# Kept for code written before dimensions existed.
FavorableIndicatorDefinition = IndicatorDefinition


@dataclass(frozen=True)
class ParticipationDenominator:
    """Population the questionnaire was sent to, as declared by the source.

    ``respondents`` is the number of people who answered according to the
    source documentation, for sources that publish only their valid records.
    When omitted, the records received are taken as respondents.
    """

    value: int
    description: str
    evidence: str
    respondents: int | None = None

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> ParticipationDenominator | None:
        if not data:
            return None
        return cls(
            value=data.get("value"),
            description=str(data.get("description") or ""),
            evidence=str(data.get("evidence") or ""),
            respondents=data.get("respondents"),
        )


@dataclass(frozen=True)
class Participation:
    status: ParticipationStatus
    respondents: int
    valid: int
    denominator: int | None = None
    description: str = ""
    rate_percent: float | None = None
    valid_rate_percent: float | None = None
    reason: str = ""

    @property
    def message(self) -> str:
        if self.status is ParticipationStatus.CALCULATED:
            return (
                f"{self.denominator} {self.description}; {self.respondents} respondidos "
                f"({self.rate_percent:.1f} %) y {self.valid} válidos "
                f"({self.valid_rate_percent:.1f} % de {self.description})."
            )
        return f"{NOT_CALCULABLE_MESSAGE} Respuestas válidas: {self.valid}."

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status.value,
            "respondents": self.respondents,
            "valid": self.valid,
            "denominator": self.denominator,
            "description": self.description,
            "rate_percent": self.rate_percent,
            "valid_rate_percent": self.valid_rate_percent,
            "reason": self.reason,
            "message": self.message,
        }


def _positive_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def compute_participation(
    records_received: int,
    records_valid: int,
    denominator: ParticipationDenominator | None,
) -> Participation:
    respondents = records_received
    if denominator is not None and denominator.respondents is not None:
        respondents = denominator.respondents

    def not_calculable(reason: str) -> Participation:
        return Participation(ParticipationStatus.NOT_CALCULABLE, respondents, records_valid, reason=reason)

    if denominator is None:
        return not_calculable("The source declares no population the questionnaire was sent to.")
    if not _positive_int(denominator.value):
        return not_calculable(f"Declared denominator {denominator.value!r} is not a positive integer.")
    if not denominator.description.strip() or not denominator.evidence.strip():
        return not_calculable("The denominator lacks a description or evidence of its origin.")
    if denominator.respondents is not None and (
        not _positive_int(denominator.respondents) or denominator.respondents < records_received
    ):
        return not_calculable(
            f"Declared respondents {denominator.respondents!r} must be a positive integer "
            f"not smaller than the {records_received} records received."
        )
    if denominator.value < respondents:
        return not_calculable(
            f"Declared denominator {denominator.value} is smaller than the {respondents} respondents."
        )
    return Participation(
        ParticipationStatus.CALCULATED,
        respondents,
        records_valid,
        denominator=denominator.value,
        description=denominator.description.strip(),
        rate_percent=respondents / denominator.value * 100,
        valid_rate_percent=records_valid / denominator.value * 100,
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
    dimension: str = ""
    population_label: str = ""
    weight_column: str = ""

    @property
    def improvement_percent(self) -> float | None:
        """Share of valid responses that are not favourable (improvement opportunity)."""
        return None if self.value_percent is None else 100 - self.value_percent

    def summary(self) -> str:
        """Plain-language summary for the dashboard."""
        if self.status is not IndicatorStatus.AVAILABLE:
            return "Indicador no disponible: 0 respuestas válidas."
        prefix = f"{self.population_label}: " if self.population_label else ""
        weighting = ", ponderado" if self.weight_column else ""
        counts = "respuestas válidas sin ponderar" if self.weight_column else "respuestas válidas"
        return (
            f"{prefix}{self.value_percent:.1f} % de respuestas favorables{weighting} "
            f"({self.favorable_responses} de {self.valid_responses} {counts})."
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "indicator_id": self.indicator_id,
            "source_id": self.source_id,
            "dimension": {"id": self.dimension, "label": DIMENSIONS.get(self.dimension, "")},
            "population": self.population_label,
            "weight_column": self.weight_column or None,
            "column": self.column,
            "question": self.question,
            "status": self.status.value,
            "value_percent": self.value_percent,
            "improvement_percent": self.improvement_percent,
            "favorable_responses": self.favorable_responses,
            "valid_responses": self.valid_responses,
            "denominator": "valid_responses",
            "non_substantive_responses": self.non_substantive_responses,
            "blank_responses": self.blank_responses,
            "records_used": self.records_used,
            "summary": self.summary(),
        }


def compute_indicator(
    frame: pd.DataFrame,
    definition: IndicatorDefinition,
    evaluation: CandidateEvaluation,
    validation: ValidationResult,
) -> IndicatorResult:
    """Compute an item indicator from validated public records.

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
    for column in definition.referenced_columns:
        if column not in frame.columns or column == ORIGIN_COLUMN:
            raise IndicatorError(f"Column '{column}' is not in the validated records.")

    subset = frame
    for column, values in definition.population:
        accepted = {_normalise(value) for value in values}
        subset = subset[subset[column].fillna("").astype(str).str.strip().map(_normalise).isin(accepted)]

    answers = subset[definition.column].fillna("").astype(str).str.strip()
    blank = answers == ""
    normalised = answers[~blank].map(_normalise)
    favorable_set = {_normalise(v) for v in definition.favorable_values}
    non_substantive_set = {_normalise(v) for v in definition.non_substantive_values}

    is_non_substantive = normalised.isin(non_substantive_set)
    is_favorable = normalised.isin(favorable_set)
    non_substantive = int(is_non_substantive.sum())
    valid = int(len(normalised) - non_substantive)
    favorable = int(is_favorable.sum())

    if definition.weight_column:
        weights = pd.to_numeric(subset.loc[normalised.index, definition.weight_column], errors="coerce")
        if weights.isna().any() or (weights < 0).any():
            raise IndicatorError(
                f"Weight column '{definition.weight_column}' has missing, non-numeric or negative values."
            )
        valid_weight = float(weights[~is_non_substantive].sum())
        value = float(weights[is_favorable].sum()) / valid_weight * 100 if valid and valid_weight > 0 else None
    else:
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
        records_used=len(subset),
        dimension=definition.dimension,
        population_label=definition.population_label,
        weight_column=definition.weight_column,
    )


# Kept for code written before dimensions existed.
compute_favorable_indicator = compute_indicator
