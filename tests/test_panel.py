"""Panel export: current reports only, source states, aggregated content only, committed export in sync."""

import json
from pathlib import Path

import pytest

from cci.cli import main
from cci.evaluation import CRITERIA, CandidateEvaluation, CriterionAssessment, save_evaluation
from cci.ingest import sha256_file
from cci.panel import INDICATOR_FIELDS, PanelError, build_public_indicators, export_panel
from cci.transform import TRANSFORM_VERSION

ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / "shared" / "panel"
SOURCES = ("malaysia_sme_ethics", "osh_pulse_2025")


def _source(sources_dir, source_id, ids, approved=True):
    directory = sources_dir / source_id
    directory.mkdir(parents=True, exist_ok=True)
    items = "".join(f"  - {{id: {i}, column: X, favorable_values: [1], dimension: d}}\n" for i in ids)
    (directory / "manifest.yaml").write_text(f"source_id: {source_id}\nindicators:\n{items}", encoding="utf-8")
    criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
    evaluation = CandidateEvaluation(source_id, f"Fuente {source_id}", "DOI 10.0/x", "2026-12-01", criteria)
    save_evaluation(evaluation.approve("ok") if approved else evaluation, directory / "evaluation.yaml")
    return sha256_file(directory / "manifest.yaml")


def _version(manifest_sha, raw="raw0000000000000", transform=TRANSFORM_VERSION):
    return f"{raw}-{manifest_sha[:16]}" + (f"-t{transform}" if transform else "")


def _report(data_root, source_id, indicator_id, manifest_sha, version=None):
    version = version or _version(manifest_sha)
    report = {
        "data_version": {"reference": f"{source_id}@{version}", "version": version, "manifest_sha256": manifest_sha},
        "source": {"participation": {"status": "calculated", "message": "546 cuestionarios enviados; 218 respondidos.",
                                     "valid": 181, "denominator": 546, "rate_percent": 39.9, "valid_rate_percent": 33.2,
                                     "reason": ""}},
        "indicator": {"indicator_id": indicator_id, "source_id": source_id, "dimension": {"id": "d", "label": "D"},
                      "population": "", "weight_column": None, "question": "Q", "status": "available",
                      "value_percent": 60.0, "improvement_percent": 40.0, "favorable_responses": 6,
                      "valid_responses": 10, "non_substantive_responses": 0, "records_used": 10},
        "limitations": ["Percepción declarada.", "Evaluación de la fuente (access): Los archivos se conservan en raw/."],
    }
    directory = data_root / "public" / "aggregated" / source_id / version
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"indicator-{indicator_id}-{len(list(directory.iterdir()))}.json").write_text(json.dumps(report), encoding="utf-8")
    return report


@pytest.fixture
def workspace(tmp_path):
    sources_dir, data_root = tmp_path / "sources", tmp_path / "data"
    for source_id in SOURCES:
        sha = _source(sources_dir, source_id, ["b_second", "a_first"])
        for indicator_id in ("a_first", "b_second", "a_first"):  # a repeated run of the same indicator
            report = _report(data_root, source_id, indicator_id, sha)
    run = data_root / "models" / "harassment-v1-abc"
    run.mkdir(parents=True)
    (run / "panel.json").write_text(json.dumps({"data_reference": report["data_version"]["reference"],
                                                "metrics": {"pr_auc": 0.25}}), encoding="utf-8")
    return {"data_root": data_root, "sources_dir": sources_dir}


def test_export_keeps_manifest_order_and_only_aggregated_fields(tmp_path, workspace):
    indicators_path, model_path = export_panel(tmp_path / "out", **workspace)
    data = json.loads(indicators_path.read_text(encoding="utf-8"))
    assert [s["source_id"] for s in data["sources"]] == list(SOURCES)
    assert [i["indicator_id"] for i in data["indicators"]] == ["b_second", "a_first"] * 2
    assert all(set(i) == set(INDICATOR_FIELDS) for i in data["indicators"])
    sheet = data["sources"][0]
    assert sheet["status"] == "available" and sheet["evaluation_status"] == "approved"
    assert sheet["limitations"] == ["Percepción declarada."], "internal storage notes are not shown"
    assert sheet["participation"]["message"].startswith("546 cuestionarios enviados")
    assert "reason" not in sheet["participation"]
    assert json.loads(model_path.read_text(encoding="utf-8"))["metrics"]["pr_auc"] == 0.25


def test_reports_from_a_previous_manifest_are_rejected(tmp_path, workspace):
    out = tmp_path / "out"
    export_panel(out, **workspace)
    before = (out / "public-indicators.json").read_text(encoding="utf-8")
    _source(workspace["sources_dir"], "osh_pulse_2025", ["b_second", "a_first", "c_new"])
    with pytest.raises(PanelError, match="osh_pulse_2025"):
        export_panel(out, **workspace)
    assert (out / "public-indicators.json").read_text(encoding="utf-8") == before, "failed export leaves files untouched"


def test_reports_from_a_previous_transformation_are_ignored(workspace):
    sha = sha256_file(workspace["sources_dir"] / "malaysia_sme_ethics" / "manifest.yaml")
    _report(workspace["data_root"], "malaysia_sme_ethics", "old_only", sha, version=_version(sha, transform=None))
    ids = [i["indicator_id"] for i in build_public_indicators(**workspace)["indicators"]]
    assert "old_only" not in ids


