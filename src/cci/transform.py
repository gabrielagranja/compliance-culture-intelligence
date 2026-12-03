"""Reproducible transformation from raw to validated (task 3.1 of ``add-survey-ingestion``).

From a stored raw copy (CSV or SPSS ``.sav``) and the manifest used to load it,
this step validates the records, keeps only those that pass the contract and
only the columns the contract declares (data minimisation), tags them with
the public origin and writes them with a record of every step:

    data/public/validated/<source_id>/<raw sha[:16]>-<manifest sha[:16]>-t<N>/
      validation.json      validation result (also written when it blocks)
      validated.csv        only records that pass the contract, with _origin
      transformation.json  inputs, steps, counts and output hash

The version directory is derived from the raw data and manifest hashes and
from ``TRANSFORM_VERSION``, which changes whenever this step changes its
output. Outputs have no timestamps, so the same inputs and code always
produce the same files. Existing outputs are never overwritten.
"""

from __future__ import annotations

import json
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pandas as pd

from cci.ingest import IngestError, LoadResult, sha256_file, sha256_text, write_text_once
from cci.manifest import SourceManifest, load_manifest
from cci.origin import tag_origin
from cci.storage import DataLayout, Origin, PublicStage
from cci.validation import (
    ValidationFailed,
    ValidationResult,
    read_raw_table,
    select_valid_rows,
    validate_frame,
)

_SHORT = 16

# Increase when the transformation changes its output for the same inputs.
# 2: keep only declared columns.
TRANSFORM_VERSION = 2


def _json(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


@dataclass(frozen=True)
class ValidatedDataset:
    source_id: str
    version: str
    reference: str
    raw_sha256: str
    manifest_sha256: str
    manifest: SourceManifest
    frame: pd.DataFrame
    validation: ValidationResult
    directory: Path
    data_path: Path
    data_sha256: str
    steps: tuple[dict[str, Any], ...]


def _exclusions_by_rule(validation: ValidationResult) -> list[dict[str, Any]]:
    rows: dict[str, set[int]] = defaultdict(set)
    ids: dict[str, set[str]] = defaultdict(set)
    for error in validation.errors:
        if error.rule_id is None:
            continue
        rows[error.rule_id].add(error.row)
        if error.record_id is not None:
            ids[error.rule_id].add(error.record_id)
    return [
        {"rule_id": rule_id, "rows_excluded": len(rows[rule_id]), "record_ids": sorted(ids[rule_id])}
        for rule_id in sorted(rows)
    ]


def build_validated(
    load: LoadResult,
    layout: DataLayout | None = None,
    encoding: str = "utf-8",
) -> ValidatedDataset:
    layout = (layout or DataLayout()).ensure()
    if sha256_file(load.raw_path) != load.raw_sha256:
        raise IngestError(f"Raw copy {load.raw_path} no longer matches its load record.")
    if sha256_file(load.manifest_path) != load.manifest_sha256:
        raise IngestError(f"Manifest copy {load.manifest_path} no longer matches its load record.")

    manifest = load_manifest(load.manifest_path)
    version = f"{load.raw_sha256[:_SHORT]}-{load.manifest_sha256[:_SHORT]}-t{TRANSFORM_VERSION}"
    directory = layout.public_stage_dir(PublicStage.VALIDATED, manifest.source_id) / version

    frame = read_raw_table(load.raw_path, encoding=encoding)
    validation = validate_frame(frame, manifest.contract)
    write_text_once(directory / "validation.json", _json(validation.to_dict()))
    if validation.blocking:
        raise ValidationFailed(validation)

    declared = [rule.name for rule in manifest.contract.columns if rule.name in frame.columns]
    dropped = [column for column in frame.columns if column not in declared]
    validated = tag_origin(select_valid_rows(frame, validation)[declared], Origin.PUBLIC)
    csv_text = validated.to_csv(index=False, lineterminator="\n")
    data_path = directory / "validated.csv"
    data_sha = sha256_text(csv_text)
    write_text_once(data_path, csv_text)

    steps: tuple[dict[str, Any], ...] = (
        {
            "step": "read_raw",
            "description": "Read the stored raw copy (CSV or SPSS codes) as text, without type inference.",
            "input_sha256": load.raw_sha256,
            "encoding": encoding,
            "rows": validation.rows_received,
        },
        {
            "step": "validate_contract",
            "description": "Check required columns, types, ranges, allowed values and uniqueness.",
            "manifest_sha256": load.manifest_sha256,
            "status": validation.status.value,
            "rows_invalid": validation.rows_invalid,
        },
        {
            "step": "exclude_rows_by_rule",
            "description": "Drop whole rows covered by documented rules; no value is corrected or imputed.",
            "rules": _exclusions_by_rule(validation),
            "rows_excluded": validation.rows_excluded_by_rule,
        },
        {
            "step": "select_columns",
            "description": "Keep only the columns declared in the contract (data minimisation).",
            "columns_kept": len(declared),
            "columns_dropped": len(dropped),
        },
        {
            "step": "tag_origin",
            "description": "Add the mandatory origin column.",
            "origin": Origin.PUBLIC.value,
        },
        {
            "step": "write_validated",
            "description": "Write the validated records as UTF-8 CSV.",
            "rows": len(validated),
            "output_sha256": data_sha,
        },
    )
    reference = f"{manifest.source_id}@{version}"
    write_text_once(
        directory / "transformation.json",
        _json(
            {
                "reference": reference,
                "source_id": manifest.source_id,
                "version": version,
                "raw_sha256": load.raw_sha256,
                "manifest_sha256": load.manifest_sha256,
                "validated_sha256": data_sha,
                "rows_received": validation.rows_received,
                "rows_valid": validation.rows_valid,
                "rows_excluded_by_rule": validation.rows_excluded_by_rule,
                "steps": list(steps),
            }
        ),
    )
    return ValidatedDataset(
        source_id=manifest.source_id,
        version=version,
        reference=reference,
        raw_sha256=load.raw_sha256,
        manifest_sha256=load.manifest_sha256,
        manifest=manifest,
        frame=validated,
        validation=validation,
        directory=directory,
        data_path=data_path,
        data_sha256=data_sha,
        steps=steps,
    )
