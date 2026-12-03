"""Input contract validation (tasks 2.3 and 2.4 of ``add-survey-ingestion``).

The raw file is read as text so that validation sees exactly what the source
provides, without pandas type inference.

- A missing required column always blocks.
- An invalid value blocks unless a documented rule in the contract covers its
  column and error code. Covered rows are excluded, never corrected, and do
  not count as valid responses.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

import pandas as pd

from cci.contract import ColumnRule, ColumnType, DataContract, ErrorCode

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
    code: ErrorCode
    reason: str
    rule_id: str | None = None  # documented rule that excludes the row, if any

    def to_dict(self) -> dict[str, Any]:
        return {
            "row": self.row,
            "record_id": self.record_id,
            "column": self.column,
            "value": self.value,
            "code": self.code.value,
            "reason": self.reason,
            "rule_id": self.rule_id,
        }


@dataclass(frozen=True)
class ValidationResult:
    source_id: str
    status: ValidationStatus
    rows_received: int
    rows_valid: int
    rows_invalid: int
    rows_excluded_by_rule: int = 0
    missing_columns: tuple[str, ...] = ()
    unexpected_columns: tuple[str, ...] = ()
    errors: tuple[CellError, ...] = field(default_factory=tuple)

    @property
    def blocking(self) -> bool:
        return self.status is ValidationStatus.FAILED

    @property
    def unresolved_errors(self) -> tuple[CellError, ...]:
        return tuple(error for error in self.errors if error.rule_id is None)

    @property
    def invalid_rows(self) -> frozenset[int]:
        return frozenset(error.row for error in self.errors)

    def raise_if_blocking(self) -> None:
        if self.blocking:
            raise ValidationFailed(self)

    def summary(self) -> str:
        parts = [
            f"{self.source_id}: {self.status.value}",
            f"received={self.rows_received}",
            f"valid={self.rows_valid}",
            f"invalid={self.rows_invalid}",
            f"excluded_by_rule={self.rows_excluded_by_rule}",
        ]
        if self.missing_columns:
            parts.append(f"missing columns: {', '.join(self.missing_columns)}")
        if self.unresolved_errors:
            parts.append(f"{len(self.unresolved_errors)} invalid values without a rule")
        return "; ".join(parts)

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_id": self.source_id,
            "status": self.status.value,
            "rows_received": self.rows_received,
            "rows_valid": self.rows_valid,
            "rows_invalid": self.rows_invalid,
            "rows_excluded_by_rule": self.rows_excluded_by_rule,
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


def _sav_cell_to_text(value: Any) -> str:
    """Render an SPSS value as text without losing information.

    Missing values become ``""``, whole numbers drop the ``.0`` (``98.0`` -> ``"98"``)
    and other floats keep their shortest exact representation.
    """
    if value is None:
        return ""
    if isinstance(value, float):
        if math.isnan(value):
            return ""
        return str(int(value)) if value.is_integer() else repr(value)
    return str(value)


def read_raw_sav(path: Path) -> pd.DataFrame:
    """Read an SPSS ``.sav`` file as text, using the stored codes (not value labels)."""
    import pyreadstat

    frame, _ = pyreadstat.read_sav(str(path), apply_value_formats=False)
    return pd.DataFrame({column: frame[column].map(_sav_cell_to_text) for column in frame.columns})


def read_raw_table(path: Path, encoding: str = "utf-8") -> pd.DataFrame:
    """Read a raw source file as text: CSV or SPSS ``.sav`` by extension."""
    if Path(path).suffix.lower() == ".sav":
        return read_raw_sav(path)
    return read_raw_csv(path, encoding=encoding)


def _parse(value: str, column_type: ColumnType) -> tuple[Any, tuple[ErrorCode, str] | None]:
    if column_type is ColumnType.STRING:
        return value, None
    if column_type is ColumnType.INTEGER:
        if not _INTEGER_PATTERN.match(value):
            return None, (ErrorCode.NOT_INTEGER, "not an integer")
        return int(value), None
    try:
        number = float(value)
    except ValueError:
        return None, (ErrorCode.NOT_NUMBER, "not a number")
    if not math.isfinite(number):
        return None, (ErrorCode.NOT_FINITE, "not a finite number")
    return number, None


def _check_value(value: str, rule: ColumnRule) -> tuple[ErrorCode, str] | None:
    if value.strip() == "":
        return None if rule.nullable else (ErrorCode.EMPTY, "empty value")
    parsed, error = _parse(value.strip(), rule.type)
    if error:
        return error
    if rule.allowed is not None and parsed not in rule.allowed:
        return ErrorCode.NOT_ALLOWED, f"not in allowed values {list(rule.allowed)}"
    if rule.minimum is not None and parsed < rule.minimum:
        return ErrorCode.BELOW_MINIMUM, f"below minimum {rule.minimum}"
    if rule.maximum is not None and parsed > rule.maximum:
        return ErrorCode.ABOVE_MAXIMUM, f"above maximum {rule.maximum}"
    return None


def _cell_errors(frame: pd.DataFrame, contract: DataContract, ids: list[str | None]) -> list[CellError]:
    errors: list[CellError] = []

    def add(position: int, column: str, value: str, code: ErrorCode, reason: str) -> None:
        rule = contract.rule_for(column, code)
        errors.append(
            CellError(position + 1, ids[position], column, value, code, reason, rule.id if rule else None)
        )

    for rule in contract.columns:
        if rule.name not in frame.columns:
            continue
        values = ["" if value is None else str(value) for value in frame[rule.name]]
        for position, value in enumerate(values):
            problem = _check_value(value, rule)
            if problem:
                add(position, rule.name, value, *problem)
        if rule.unique:
            seen: dict[str, int] = {}
            for position, value in enumerate(values):
                if value in seen:
                    add(position, rule.name, value, ErrorCode.DUPLICATE, f"duplicate of row {seen[value]}")
                else:
                    seen[value] = position + 1

    errors.sort(key=lambda error: (error.row, error.column))
    return errors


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

    if contract.id_column and contract.id_column in present:
        ids: list[str | None] = [str(value) for value in frame[contract.id_column]]
    else:
        ids = [None] * rows_received

    errors = _cell_errors(frame, contract, ids)
    invalid_rows = {error.row for error in errors}
    unresolved_rows = {error.row for error in errors if error.rule_id is None}
    return ValidationResult(
        source_id=contract.source_id,
        status=ValidationStatus.FAILED if unresolved_rows else ValidationStatus.PASSED,
        rows_received=rows_received,
        rows_valid=rows_received - len(invalid_rows),
        rows_invalid=len(invalid_rows),
        rows_excluded_by_rule=len(invalid_rows - unresolved_rows),
        unexpected_columns=unexpected,
        errors=tuple(errors),
    )


def validate_csv(path: Path, contract: DataContract, encoding: str = "utf-8") -> ValidationResult:
    """Validate a raw file (CSV or ``.sav``) against a contract."""
    return validate_frame(read_raw_table(path, encoding=encoding), contract)


def select_valid_rows(frame: pd.DataFrame, result: ValidationResult) -> pd.DataFrame:
    """Return only the rows that passed the contract.

    Raises ``ValidationFailed`` when the result is blocking, so no caller can
    compute an indicator from data with unresolved errors.
    """
    result.raise_if_blocking()
    if len(frame) != result.rows_received:
        raise ValueError("The frame does not match the validation result it is paired with.")
    keep = [position + 1 not in result.invalid_rows for position in range(len(frame))]
    return frame.loc[keep].reset_index(drop=True)
