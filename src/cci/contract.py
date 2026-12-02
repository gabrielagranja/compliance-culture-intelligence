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
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Any, Mapping

import yaml


class ContractError(ValueError):
    """Raised when a contract definition is malformed."""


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

    def __post_init__(self) -> None:
        names = [rule.name for rule in self.columns]
        duplicates = sorted({name for name in names if names.count(name) > 1})
        if duplicates:
            raise ContractError(f"Duplicated column rules: {', '.join(duplicates)}")
        if not self.columns:
            raise ContractError("A contract needs at least one column rule.")
        if self.id_column is not None and self.id_column not in names:
            raise ContractError(f"id_column '{self.id_column}' has no column rule.")

    @property
    def required_columns(self) -> tuple[str, ...]:
        return tuple(rule.name for rule in self.columns if rule.required)

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> DataContract:
        if not data.get("source_id"):
            raise ContractError("A contract needs a source_id.")
        return cls(
            source_id=str(data["source_id"]),
            columns=tuple(ColumnRule.from_dict(column) for column in data.get("columns") or ()),
            id_column=data.get("id_column"),
        )


def load_contract(path: Path) -> DataContract:
    """Load a contract from YAML, either top-level or under a ``contract`` key."""
    with Path(path).open(encoding="utf-8") as handle:
        data = yaml.safe_load(handle) or {}
    if "contract" in data:
        data = {"source_id": data.get("source_id"), **data["contract"]}
    return DataContract.from_dict(data)
