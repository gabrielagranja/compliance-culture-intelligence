"""Methodological notices of the model without retraining (improve-model-evaluation-reporting 1.1-1.5)."""

import json

import numpy as np
import pytest
from sklearn.metrics import brier_score_loss

from cci.model import calibration_summary, insufficient_sample
from cci.model_report import backfill_notices


def test_reference_brier_is_exact_from_counts():
    y = np.array([1] * 267 + [0] * (3563 - 267))
    prevalence = 1278 / 16622
    summary = calibration_summary(3563, 267, 0.1505, 0.345, prevalence)
    assert summary["brier_reference"] == pytest.approx(brier_score_loss(y, np.full(len(y), prevalence)))
    assert summary["brier_reference"] == pytest.approx(0.0693, abs=5e-5)  # documented value
    assert summary["brier_skill_score"] < 0 and summary["worse_than_reference"]
    assert "no son estimaciones de riesgo individual" in summary["notice"] and "4,6" in summary["notice"]


def test_well_calibrated_model_is_not_flagged():
    summary = calibration_summary(1000, 100, 0.05, 0.1, 0.1)
    assert not summary["worse_than_reference"] and summary["brier_skill_score"] > 0


def test_sample_rule_is_the_fairness_minimum():
    assert insufficient_sample(13, 20) and not insufficient_sample(20, 20)


def run(tmp_path):
    countries = [{"group": "ES", "n": 126, "positives": 13, "mean_probability": 0.3},
                 {"group": "FR", "n": 74, "positives": 7, "mean_probability": 0.4}]
    metrics = {"test": {"n": 200, "positives": 20, "brier": 0.15, "pr_auc": 0.25, "roc_auc": 0.76},
               "spain": {"n": 126, "positives": 13, "pr_auc": 0.28},
               "errors": {"country": countries},
               "fairness": {"d2": {"groups": [{"group": "1", "n": 200, "positives": 20}], "flagged": False}}}
    config = {"fairness": {"min_positives": 20}, "split_sizes": {"train": 1000}}
    panel = {"metrics": {"pr_auc": 0.25}, "spain": {"n": 126, "positives": 13}, "limitations": ["Encuesta transversal."]}
    for name, payload in (("metrics.json", metrics), ("config.json", config), ("panel.json", panel)):
        (tmp_path / name).write_text(json.dumps(payload), encoding="utf-8")
    return tmp_path


def test_backfill_adds_notices_and_keeps_discrimination(tmp_path):
    directory = run(tmp_path)
    calibration = backfill_notices(directory, train_positives=100)
    assert calibration["mean_probability"] == pytest.approx((126 * 0.3 + 74 * 0.4) / 200)
    metrics = json.loads((directory / "metrics.json").read_text(encoding="utf-8"))
    panel = json.loads((directory / "panel.json").read_text(encoding="utf-8"))
    assert metrics["test"]["pr_auc"] == 0.25 and panel["metrics"] == {"pr_auc": 0.25}
    assert metrics["spain"]["insufficient_sample"] and panel["spain"]["insufficient_sample"]
    assert [r["insufficient_sample"] for r in metrics["errors"]["country"]] == [True, True]
    assert panel["calibration"]["worse_than_reference"] and panel["min_positives"] == 20
    assert "probabilidad para valorar" in panel["allowed_reading"]
    # Idempotent: running it again does not duplicate the notices.
    backfill_notices(directory, train_positives=100)
    limitations = json.loads((directory / "panel.json").read_text(encoding="utf-8"))["limitations"]
    assert len(limitations) == 3 and limitations[0] == "Encuesta transversal."


def test_backfill_refuses_partial_country_coverage(tmp_path):
    directory = run(tmp_path)
    metrics = json.loads((directory / "metrics.json").read_text(encoding="utf-8"))
    metrics["errors"]["country"].pop()
    (directory / "metrics.json").write_text(json.dumps(metrics), encoding="utf-8")
    with pytest.raises(ValueError):
        backfill_notices(directory, train_positives=100)
