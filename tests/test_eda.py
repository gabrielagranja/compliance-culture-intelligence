"""EDA statistics and report generation, with synthetic data only."""

import json
from pathlib import Path

import pandas as pd
import pyreadstat
import pytest

from cci.cli import main
from cci.eda import (
    EdaError,
    cronbach_alpha,
    rate_by_group,
    run_eda,
    spearman,
    straight_lining,
    weighted_share,
)
from cci.ingest import load_raw
from cci.manifest import load_manifest
from cci.storage import DataLayout
from cci.transform import build_validated
from test_sources import _synthetic_csv
from test_weighted_sources import _synthetic_osh

SOURCES = Path(__file__).resolve().parents[1] / "sources"


# --- statistics with known values ------------------------------------------------


def test_cronbach_alpha_matches_a_hand_computed_case():
    items = pd.DataFrame({"a": [1, 2, 3, 4], "b": [2, 3, 4, 5], "c": [1, 3, 3, 5]})
    # item variances 1.667, 1.667, 2.667 (sum 6.0); totals 4, 8, 10, 14 have variance 17.333
    # alpha = 3/2 * (1 - 6 / 17.333) = 0.9808
    assert cronbach_alpha(items) == pytest.approx(0.9808, abs=1e-4)


def test_cronbach_alpha_is_undefined_for_constant_or_single_items():
    assert cronbach_alpha(pd.DataFrame({"a": [3, 3, 3], "b": [3, 3, 3]})) is None
    assert cronbach_alpha(pd.DataFrame({"a": [1, 2, 3]})) is None


def test_spearman_uses_ranks():
    frame = pd.DataFrame({"x": [1, 2, 3, 4], "y": [1, 4, 9, 100]})
    assert spearman(frame).loc["x", "y"] == pytest.approx(1.0)


def test_weighted_share_excludes_dont_know_and_applies_weights():
    values = pd.Series([1.0, 2.0, 98.0, 1.0])
    weights = pd.Series([1.0, 2.0, 10.0, 1.0])
    share, n = weighted_share(values, (1.0,), weights, exclude=(98.0,))
    assert (share, n) == (pytest.approx(50.0), 3)
    assert weighted_share(pd.Series([98.0]), (1.0,), exclude=(98.0,)) == (None, 0)


def test_rate_by_group_and_straight_lining():
    target = pd.Series([1.0, 2.0, 1.0, 98.0])
    group = pd.Series(["a", "a", "b", "b"])
    table = rate_by_group(target, group, (1.0,), exclude=(98.0,)).set_index("group")
    assert table.loc["a", "rate"] == pytest.approx(50.0)
    assert table.loc["b", "n"] == 1
    assert straight_lining(pd.DataFrame({"x": [3, 1], "y": [3, 2], "z": [3, 5]})) == 1


# --- reports from synthetic sources ------------------------------------------------


def _dataset(tmp_path, manifest_path, data_path):
    layout = DataLayout(tmp_path / "data")
    return build_validated(load_raw(data_path, manifest_path, layout), layout)


def test_malaysia_eda_report(tmp_path):
    manifest_path = SOURCES / "malaysia_sme_ethics" / "manifest.yaml"
    data = tmp_path / "malaysia.csv"
    data.write_text(_synthetic_csv(load_manifest(manifest_path), rows=60), encoding="utf-8")
    path = run_eda(_dataset(tmp_path, manifest_path, data), tmp_path / "eda")
    text = path.read_text(encoding="utf-8")
    for section in ("## 1. Muestra", "## 3. Fiabilidad", "## 5. Propietarios-gerentes", "## 6. Calidad del dato"):
        assert section in text
    summary = json.loads((path.parent / "summary.json").read_text(encoding="utf-8"))
    assert summary["sample"]["n"] == 60
    assert len(summary["favourable_by_item"]) == 24
    assert (path.parent / "figures" / "malaysia_item_distribution.png").stat().st_size > 0


def test_osh_eda_report(tmp_path):
    manifest_path = SOURCES / "osh_pulse_2025" / "manifest.yaml"
    data = tmp_path / "osh.sav"
    pyreadstat.write_sav(_synthetic_osh(load_manifest(manifest_path), rows=200), str(data))
    path = run_eda(_dataset(tmp_path, manifest_path, data), tmp_path / "eda")
    text = path.read_text(encoding="utf-8")
    assert "## 2. España frente a la UE-27 (ponderado)" in text
    assert "## 3. Preparación del modelo" in text
    summary = json.loads((path.parent / "summary.json").read_text(encoding="utf-8"))
    assert summary["model_target"]["population"] <= 200
    assert set(summary["figures"]) == {"osh_spain_vs_eu27.png", "osh_harassment_association.png"}


def test_unknown_source_has_no_eda(tmp_path):
    manifest = tmp_path / "manifest.yaml"
    manifest.write_text(
        "source_id: other\ncontract:\n  columns:\n    - {name: q, type: integer}\n", encoding="utf-8"
    )
    data = tmp_path / "in.csv"
    data.write_text("q\n1\n", encoding="utf-8")
    with pytest.raises(EdaError, match="No EDA"):
        run_eda(_dataset(tmp_path, manifest, data), tmp_path / "eda")


def test_cli_eda(tmp_path, capsys):
    manifest_path = SOURCES / "malaysia_sme_ethics" / "manifest.yaml"
    data = tmp_path / "malaysia.csv"
    data.write_text(_synthetic_csv(load_manifest(manifest_path), rows=30), encoding="utf-8")
    args = ["eda", "--manifest", str(manifest_path), "--data", str(data),
            "--data-root", str(tmp_path / "data"), "--out", str(tmp_path / "eda")]
    assert main(args) == 0
    assert "EDA report:" in capsys.readouterr().out
