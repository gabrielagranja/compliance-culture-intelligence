"""Harassment factor model: configuration, data, split, training, evaluation and artifacts.

Synthetic OSH-like data with a known signal: harassment is driven by third-party
violence (b1_2) and, less, by poor communication (b1_4). No real microdata.
"""

import copy
import json
import random
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
import pyreadstat
import pytest
import yaml

from cci.cli import main
from cci.evaluation import CRITERIA, CandidateEvaluation, CriterionAssessment
from cci.ingest import load_raw
from cci.manifest import load_manifest
from cci.model import (
    BASELINE,
    ModelConfig,
    ModelError,
    bootstrap_pr_auc,
    choose_threshold,
    fairness_flags,
    load_model_config,
    prepare_dataset,
    run_training,
    select_model,
    split_dataset,
    train_candidates,
)
from cci.storage import DataLayout
from cci.transform import build_validated
from test_weighted_sources import _synthetic_osh

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "models" / "harassment-v1.yaml"
MANIFEST = ROOT / "sources" / "osh_pulse_2025" / "manifest.yaml"


def _evaluation(approved=True):
    criteria = {name: CriterionAssessment(met=True, evidence=f"{name} ok") for name in CRITERIA}
    evaluation = CandidateEvaluation("osh_pulse_2025", "Synthetic OSH", "https://example.org", "2026-12-03", criteria)
    return evaluation.approve("test") if approved else evaluation


def _fast_config(**changes):
    data = copy.deepcopy(yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8")))
    data.update(
        cv_folds=3,
        n_jobs=1,
        bootstrap={"resamples": 50, "seed": 7},
        permutation={"repeats": 2, "seed": 11},
        fairness={"recall_margin": 0.10, "calibration_margin": 0.05, "min_positives": 5},
        min_group_size=10,
        models={
            "logistic_regression": {"C": [1.0]},
            "random_forest": {"n_estimators": [40], "max_depth": [6], "min_samples_leaf": [5]},
            "gradient_boosting": {"learning_rate": [0.1], "max_depth": [3], "max_iter": [60]},
        },
    )
    data.update(changes)
    return ModelConfig.from_dict(data)


def _synthetic_frame(rows=1600, seed=3):
    frame = _synthetic_osh(load_manifest(MANIFEST), rows=rows, seed=seed)
    generator = random.Random(seed)
    frame["dx5a"] = [generator.choice([1.0, 2.0, 2.0, 3.0]) for _ in range(rows)]
    frame["isocntry"] = [generator.choice(["ES", "FR", "DE", "IT"]) for _ in range(rows)]
    frame["eu27"] = 1.0
    target = []
    for violence, communication in zip(frame["b1_2"], frame["b1_4"]):
        probability = 0.03 + (0.45 if violence == 1.0 else 0.0) + (0.15 if communication == 1.0 else 0.0)
        draw = generator.random()
        target.append(98.0 if draw > 0.99 else (1.0 if draw < probability else 2.0))
    frame["b1_3"] = target
    return frame


@pytest.fixture(scope="module")
def dataset(tmp_path_factory):
    directory = tmp_path_factory.mktemp("model")
    data = directory / "osh.sav"
    pyreadstat.write_sav(_synthetic_frame(), str(data))
    layout = DataLayout(directory / "data")
    return build_validated(load_raw(data, MANIFEST, layout), layout)


@pytest.fixture(scope="module")
def trained(dataset, tmp_path_factory):
    return run_training(dataset, _evaluation(), _fast_config(), tmp_path_factory.mktemp("runs"))


# --- configuration ----------------------------------------------------------------------


def test_versioned_configuration_loads():
    config = load_model_config(CONFIG_PATH)
    assert config.target_column == "b1_3"
    assert config.fractions == (0.70, 0.15, 0.15)
    assert "b1_2" in config.features and "d2" not in config.features


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"features": ["b1_1", "d2"]}, "not allowed"),
        ({"features": ["b1_1", "w1"]}, "not allowed"),
        ({"features": ["b1_1", "b1_3"]}, "target"),
        ({"split": {"train": 0.8, "validation": 0.15, "test": 0.15, "seed": 1}}, "add up to 1"),
        ({"models": {"neural_net": {}}}, "unknown"),
        ({"ablation": ["d2"]}, "Ablation"),
    ],
)
def test_invalid_configurations_fail(change, message):
    with pytest.raises(ModelError, match=message):
        _fast_config(**change)


