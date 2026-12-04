"""Panel export: current reports only, aggregated content only, committed export in sync."""

import json
from pathlib import Path

import pytest

from cci.cli import main
from cci.ingest import sha256_file
from cci.panel import INDICATOR_FIELDS, PanelError, build_public_indicators, export_panel
from cci.transform import TRANSFORM_VERSION

ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / "shared" / "panel"
SOURCES = ("malaysia_sme_ethics", "osh_pulse_2025")


def _manifest(sources_dir, source_id, ids, extra=""):
    directory = sources_dir / source_id
    directory.mkdir(parents=True, exist_ok=True)
    items = "".join(f"  - {{id: {i}, column: X, favorable_values: [1], dimension: d}}\n" for i in ids)
    (directory / "manifest.yaml").write_text(f"source_id: {source_id}\n{extra}indicators:\n{items}", encoding="utf-8")
    return sha256_file(directory / "manifest.yaml")


def _report(aggregated_dir, source_id, indicator_id, manifest_sha, version=None, status="approved"):
    version = version or f"raw0000000000000-{manifest_sha[:16]}-t{TRANSFORM_VERSION}"
    report = {
        "data_version": {"reference": f"{source_id}@{version}", "version": version, "manifest_sha256": manifest_sha,
                         "raw_sha256": "r", "validated_path": "data/public/validated/x.csv"},
        "source": {"name": f"Fuente {source_id}", "access_reference": "DOI 10.0/x", "consulted_on": "2026-12-01",
                   "license": "CC BY 4.0", "evaluation_status": status,
                   "participation": {"message": "546 cuestionarios enviados; 218 respondidos (39.9 %)."}},
        "indicator": {"indicator_id": indicator_id, "source_id": source_id, "dimension": {"id": "d", "label": "D"},
                      "population": "", "weight_column": None, "question": "Q", "status": "available",
                      "value_percent": 60.0, "improvement_percent": 40.0, "favorable_responses": 6,
                      "valid_responses": 10, "non_substantive_responses": 0, "records_used": 10},
        "limitations": ["Percepción declarada.", "Evaluación de la fuente (access): Los archivos se conservan en raw/."],
    }
    directory = aggregated_dir / source_id / version
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"indicator-{indicator_id}-{len(list(directory.iterdir()))}.json").write_text(json.dumps(report), encoding="utf-8")
    return report


@pytest.fixture
def workspace(tmp_path):
    sources_dir, aggregated_dir, models_dir = tmp_path / "sources", tmp_path / "aggregated", tmp_path / "models"
    for source_id in SOURCES:
        sha = _manifest(sources_dir, source_id, ["b_second", "a_first"])
        for indicator_id in ("a_first", "b_second", "a_first"):  # a repeated run of the same indicator
            report = _report(aggregated_dir, source_id, indicator_id, sha)
    run = models_dir / "harassment-v1-abc"
    run.mkdir(parents=True)
    (run / "panel.json").write_text(json.dumps({"data_reference": report["data_version"]["reference"],
                                                "metrics": {"pr_auc": 0.25}}), encoding="utf-8")
    return {"aggregated_dir": aggregated_dir, "sources_dir": sources_dir, "models_dir": models_dir}


def test_export_keeps_manifest_order_and_only_aggregated_fields(tmp_path, workspace):
    indicators_path, model_path = export_panel(tmp_path / "out", **workspace)
    data = json.loads(indicators_path.read_text(encoding="utf-8"))
    assert [s["source_id"] for s in data["sources"]] == list(SOURCES)
    assert [i["indicator_id"] for i in data["indicators"]] == ["b_second", "a_first"] * 2
    assert all(set(i) == set(INDICATOR_FIELDS) for i in data["indicators"])
    sheet = data["sources"][0]
    assert sheet["limitations"] == ["Percepción declarada."], "internal storage notes are not shown"
    assert sheet["participation"].startswith("546 cuestionarios enviados")
    assert "validated" not in indicators_path.read_text(encoding="utf-8")
    assert json.loads(model_path.read_text(encoding="utf-8"))["metrics"]["pr_auc"] == 0.25


