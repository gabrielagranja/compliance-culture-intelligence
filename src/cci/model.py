"""Harassment factor model (OpenSpec change ``add-model-training``).

Binary classifier of declared exposure to harassment or bullying among OSH Pulse
2025 employees. The model is used only to identify, in aggregate, which working
conditions are associated with harassment. It never scores, classifies or
singles out people, and no individual prediction leaves ``data/models/``.

Flow: configuration -> dataset (approved source, population, target) ->
stratified 70/15/15 split fixed before any tuning -> baseline, logistic
regression and tree models tuned by cross-validated PR-AUC on the training
set -> selection and threshold on validation -> single final evaluation on
test (with Spain, errors and fairness) -> permutation importance, odds ratios
and ablation -> report, model card and aggregated panel output.
"""

from __future__ import annotations

import hashlib
import json
import platform
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping

import numpy as np
import pandas as pd
import sklearn
import yaml
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from cci.evaluation import CandidateEvaluation
from cci.storage import REPOSITORY_ROOT
from cci.transform import ValidatedDataset

DEFAULT_MODEL_ROOT = REPOSITORY_ROOT / "data" / "models"
FORBIDDEN_INPUTS = frozenset({"d2", "d1r1", "dx8", "uniqid", "w1", "w116"})
KNOWN_MODELS = ("logistic_regression", "random_forest", "gradient_boosting")
BASELINE = "baseline"

INTENDED_USE = (
    "Identificar, de forma agregada, qué condiciones de trabajo y de organización se asocian "
    "a la exposición declarada a acoso o intimidación, como apoyo a la revisión profesional."
)
EXCLUDED_USES = [
    "Puntuar, clasificar o señalar a personas.",
    "Fundamentar decisiones disciplinarias o sobre el empleo de nadie.",
    "Aplicarse a datos de empleados reales en el MVP (queda para un piloto con garantías).",
    "Interpretar las asociaciones como causas.",
]


class ModelError(ValueError):
    """Raised when the configuration or the data cannot support a valid experiment."""


# --- configuration -----------------------------------------------------------------


@dataclass(frozen=True)
class ModelConfig:
    raw: Mapping[str, Any]
    name: str
    source_id: str
    population_column: str
    population_values: tuple[str, ...]
    target_column: str
    positive: tuple[str, ...]
    negative: tuple[str, ...]
    features: tuple[str, ...]
    evaluation_only: tuple[str, ...]
    error_groups: Mapping[str, str]
    spain_column: str
    spain_value: str
    fractions: tuple[float, float, float]
    seed: int
    min_stratum: int
    cv_folds: int
    n_jobs: int
    bootstrap_resamples: int
    bootstrap_seed: int
    permutation_repeats: int
    permutation_seed: int
    recall_margin: float
    calibration_margin: float
    min_positives: int
    min_group_size: int
    ablation: tuple[str, ...]
    models: Mapping[str, Mapping[str, list[Any]]]

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> ModelConfig:
        try:
            split = data["split"]
            config = cls(
                raw=data,
                name=str(data["name"]),
                source_id=str(data["source_id"]),
                population_column=str(data["population"]["column"]),
                population_values=tuple(str(v) for v in data["population"]["values"]),
                target_column=str(data["target"]["column"]),
                positive=tuple(str(v) for v in data["target"]["positive"]),
                negative=tuple(str(v) for v in data["target"]["negative"]),
                features=tuple(str(v) for v in data["features"]),
                evaluation_only=tuple(str(v) for v in data.get("evaluation_only") or ()),
                error_groups=dict(data.get("error_groups") or {}),
                spain_column=str(data["spain"]["column"]),
                spain_value=str(data["spain"]["value"]),
                fractions=(float(split["train"]), float(split["validation"]), float(split["test"])),
                seed=int(split["seed"]),
                min_stratum=int(split.get("min_stratum", 10)),
                cv_folds=int(data.get("cv_folds", 5)),
                n_jobs=int(data.get("n_jobs", 1)),
                bootstrap_resamples=int(data["bootstrap"]["resamples"]),
                bootstrap_seed=int(data["bootstrap"]["seed"]),
                permutation_repeats=int(data["permutation"]["repeats"]),
                permutation_seed=int(data["permutation"]["seed"]),
                recall_margin=float(data["fairness"]["recall_margin"]),
                calibration_margin=float(data["fairness"]["calibration_margin"]),
                min_positives=int(data["fairness"]["min_positives"]),
                min_group_size=int(data.get("min_group_size", 30)),
                ablation=tuple(str(v) for v in data.get("ablation") or ()),
                models={str(k): dict(v or {}) for k, v in (data.get("models") or {}).items()},
            )
        except (KeyError, TypeError) as exc:
            raise ModelError(f"Incomplete model configuration: {exc}") from exc
        config._check()
        return config

    def _check(self) -> None:
        if not self.features:
            raise ModelError("The configuration declares no input features.")
        repeated = sorted({f for f in self.features if self.features.count(f) > 1})
        if repeated:
            raise ModelError(f"Repeated input features: {', '.join(repeated)}")
        forbidden = sorted(FORBIDDEN_INPUTS & set(self.features))
        if forbidden:
            raise ModelError(f"Input features not allowed (protected attributes, ids or weights): {', '.join(forbidden)}")
        if self.target_column in self.features:
            raise ModelError("The target cannot be an input feature.")
        if set(self.evaluation_only) & set(self.features):
            raise ModelError("Evaluation-only attributes cannot be input features.")
        if abs(sum(self.fractions) - 1.0) > 1e-9 or min(self.fractions) <= 0:
            raise ModelError("Split fractions must be positive and add up to 1.")
        unknown = sorted(set(self.models) - set(KNOWN_MODELS))
        if unknown or not self.models:
            raise ModelError(f"Declare models among {', '.join(KNOWN_MODELS)}; unknown: {', '.join(unknown)}")
        if not set(self.ablation) <= set(self.features):
            raise ModelError("Ablation features must be input features.")


