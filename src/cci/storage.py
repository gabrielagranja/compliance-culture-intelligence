"""Data layout by origin and stage (task 2.1 of ``add-survey-ingestion``).

Public survey data and simulated Pulse records live under separate roots so
that no path of one origin can contain a path of the other.

    <root>/
      public/
        evaluation/
        raw/<source_id>/
        validated/<source_id>/
        aggregated/<source_id>/
      pulse_simulated/

The default root is ``data/`` at the repository level, which is git-ignored.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA_ROOT = REPOSITORY_ROOT / "data"


class Origin(StrEnum):
    PUBLIC = "public"
    PULSE_SIMULATED = "pulse_simulated"


class PublicStage(StrEnum):
    EVALUATION = "evaluation"
    RAW = "raw"
    VALIDATED = "validated"
    AGGREGATED = "aggregated"


class LayoutError(ValueError):
    """Raised when the data layout would mix origins or stages."""


@dataclass(frozen=True)
class DataLayout:
    root: Path = DEFAULT_DATA_ROOT

    def origin_dir(self, origin: Origin) -> Path:
        return Path(self.root) / Origin(origin).value

    def public_stage_dir(self, stage: PublicStage, source_id: str | None = None) -> Path:
        base = self.origin_dir(Origin.PUBLIC) / PublicStage(stage).value
        if source_id is None:
            return base
        if not source_id or "/" in source_id or "\\" in source_id or source_id in {".", ".."}:
            raise LayoutError(f"Invalid source id: {source_id!r}")
        return base / source_id

    @property
    def pulse_dir(self) -> Path:
        return self.origin_dir(Origin.PULSE_SIMULATED)

    def all_dirs(self) -> dict[str, Path]:
        dirs = {f"public/{stage.value}": self.public_stage_dir(stage) for stage in PublicStage}
        dirs[Origin.PULSE_SIMULATED.value] = self.pulse_dir
        return dirs

    def check_no_overlap(self) -> None:
        resolved = {name: path.resolve() for name, path in self.all_dirs().items()}
        names = list(resolved)
        for index, first in enumerate(names):
            for second in names[index + 1 :]:
                a, b = resolved[first], resolved[second]
                if a == b or a.is_relative_to(b) or b.is_relative_to(a):
                    raise LayoutError(f"Data directories overlap: {first} and {second}")

    def ensure(self) -> DataLayout:
        self.check_no_overlap()
        for path in self.all_dirs().values():
            path.mkdir(parents=True, exist_ok=True)
        return self
