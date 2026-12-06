"""End-to-end acceptance of public survey ingestion (OpenSpec add-survey-ingestion, task 4.2).

From a source manifest and a public dataset to what the panel would show, through
the command line as a person would run it, for every scenario in
openspec/specs/public-survey-ingestion/spec.md.
"""

import json

import pytest

from cci.cli import main
from cci.evaluation import CRITERIA, CandidateEvaluation, CriterionAssessment, save_evaluation
from cci.ingest import sha256_file
from cci.origin import ORIGIN_COLUMN
from cci.panel import build_public_indicators
from cci.pulse import run_pulse
from cci.storage import DataLayout
from cci.validation import read_raw_csv

SOURCE = "synthetic_survey"
MANIFEST = """\
source_id: synthetic_survey
contract:
  id_column: ID
  columns:
    - {name: ID, type: string, unique: true}
    - {name: Q1, type: integer, allowed: [1, 2, 3, 4, 5, 9], nullable: true}
  invalid_value_rules:
    - id: drop-out-of-scale
      column: Q1
      codes: [not_allowed]
      justification: Outside the declared answer scale.
indicators:
  - id: q1_favorable
    column: Q1
    question: "Q1. My supervisor explains what is expected of me."
    favorable_values: [4, 5]
    non_substantive_values: [9]
    dimension: confianza_canales
limitations:
  - Declared perception of a convenience sample.
"""
DENOMINATOR = """\
participation_denominator:
  value: 20
  description: cuestionarios enviados
  evidence: Synthetic technical note
"""
# R006 is out of scale (excluded by a documented rule), R007 blank, R008 "don't know".
CSV = "ID,Q1\nR001,5\nR002,4\nR003,4\nR004,3\nR005,2\nR006,7\nR007,\nR008,9\nR009,5\nR010,1\n"


class Workspace:
    def __init__(self, root, approved=True, denominator=True, csv=CSV):
        self.root = root
        self.data_root = root / "data"
        self.sources = root / "sources"
        source = self.sources / SOURCE
        source.mkdir(parents=True)
        self.manifest = source / "manifest.yaml"
        self.manifest.write_text(MANIFEST + (DENOMINATOR if denominator else ""), encoding="utf-8")
        self.data = root / "survey.csv"
        self.data.write_text(csv, encoding="utf-8")
        self.evaluation = source / "evaluation.yaml"
        criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
        evaluation = CandidateEvaluation(SOURCE, "Synthetic survey", "https://example.org/data", "2026-12-04", criteria,
                                         approved_file_sha256=sha256_file(self.data))
        save_evaluation(evaluation.approve("All five criteria documented.") if approved else evaluation, self.evaluation)

    def indicator(self):
        return main(["indicator", "--manifest", str(self.manifest), "--data", str(self.data),
                     "--evaluation", str(self.evaluation), "--data-root", str(self.data_root)])

    def panel(self):
        return build_public_indicators(self.data_root, self.sources, sources=(SOURCE,))

    def reports(self):
        return list((self.data_root / "public" / "aggregated").rglob("indicator-*.json"))


# --- Evaluation and conditional selection of the source -------------------------------------------


def test_candidate_without_approval_is_not_used_for_indicators(tmp_path, capsys):
    ws = Workspace(tmp_path, approved=False)
    assert ws.indicator() == 1
    assert "not approved" in capsys.readouterr().out
    assert ws.reports() == []
    panel = ws.panel()
    assert panel["sources"][0]["status"] == "not_approved" and panel["indicators"] == []


# --- Input contract validation ----------------------------------------------------------------------


def test_missing_required_column_blocks_and_the_panel_shows_it(tmp_path):
    ws = Workspace(tmp_path, csv="ID\nR001\nR002\n")
    assert ws.indicator() == 1
    assert ws.reports() == []
    sheet = ws.panel()["sources"][0]
    assert sheet["status"] == "validation_failed"
    assert sheet["validation"]["missing_columns"] == ["Q1"]


def test_invalid_value_without_rule_is_located_and_blocks(tmp_path):
    ws = Workspace(tmp_path, csv="ID,Q1\nR001,4\nR002,x\n")
    assert ws.indicator() == 1
    [validation] = (ws.data_root / "public" / "validated").rglob("validation.json")
    errors = json.loads(validation.read_text(encoding="utf-8"))["errors"]
    assert [(e["record_id"], e["column"], e["rule_id"]) for e in errors] == [("R002", "Q1", None)]
    assert ws.panel()["sources"][0]["validation"]["rows_invalid"] == 1


# --- Provenance, first indicator and participation ------------------------------------------------------


def test_available_indicator_with_valid_denominator(tmp_path):
    ws = Workspace(tmp_path)
    assert ws.indicator() == 0
    [report_path] = ws.reports()
    report = json.loads(report_path.read_text(encoding="utf-8"))
    assert report["source"]["access_reference"] == "https://example.org/data"
    assert [step["step"] for step in report["transformations"]][:3] == ["read_raw", "validate_contract", "exclude_rows_by_rule"]

    panel = ws.panel()
    sheet, [indicator] = panel["sources"][0], panel["indicators"]
    assert sheet["status"] == "available"
    # 7 valid answers (R006 excluded by rule, R007 blank, R008 "don't know"); 4 favourable.
    assert (indicator["favorable_responses"], indicator["valid_responses"]) == (4, 7)
    assert indicator["value_percent"] == pytest.approx(400 / 7)
    assert indicator["non_substantive_responses"] == 1
    participation = sheet["participation"]
    assert participation["status"] == "calculated" and participation["denominator"] == 20
    assert participation["valid"] == 9 and "cuestionarios enviados" in participation["message"]


def test_without_denominator_the_rate_is_explicitly_not_calculable(tmp_path):
    ws = Workspace(tmp_path, denominator=False)
    assert ws.indicator() == 0
    participation = ws.panel()["sources"][0]["participation"]
    assert participation["status"] == "not_calculable" and participation["rate_percent"] is None
    assert participation["valid"] == 9
    assert "no se puede calcular" in participation["message"] and "9" in participation["message"]


# --- Separation of Pulse and the public dataset ----------------------------------------------------------


def test_simulated_pulse_records_never_reach_the_public_indicator(tmp_path):
    ws = Workspace(tmp_path)
    pulse = run_pulse(layout=DataLayout(ws.data_root))
    assert ws.indicator() == 0

    [validated] = (ws.data_root / "public" / "validated").rglob("validated.csv")
    assert set(read_raw_csv(validated)[ORIGIN_COLUMN]) == {"public"}
    assert ws.data_root / "pulse_simulated" in pulse.output_path.parents
    assert all(path.relative_to(ws.data_root).parts[:2] == ("public", "aggregated") for path in ws.reports())

    panel = ws.panel()
    assert panel["indicators"][0]["valid_responses"] == 7, "same base as without Pulse records"
    assert "pulse_simulated" not in json.dumps(panel)
