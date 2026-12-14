"""Catalog of suggested actions per dimension, for the consultancy Copilot (follow-up of #95, 14-12-2026).

The catalog is a versioned data file (``shared/findings/acciones-v0.json`` today: synthetic test content, pending
validation). Only entries in state ``prueba`` or ``validada`` are ever offered: a ``candidata`` (a published
recommendation waiting for validation) is never used. The code does not depend on the content, so the validated
catalog replaces the file without changes here.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping

from cci.storage import REPOSITORY_ROOT

CATALOG_PATH = REPOSITORY_ROOT / "shared" / "findings" / "acciones-v0.json"
USABLE = ("prueba", "validada")


@dataclass(frozen=True)
class ActionCatalog:
    version: str
    status: str
    notice: str
    actions: tuple[Mapping[str, Any], ...]

    @classmethod
    def load(cls, path: Path = CATALOG_PATH) -> ActionCatalog:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(str(data["version"]), str(data["status"]), str(data["notice"]), tuple(data.get("actions", [])))

    def for_dimension(self, dimension: str) -> list[Mapping[str, Any]]:
        """What may be offered for a dimension: usable entries only, in the catalog's order."""
        return [a for a in self.actions if a["dimension"] == dimension and a.get("status") in USABLE]

    @property
    def is_test_content(self) -> bool:
        return self.status == "prueba"