def test_reports_from_two_data_files_are_rejected(workspace):
    sha = sha256_file(workspace["sources_dir"] / "malaysia_sme_ethics" / "manifest.yaml")
    _report(workspace["data_root"], "malaysia_sme_ethics", "a_first", sha, version=_version(sha, raw="raw1111111111111"))
    with pytest.raises(PanelError, match="varias versiones"):
        build_public_indicators(**workspace)


def test_unapproved_source_shows_no_indicators(workspace):
    _source(workspace["sources_dir"], "malaysia_sme_ethics", ["b_second", "a_first"], approved=False)
    data = build_public_indicators(**workspace)
    assert data["sources"][0]["status"] == "not_approved" and data["sources"][0]["evaluation_status"] == "candidate"
    assert {i["source_id"] for i in data["indicators"]} == {"osh_pulse_2025"}


def test_failed_validation_is_shown_instead_of_indicators(tmp_path):
    sources_dir, data_root = tmp_path / "sources", tmp_path / "data"
    sha = _source(sources_dir, "malaysia_sme_ethics", ["a_first"])
    directory = data_root / "public" / "validated" / "malaysia_sme_ethics" / _version(sha)
    directory.mkdir(parents=True)
    (directory / "validation.json").write_text(json.dumps({
        "status": "failed", "rows_received": 3, "rows_valid": 0, "rows_invalid": 3, "rows_excluded_by_rule": 0,
        "missing_columns": ["B1"], "errors": [{"record_id": "R1", "value": "x"}]}), encoding="utf-8")
    sheet = build_public_indicators(data_root, sources_dir, sources=("malaysia_sme_ethics",))["sources"][0]
    assert sheet["status"] == "validation_failed" and sheet["validation"]["missing_columns"] == ["B1"]
    assert "errors" not in sheet["validation"], "record-level details stay out of the panel"


def test_model_run_for_other_data_is_rejected(tmp_path, workspace):
    (workspace["data_root"] / "models" / "harassment-v1-abc" / "panel.json").write_text(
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
    assert [s["source_id"] for s in indicators["sources"]] == list(SOURCES)
    for sheet in indicators["sources"]:
        manifest_sha = sha256_file(ROOT / "sources" / sheet["source_id"] / "manifest.yaml")
        assert sheet["status"] == "available"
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


# --- EDA findings and the client's three questions -------------------------------------------------------


def _eda_summary(data_root, version):
    directory = data_root / "eda" / "malaysia_sme_ethics" / version
    directory.mkdir(parents=True)
    (directory / "summary.json").write_text(json.dumps({
        "sample": {"position": {"Owner-manager": 3, "Accountant": 2}},
        "cronbach_alpha": {"Bloque B · sistemas formales": 0.9, "Dimensión · Confianza": 0.86},
        "position_comparison": {"Confianza": [62.0, 50.0, 12.0]},
        "data_quality": {"straight_lining": 1, "reverse_items": {"F2": [5.0, 5.7, 0.05, 0.3]}},
    }), encoding="utf-8")


def test_eda_findings_of_the_same_data_version_are_exported(workspace):
    sha = sha256_file(workspace["sources_dir"] / "malaysia_sme_ethics" / "manifest.yaml")
    _eda_summary(workspace["data_root"], _version(sha))
    sheet = build_public_indicators(**workspace)["sources"][0]
    analysis = sheet["analysis"]
    assert analysis["reliability"] == [{"set": "Confianza", "cronbach_alpha": 0.86}], "dimensions only, not blocks"
    assert analysis["position_gap"][0]["difference_points"] == 12.0
    assert analysis["acquiescence"][0]["item"] == "F2" and analysis["straight_lining"] == 1


def test_eda_of_another_data_version_is_not_exported(workspace):
    _eda_summary(workspace["data_root"], "otra-version")
    assert "analysis" not in build_public_indicators(**workspace)["sources"][0]


def test_committed_export_includes_the_malaysia_analysis(committed):
    indicators, _ = committed
    malaysia = indicators["sources"][0]
    assert {"reliability", "position_gap", "acquiescence"} <= set(malaysia["analysis"])
    assert all(row["cronbach_alpha"] >= 0.7 for row in malaysia["analysis"]["reliability"])


def test_client_questions_reference_existing_dimensions_questions_and_factors(committed):
    indicators, model = committed
    questions = json.loads((PANEL / "client-questions.json").read_text(encoding="utf-8"))
    pulse = json.loads((ROOT / "shared" / "pulse" / "questionnaire-v2.json").read_text(encoding="utf-8"))
    pulse_dimensions = {d["id"] for d in pulse["dimensions"]}
    pulse_questions = {q["id"] for q in pulse["questions"]}
    public_dimensions = {i["dimension"]["id"] for i in indicators["indicators"]}
    factors = {f["factor"] for f in model["associated_factors"]}

    assert [q["number"] for q in questions["questions"]] == [1, 2, 3]
    assigned = [d for q in questions["questions"] for d in q["pulse_dimensions"]]
    assert sorted(assigned) == sorted(pulse_dimensions), "each Pulse dimension answers exactly one question"
    assert {d for q in questions["questions"] for d in q["public_dimensions"]} == public_dimensions
    for link in questions["model_links"]:
        assert link["factor"] in factors
        assert set(link["pulse_questions"]) <= pulse_questions
    assert set(questions["model_factors_without_pulse_question"]) <= factors
    assert "pendiente de validar" in questions["status"]