def load_model_config(path: Path) -> ModelConfig:
    with Path(path).open(encoding="utf-8") as handle:
        return ModelConfig.from_dict(yaml.safe_load(handle) or {})


# --- dataset and split ---------------------------------------------------------------


@dataclass(frozen=True)
class PreparedData:
    X: pd.DataFrame
    y: np.ndarray
    meta: pd.DataFrame
    data_reference: str
    excluded_dont_know: int

    @property
    def prevalence(self) -> float:
        return float(self.y.mean())


def prepare_dataset(dataset: ValidatedDataset, evaluation: CandidateEvaluation, config: ModelConfig) -> PreparedData:
    if not evaluation.usable_for_indicators:
        raise ModelError(f"Source '{evaluation.source_id}' is not approved (status {evaluation.status.value}).")
    if len({config.source_id, evaluation.source_id, dataset.source_id}) != 1:
        raise ModelError("Configuration, evaluation and data refer to different sources.")
    frame = dataset.frame
    groups = [config.spain_column, *config.error_groups.values()]
    needed = {config.population_column, config.target_column, *config.features, *config.evaluation_only, *groups}
    if "uniqid" in frame.columns:
        needed.add("uniqid")
    missing = sorted(needed - set(frame.columns))
    if missing:
        raise ModelError(f"Validated data lacks columns: {', '.join(missing)}")

    text = frame[sorted(needed)].fillna("").astype(str).apply(lambda s: s.str.strip())
    population = text[text[config.population_column].isin(config.population_values)]
    target = population[config.target_column]
    known = target.isin(config.positive + config.negative)
    selected = population[known].reset_index(drop=True)
    y = selected[config.target_column].isin(config.positive).to_numpy(dtype=int)
    if y.sum() == 0 or y.sum() == len(y):
        raise ModelError("The target needs both classes.")
    meta_columns = sorted(({"uniqid"} & set(selected.columns)) | set(config.evaluation_only) | set(groups))
    return PreparedData(
        X=selected[list(config.features)].copy(),
        y=y,
        meta=selected[meta_columns].copy(),
        data_reference=dataset.reference,
        excluded_dont_know=int((~known).sum()),
    )


@dataclass(frozen=True)
class Split:
    train: np.ndarray
    validation: np.ndarray
    test: np.ndarray


