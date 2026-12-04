"""Export aggregated public indicators and the model summary for the frontend panel.

Collects outputs that other commands already produce and writes them to
``shared/panel/`` (versioned, read by the React frontend):

- ``public-indicators.json``: for each public source, its fact sheet (name,
  access reference, licence, evaluation status) and its state for the panel:

  ``available``
      indicators from the ``cci indicator`` reports, the participation of the
      source (rate, or the valid responses and the message that the rate cannot
      be calculated) and its limitations;
  ``not_approved``
      the current evaluation does not approve the source: no indicator is shown;
  ``validation_failed``
      the current file does not pass the data contract: the validation summary
      (rows and missing columns) is shown instead of indicators.

  A source with none of these outputs for its current manifest stops the
  export: run ``cci indicator`` first.
- ``model.json``: the aggregated panel output of the harassment factor model
  (``cci train``), with metrics, associated factors, fairness and limitations.

Only aggregated values are exported: no microdata, no identifiers and no
individual predictions. Reports are used only if they were produced with the
current manifest of their source and the current transformation version, so
the panel never shows stale figures. Both files are built before anything is
written: a failed export leaves the previous one untouched.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import yaml

from cci.evaluation import Status, load_evaluation
from cci.ingest import sha256_file
from cci.storage import DEFAULT_DATA_ROOT, REPOSITORY_ROOT
from cci.transform import TRANSFORM_VERSION

SOURCES_DIR = REPOSITORY_ROOT / "sources"
PANEL_DIR = REPOSITORY_ROOT / "shared" / "panel"
PANEL_SOURCES = ("malaysia_sme_ethics", "osh_pulse_2025")
MODEL_SOURCE = "osh_pulse_2025"

INDICATOR_FIELDS = (
    "indicator_id", "source_id", "dimension", "question", "population", "weight_column", "status",
    "value_percent", "improvement_percent", "favorable_responses", "valid_responses", "non_substantive_responses",
)
PARTICIPATION_FIELDS = ("status", "message", "valid", "denominator", "rate_percent", "valid_rate_percent")
VALIDATION_FIELDS = ("rows_received", "rows_valid", "rows_invalid", "rows_excluded_by_rule", "missing_columns")
# Internal notes about where files are kept and the licence (shown apart) are not panel content.
INTERNAL_NOTES = ("Evaluación de la fuente (access)", "Evaluación de la fuente (license)")


class PanelError(RuntimeError):
    """Raised when the outputs needed for the panel are missing or stale."""


def _current_suffix(source_id: str, sources_dir: Path) -> str:
    """Version suffix shared by every output built from the current manifest and transformation."""
    return f"-{sha256_file(sources_dir / source_id / 'manifest.yaml')[:16]}-t{TRANSFORM_VERSION}"


def _current_reports(source_id: str, data_root: Path, sources_dir: Path) -> list[dict[str, Any]]:
    suffix = _current_suffix(source_id, sources_dir)
    directory = data_root / "public" / "aggregated" / source_id
    paths = sorted(directory.glob(f"*{suffix}/indicator-*.json")) if directory.exists() else []
    reports = [json.loads(path.read_text(encoding="utf-8")) for path in paths]
    versions = {r["data_version"]["version"] for r in reports}
    if len(versions) > 1:
        raise PanelError(f"'{source_id}' tiene informes de varias versiones de datos: {', '.join(sorted(versions))}.")
    unique = {r["indicator"]["indicator_id"]: r for r in reports}  # identical reruns share the id
    return list(unique.values())


def _failed_validation(source_id: str, data_root: Path, sources_dir: Path) -> tuple[str, dict[str, Any]] | None:
    suffix = _current_suffix(source_id, sources_dir)
    directory = data_root / "public" / "validated" / source_id
    for path in sorted(directory.glob(f"*{suffix}/validation.json")) if directory.exists() else []:
        result = json.loads(path.read_text(encoding="utf-8"))
        if result["status"] == "failed":
            return f"{source_id}@{path.parent.name}", {key: result[key] for key in VALIDATION_FIELDS}
    return None


def _analysis(source_id: str, reference: str, data_root: Path) -> dict[str, Any] | None:
    """Aggregated findings of ``cci eda`` for the same data version, if it was run (Malaysia only)."""
    version = reference.split("@", 1)[1]
    path = data_root / "eda" / source_id / version / "summary.json"
    if source_id != "malaysia_sme_ethics" or not path.exists():
        return None
    summary = json.loads(path.read_text(encoding="utf-8"))
    prefix = "Dimensión · "
    return {
        "sample": summary["sample"]["position"],
        "reliability": [{"set": name.removeprefix(prefix), "cronbach_alpha": alpha}
                        for name, alpha in summary["cronbach_alpha"].items() if name.startswith(prefix)],
        "position_gap": [{"dimension": name, "owner_managers_percent": managers, "accountants_percent": accountants,
                          "difference_points": difference}
                         for name, (managers, accountants, difference) in summary["position_comparison"].items()],
        "straight_lining": summary["data_quality"]["straight_lining"],
        "acquiescence": [{"item": item, "mean": mean, "rest_of_block_mean": rest, "spearman_min": low, "spearman_max": high}
                         for item, (mean, rest, low, high) in summary["data_quality"]["reverse_items"].items()],
    }


def _source(source_id: str, data_root: Path, sources_dir: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    evaluation = load_evaluation(sources_dir / source_id / "evaluation.yaml")
    license_assessment = evaluation.criteria.get("license")
    sheet: dict[str, Any] = {
        "source_id": source_id,
        "name": evaluation.name,
        "access_reference": evaluation.access_reference,
        "consulted_on": evaluation.consulted_on,
        "license": license_assessment.evidence if license_assessment else "",
        "evaluation_status": evaluation.status.value,
    }
    if evaluation.status is not Status.APPROVED:
        return {**sheet, "status": "not_approved"}, []

    reports = _current_reports(source_id, data_root, sources_dir)
    if reports:
        first = reports[0]
        limitations = [note for note in first["limitations"]
                       if all(note in r["limitations"] for r in reports) and not note.startswith(INTERNAL_NOTES)]
        participation = first["source"]["participation"]
        manifest = yaml.safe_load((sources_dir / source_id / "manifest.yaml").read_text(encoding="utf-8"))
        position = {item["id"]: index for index, item in enumerate(manifest.get("indicators") or [])}
        reports.sort(key=lambda r: position.get(r["indicator"]["indicator_id"], len(position)))
        reference = first["data_version"]["reference"]
        sheet = {
            **sheet,
            "status": "available",
            "data_reference": reference,
            "participation": {key: participation.get(key) for key in PARTICIPATION_FIELDS},
            "limitations": limitations,
        }
        analysis = _analysis(source_id, reference, data_root)
        if analysis:
            sheet["analysis"] = analysis
        return sheet, [{key: r["indicator"].get(key) for key in INDICATOR_FIELDS} for r in reports]

    failed = _failed_validation(source_id, data_root, sources_dir)
    if failed:
        reference, validation = failed
        return {**sheet, "status": "validation_failed", "data_reference": reference, "validation": validation}, []

    raise PanelError(
        f"No hay informes ni validación de '{source_id}' con su manifiesto actual. "
        f"Ejecuta antes `uv run cci indicator` para esa fuente."
    )


def build_public_indicators(data_root: Path = DEFAULT_DATA_ROOT, sources_dir: Path = SOURCES_DIR,
                            sources: tuple[str, ...] = PANEL_SOURCES) -> dict[str, Any]:
    sheets, indicators = [], []
    for source_id in sources:
        sheet, items = _source(source_id, Path(data_root), Path(sources_dir))
        sheets.append(sheet)
        indicators += items
    return {
        "vocabulary": {"strength": "fortaleza", "improvement": "oportunidad de mejora"},
        "note": "Datos agregados de encuestas públicas. Describen a sus poblaciones, no a una organización concreta.",
        "sources": sheets,
        "indicators": indicators,
    }


def build_model_summary(data_root: Path = DEFAULT_DATA_ROOT, sources_dir: Path = SOURCES_DIR) -> dict[str, Any]:
    reports = _current_reports(MODEL_SOURCE, Path(data_root), Path(sources_dir))
    if not reports:
        raise PanelError("El modelo necesita los indicadores actuales de OSH Pulse. Ejecuta antes `uv run cci indicator`.")
    current_reference = reports[0]["data_version"]["reference"]
    models_dir = Path(data_root) / "models"
    runs = sorted(models_dir.glob("*/panel.json"), key=lambda path: path.stat().st_mtime) if models_dir.exists() else []
    matching = [path for path in runs if json.loads(path.read_text(encoding="utf-8"))["data_reference"] == current_reference]
    if not matching:
        raise PanelError("No hay una ejecución del modelo con la versión actual de OSH Pulse. Ejecuta antes `uv run cci train`.")
    return json.loads(matching[-1].read_text(encoding="utf-8"))


def export_panel(out_dir: Path = PANEL_DIR, data_root: Path = DEFAULT_DATA_ROOT,
                 sources_dir: Path = SOURCES_DIR) -> tuple[Path, Path]:
    """Build both files first, then write them: a failure leaves the previous export untouched."""
    indicators = build_public_indicators(data_root, sources_dir)
    model = build_model_summary(data_root, sources_dir)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = (out_dir / "public-indicators.json", out_dir / "model.json")
    for path, payload in zip(paths, (indicators, model)):
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return paths
