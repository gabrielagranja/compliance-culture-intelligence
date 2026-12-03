"""SPSS input, column minimisation, weighted indicators and the OSH Pulse manifest.

Only synthetic data: the real microdata stay outside the repository.
"""

import random
from pathlib import Path

import pandas as pd
import pyreadstat
import pytest

from cci.contract import ColumnType, DataContract
from cci.evaluation import CRITERIA, CandidateEvaluation, CriterionAssessment, load_evaluation
from cci.indicators import IndicatorDefinition, IndicatorError, compute_indicator
from cci.ingest import load_raw
from cci.manifest import load_manifest
from cci.origin import ORIGIN_COLUMN, tag_origin
from cci.report import build_indicator_report
from cci.storage import DataLayout, Origin
from cci.transform import TRANSFORM_VERSION, build_validated
from cci.validation import read_raw_table, select_valid_rows, validate_frame

SOURCES = Path(__file__).resolve().parents[1] / "sources"
OSH = SOURCES / "osh_pulse_2025"


def _approved(source_id):
    criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
    return CandidateEvaluation(source_id, "Synthetic", "https://example.org", "2026-12-03", criteria).approve("test")


# --- SPSS reader -------------------------------------------------------------


def test_sav_is_read_as_text_codes(tmp_path):
    path = tmp_path / "survey.sav"
    frame = pd.DataFrame(
        {"id": ["a", "b", "c"], "q1": [1.0, 98.0, float("nan")], "w": [0.5, 1.25, 1 / 3]}
    )
    pyreadstat.write_sav(frame, str(path))
    text = read_raw_table(path)
    assert list(text["q1"]) == ["1", "98", ""]
    assert list(text["id"]) == ["a", "b", "c"]
    assert float(text.loc[2, "w"]) == 1 / 3, "floats keep their exact value"


def test_csv_is_still_read_by_extension(tmp_path):
    path = tmp_path / "survey.csv"
    path.write_text("id,q1\na,04\n", encoding="utf-8")
    assert read_raw_table(path).loc[0, "q1"] == "04"


# --- column minimisation -------------------------------------------------------

MANIFEST = """\
source_id: synthetic
contract:
  id_column: id
  columns:
    - {name: id, type: string, unique: true}
    - {name: q1, type: integer, allowed: [1, 2]}
"""


def test_validated_layer_keeps_only_declared_columns(tmp_path):
    data = tmp_path / "in.csv"
    data.write_text("id,q1,name,email\na,1,Ana,ana@example.org\nb,2,Bo,bo@example.org\n", encoding="utf-8")
    manifest = tmp_path / "manifest.yaml"
    manifest.write_text(MANIFEST, encoding="utf-8")
    layout = DataLayout(tmp_path / "data")
    dataset = build_validated(load_raw(data, manifest, layout), layout)
    assert list(dataset.frame.columns) == ["id", "q1", ORIGIN_COLUMN]
    step = next(step for step in dataset.steps if step["step"] == "select_columns")
    assert (step["columns_kept"], step["columns_dropped"]) == (2, 2)
    assert dataset.version.endswith(f"-t{TRANSFORM_VERSION}")


# --- weighted indicators with a population --------------------------------------

CONTRACT = DataContract.from_dict(
    {
        "source_id": "synthetic",
        "id_column": "id",
        "columns": [
            {"name": "id", "type": "string", "unique": True},
            {"name": "country", "type": "string"},
            {"name": "q1", "type": "integer", "allowed": [1, 2, 98]},
            {"name": "w", "type": "number", "minimum": 0},
        ],
    }
)

ROWS = [
    # id, country, answer (2 = favourable "No"), weight
    ("r1", "ES", "2", "3.0"),
    ("r2", "ES", "1", "1.0"),
    ("r3", "ES", "98", "5.0"),  # don't know: outside the base
    ("r4", "FR", "1", "9.0"),   # other country: outside the population
]


def _prepared():
    frame = pd.DataFrame(ROWS, columns=["id", "country", "q1", "w"], dtype=str)
    validation = validate_frame(frame, CONTRACT)
    return tag_origin(select_valid_rows(frame, validation), Origin.PUBLIC), validation


def _definition(**extra):
    data = {
        "id": "es_q1",
        "column": "q1",
        "question": "Q1",
        "favorable_values": [2],
        "non_substantive_values": [98],
        "population": [{"column": "country", "values": ["ES"]}],
        "population_label": "España",
        "weight_column": "w",
    }
    return IndicatorDefinition.from_dict("synthetic", {**data, **extra})