def _strata(y: np.ndarray, country: pd.Series, minimum: int) -> np.ndarray:
    labels = pd.Series([f"{t}|{c}" for t, c in zip(y, country)])
    counts = labels.value_counts()
    small = labels.map(counts) < minimum
    labels[small] = [f"{t}|_pooled" for t in y[small.to_numpy()]]
    return labels.to_numpy()


def split_dataset(prepared: PreparedData, config: ModelConfig) -> Split:
    """Stratified train/validation/test split by target and country, fixed by a seed."""
    train_fraction, validation_fraction, test_fraction = config.fractions
    country = prepared.meta[config.spain_column].reset_index(drop=True)
    positions = np.arange(len(prepared.y))
    strata = _strata(prepared.y, country, config.min_stratum)
    train, rest = train_test_split(
        positions, test_size=validation_fraction + test_fraction, stratify=strata, random_state=config.seed
    )
    rest_strata = _strata(prepared.y[rest], country.iloc[rest].reset_index(drop=True), 2)
    validation, test = train_test_split(
        rest,
        test_size=test_fraction / (validation_fraction + test_fraction),
        stratify=rest_strata,
        random_state=config.seed,
    )
    return Split(np.sort(train), np.sort(validation), np.sort(test))


# --- models ---------------------------------------------------------------------------


