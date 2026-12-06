"""Reproducible raw load (task 2.2 of ``add-survey-ingestion``).

Loading copies the source file into the raw stage, keyed by its SHA-256, next
to a copy of the manifest that describes it, and records how many rows were
received. Raw copies are read-only and never rewritten:

    data/public/raw/<source_id>/<sha256[:16]>/
      <original file name>          read-only raw copy
      manifests/<sha256[:16]>.yaml  manifest used for this load
      load-<manifest sha[:16]>.json load record

The load record has no timestamps, so loading the same file with the same
manifest twice yields the same reference and the same record.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import stat
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from cci.contract import load_contract
from cci.evaluation import CandidateEvaluation, IntegrityError
from cci.storage import DataLayout, PublicStage
from cci.validation import read_raw_table

_SHORT = 16


class IngestError(RuntimeError):
    """Raised when a raw copy or load record does not match its source."""


@dataclass(frozen=True)
class LoadResult:
    source_id: str
    raw_sha256: str
    raw_path: Path
    original_name: str
    size_bytes: int
    rows_received: int
    columns: tuple[str, ...]
    manifest_sha256: str
    manifest_path: Path
    record_path: Path

    @property
    def reference(self) -> str:
        return f"{self.source_id}@{self.raw_sha256[:_SHORT]}"

    def to_dict(self) -> dict[str, Any]:
        return {
            "reference": self.reference,
            "source_id": self.source_id,
            "raw_sha256": self.raw_sha256,
            "original_name": self.original_name,
            "size_bytes": self.size_bytes,
            "rows_received": self.rows_received,
            "columns": list(self.columns),
            "manifest_sha256": self.manifest_sha256,
        }


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def write_text_once(path: Path, text: str) -> None:
    """Write UTF-8 text with ``\\n`` line endings once, then keep it read-only.

    Writing again with the same content is a no-op; different content fails,
    so derived outputs are never silently overwritten.
    """
    payload = text.encode("utf-8")
    if path.exists():
        if path.read_bytes() != payload:
            raise IngestError(f"{path} already exists with different content; it is never overwritten.")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(payload)
    os.chmod(path, stat.S_IREAD)


def _store_immutable(source: Path, target: Path, expected_sha256: str) -> None:
    if target.exists():
        if sha256_file(target) != expected_sha256:
            raise IngestError(f"Stored copy {target} no longer matches its hash; it was modified.")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
    os.chmod(target, stat.S_IREAD)


def load_raw(
    data_path: Path,
    manifest_path: Path,
    layout: DataLayout | None = None,
    encoding: str = "utf-8",
    evaluation: CandidateEvaluation | None = None,
) -> LoadResult:
    """Store an immutable raw copy. With an evaluation, the file must be the one it reviewed.

    The integrity check runs before anything is written to ``data/``.
    """
    data_path, manifest_path = Path(data_path), Path(manifest_path)
    contract = load_contract(manifest_path)
    raw_sha = sha256_file(data_path)
    if evaluation is not None:
        if evaluation.source_id != contract.source_id:
            raise IntegrityError(
                f"The evaluation is for '{evaluation.source_id}' but the manifest describes '{contract.source_id}'."
            )
        evaluation.verify_file(raw_sha)
    layout = (layout or DataLayout()).ensure()
    manifest_sha = sha256_file(manifest_path)
    load_dir = layout.public_stage_dir(PublicStage.RAW, contract.source_id) / raw_sha[:_SHORT]
    raw_copy = load_dir / data_path.name
    manifest_copy = load_dir / "manifests" / f"{manifest_sha[:_SHORT]}.yaml"
    record_path = load_dir / f"load-{manifest_sha[:_SHORT]}.json"

    _store_immutable(data_path, raw_copy, raw_sha)
    _store_immutable(manifest_path, manifest_copy, manifest_sha)

    frame = read_raw_table(raw_copy, encoding=encoding)
    result = LoadResult(
        source_id=contract.source_id,
        raw_sha256=raw_sha,
        raw_path=raw_copy,
        original_name=data_path.name,
        size_bytes=raw_copy.stat().st_size,
        rows_received=len(frame),
        columns=tuple(frame.columns),
        manifest_sha256=manifest_sha,
        manifest_path=manifest_copy,
        record_path=record_path,
    )

    write_text_once(record_path, json.dumps(result.to_dict(), ensure_ascii=False, indent=2) + "\n")
    return result
