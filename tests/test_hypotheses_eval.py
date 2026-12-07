"""Bounded hypotheses evaluation, with a SIMULATED model (no provider is called)."""

import json

from cci.hypotheses_eval import estimate_cost, run_evaluation, write_report
from test_grounding import FakeModel, _answer_about_first_evidence


def test_evaluation_reports_measures_and_a_quality_sheet(tmp_path):
    report = run_evaluation(FakeModel(_answer_about_first_evidence), limit=3, kind="SIMULADA")
    s = report["summary"]
    assert report["kind"] == "SIMULADA" and s["insights"] == 3
    assert len({r["insight"]["type"] for r in report["runs"]}) > 1  # a spread of insight types
    assert s["claims"] == 6 and s["accepted"] == len(report["quality_sheet"]) >= 1
    assert "los hechos los aporta el motor estadístico, no el modelo" in s["rejection_reasons"]
    assert s["input_tokens"] == 3000 and s["latency_ms"]["median"] == 12.5
    assert all(q["pertinence_1_5"] is None for q in report["quality_sheet"])  # left to a person
    folder = write_report(report, tmp_path)
    assert json.loads((folder / "report.json").read_text(encoding="utf-8"))["summary"] == s
    assert "Hoja de calidad" in (folder / "report.md").read_text(encoding="utf-8")


def test_cost_guard_bounds_the_worst_case():
    assert estimate_cost("claude-sonnet-5-5", 6) == 6 * (2500 * 2 + 1200 * 10) / 1_000_000
    assert estimate_cost(None, 6) == 0.0
    assert estimate_cost("modelo-desconocido", 1) is None
