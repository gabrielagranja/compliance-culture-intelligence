"""Checks on the versioned source evaluations and manifests in ``sources/``.

They use synthetic data only: the real microdata stay outside the repository.
"""

import random
from pathlib import Path

import pytest

from cci.contract import ColumnType
from cci.evaluation import CRITERIA, Status, load_evaluation
from cci.indicators import DIMENSIONS, compute_participation
from cci.ingest import load_raw
from cci.manifest import load_manifest
from cci.report import build_indicator_report
from cci.storage import DataLayout
from cci.transform import build_validated

SOURCES = Path(__file__).resolve().parents[1] / "sources"
SOURCE_DIRS = sorted(path for path in SOURCES.iterdir() if path.is_dir())

MALAYSIA = SOURCES / "malaysia_sme_ethics"


@pytest.mark.parametrize("source_dir", SOURCE_DIRS, ids=lambda path: path.name)
def test_source_evaluation_and_manifest_are_consistent(source_dir):
    evaluation = load_evaluation(source_dir / "evaluation.yaml")
    manifest = load_manifest(source_dir / "manifest.yaml")
    assert evaluation.source_id == manifest.source_id == source_dir.name
    if evaluation.status is Status.APPROVED:
        assert evaluation.usable_for_indicators
        assert all(evaluation.criteria[name].evidence.strip() for name in CRITERIA)
        assert manifest.indicators, "an approved source should declare its indicators"


def test_malaysia_indicators_follow_the_client_scope():
    manifest = load_manifest(MALAYSIA / "manifest.yaml")
    used = {definition.column for definition in manifest.indicators}

    included = {f"B{i}" for i in range(1, 11)} | {f"C{i}" for i in range(1, 8)} | {f"D{i}" for i in range(1, 11)}
    excluded = {"B8", "C4", "D5"}
    assert used == included - excluded
    assert not any(column[0] in "EFGHIJK" for column in used), (
        "religiosity and the financial section (including F2, G5, I4) stay out of the indicators"
    )
    for definition in manifest.indicators:
        assert definition.question.startswith(f"{definition.column}. ")
        assert set(definition.favorable_values) == {4, 5}
        assert definition.dimension in DIMENSIONS


def test_malaysia_indicators_are_grouped_by_the_client_questions():
    manifest = load_manifest(MALAYSIA / "manifest.yaml")
    by_dimension = {}
    for definition in manifest.indicators:
        by_dimension.setdefault(definition.dimension, set()).add(definition.column)
    assert by_dimension["confianza_canales"] == {"B2", "B6", "B7", "C1", "C2", "C3", "C7"}
    assert by_dimension["coherencia_valores"] == {"B3", "B9", "C5", "C6", "D1", "D3", "D4", "D6", "D8", "D9", "D10"}
    assert by_dimension["marco_etico"] == {"B1", "B4", "B5", "B10", "D2", "D7"}
    assert "indicios_incumplimiento" not in by_dimension


def test_malaysia_participation_matches_the_agreed_wording():
    manifest = load_manifest(MALAYSIA / "manifest.yaml")
    participation = compute_participation(181, 181, manifest.participation_denominator)
    assert participation.message == (
        "546 cuestionarios enviados; 218 respondidos (39.9 %) y 181 válidos (33.2 % de cuestionarios enviados)."
    )


def test_malaysia_contract_scales():
    contract = load_manifest(MALAYSIA / "manifest.yaml").contract
    for rule in contract.columns:
        if rule.type is not ColumnType.INTEGER:
            continue
        expected = tuple(range(1, 6)) if rule.name[0] in "BCDE" else tuple(range(1, 8))
        assert rule.allowed == expected, rule.name
    names = [rule.name for rule in contract.columns]
    assert "G6" not in names, "the published CSV has G1-G5 only"
    assert "Position " in names, "the published header keeps its trailing space"


def _synthetic_csv(manifest, rows=40, seed=7):
    generator = random.Random(seed)
    header = [rule.name for rule in manifest.contract.columns]
    lines = [",".join(header)]
    for _ in range(rows):
        values = []
        for rule in manifest.contract.columns:
            if rule.allowed:
                values.append(str(generator.choice(rule.allowed)))
            else:
                values.append("synthetic")
        lines.append(",".join(values))
    return "\n".join(lines) + "\n"


def test_malaysia_manifest_runs_through_the_whole_flow(tmp_path):
    manifest_path = MALAYSIA / "manifest.yaml"
    manifest = load_manifest(manifest_path)
    data = tmp_path / "synthetic.csv"
    data.write_text(_synthetic_csv(manifest), encoding="utf-8")
    layout = DataLayout(tmp_path / "data")

    dataset = build_validated(load_raw(data, manifest_path, layout), layout)
    evaluation = load_evaluation(MALAYSIA / "evaluation.yaml")
    for definition in manifest.indicators:
        report = build_indicator_report(dataset, definition, evaluation)
        assert report["indicator"]["valid_responses"] == 40
        assert report["source"]["license"].startswith("CC BY 4.0")
        assert any("Zainal et al. (2023)" in note for note in report["limitations"])
        assert report["source"]["participation"]["status"] == "calculated"
        assert report["source"]["participation"]["denominator"] == 546
