import json
import os
import stat

import pytest

from cci.cli import main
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


def test_cli_load_prints_the_record(inputs, capsys):
    data, manifest, layout = inputs
    assert main(["load", "--manifest", str(manifest), "--data", str(data), "--data-root", str(layout.root)]) == 0
    output = capsys.readouterr().out
    assert '"rows_received": 3' in output
    assert "synthetic_survey@" in output
