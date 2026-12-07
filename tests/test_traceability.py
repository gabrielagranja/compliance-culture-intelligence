import json

import pytest

from cci.cli import main
from dataclasses import replace

from cci.evaluation import CRITERIA, CandidateEvaluation, CriterionAssessment, save_evaluation
from cci.ingest import sha256_file
from cci.indicators import IndicatorError
from cci.ingest import IngestError, load_raw, sha256_file
from cci.manifest import load_manifest
from cci.origin import ORIGIN_COLUMN
from cci.report import build_indicator_report, write_indicator_report
from cci.storage import DataLayout
from cci.transform import build_validated
from cci.validation import ValidationFailed, read_raw_csv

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
limitations:
  - Declared perception of a convenience sample.
"""

# R006 is out of scale (excluded by rule), R007 blank, R008 "don't know".
CSV = "ID,Q1\nR001,5\nR002,4\nR003,4\nR004,3\nR005,2\nR006,7\nR007,\nR008,9\nR009,5\nR010,1\n"


def _evaluation(approved=True):
    criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
    criteria["quality"] = CriterionAssessment(met=True, evidence="No missing values", limitations="Small sample.")
    criteria["license"] = CriterionAssessment(met=True, evidence="CC BY 4.0")
    evaluation = CandidateEvaluation(SOURCE, "Synthetic survey", "https://example.org/data", "2026-12-03", criteria)
    return evaluation.approve("ok") if approved else evaluation


@pytest.fixture
def setup(tmp_path):
    incoming = tmp_path / "incoming"
    incoming.mkdir()
    data = incoming / "survey.csv"
    data.write_text(CSV, encoding="utf-8")
    manifest = incoming / "manifest.yaml"
    manifest.write_text(MANIFEST, encoding="utf-8")
    layout = DataLayout(tmp_path / "data")
    return data, manifest, layout


def _dataset(setup):
    data, manifest, layout = setup
    return build_validated(load_raw(data, manifest, layout), layout)


# --- 3.1 validated layer ---------------------------------------------------


def test_validated_layer_contains_only_records_that_pass_the_contract(setup):
    dataset = _dataset(setup)
    stored = read_raw_csv(dataset.data_path)
    assert list(stored["ID"]) == ["R001", "R002", "R003", "R004", "R005", "R007", "R008", "R009", "R010"]
    assert set(stored[ORIGIN_COLUMN]) == {"public"}
    assert sha256_file(dataset.data_path) == dataset.data_sha256
    assert stored.equals(dataset.frame)


def test_transformation_record_lists_every_step(setup):
    dataset = _dataset(setup)
    record = json.loads((dataset.directory / "transformation.json").read_text(encoding="utf-8"))
    assert [step["step"] for step in record["steps"]] == [
        "read_raw",
        "validate_contract",
        "exclude_rows_by_rule",
        "select_columns",
        "tag_origin",
        "write_validated",
    ]
    exclusion = record["steps"][2]
    assert exclusion["rules"] == [{"rule_id": "drop-out-of-scale", "rows_excluded": 1, "record_ids": ["R006"]}]
    assert record["validated_sha256"] == dataset.data_sha256
    assert (record["rows_received"], record["rows_valid"]) == (10, 9)


def test_same_inputs_produce_the_same_validated_files(setup):
    first = _dataset(setup)
    files = {path.name: path.read_bytes() for path in first.directory.iterdir()}
    second = _dataset(setup)
    assert second.version == first.version
    assert {path.name: path.read_bytes() for path in second.directory.iterdir()} == files


def test_changed_manifest_produces_a_new_version(setup):
    data, manifest, layout = setup
    first = _dataset(setup)
    manifest.write_text(MANIFEST + "  - Second limitation.\n", encoding="utf-8")
    second = build_validated(load_raw(data, manifest, layout), layout)
    assert second.version != first.version
    assert first.data_path.exists() and second.data_path.exists()


def test_blocking_validation_writes_its_result_but_no_validated_data(setup):
    data, manifest, layout = setup
    data.write_text("ID,Q1\nR001,4\nR002,x\n", encoding="utf-8")
    load = load_raw(data, manifest, layout)
    with pytest.raises(ValidationFailed):
        build_validated(load, layout)
    directory = next((layout.root / "public" / "validated" / SOURCE).iterdir())
    assert json.loads((directory / "validation.json").read_text(encoding="utf-8"))["status"] == "failed"
    assert not (directory / "validated.csv").exists()


def test_modified_raw_copy_is_refused(setup):
    data, manifest, layout = setup
    load = load_raw(data, manifest, layout)
    load.raw_path.chmod(0o644)
    load.raw_path.write_text("ID,Q1\nR001,1\n", encoding="utf-8")
    with pytest.raises(IngestError, match="no longer matches"):
        build_validated(load, layout)


def test_manifest_indicator_must_use_a_declared_column(tmp_path):
    path = tmp_path / "manifest.yaml"
    path.write_text(MANIFEST.replace("column: Q1\n    question", "column: Q2\n    question"), encoding="utf-8")
    with pytest.raises(IndicatorError, match="Q2"):
        load_manifest(path)


# --- 3.5 traceable indicator output ----------------------------------------


def test_report_documents_source_variables_transformations_version_and_limitations(setup):
    dataset = _dataset(setup)
    report = build_indicator_report(dataset, dataset.manifest.indicator("q1_favorable"), _evaluation())

    indicator = report["indicator"]
    assert (indicator["favorable_responses"], indicator["valid_responses"]) == (4, 7)
    assert indicator["value_percent"] == pytest.approx(4 / 7 * 100)

    assert report["source"]["access_reference"] == "https://example.org/data"
    assert report["source"]["license"] == "CC BY 4.0"
    assert report["source"]["evaluation_status"] == "approved"
    assert report["data_version"]["reference"] == dataset.reference
    assert report["variables"]["favorable_values"] == [4, 5]
    assert report["variables"]["question"].startswith("Q1.")
    assert [step["step"] for step in report["transformations"]][-1] == "write_validated"

    limitations = "\n".join(report["limitations"])
    assert "Declared perception of a convenience sample." in limitations
    assert "(quality): Small sample." in limitations
    assert "1 registros excluidos por reglas documentadas" in limitations
    assert "1 registros sin respuesta" in limitations
    assert "1 respuestas no sustantivas" in limitations
    assert "Participación no calculable" in limitations
    assert report["source"]["participation"]["status"] == "not_calculable"
    assert "participation" not in report["indicator"]


def test_report_is_enough_to_reconstruct_the_value(setup):
    _, _, layout = setup
    dataset = _dataset(setup)
    report = build_indicator_report(dataset, dataset.manifest.indicator("q1_favorable"), _evaluation())

    validated = layout.root / report["data_version"]["validated_path"]
    assert sha256_file(validated) == report["data_version"]["validated_sha256"]
    answers = read_raw_csv(validated)[report["variables"]["column"]].str.strip()
    substantive = answers[(answers != "") & ~answers.isin([str(v) for v in report["variables"]["non_substantive_values"]])]
    favorable = substantive.isin([str(v) for v in report["variables"]["favorable_values"]]).sum()
    assert (int(favorable), len(substantive)) == (
        report["indicator"]["favorable_responses"],
        report["indicator"]["valid_responses"],
    )


def test_report_is_written_once_and_identically(setup):
    _, _, layout = setup
    dataset = _dataset(setup)
    definition = dataset.manifest.indicator("q1_favorable")
    first = write_indicator_report(build_indicator_report(dataset, definition, _evaluation()), layout)
    second = write_indicator_report(build_indicator_report(dataset, definition, _evaluation()), layout)
    assert first == second
    assert first.parent.name == dataset.version
    assert first.name.startswith("indicator-q1_favorable-")


def test_candidate_source_produces_no_report(setup):
    dataset = _dataset(setup)
    with pytest.raises(IndicatorError, match="not approved"):
        build_indicator_report(dataset, dataset.manifest.indicator("q1_favorable"), _evaluation(approved=False))


# --- command line, end to end ----------------------------------------------


def test_cli_indicator_end_to_end(setup, tmp_path, capsys):
    data, manifest, layout = setup
    evaluation_path = tmp_path / "evaluation.yaml"
    save_evaluation(replace(_evaluation(), approved_file_sha256=sha256_file(data)), evaluation_path)
    args = ["indicator", "--manifest", str(manifest), "--data", str(data),
            "--evaluation", str(evaluation_path), "--data-root", str(layout.root)]
    assert main(args) == 0
    output = capsys.readouterr().out
    assert "57.1 % de respuestas favorables (4 de 7 respuestas válidas)" in output
    reports = list((layout.root / "public" / "aggregated" / SOURCE).rglob("indicator-q1_favorable-*.json"))
    assert len(reports) == 1

    save_evaluation(_evaluation(approved=False), evaluation_path)
    assert main(args) == 1
    assert "not approved" in capsys.readouterr().out
