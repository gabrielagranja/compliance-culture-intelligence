import json
import os
import stat

import pytest

from cci.cli import main
from pathlib import Path

from cci.evaluation import (
    CRITERIA,
    CandidateEvaluation,
    CriterionAssessment,
    EvaluationError,
    IntegrityError,
    load_evaluation,
    save_evaluation,
)
from cci.ingest import IngestError, load_raw, sha256_file
from cci.storage import DataLayout

MANIFEST = (
    "source_id: synthetic_survey\n"
    "contract:\n"
    "  id_column: ID\n"
    "  columns:\n"
    "    - {name: ID, type: string, unique: true}\n"
    "    - {name: Q1, type: integer, allowed: [1, 2, 3, 4, 5]}\n"
)


@pytest.fixture
def inputs(tmp_path):
    source = tmp_path / "incoming"
    source.mkdir()
    data = source / "survey.csv"
    data.write_text("ID,Q1\nR001,4\nR002,5\nR003,2\n", encoding="utf-8")
    manifest = source / "manifest.yaml"
    manifest.write_text(MANIFEST, encoding="utf-8")
    return data, manifest, DataLayout(tmp_path / "data")


def _make_writable(path):
    os.chmod(path, stat.S_IREAD | stat.S_IWRITE)


def test_load_stores_raw_copy_manifest_and_row_count(inputs):
    data, manifest, layout = inputs
    result = load_raw(data, manifest, layout)
    assert result.rows_received == 3
    assert result.columns == ("ID", "Q1")
    assert result.raw_sha256 == sha256_file(data)
    assert result.raw_path.read_bytes() == data.read_bytes()
    assert result.manifest_path.read_bytes() == manifest.read_bytes()
    assert result.raw_path.is_relative_to(layout.root / "public" / "raw" / "synthetic_survey")
    assert json.loads(result.record_path.read_text(encoding="utf-8")) == result.to_dict()


def test_raw_copy_and_record_are_read_only(inputs):
    data, manifest, layout = inputs
    result = load_raw(data, manifest, layout)
    for path in (result.raw_path, result.manifest_path, result.record_path):
        assert not os.access(path, os.W_OK)


def test_two_loads_of_the_same_input_give_the_same_reference_and_record(inputs):
    data, manifest, layout = inputs
    first = load_raw(data, manifest, layout)
    record = first.record_path.read_bytes()
    second = load_raw(data, manifest, layout)
    assert second.reference == first.reference
    assert second.to_dict() == first.to_dict()
    assert second.record_path.read_bytes() == record


def test_changed_source_gets_a_new_reference_and_keeps_the_old_copy(inputs):
    data, manifest, layout = inputs
    first = load_raw(data, manifest, layout)
    data.write_text("ID,Q1\nR001,4\n", encoding="utf-8")
    second = load_raw(data, manifest, layout)
    assert second.reference != first.reference
    assert second.rows_received == 1
    assert first.raw_path.exists()


def test_changed_manifest_keeps_the_raw_reference_and_adds_a_record(inputs):
    data, manifest, layout = inputs
    first = load_raw(data, manifest, layout)
    manifest.write_text(MANIFEST + "# revised\n", encoding="utf-8")
    second = load_raw(data, manifest, layout)
    assert second.reference == first.reference
    assert second.manifest_sha256 != first.manifest_sha256
    assert first.record_path.exists() and second.record_path.exists()


def test_tampered_raw_copy_is_detected(inputs):
    data, manifest, layout = inputs
    result = load_raw(data, manifest, layout)
    _make_writable(result.raw_path)
    result.raw_path.write_text("ID,Q1\nR999,1\n", encoding="utf-8")
    with pytest.raises(IngestError, match="modified"):
        load_raw(data, manifest, layout)


def _approved(path, digest, source="synthetic_survey"):
    criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
    evaluation = CandidateEvaluation(source, "Synthetic survey", "https://example.org", "2026-12-06", criteria,
                                     approved_file_sha256=digest).approve("ok")
    save_evaluation(evaluation, path)
    return path


def _load_args(data, manifest, layout, evaluation):
    return ["load", "--manifest", str(manifest), "--data", str(data), "--evaluation", str(evaluation),
            "--data-root", str(layout.root)]


def test_cli_load_prints_the_record(inputs, capsys, tmp_path):
    data, manifest, layout = inputs
    evaluation = _approved(tmp_path / "evaluation.yaml", sha256_file(data))
    assert main(_load_args(data, manifest, layout, evaluation)) == 0
    output = capsys.readouterr().out
    assert '"rows_received": 3' in output
    assert "synthetic_survey@" in output
    assert f"Integrity: SHA-256 {sha256_file(data)} matches the evaluated file." in output


def test_cli_load_refuses_a_different_file(inputs, capsys, tmp_path):
    """Spec: exit code 1, both hashes shown, nothing written."""
    data, manifest, layout = inputs
    expected = "0" * 64
    evaluation = _approved(tmp_path / "evaluation.yaml", expected)
    assert main(_load_args(data, manifest, layout, evaluation)) == 1
    output = capsys.readouterr().out
    assert expected in output and sha256_file(data) in output
    assert not Path(layout.root).exists() or not any(Path(layout.root).rglob("*.*"))


def test_cli_load_refuses_an_approved_evaluation_without_hash(inputs, capsys, tmp_path):
    data, manifest, layout = inputs
    evaluation = _approved(tmp_path / "evaluation.yaml", "")
    assert main(_load_args(data, manifest, layout, evaluation)) == 1
    assert "integrity evidence is missing" in capsys.readouterr().out


def test_cli_indicator_refuses_a_different_file(inputs, capsys, tmp_path):
    data, manifest, layout = inputs
    evaluation = _approved(tmp_path / "evaluation.yaml", "f" * 64)
    args = ["indicator", "--manifest", str(manifest), "--data", str(data), "--evaluation", str(evaluation),
            "--data-root", str(layout.root)]
    assert main(args) == 1
    assert "not the one evaluated" in capsys.readouterr().out
    assert not Path(layout.root).exists() or not any(Path(layout.root).rglob("*.json"))


def test_evaluation_for_another_source_is_refused(inputs, tmp_path):
    data, manifest, layout = inputs
    evaluation = load_evaluation(_approved(tmp_path / "evaluation.yaml", sha256_file(data), source="other"))
    with pytest.raises(IntegrityError, match="other"):
        load_raw(data, manifest, layout, evaluation=evaluation)


def test_malformed_hash_is_rejected():
    with pytest.raises(EvaluationError, match="64 lowercase hex"):
        CandidateEvaluation("s", "n", "a", "c", approved_file_sha256="abc")


@pytest.mark.parametrize("source", ["malaysia_sme_ethics", "osh_pulse_2025"])
def test_approved_sources_declare_the_evaluated_hash(source):
    evaluation = load_evaluation(Path(__file__).resolve().parents[1] / "sources" / source / "evaluation.yaml")
    assert evaluation.status.value == "approved" and len(evaluation.approved_file_sha256) == 64
    criteria_text = " ".join(c.evidence for c in evaluation.criteria.values())
    assert evaluation.approved_file_sha256 in criteria_text, "same value as the documented evidence"