# --- data and split -----------------------------------------------------------------------


def test_dataset_keeps_employees_with_known_target(dataset):
    prepared = prepare_dataset(dataset, _evaluation(), _fast_config())
    employees = dataset.frame[dataset.frame["dx5a"].isin(["2", "3"])]
    assert len(prepared.y) + prepared.excluded_dont_know == len(employees)
    assert prepared.excluded_dont_know == int((employees["b1_3"] == "98").sum())
    assert set(prepared.X.columns) == set(_fast_config().features)
    assert "d2" not in prepared.X.columns and "d2" in prepared.meta.columns


def test_unapproved_source_is_not_trained(dataset):
    with pytest.raises(ModelError, match="not approved"):
        prepare_dataset(dataset, _evaluation(approved=False), _fast_config())


def test_split_is_reproducible_disjoint_and_stratified(dataset):
    config = _fast_config()
    prepared = prepare_dataset(dataset, _evaluation(), config)
    first, second = split_dataset(prepared, config), split_dataset(prepared, config)
    for name in ("train", "validation", "test"):
        assert np.array_equal(getattr(first, name), getattr(second, name))
    sets = [set(first.train), set(first.validation), set(first.test)]
    assert not (sets[0] & sets[1] or sets[0] & sets[2] or sets[1] & sets[2])
    assert sum(len(s) for s in sets) == len(prepared.y)
    assert len(first.train) == pytest.approx(0.70 * len(prepared.y), abs=2)
    prevalences = [prepared.y[getattr(first, name)].mean() for name in ("train", "validation", "test")]
    assert max(prevalences) - min(prevalences) < 0.03


def test_test_set_does_not_influence_selection_or_threshold(dataset):
    config = _fast_config()
    prepared = prepare_dataset(dataset, _evaluation(), config)
    split = split_dataset(prepared, config)

    def selection(prep):
        candidates = train_candidates(prep, split, config)
        name = select_model(candidates)
        X_val = prep.X.iloc[split.validation]
        threshold = choose_threshold(prep.y[split.validation], candidates[name].estimator.predict_proba(X_val)[:, 1])
        return name, round(threshold, 10)

    altered_y = prepared.y.copy()
    altered_y[split.test] = 1 - altered_y[split.test]
    assert selection(prepared) == selection(replace(prepared, y=altered_y))


# --- training and evaluation ---------------------------------------------------------------


def test_models_beat_the_baseline_and_find_the_signal(trained):
    assert trained.selected != BASELINE
    baseline = trained.candidates[BASELINE]["validation_pr_auc"]
    assert trained.candidates[trained.selected]["validation_pr_auc"] > baseline
    assert trained.test["pr_auc"] > trained.test["baseline_pr_auc"]
    assert trained.factors[0]["feature"] == "b1_2"


def test_ablation_without_the_driver_loses_performance(trained):
    assert trained.ablation["removed"] == ["b1_2"]
    assert trained.ablation["validation_pr_auc"] < trained.ablation["full_validation_pr_auc"]


def test_report_has_spain_errors_fairness_and_interval(trained):
    assert trained.spain["n"] > 0
    low, high = trained.test["pr_auc_ci95"]
    assert low <= trained.test["pr_auc"] <= high
    assert set(trained.errors) == {"country", "sector", "size"}
    assert set(trained.fairness) == {"d2", "d1r1"}
    assert trained.odds and trained.odds[0]["odds_ratio"] > 0