def _pipeline(estimator: Any, features: tuple[str, ...]) -> Pipeline:
    encoder = ColumnTransformer(
        [("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False), list(features))]
    )
    return Pipeline([("encode", encoder), ("model", estimator)])


def _estimator(name: str, seed: int) -> Any:
    if name == BASELINE:
        return DummyClassifier(strategy="prior")
    if name == "logistic_regression":
        return LogisticRegression(class_weight="balanced", max_iter=5000)
    if name == "random_forest":
        return RandomForestClassifier(class_weight="balanced_subsample", random_state=seed, n_jobs=1)
    if name == "gradient_boosting":
        return HistGradientBoostingClassifier(class_weight="balanced", early_stopping=False, random_state=seed)
    raise ModelError(f"Unknown model '{name}'.")


@dataclass
class Candidate:
    name: str
    estimator: Pipeline
    best_params: dict[str, Any]
    cv_pr_auc: float | None
    validation_pr_auc: float


def fit_candidate(
    name: str, X: pd.DataFrame, y: np.ndarray, features: tuple[str, ...], config: ModelConfig
) -> tuple[Pipeline, dict[str, Any], float | None]:
    """Fit one model on the training data, tuning hyperparameters by cross-validated PR-AUC."""
    pipeline = _pipeline(_estimator(name, config.seed), features)
    grid = {f"model__{key}": list(values) for key, values in config.models.get(name, {}).items()}
    if not grid:
        pipeline.fit(X, y)
        return pipeline, {}, None
    search = GridSearchCV(
        pipeline,
        grid,
        scoring="average_precision",
        cv=StratifiedKFold(config.cv_folds, shuffle=True, random_state=config.seed),
        n_jobs=config.n_jobs,
        refit=True,
    )
    search.fit(X, y)
    params = {key.removeprefix("model__"): value for key, value in search.best_params_.items()}
    return search.best_estimator_, params, float(search.best_score_)


def _probabilities(estimator: Pipeline, X: pd.DataFrame) -> np.ndarray:
    return estimator.predict_proba(X)[:, 1]


def train_candidates(prepared: PreparedData, split: Split, config: ModelConfig) -> dict[str, Candidate]:
    """Fit the baseline and every configured model using only training (and validation to score)."""
    X_train, y_train = prepared.X.iloc[split.train], prepared.y[split.train]
    X_val, y_val = prepared.X.iloc[split.validation], prepared.y[split.validation]
    candidates = {}
    for name in (BASELINE, *config.models):
        estimator, params, cv_score = fit_candidate(name, X_train, y_train, config.features, config)
        validation = float(average_precision_score(y_val, _probabilities(estimator, X_val)))
        candidates[name] = Candidate(name, estimator, params, cv_score, validation)
    return candidates


def select_model(candidates: Mapping[str, Candidate]) -> str:
    """Best validation PR-AUC among models that beat the baseline; baseline if none does."""
    baseline = candidates[BASELINE].validation_pr_auc
    better = {n: c for n, c in candidates.items() if n != BASELINE and c.validation_pr_auc > baseline}
    if not better:
        return BASELINE
    return max(better, key=lambda n: (better[n].validation_pr_auc, n))


def choose_threshold(y: np.ndarray, probabilities: np.ndarray) -> float:
    """Threshold that maximises F1 on the validation set."""
    precision, recall, thresholds = precision_recall_curve(y, probabilities)
    with np.errstate(divide="ignore", invalid="ignore"):
        f1 = np.where(precision + recall > 0, 2 * precision * recall / (precision + recall), 0.0)
    if len(thresholds) == 0:
        return 0.5
    return float(thresholds[int(np.argmax(f1[:-1]))])


# --- evaluation ---------------------------------------------------------------------------


def bootstrap_pr_auc(y: np.ndarray, probabilities: np.ndarray, resamples: int, seed: int) -> tuple[float, float] | None:
    generator = np.random.default_rng(seed)
    scores = []
    for _ in range(resamples):
        sample = generator.integers(0, len(y), len(y))
        if 0 < y[sample].sum() < len(sample):
            scores.append(average_precision_score(y[sample], probabilities[sample]))
    if not scores:
        return None
    return float(np.percentile(scores, 2.5)), float(np.percentile(scores, 97.5))


def evaluate(y: np.ndarray, probabilities: np.ndarray, threshold: float, config: ModelConfig) -> dict[str, Any]:
    predicted = (probabilities >= threshold).astype(int)
    both = 0 < y.sum() < len(y)
    tn, fp, fn, tp = confusion_matrix(y, predicted, labels=[0, 1]).ravel()
    return {
        "n": int(len(y)),
        "positives": int(y.sum()),
        "prevalence": float(y.mean()),
        "pr_auc": float(average_precision_score(y, probabilities)) if both else None,
        "pr_auc_ci95": bootstrap_pr_auc(y, probabilities, config.bootstrap_resamples, config.bootstrap_seed) if both else None,
        "roc_auc": float(roc_auc_score(y, probabilities)) if both else None,
        "brier": float(brier_score_loss(y, probabilities)),
        "threshold": threshold,
        "precision": float(precision_score(y, predicted, zero_division=0)),
        "recall": float(recall_score(y, predicted, zero_division=0)),
        "f1": float(f1_score(y, predicted, zero_division=0)),
        "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


CALIBRATION_CAUSE = "la ponderación de clases equilibrada del entrenamiento"


def calibration_summary(n: int, positives: int, brier: float, mean_probability: float, train_prevalence: float) -> dict[str, Any]:
    """Calibration against a reference predictor that gives every case the training prevalence.

    The reference Brier on the evaluated set depends only on its counts, so it is exact from
    aggregates: rate·(1−p)² + (1−rate)·p². Nothing here fits anything on the evaluated set.
    """
    def es(value: float, digits: int) -> str:
        return f"{value:.{digits}f}".replace(".", ",")

    rate = positives / n
    reference = rate * (1 - train_prevalence) ** 2 + (1 - rate) * train_prevalence**2
    worse = brier > reference
    ratio = mean_probability / rate if rate else None
    notice = (
        f"Las probabilidades del modelo no son estimaciones de riesgo individual. Su Brier ({es(brier, 4)}) es peor que el de asignar "
        f"a todos la prevalencia de entrenamiento ({es(reference, 4)}), y su probabilidad media ({es(mean_probability, 3)}) "
        f"multiplica por {es(ratio, 1)} la tasa observada ({es(rate, 3)}) por {CALIBRATION_CAUSE}. Solo se usan el orden "
        "relativo y los factores asociados."
        if worse and ratio
        else "Calibración no peor que la referencia; aun así, las probabilidades no se usan para valorar a nadie."
    )
    return {
        "train_prevalence": train_prevalence,
        "brier": brier,
        "brier_reference": reference,
        "brier_skill_score": 1 - brier / reference if reference else None,
        "mean_probability": mean_probability,
        "observed_rate": rate,
        "worse_than_reference": worse,
        "notice": notice,
    }


def insufficient_sample(positives: int, min_positives: int) -> bool:
    """The same rule the fairness comparison applies: fewer positives than ``min_positives``."""
    return positives < min_positives


def group_metrics(
    y: np.ndarray, probabilities: np.ndarray, threshold: float, groups: pd.Series, minimum: int, min_positives: int = 20
) -> list[dict[str, Any]]:
    """Per-group error profile; groups smaller than ``minimum`` are not reported."""
    predicted = (probabilities >= threshold).astype(int)
    rows = []
    for value in sorted(groups.unique(), key=str):
        mask = (groups == value).to_numpy()
        if mask.sum() < minimum:
            continue
        positives = int(y[mask].sum())
        rows.append(
            {
                "group": value,
                "n": int(mask.sum()),
                "positives": positives,
                "insufficient_sample": insufficient_sample(positives, min_positives),
                "recall": float(recall_score(y[mask], predicted[mask], zero_division=0)) if positives else None,
                "precision": float(precision_score(y[mask], predicted[mask], zero_division=0)) if predicted[mask].sum() else None,
                "predicted_rate": float(predicted[mask].mean()),
                "observed_rate": float(y[mask].mean()),
                "mean_probability": float(probabilities[mask].mean()),
            }
        )
    return rows


def fairness_flags(rows: list[dict[str, Any]], config: ModelConfig) -> dict[str, Any]:
    """Compare recall and calibration gap between groups with enough positives."""
    eligible = [row for row in rows if row["positives"] >= config.min_positives and row["recall"] is not None]
    if len(eligible) < 2:
        return {"recall_gap": None, "calibration_gap": None, "flagged": False, "groups_compared": len(eligible)}
    recalls = [row["recall"] for row in eligible]
    gaps = [row["mean_probability"] - row["observed_rate"] for row in eligible]
    recall_gap = max(recalls) - min(recalls)
    calibration_gap = max(gaps) - min(gaps)
    return {
        "recall_gap": recall_gap,
        "calibration_gap": calibration_gap,
        "flagged": recall_gap > config.recall_margin or calibration_gap > config.calibration_margin,
        "groups_compared": len(eligible),
    }


def permutation_factors(estimator: Pipeline, X: pd.DataFrame, y: np.ndarray, config: ModelConfig) -> list[dict[str, Any]]:
    result = permutation_importance(
        estimator,
        X,
        y,
        scoring="average_precision",
        n_repeats=config.permutation_repeats,
        random_state=config.permutation_seed,
        n_jobs=config.n_jobs,
    )
    rows = [
        {"feature": feature, "importance": float(mean), "std": float(std)}
        for feature, mean, std in zip(X.columns, result.importances_mean, result.importances_std)
    ]
    return sorted(rows, key=lambda row: -row["importance"])


def odds_ratios(estimator: Pipeline) -> list[dict[str, Any]]:
    """Odds ratios of a fitted logistic regression pipeline, one per encoded category."""
    names = estimator.named_steps["encode"].get_feature_names_out()
    coefficients = estimator.named_steps["model"].coef_[0]
    rows = []
    for name, coefficient in zip(names, coefficients):
        column, _, code = name.removeprefix("onehot__").rpartition("_")
        rows.append({"feature": column, "category": code, "odds_ratio": float(np.exp(coefficient))})
    return sorted(rows, key=lambda row: -abs(np.log(row["odds_ratio"])))


# --- full experiment -----------------------------------------------------------------------


@dataclass
class TrainingResult:
    run_id: str
    directory: Path
    selected: str
    threshold: float
    candidates: dict[str, dict[str, Any]]
    test: dict[str, Any]
    spain: dict[str, Any]
    errors: dict[str, list[dict[str, Any]]]
    fairness: dict[str, dict[str, Any]]
    factors: list[dict[str, Any]]
    odds: list[dict[str, Any]]
    ablation: dict[str, Any]
    split_sizes: dict[str, int]
    extra: dict[str, Any] = field(default_factory=dict)


def _versions() -> dict[str, str]:
    return {
        "python": platform.python_version(),
        "scikit-learn": sklearn.__version__,
        "numpy": np.__version__,
        "pandas": pd.__version__,
    }


def run_identifier(config: ModelConfig, data_reference: str) -> str:
    payload = json.dumps(
        {"config": config.raw, "data": data_reference, "versions": _versions()}, sort_keys=True, default=str
    )
    return f"{config.name}-{hashlib.sha256(payload.encode('utf-8')).hexdigest()[:12]}"


def run_training(
    dataset: ValidatedDataset,
    evaluation: CandidateEvaluation,
    config: ModelConfig,
    root: Path = DEFAULT_MODEL_ROOT,
) -> TrainingResult:
    prepared = prepare_dataset(dataset, evaluation, config)
    split = split_dataset(prepared, config)
    candidates = train_candidates(prepared, split, config)
    selected = select_model(candidates)
    model = candidates[selected].estimator

    X_val, y_val = prepared.X.iloc[split.validation], prepared.y[split.validation]
    threshold = choose_threshold(y_val, _probabilities(model, X_val))

    # Final evaluation: the only use of the test set.
    X_test, y_test = prepared.X.iloc[split.test], prepared.y[split.test]
    meta_test = prepared.meta.iloc[split.test].reset_index(drop=True)
    p_test = _probabilities(model, X_test)
    test = evaluate(y_test, p_test, threshold, config)
    test["baseline_pr_auc"] = float(average_precision_score(y_test, _probabilities(candidates[BASELINE].estimator, X_test)))
    spain_mask = (meta_test[config.spain_column] == config.spain_value).to_numpy()
    spain = evaluate(y_test[spain_mask], p_test[spain_mask], threshold, config) if spain_mask.any() else {"n": 0}
    test["calibration"] = calibration_summary(test["n"], test["positives"], test["brier"], float(p_test.mean()),
                                              float(prepared.y[split.train].mean()))
    spain["insufficient_sample"] = insufficient_sample(spain.get("positives", 0), config.min_positives)

    errors = {
        label: group_metrics(y_test, p_test, threshold, meta_test[column], config.min_group_size, config.min_positives)
        for label, column in config.error_groups.items()
    }
    fairness = {}
    for column in config.evaluation_only:
        rows = group_metrics(y_test, p_test, threshold, meta_test[column], config.min_group_size, config.min_positives)
        fairness[column] = {"groups": rows, **fairness_flags(rows, config)}

    factors = permutation_factors(model, X_val, y_val, config) if selected != BASELINE else []
    odds = odds_ratios(candidates["logistic_regression"].estimator) if "logistic_regression" in candidates else []

    ablation: dict[str, Any] = {"removed": list(config.ablation)}
    if config.ablation and selected != BASELINE:
        reduced = tuple(f for f in config.features if f not in config.ablation)
        X_train = prepared.X.iloc[split.train][list(reduced)]
        estimator, params, _ = fit_candidate(selected, X_train, prepared.y[split.train], reduced, config)
        ablation.update(
            {
                "model": selected,
                "params": params,
                "validation_pr_auc": float(average_precision_score(y_val, _probabilities(estimator, X_val[list(reduced)]))),
                "test_pr_auc": float(average_precision_score(y_test, _probabilities(estimator, X_test[list(reduced)]))),
                "full_validation_pr_auc": candidates[selected].validation_pr_auc,
                "full_test_pr_auc": test["pr_auc"],
            }
        )

    run_id = run_identifier(config, prepared.data_reference)
    result = TrainingResult(
        run_id=run_id,
        directory=Path(root) / run_id,
        selected=selected,
        threshold=threshold,
        candidates={
            name: {"best_params": c.best_params, "cv_pr_auc": c.cv_pr_auc, "validation_pr_auc": c.validation_pr_auc}
            for name, c in candidates.items()
        },
        test=test,
        spain=spain,
        errors=errors,
        fairness=fairness,
        factors=factors,
        odds=odds,
        ablation=ablation,
        split_sizes={"train": len(split.train), "validation": len(split.validation), "test": len(split.test)},
        extra={
            "data_reference": prepared.data_reference,
            "excluded_dont_know": prepared.excluded_dont_know,
            "prevalence": prepared.prevalence,
            "n": int(len(prepared.y)),
            "versions": _versions(),
        },
    )
    from cci.model_report import write_artifacts  # local import keeps plotting optional

    write_artifacts(result, config, model, prepared, split, p_test, y_test, y_val, _probabilities(model, X_val))
    return result
