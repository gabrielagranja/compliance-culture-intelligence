"""Export aggregated public indicators and the model summary for the frontend panel.

Collects outputs that other commands already produce and writes them to
``shared/panel/`` (versioned, read by the React frontend):

- ``public-indicators.json``: for each approved public source, its fact sheet
  (name, access reference, licence, participation, limitations) and its
  indicators from ``cci indicator`` reports, grouped by dimension.
- ``model.json``: the aggregated panel output of the harassment factor model
  (``cci train``), with metrics, associated factors, fairness and limitations.

Only aggregated values are exported: no microdata, no identifiers and no
individual predictions. A report is used only if it was produced with the
current manifest of its source and the current transformation version, so
the panel never shows stale figures.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import yaml

from cci.ingest import sha256_file
from cci.storage import REPOSITORY_ROOT
from cci.transform import TRANSFORM_VERSION

SOURCES_DIR = REPOSITORY_ROOT / "sources"
AGGREGATED_DIR = REPOSITORY_ROOT / "data" / "public" / "aggregated"
MODELS_DIR = REPOSITORY_ROOT / "data" / "models"
PANEL_DIR = REPOSITORY_ROOT / "shared" / "panel"
PANEL_SOURCES = ("malaysia_sme_ethics", "osh_pulse_2025")
MODEL_SOURCE = "osh_pulse_2025"

INDICATOR_FIELDS = (
    "indicator_id", "source_id", "dimension", "question", "population", "weight_column", "status",
    "value_percent", "improvement_percent", "favorable_responses", "valid_responses", "non_substantive_responses",
)
# Internal notes about where files are kept and the licence (shown apart) are not panel content.
INTERNAL_NOTES = ("Evaluación de la fuente (access)", "Evaluación de la fuente (license)")


class PanelError(RuntimeError):
    """Raised when the outputs needed for the panel are missing or stale."""


def _current_reports(source_id: str, aggregated_dir: Path, sources_dir: Path) -> list[dict[str, Any]]:
    manifest_sha = sha256_file(sources_dir / source_id / "manifest.yaml")
    candidates = sorted((aggregated_dir / source_id).glob("*/indicator-*.json")) if (aggregated_dir / source_id).exists() else []
    reports = [json.loads(path.read_text(encoding="utf-8")) for path in candidates]
    current = [r for r in reports if r["data_version"]["manifest_sha256"] == manifest_sha
               and r["data_version"]["version"].endswith(f"-t{TRANSFORM_VERSION}")]
    if not current:
        raise PanelError(
            f"No hay informes de '{source_id}' generados con su manifiesto actual. "
            f"Ejecuta antes `uv run cci indicator` para esa fuente."
        )
    versions = {r["data_version"]["version"] for r in current}
    if len(versions) > 1:
        raise PanelError(f"'{source_id}' tiene informes de varias versiones de datos: {', '.join(sorted(versions))}.")
    unique = {r["indicator"]["indicator_id"]: r for r in current}  # identical reruns share the id
    return list(unique.values())


def _source_sheet(source_id: str, reports: list[dict[str, Any]]) -> dict[str, Any]:
    first = reports[0]
    source = first["source"]
    shared_limitations = [note for note in first["limitations"]
                          if all(note in r["limitations"] for r in reports) and not note.startswith(INTERNAL_NOTES)]
    return {
        "source_id": source_id,
        "name": source["name"],
        "access_reference": source["access_reference"],
        "consulted_on": source["consulted_on"],
        "license": source["license"],
        "evaluation_status": source["evaluation_status"],
        "participation": source["participation"]["message"],
        "data_reference": first["data_version"]["reference"],
        "limitations": shared_limitations,
    }


def build_public_indicators(aggregated_dir: Path = AGGREGATED_DIR, sources_dir: Path = SOURCES_DIR,
                            sources: tuple[str, ...] = PANEL_SOURCES) -> dict[str, Any]:
    sheets, indicators = [], []
    for source_id in sources:
        reports = _current_reports(source_id, aggregated_dir, sources_dir)
        if reports[0]["source"]["evaluation_status"] != "approved":
            raise PanelError(f"La fuente '{source_id}' no está aprobada.")
        sheets.append(_source_sheet(source_id, reports))
        manifest = yaml.safe_load((sources_dir / source_id / "manifest.yaml").read_text(encoding="utf-8"))
        position = {item["id"]: index for index, item in enumerate(manifest.get("indicators") or [])}
        reports.sort(key=lambda r: position.get(r["indicator"]["indicator_id"], len(position)))
        indicators += [{key: r["indicator"].get(key) for key in INDICATOR_FIELDS} for r in reports]
    return {
        "vocabulary": {"strength": "fortaleza", "improvement": "oportunidad de mejora"},
        "note": "Datos agregados de encuestas públicas. Describen a sus poblaciones, no a una organización concreta.",
        "sources": sheets,
        "indicators": indicators,
    }


def build_model_summary(models_dir: Path = MODELS_DIR, aggregated_dir: Path = AGGREGATED_DIR,
                        sources_dir: Path = SOURCES_DIR) -> dict[str, Any]:
    reports = _current_reports(MODEL_SOURCE, aggregated_dir, sources_dir)
    current_reference = reports[0]["data_version"]["reference"]
    runs = sorted(models_dir.glob("*/panel.json"), key=lambda path: path.stat().st_mtime) if models_dir.exists() else []
    matching = [path for path in runs if json.loads(path.read_text(encoding="utf-8"))["data_reference"] == current_reference]
    if not matching:
        raise PanelError("No hay una ejecución del modelo con la versión actual de OSH Pulse. Ejecuta antes `uv run cci train`.")
    return json.loads(matching[-1].read_text(encoding="utf-8"))


def export_panel(out_dir: Path = PANEL_DIR, aggregated_dir: Path = AGGREGATED_DIR, sources_dir: Path = SOURCES_DIR,
                 models_dir: Path = MODELS_DIR) -> tuple[Path, Path]:
    """Build both files first, then write them: a failure leaves the previous export untouched."""
    indicators = build_public_indicators(aggregated_dir, sources_dir)
    model = build_model_summary(models_dir, aggregated_dir, sources_dir)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = (out_dir / "public-indicators.json", out_dir / "model.json")
    for path, payload in zip(paths, (indicators, model)):
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return paths
