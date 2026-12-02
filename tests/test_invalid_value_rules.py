import pandas as pd
import pytest

from cci.contract import ContractError, DataContract, ErrorCode
from cci.validation import ValidationFailed, ValidationStatus, select_valid_rows, validate_frame

COLUMNS = [
    {"name": "ID", "type": "string", "unique": True},
    {"name": "Q1", "type": "integer", "allowed": [1, 2, 3, 4, 5]},
    {"name": "Age", "type": "integer", "minimum": 16, "maximum": 99},
]

RULE = {
    "id": "drop-out-of-scale-q1",
    "column": "Q1",
    "codes": ["not_allowed", "empty"],
    "action": "exclude_row",
    "justification": "Values outside the 1-5 scale are data entry errors.",
}


def _contract(rules=()):
    return DataContract.from_dict(
        {"source_id": "synthetic", "id_column": "ID", "columns": COLUMNS, "invalid_value_rules": list(rules)}
    )


def _frame(rows):
    return pd.DataFrame(rows, columns=["ID", "Q1", "Age"], dtype=str)


ROWS = [
    ["R001", "4", "40"],
    ["R002", "9", "35"],  # out of scale: covered by the rule
    ["R003", "", "50"],  # empty: covered by the rule
    ["R004", "2", "28"],
]


def test_without_rule_invalid_values_block_the_calculation():
    frame = _frame(ROWS)
    result = validate_frame(frame, _contract())
    assert result.blocking
    assert result.rows_excluded_by_rule == 0
    assert {error.code for error in result.unresolved_errors} == {ErrorCode.NOT_ALLOWED, ErrorCode.EMPTY}
    with pytest.raises(ValidationFailed):
        select_valid_rows(frame, result)


def test_documented_rule_excludes_rows_and_they_are_not_valid_responses():
    frame = _frame(ROWS)
    result = validate_frame(frame, _contract([RULE]))
    assert result.status is ValidationStatus.PASSED
    assert (result.rows_received, result.rows_valid, result.rows_invalid) == (4, 2, 2)
    assert result.rows_excluded_by_rule == 2
    assert {(error.record_id, error.rule_id) for error in result.errors} == {
        ("R002", "drop-out-of-scale-q1"),
        ("R003", "drop-out-of-scale-q1"),
    }
    valid = select_valid_rows(frame, result)
    assert list(valid["ID"]) == ["R001", "R004"]


def test_rule_only_covers_its_own_column_and_codes():
    rows = ROWS + [["R005", "3", "12"]]  # Age below minimum: no rule covers it
    result = validate_frame(_frame(rows), _contract([RULE]))
    assert result.blocking
    [unresolved] = result.unresolved_errors
    assert (unresolved.record_id, unresolved.column, unresolved.code) == ("R005", "Age", ErrorCode.BELOW_MINIMUM)
    assert result.rows_excluded_by_rule == 2


def test_row_with_a_covered_and_an_uncovered_error_still_blocks():
    rows = [["R001", "9", "12"]]
    result = validate_frame(_frame(rows), _contract([RULE]))
    assert result.blocking
    assert result.rows_excluded_by_rule == 0


def test_missing_columns_block_even_with_rules():
    frame = _frame(ROWS).drop(columns=["Q1"])
    result = validate_frame(frame, _contract([RULE]))
    assert result.blocking
    assert result.missing_columns == ("Q1",)


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"justification": " "}, "justification"),
        ({"codes": []}, "error codes"),
        ({"codes": ["typo"]}, "typo"),
        ({"action": "impute_mean"}, "impute_mean"),
        ({"column": "Unknown"}, "unknown column"),
    ],
)
def test_malformed_rules_are_rejected(change, message):
    with pytest.raises(ContractError, match=message):
        _contract([{**RULE, **change}])


def test_rule_ids_must_be_unique():
    with pytest.raises(ContractError, match="Duplicated invalid value rule ids"):
        _contract([RULE, {**RULE, "column": "Age", "codes": ["below_minimum"]}])


def test_select_valid_rows_rejects_a_mismatched_frame():
    frame = _frame(ROWS)
    result = validate_frame(frame, _contract([RULE]))
    with pytest.raises(ValueError, match="does not match"):
        select_valid_rows(frame.iloc[:2], result)
