"""Input contract validation (task 2.3 of ``add-survey-ingestion``).

The raw file is read as text so that validation sees exactly what the source
provides, without pandas type inference. Any missing required column or any
invalid value makes the result blocking: there are no documented exclusion
rules yet (task 2.4), so nothing may be aggregated from a failed result.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

import pandas as pd

from cci.contract import ColumnRule, ColumnType, DataContract

_INTEGER_PATTERN = re.compile(r"^[+-]?\d+$")


class ValidationStatus(StrEnum):
    PASSED = "passed"
    FAILED = "failed"


class ValidationFailed(RuntimeError):
    """Raised when a caller tries to use data from a blocking validation."""

    def __init__(self, result: ValidationResult) -> None:
        super().__init__(result.summary())
        self.result = result


@dataclass(frozen=True)
class CellError:
    row: int  # 1-based data row, header excluded
    record_id: str | None
    column: str
    value: str
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "row": self.row,
            "record_id": self.record_id,
            "column": self.column,
            "value": self.value,
            "reason": self.reason,
        }


@dataclass(frozen=True)
class ValidationResult:
    source_id: str
    status: ValidationStatus
    rows_received: int
    rows_valid: int
    rows_invalid: int
    missing_columns: tuple[str, ...] = ()
    unexpected_columns: tuple[str, ...] = ()
    errors: tuple[CellError, ...] = field(default_factory=tuple)

    @property
    def blocking(self) -> bool:
        return self.status is ValidationStatus.FAILED

    def raise_if_blocking(self) -> None:
        if self.blocking:
            raise ValidationFailed(self)

    def summary(self) -> str:
        parts = [
            f"{self.source_id}: {self.status.value}",
            f"received={self.rows_received}",
            f"valid={self.rows_valid}",
            f"invalid={self.rows_invalid}",
        ]
        if self.missing_columns:
            parts.append(f"missing columns: {', '.join(self.missing_columns)}")
        if self.errors:
            parts.append(f"{len(self.errors)} invalid values")
        return "; ".join(parts)

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_id": self.source_id,
            "status": self.status.value,
            "rows_received": self.rows_received,
            "rows_valid": self.rows_valid,
            "rows_invalid": self.rows_invalid,
            "missing_columns": list(self.missing_columns),
            "unexpected_columns": list(self.unexpected_columns),
            "errors": [error.to_dict() for error in self.errors],
        }


def read_raw_csv(path: Path, encoding: str = "utf-8", delimiter: str = ",") -> pd.DataFrame:
    """Read a CSV keeping every cell as text and empty cells as ``""``."""
    return pd.read_csv(
        path,
        dtype=str,
        keep_default_na=False,
        encoding=encoding,
        sep=delimiter,
    )


def _parse(value: str, column_type: ColumnType) -> tuple[Any, str | None]:
    if column_type is ColumnType.STRING:
        return value, None
    if column_type is ColumnType.INTEGER:
        if not _INTEGER_PATTERN.match(value):
            return None, "not an integer"
        return int(value), None
    try:
        number = float(value)
    except ValueError:
        return None, "not a number"
    if not math.isfinite(number):
        return None, "not a finite number"
    return number, None


def _check_value(value: str, rule: ColumnRule) -> str | None:
    if value.strip() == "":
        return None if rule.nullable else "empty value"
    parsed, error = _parse(value.strip(), rule.type)
    if error:
        return error
    if rule.allowed is not None and parsed not in rule.allowed:
        return f"not in allowed values {list(rule.allowed)}"
    if rule.minimum is not None and parsed < rule.minimum:
        return f"below minimum {rule.minimum}"
    if rule.maximum is not None and parsed > rule.maximum:
        return f"above maximum {rule.maximum}"
    return None


def validate_frame(frame: pd.DataFrame, contract: DataContract) -> ValidationResult:
    rows_received = len(frame)
    present = set(frame.columns)
    declared = {rule.name for rule in contract.columns}
    missing = tuple(name for name in contract.required_columns if name not in present)
    unexpected = tuple(column for column in frame.columns if column not in declared)

    if missing:
        return ValidationResult(
            source_id=contract.source_id,
            status=ValidationStatus.FAILED,
            rows_received=rows_received,
            rows_valid=0,
            rows_invalid=rows_received,
            missing_columns=missing,
            unexpected_columns=unexpected,
        )

    ids: list[str | None]
    if contract.id_column and contract.id_column in present:
        ids = [str(value) for value in frame[contract.id_column]]
    else:
        ids = [None] * rows_received

    errors: list[CellError] = []
    for rule in contract.columns:
        if rule.name not in present:
            continue
        values = ["" if value is None else str(value) for value in frame[rule.name]]
        for position, value in enumerate(values):
            reason = _check_value(value, rule)
            if reason:
                errors.append(CellError(position + 1, ids[position], rule.name, value, reason))
        if rule.unique:
            seen: dict[str, int] = {}
            for position, value in enumerate(values):
                if value in seen:
                    errors.append(
                        CellError(
                            position + 1,
                            ids[position],
                            rule.name,
                            value,
                            f"duplicate of row {seen[value]}",
                        )
                    )
                else:
                    seen[value] = position + 1

    errors.sort(key=lambda error: (error.row, error.column))
    invalid_rows = len({error.row for error in errors})
    return ValidationResult(
        source_id=contract.source_id,
        status=ValidationStatus.FAILED if errors else ValidationStatus.PASSED,
        rows_received=rows_received,
        rows_valid=rows_received - invalid_rows,
        rows_invalid=invalid_rows,
        unexpected_columns=unexpected,
        errors=tuple(errors),
    )


def validate_csv(path: Path, contract: DataContract, encoding: str = "utf-8") -> ValidationResult:
    return validate_frame(read_raw_csv(path, encoding=encoding), contract)