def test_weighted_indicator_uses_population_weights_and_excludes_dont_know():
    frame, validation = _prepared()
    result = compute_indicator(frame, _definition(), _approved("synthetic"), validation)
    assert result.records_used == 3
    assert (result.favorable_responses, result.valid_responses, result.non_substantive_responses) == (1, 2, 1)
    assert result.value_percent == pytest.approx(75.0)  # 3.0 / (3.0 + 1.0)
    assert result.improvement_percent == pytest.approx(25.0)
    assert result.summary() == (
        "España: 75.0 % de respuestas favorables, ponderado (1 de 2 respuestas válidas sin ponderar)."
    )


def test_unweighted_population_indicator():
    frame, validation = _prepared()
    result = compute_indicator(frame, _definition(weight_column=""), _approved("synthetic"), validation)
    assert result.value_percent == pytest.approx(50.0)


def test_population_needs_a_label_and_valid_weights():
    with pytest.raises(IndicatorError, match="population_label"):
        _definition(population_label="")
    frame, validation = _prepared()
    broken = frame.copy()
    broken.loc[0, "w"] = "-1"
    with pytest.raises(IndicatorError, match="negative"):
        compute_indicator(broken, _definition(), _approved("synthetic"), validation)


def test_manifest_rejects_undeclared_population_or_weight_columns(tmp_path):
    path = tmp_path / "manifest.yaml"
    path.write_text(
        MANIFEST
        + "indicators:\n"
        + "  - {id: x, column: q1, question: Q1, favorable_values: [1], weight_column: weight,\n"
        + "     population: [{column: q1, values: [1]}], population_label: All}\n",
        encoding="utf-8",
    )
    with pytest.raises(IndicatorError, match="'weight'"):
        load_manifest(path)


# --- manifest hygiene ---------------------------------------------------------------


@pytest.mark.parametrize("manifest_path", sorted(SOURCES.glob("*/manifest.yaml")), ids=lambda p: p.parent.name)
def test_manifests_are_clean_utf8_without_yaml_boolean_traps(manifest_path):
    raw = manifest_path.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf"), "no BOM: the manifest is hashed"
    text = raw.decode("utf-8")
    assert "Ã" not in text, "double-encoded UTF-8 (mojibake)"
    manifest = load_manifest(manifest_path)
    for rule in manifest.contract.columns:
        for value in rule.allowed or ():
            assert not isinstance(value, bool), f"{rule.name}: YAML read {value!r} as a boolean (quote it)"


# --- OSH Pulse manifest, end to end with a synthetic .sav ------------------------------


def _synthetic_osh(manifest, rows=120, seed=11):
    generator = random.Random(seed)
    data = {}
    for rule in manifest.contract.columns:
        if rule.name == "uniqid":
            data[rule.name] = [str(1000 + i) for i in range(rows)]
        elif rule.name == "isocntry":
            data[rule.name] = [generator.choice(["ES", "ES", "FR", "NO"]) for _ in range(rows)]
        elif rule.type is ColumnType.NUMBER:
            data[rule.name] = [round(generator.uniform(0.2, 2.0), 6) for _ in range(rows)]
        else:
            data[rule.name] = [float(generator.choice(rule.allowed)) for _ in range(rows)]
    data["eu27"] = [0.0 if country == "NO" else 1.0 for country in data["isocntry"]]
    data["undeclared_region"] = [float(generator.randint(1, 9)) for _ in range(rows)]
    return pd.DataFrame(data)


def test_osh_source_is_approved_with_gesis_availability_evidence():
    evaluation = load_evaluation(OSH / "evaluation.yaml")
    assert evaluation.status.value == "approved"
    assert evaluation.usable_for_indicators
    assert "Availability: 0" in evaluation.criteria["license"].evidence


def test_osh_manifest_runs_through_the_whole_flow(tmp_path):
    manifest_path = OSH / "manifest.yaml"
    manifest = load_manifest(manifest_path)
    data = tmp_path / "osh.sav"
    pyreadstat.write_sav(_synthetic_osh(manifest), str(data))
    layout = DataLayout(tmp_path / "data")

    dataset = build_validated(load_raw(data, manifest_path, layout), layout)
    assert "undeclared_region" not in dataset.frame.columns
    assert dataset.validation.rows_valid == 120

    evaluation = _approved("osh_pulse_2025")
    spain = sum(1 for country in dataset.frame["isocntry"] if country == "ES")
    for definition in manifest.indicators:
        report = build_indicator_report(dataset, definition, evaluation)
        indicator = report["indicator"]
        assert indicator["weight_column"] in {"w1", "w116"}
        if definition.population_label == "España":
            assert indicator["records_used"] == spain
            assert "98" not in {str(v) for v in definition.favorable_values}
