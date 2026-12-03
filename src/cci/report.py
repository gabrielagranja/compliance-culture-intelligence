"""Traceable indicator output (task 3.5 of ``add-survey-ingestion``).

The report bundles the indicator with everything needed to reconstruct it:
the source and its evaluation, the exact data version (raw, manifest and
validated hashes), the variables and answer mapping, the transformation
steps, the counts and the limitations. Participation is part of the source
fact sheet (``source.participation``), not of the indicator. Reports are
written once to

    data/public/aggregated/<source_id>/<version>/indicator-<id>-<sha[:12]>.json

and contain no timestamps, so identical inputs give the identical file.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from cci.evaluation import CRITERIA, CandidateEvaluation
from cci.indicators import (
    DIMENSIONS,
    IndicatorDefinition,
    IndicatorResult,
    Participation,
    ParticipationStatus,
    compute_indicator,
    compute_participation,
)
from cci.ingest import sha256_text, write_text_once
from cci.storage import DataLayout, PublicStage
from cci.transform import ValidatedDataset


def source_participation(dataset: ValidatedDataset) -> Participation:
    return compute_participation(
        dataset.validation.rows_received,
        dataset.validation.rows_valid,
        dataset.manifest.participation_denominator,
    )


def _limitations(
    result: IndicatorResult,
    definition: IndicatorDefinition,
    participation: Participation,
    dataset: ValidatedDataset,
    evaluation: CandidateEvaluation,
) -> list[str]:
    notes = list(definition.limitations) + list(dataset.manifest.limitations)
    for name in CRITERIA:
        assessment = evaluation.criteria.get(name)
        if assessment and assessment.limitations.strip():
            notes.append(f"Evaluación de la fuente ({name}): {assessment.limitations.strip()}")
    if dataset.validation.rows_excluded_by_rule:
        notes.append(
            f"{dataset.validation.rows_excluded_by_rule} registros excluidos por reglas documentadas "
            "antes del cálculo."
        )
    if result.blank_responses:
        notes.append(f"{result.blank_responses} registros sin respuesta al ítem, fuera del denominador.")
    if result.non_substantive_responses:
        notes.append(
            f"{result.non_substantive_responses} respuestas no sustantivas, fuera del denominador."
        )
    if participation.status is ParticipationStatus.NOT_CALCULABLE:
        notes.append(f"Participación no calculable: {participation.reason}")
    return notes


def build_indicator_report(
    dataset: ValidatedDataset,
    definition: IndicatorDefinition,
    evaluation: CandidateEvaluation,
) -> dict[str, Any]:
    result = compute_indicator(dataset.frame, definition, evaluation, dataset.validation)
    participation = source_participation(dataset)
    license_assessment = evaluation.criteria.get("license")
    return {
        "indicator": result.to_dict(),
        "source": {
            "source_id": evaluation.source_id,
            "name": evaluation.name,
            "access_reference": evaluation.access_reference,
            "consulted_on": evaluation.consulted_on,
            "evaluation_status": evaluation.status.value,
            "license": license_assessment.evidence if license_assessment else "",
            "participation": participation.to_dict(),
        },
        "data_version": {
            "reference": dataset.reference,
            "version": dataset.version,
            "raw_sha256": dataset.raw_sha256,
            "manifest_sha256": dataset.manifest_sha256,
            "validated_sha256": dataset.data_sha256,
            "validated_path": dataset.data_path.relative_to(dataset.directory.parents[3]).as_posix(),
        },
        "variables": {
            "column": definition.column,
            "question": definition.question,
            "dimension": {"id": definition.dimension, "label": DIMENSIONS.get(definition.dimension, "")},
            "favorable_values": list(definition.favorable_values),
            "non_substantive_values": list(definition.non_substantive_values),
            "population": {
                "label": definition.population_label,
                "filters": [{"column": column, "values": list(values)} for column, values in definition.population],
            },
            "weight_column": definition.weight_column or None,
            "formula": (
                f"sum({definition.weight_column}) of favourable / sum({definition.weight_column}) of valid * 100"
                if definition.weight_column
                else "favorable_responses / valid_responses * 100"
            ),
        },
        "transformations": list(dataset.steps),
        "limitations": _limitations(result, definition, participation, dataset, evaluation),
    }


def write_indicator_report(report: dict[str, Any], layout: DataLayout | None = None) -> Path:
    layout = layout or DataLayout()
    text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    indicator = report["indicator"]
    directory = (
        layout.public_stage_dir(PublicStage.AGGREGATED, indicator["source_id"])
        / report["data_version"]["version"]
    )
    path = directory / f"indicator-{indicator['indicator_id']}-{sha256_text(text)[:12]}.json"
    write_text_once(path, text)
    return path
