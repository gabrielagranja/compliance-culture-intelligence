"""Candidate dataset evaluation (task 1.1 of ``add-survey-ingestion``).

A public survey dataset can only feed indicators after the five criteria in the
spec have been assessed with evidence and all of them are met. Any decision
(approve or reject) requires the five criteria to be assessed first.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from enum import StrEnum
from pathlib import Path
from typing import Any, Mapping

import yaml

CRITERIA: tuple[str, ...] = (
    "relevance",
    "access",
    "license",
    "data_dictionary",
    "quality",
)


class EvaluationError(ValueError):
    """Raised when an evaluation is malformed or a decision is not allowed."""


class IntegrityError(EvaluationError):
    """Raised when a file is not the one the evaluation reviewed (``add-source-integrity-check``)."""


class Status(StrEnum):
    CANDIDATE = "candidate"
    APPROVED = "approved"
    REJECTED = "rejected"


@dataclass(frozen=True)
class CriterionAssessment:
    """Outcome of one criterion. ``met is None`` means not assessed yet."""

    met: bool | None = None
    evidence: str = ""
    limitations: str = ""

    @property
    def assessed(self) -> bool:
        return self.met is not None and bool(self.evidence.strip())


@dataclass(frozen=True)
class CandidateEvaluation:
    source_id: str
    name: str
    access_reference: str
    consulted_on: str
    criteria: Mapping[str, CriterionAssessment] = field(default_factory=dict)
    status: Status = Status.CANDIDATE
    decision_notes: str = ""
    # SHA-256 of the exact file that was reviewed. Required to load an approved source.
    approved_file_sha256: str = ""

    def __post_init__(self) -> None:
        digest = self.approved_file_sha256
        if digest and (len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest)):
            raise EvaluationError(f"'{self.source_id}': approved_file_sha256 must be 64 lowercase hex characters.")
        unknown = sorted(set(self.criteria) - set(CRITERIA))
        if unknown:
            raise EvaluationError(f"Unknown criteria: {', '.join(unknown)}")
        if self.status is Status.APPROVED and not self.can_be_approved():
            raise EvaluationError(
                f"'{self.source_id}' is marked approved but fails: "
                f"{', '.join(self.blocking_criteria())}"
            )
        if self.status is Status.REJECTED and self.unassessed_criteria():
            raise EvaluationError(
                f"'{self.source_id}' is marked rejected before assessing: "
                f"{', '.join(self.unassessed_criteria())}"
            )

    def unassessed_criteria(self) -> list[str]:
        """Criteria that are missing, undecided or lack evidence."""
        return [
            name
            for name in CRITERIA
            if name not in self.criteria or not self.criteria[name].assessed
        ]

    def unmet_criteria(self) -> list[str]:
        return [
            name
            for name in CRITERIA
            if name in self.criteria and self.criteria[name].met is False
        ]

    def blocking_criteria(self) -> list[str]:
        return self.unassessed_criteria() + self.unmet_criteria()

    def can_be_approved(self) -> bool:
        return not self.blocking_criteria()

    @property
    def usable_for_indicators(self) -> bool:
        return self.status is Status.APPROVED and self.can_be_approved()

    def verify_file(self, sha256: str) -> None:
        """Fail unless ``sha256`` is the reviewed file; an approved source must declare it."""
        if not self.approved_file_sha256:
            if self.status is Status.APPROVED:
                raise IntegrityError(
                    f"'{self.source_id}' is approved but its evaluation does not declare approved_file_sha256: "
                    "the integrity evidence is missing."
                )
            return
        if sha256 != self.approved_file_sha256:
            raise IntegrityError(
                f"'{self.source_id}': the file is not the one evaluated. "
                f"Expected SHA-256 {self.approved_file_sha256}, got {sha256}."
            )

    def approve(self, notes: str = "") -> CandidateEvaluation:
        if not self.can_be_approved():
            raise EvaluationError(
                f"Cannot approve '{self.source_id}': "
                f"{', '.join(self.blocking_criteria())}"
            )
        return replace(self, status=Status.APPROVED, decision_notes=notes)

    def reject(self, notes: str) -> CandidateEvaluation:
        if not notes.strip():
            raise EvaluationError("A rejection must record its reason.")
        if self.unassessed_criteria():
            raise EvaluationError(
                f"Cannot reject '{self.source_id}' before assessing: "
                f"{', '.join(self.unassessed_criteria())}"
            )
        return replace(self, status=Status.REJECTED, decision_notes=notes)

    def to_dict(self) -> dict[str, Any]:
        return {
            "source_id": self.source_id,
            "name": self.name,
            "access_reference": self.access_reference,
            "consulted_on": self.consulted_on,
            "status": self.status.value,
            "decision_notes": self.decision_notes,
            "approved_file_sha256": self.approved_file_sha256,
            "criteria": {
                name: {
                    "met": assessment.met,
                    "evidence": assessment.evidence,
                    "limitations": assessment.limitations,
                }
                for name, assessment in self.criteria.items()
            },
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> CandidateEvaluation:
        required = ("source_id", "name", "access_reference", "consulted_on")
        missing = [key for key in required if not str(data.get(key) or "").strip()]
        if missing:
            raise EvaluationError(f"Missing evaluation fields: {', '.join(missing)}")
        try:
            status = Status(data.get("status", Status.CANDIDATE.value))
        except ValueError as exc:
            raise EvaluationError(f"Unknown status: {data.get('status')!r}") from exc
        raw_criteria = data.get("criteria") or {}
        criteria = {
            name: CriterionAssessment(
                met=values.get("met"),
                evidence=str(values.get("evidence") or ""),
                limitations=str(values.get("limitations") or ""),
            )
            for name, values in raw_criteria.items()
        }
        return cls(
            source_id=str(data["source_id"]),
            name=str(data["name"]),
            access_reference=str(data["access_reference"]),
            consulted_on=str(data["consulted_on"]),
            criteria=criteria,
            status=status,
            decision_notes=str(data.get("decision_notes") or ""),
            approved_file_sha256=str(data.get("approved_file_sha256") or "").strip().lower(),
        )


def load_evaluation(path: Path) -> CandidateEvaluation:
    with Path(path).open(encoding="utf-8") as handle:
        return CandidateEvaluation.from_dict(yaml.safe_load(handle) or {})


def save_evaluation(evaluation: CandidateEvaluation, path: Path) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with Path(path).open("w", encoding="utf-8") as handle:
        yaml.safe_dump(evaluation.to_dict(), handle, allow_unicode=True, sort_keys=False)