def test_artifacts_and_panel_output_have_no_individual_data(trained):
    directory = trained.directory
    for name in ("config.json", "metrics.json", "split_ids.json", "report.md", "model_card.md", "panel.json", "model.joblib"):
        assert (directory / name).exists(), name
    panel_text = (directory / "panel.json").read_text(encoding="utf-8")
    panel = json.loads(panel_text)
    assert "uniqid" not in panel_text
    assert set(panel["metrics"]) >= {"pr_auc", "pr_auc_ci95", "baseline_pr_auc"}
    assert all(set(factor) == {"factor", "importance"} for factor in panel["associated_factors"])
    ids = json.loads((directory / "split_ids.json").read_text(encoding="utf-8"))
    assert not (set(ids["train"]) & set(ids["test"]) or set(ids["validation"]) & set(ids["test"]))
    card = (directory / "model_card.md").read_text(encoding="utf-8")
    assert "Usos excluidos" in card and "Puntuar, clasificar o señalar a personas." in card


def test_repeating_the_run_reproduces_the_metrics(dataset, trained, tmp_path):
    again = run_training(dataset, _evaluation(), _fast_config(), tmp_path)
    assert again.run_id == trained.run_id
    assert again.test == trained.test
    assert again.selected == trained.selected


# --- helpers -------------------------------------------------------------------------------


def test_threshold_maximises_f1():
    y = np.array([0, 0, 1, 1])
    probabilities = np.array([0.1, 0.4, 0.35, 0.8])
    assert choose_threshold(y, probabilities) == pytest.approx(0.35)


def test_bootstrap_interval_contains_the_estimate():
    generator = np.random.default_rng(0)
    y = generator.integers(0, 2, 300)
    probabilities = np.clip(y * 0.4 + generator.random(300) * 0.6, 0, 1)
    low, high = bootstrap_pr_auc(y, probabilities, 200, 1)
    assert low < high


def test_fairness_flags_a_gap_above_the_margin():
    config = _fast_config()
    rows = [
        {"group": "1", "positives": 30, "recall": 0.80, "mean_probability": 0.30, "observed_rate": 0.10},
        {"group": "2", "positives": 30, "recall": 0.55, "mean_probability": 0.31, "observed_rate": 0.10},
        {"group": "3", "positives": 2, "recall": 0.00, "mean_probability": 0.9, "observed_rate": 0.0},
    ]
    flags = fairness_flags(rows, config)
    assert flags["groups_compared"] == 2
    assert flags["recall_gap"] == pytest.approx(0.25)
    assert flags["flagged"]


def test_cli_train(tmp_path, capsys):
    frame = _synthetic_frame(rows=900, seed=5)
    data = tmp_path / "osh.sav"
    pyreadstat.write_sav(frame, str(data))
    config = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))
    config.update(cv_folds=3, n_jobs=1, bootstrap={"resamples": 20, "seed": 7}, permutation={"repeats": 1, "seed": 11},
                  min_group_size=10, fairness={"recall_margin": 0.1, "calibration_margin": 0.05, "min_positives": 5},
                  models={"logistic_regression": {"C": [1.0]}})
    config_path = tmp_path / "config.yaml"
    config_path.write_text(yaml.safe_dump(config), encoding="utf-8")
    evaluation = tmp_path / "evaluation.yaml"
    from dataclasses import replace

    from cci.evaluation import save_evaluation
    from cci.ingest import sha256_file

    save_evaluation(replace(_evaluation(), approved_file_sha256=sha256_file(data)), evaluation)
    args = ["train", "--config", str(config_path), "--manifest", str(MANIFEST), "--data", str(data),
            "--evaluation", str(evaluation), "--data-root", str(tmp_path / "data"), "--out", str(tmp_path / "runs")]
    assert main(args) == 0
    output = capsys.readouterr().out
    assert "Selected model: logistic_regression" in output and "Report:" in output
