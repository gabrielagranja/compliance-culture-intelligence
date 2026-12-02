import json

import pandas as pd
import pytest

from cci.cli import main
from cci.contract import ContractError, DataContract, load_contract
from cci.validation import (
    ValidationFailed,
    ValidationStatus,
    read_raw_csv,
    validate_csv,
    validate_frame,
)

CONTRACT = DataContract.from_dict(
    {
        "source_id": "synthetic_survey",
        "id_column": "ID",
        "columns": [
            {"name": "ID", "type": "string", "unique": True},
            {"name": "Q1", "type": "integer", "allowed": [1, 2, 3, 4, 5]},
            {"name": "Age", "type": "integer", "minimum": 16, "maximum": 99},
            {"name": "Sector", "type": "string", "allowed": ["Public", "Private"]},
            {"name": "Weight", "type": "number", "required": False, "minimum": 0},
            {"name": "Comment", "type": "string", "required": False, "nullable": True},
        ],
    }
)


def _frame(rows):
    return pd.DataFrame(rows, dtype=str)


VALID_ROWS = [
    {"ID": "R001", "Q1": "4", "Age": "44", "Sector": "Private", "Weight": "1.2", "Comment": ""},
    {"ID": "R002", "Q1": "5", "Age": "32", "Sector": "Public", "Weight": "0.8", "Comment": "ok"},
]


def test_valid_data_passes_with_counts():
    result = validate_frame(_frame(VALID_ROWS), CONTRACT)
    assert result.status is ValidationStatus.PASSED
    assert (result.rows_received, result.rows_valid, result.rows_invalid) == (2, 2, 0)
    assert result.errors == ()
    result.raise_if_blocking()


def test_optional_columns_may_be_absent():
    frame = _frame(VALID_ROWS).drop(columns=["Weight", "Comment"])
    assert validate_frame(frame, CONTRACT).status is ValidationStatus.PASSED


def test_missing_required_columns_block_and_are_named():
    frame = _frame(VALID_ROWS).drop(columns=["Q1", "Sector"])
    result = validate_frame(frame, CONTRACT)
    assert result.blocking
    assert result.missing_columns == ("Q1", "Sector")
    assert result.rows_valid == 0
    assert result.rows_invalid == 2
    with pytest.raises(ValidationFailed, match="missing columns: Q1, Sector"):
        result.raise_if_blocking()


@pytest.mark.parametrize(
    ("column", "value", "reason"),
    [
        ("Q1", "6", "not in allowed values"),
        ("Q1", "4.5", "not an integer"),
        ("Q1", "", "empty value"),
        ("Age", "12", "below minimum"),
        ("Age", "120", "above maximum"),
        ("Sector", "Privat", "not in allowed values"),
        ("Weight", "abc", "not a number"),
        ("Weight", "nan", "not a finite number"),
        ("Weight", "-1", "below minimum"),
    ],
)
def test_invalid_values_are_located_and_block(column, value, reason):
    rows = [dict(row) for row in VALID_ROWS]
    rows[1][column] = value
    result = validate_frame(_frame(rows), CONTRACT)
    assert result.blocking
    assert (result.rows_valid, result.rows_invalid) == (1, 1)
    [error] = result.errors
    assert (error.row, error.record_id, error.column, error.value) == (2, "R002", column, value)
    assert reason in error.reason


def test_duplicate_identifiers_are_reported():
    rows = [dict(row) for row in VALID_ROWS]
    rows[1]["ID"] = "R001"
    result = validate_frame(_frame(rows), CONTRACT)
    [error] = result.errors
    assert error.column == "ID"
    assert error.reason == "duplicate of row 1"


def test_unexpected_columns_are_reported_without_blocking():
    frame = _frame(VALID_ROWS).assign(Extra="x")
    result = validate_frame(frame, CONTRACT)
    assert result.status is ValidationStatus.PASSED
    assert result.unexpected_columns == ("Extra",)


def test_raw_csv_is_read_as_text_and_utf8(tmp_path):
    path = tmp_path / "survey.csv"
    path.write_text("ID,Q1,Age,Sector\nR001,04,44,Public\nR002,3,,Execuție\n", encoding="utf-8")
    frame = read_raw_csv(path)
    assert frame.loc[0, "Q1"] == "04"
    assert frame.loc[1, "Age"] == ""
    assert frame.loc[1, "Sector"] == "Execuție"


def test_contract_definition_errors():
    with pytest.raises(ContractError, match="Duplicated"):
        DataContract.from_dict(
            {"source_id": "x", "columns": [{"name": "A"}, {"name": "A"}]}
        )
    with pytest.raises(ContractError, match="unknown type"):
        DataContract.from_dict({"source_id": "x", "columns": [{"name": "A", "type": "date"}]})
    with pytest.raises(ContractError, match="id_column"):
        DataContract.from_dict({"source_id": "x", "id_column": "ID", "columns": [{"name": "A"}]})


def test_cli_writes_result_and_exits_with_status(tmp_path, capsys):
    contract_path = tmp_path / "manifest.yaml"
    contract_path.write_text(
        "source_id: synthetic_survey\n"
        "contract:\n"
        "  id_column: ID\n"
        "  columns:\n"
        "    - {name: ID, type: string, unique: true}\n"
        "    - {name: Q1, type: integer, allowed: [1, 2, 3, 4, 5]}\n",
        encoding="utf-8",
    )
    assert load_contract(contract_path).source_id == "synthetic_survey"

    good = tmp_path / "good.csv"
    good.write_text("ID,Q1\nR001,4\n", encoding="utf-8")
    output = tmp_path / "out" / "validation.json"
    assert main(["validate", "--contract", str(contract_path), "--data", str(good), "--output", str(output)]) == 0
    assert json.loads(output.read_text(encoding="utf-8"))["status"] == "passed"

    bad = tmp_path / "bad.csv"
    bad.write_text("ID\nR001\n", encoding="utf-8")
    assert main(["validate", "--contract", str(contract_path), "--data", str(bad)]) == 1
    assert "missing columns: Q1" in capsys.readouterr().out
    assert validate_csv(bad, load_contract(contract_path)).missing_columns == ("Q1",)
