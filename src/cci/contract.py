"""Minimal input contract for a public survey dataset.

The contract is source-specific and will live inside the source manifest
(task 1.3). This module only defines its structure and how to load it.

Example (YAML)::

    source_id: example_survey
    id_column: ID
    columns:
      - name: ID
        type: string
        unique: true
      - name: Q1
        type: integer
        allowed: [1, 2, 3, 4, 5]
      - name: Age
        type: integer
        minimum: 16
        maximum: 99
      - name: Comment
        type: string
        required: false
        nullable: true
    invalid_value_rules:
      - id: drop-out-of-scale-q1
        column: Q1
        codes: [not_allowed]
        action: exclude_row
        justification: Values outside the 1-5 scale are data entry errors.

Invalid value rules are the only way to let a dataset with invalid values
pass validation. Each rule names the column and the error codes it covers,
and must carry a justification. The only action is ``exclude_row``: values
are never imputed or corrected.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Any, Mapping

import yaml


class ContractError(ValueError):
    """Raised when a contract definition is malformed."""


class ErrorCode(StrEnum):
    """Machine-readable reasons for an invalid value."""

    EMPTY = "empty"
    NOT_INTEGER = "not_integer"
    NOT_NUMBER = "not_number"
    NOT_FINITE = "not_finite"
    NOT_ALLOWED = "not_allowed"
    BELOW_MINIMUM = "below_minimum"
    ABOVE_MAXIMUM = "above_maximum"
    DUPLICATE = "duplicate"


class RuleAction(StrEnum):
    EXCLUDE_ROW = "exclude_row"


@dataclass(frozen=True)
class InvalidValueRule:
    id: str
    column: str
    codes: tuple[ErrorCode, ...]
    justification: str
    action: RuleAction = RuleAction.EXCLUDE_ROW

    def __post_init__(self) -> None:
        if not self.id:
            raise ContractError("Every invalid value rule needs an id.")
        if not self.codes:
            raise ContractError(f"Rule '{self.id}': list the error codes it covers.")
        if not self.justification.strip():
            raise ContractError(f"Rule '{self.id}': a documented justification is required.")

    def covers(self, column: str, code: ErrorCode) -> bool:
        return column == self.column and code in self.codes

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> InvalidValueRule:
        rule_id = str(data.get("id") or "")
        try:
            codes = tuple(ErrorCode(code) for code in data.get("codes") or ())
            action = RuleAction(data.get("action", RuleAction.EXCLUDE_ROW.value))
        except ValueError as exc:
            raise ContractError(f"Rule '{rule_id}': {exc}") from exc
        return cls(
            id=rule_id,
            column=str(data.get("column") or ""),
            codes=codes,
            justification=str(data.get("justification") or ""),
            action=action,
        )


class ColumnType(StrEnum):
    INTEGER = "integer"
    NUMBER = "number"
    STRING = "string"


@dataclass(frozen=True)
class ColumnRule:
    name: str
    type: ColumnType
    required: bool = True
    nullable: bool = False
    unique: bool = False
    allowed: tuple[Any, ...] | None = None
    minimum: float | None = None
    maximum: float | None = None

    def __post_init__(self) -> None:
        if not self.name:
            raise ContractError("Every column rule needs a name.")
        if self.type is ColumnType.STRING and (self.minimum is not None or self.maximum is not None):
            raise ContractError(f"Column '{self.name}': ranges only apply to numeric columns.")
        if self.minimum is not None and self.maximum is not None and self.minimum > self.maximum:
            raise ContractError(f"Column '{self.name}': minimum is greater than maximum.")

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> ColumnRule:
        try:
            column_type = ColumnType(data.get("type", ColumnType.STRING.value))
        except ValueError as exc:
            raise ContractError(f"Column '{data.get('name')}': unknown type {data.get('type')!r}") from exc
        allowed = data.get("allowed")
        return cls(
            name=str(data.get("name") or ""),
            type=column_type,
            required=bool(data.get("required", True)),
            nullable=bool(data.get("nullable", False)),
            unique=bool(data.get("unique", False)),
            allowed=tuple(allowed) if allowed is not None else None,
            minimum=data.get("minimum"),
            maximum=data.get("maximum"),
        )


@dataclass(frozen=True)
class DataContract:
    source_id: str
    columns: tuple[ColumnRule, ...]
    id_column: str | None = None
    invalid_value_rules: tuple[InvalidValueRule, ...] = ()

    def __post_init__(self) -> None:
        names = [rule.name for rule in self.columns]
        duplicates = sorted({name for name in names if names.count(name) > 1})
        if duplicates:
            raise ContractError(f"Duplicated column rules: {', '.join(duplicates)}")
        if not self.columns:
            raise ContractError("A contract needs at least one column rule.")
        if self.id_column is not None and self.id_column not in names:
            raise ContractError(f"id_column '{self.id_column}' has no column rule.")
        rule_ids = [rule.id for rule in self.invalid_value_rules]
        repeated = sorted({rule_id for rule_id in rule_ids if rule_ids.count(rule_id) > 1})
        if repeated:
            raise ContractError(f"Duplicated invalid value rule ids: {', '.join(repeated)}")
        for rule in self.invalid_value_rules:
            if rule.column not in names:
                raise ContractError(f"Rule '{rule.id}' targets unknown column '{rule.column}'.")

    @property
    def required_columns(self) -> tuple[str, ...]:
        return tuple(rule.name for rule in self.columns if rule.required)

    def rule_for(self, column: str, code: ErrorCode) -> InvalidValueRule | None:
        return next(
            (rule for rule in self.invalid_value_rules if rule.covers(column, code)),
            None,
        )

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> DataContract:
        if not data.get("source_id"):
            raise ContractError("A contract needs a source_id.")
        return cls(
            source_id=str(data["source_id"]),
            columns=tuple(ColumnRule.from_dict(column) for column in data.get("columns") or ()),
            id_column=data.get("id_column"),
            invalid_value_rules=tuple(
                InvalidValueRule.from_dict(rule) for rule in data.get("invalid_value_rules") or ()
            ),
        )


def load_contract(path: Path) -> DataContract:
    """Load a contract from YAML, either top-level or under a ``contract`` key."""
    with Path(path).open(encoding="utf-8") as handle:
        data = yaml.safe_load(handle) or {}
    if "contract" in data:
        data = {"source_id": data.get("source_id"), **data["contract"]}
    return DataContract.from_dict(data)