def test_reports_from_a_previous_manifest_are_rejected(tmp_path, workspace):
    out = tmp_path / "out"
    export_panel(out, **workspace)
    before = (out / "public-indicators.json").read_text(encoding="utf-8")
    _manifest(workspace["sources_dir"], "osh_pulse_2025", ["b_second", "a_first", "c_new"])
    with pytest.raises(PanelError, match="osh_pulse_2025"):
        export_panel(out, **workspace)
    assert (out / "public-indicators.json").read_text(encoding="utf-8") == before, "failed export leaves files untouched"


def test_reports_from_a_previous_transformation_are_ignored(workspace):
    sha = sha256_file(workspace["sources_dir"] / "malaysia_sme_ethics" / "manifest.yaml")
    _report(workspace["aggregated_dir"], "malaysia_sme_ethics", "old_only", sha, version=f"raw0000000000000-{sha[:16]}")
    ids = [i["indicator_id"] for i in build_public_indicators(workspace["aggregated_dir"], workspace["sources_dir"])["indicators"]]
    assert "old_only" not in ids


def test_unapproved_source_is_rejected(tmp_path):
    sources_dir, aggregated_dir = tmp_path / "sources", tmp_path / "aggregated"
    sha = _manifest(sources_dir, "malaysia_sme_ethics", ["a_first"])
    _report(aggregated_dir, "malaysia_sme_ethics", "a_first", sha, status="pending")
    with pytest.raises(PanelError, match="no está aprobada"):
        build_public_indicators(aggregated_dir, sources_dir, sources=("malaysia_sme_ethics",))


def test_model_run_for_other_data_is_rejected(tmp_path, workspace):
    (workspace["models_dir"] / "harassment-v1-abc" / "panel.json").write_text(
        json.dumps({"data_reference": "osh_pulse_2025@otra-version"}), encoding="utf-8")
    with pytest.raises(PanelError, match="cci train"):
        export_panel(tmp_path / "out", **workspace)


def test_cli_reports_missing_outputs(tmp_path, capsys):
    assert main(["export-panel", "--data-root", str(tmp_path), "--out", str(tmp_path / "out")]) == 1
    assert "Panel not exported" in capsys.readouterr().out
    assert not (tmp_path / "out").exists()


# --- committed export (read by the frontend) -----------------------------------------------------------


@pytest.fixture(scope="module")
def committed():
    return (json.loads((PANEL / "public-indicators.json").read_text(encoding="utf-8")),
            json.loads((PANEL / "model.json").read_text(encoding="utf-8")))


def test_committed_export_matches_the_current_manifests(committed):
    indicators, model = committed
    for sheet in indicators["sources"]:
        manifest_sha = sha256_file(ROOT / "sources" / sheet["source_id"] / "manifest.yaml")
        assert sheet["data_reference"].endswith(f"-{manifest_sha[:16]}-t{TRANSFORM_VERSION}"), \
            f"{sheet['source_id']}: run `uv run cci indicator` and `uv run cci export-panel` again"
    osh = next(s for s in indicators["sources"] if s["source_id"] == "osh_pulse_2025")
    assert model["data_reference"] == osh["data_reference"]


def test_committed_export_contains_only_aggregated_values(committed):
    indicators, model = committed
    text = json.dumps(committed, ensure_ascii=False)
    assert "raw/" not in text and "validated" not in text and "predictions" not in text
    assert all(set(i) == set(INDICATOR_FIELDS) for i in indicators["indicators"])
    assert all(i["valid_responses"] >= 30 for i in indicators["indicators"])
    assert set(model) >= {"metrics", "associated_factors", "limitations", "excluded_uses", "source_citation"}


def test_committed_indicators_use_the_agreed_vocabulary(committed):
    indicators, _ = committed
    assert "riesgo" not in json.dumps(indicators, ensure_ascii=False).lower()
    assert indicators["vocabulary"] == {"strength": "fortaleza", "improvement": "oportunidad de mejora"}
