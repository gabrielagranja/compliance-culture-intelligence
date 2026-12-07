"""Artifacts of a harassment factor model run: report, model card and panel output.

Everything is written to ``data/models/<run id>/`` (outside version control):

    config.json      resolved configuration, data reference, versions and split sizes
    metrics.json     candidates, test and Spain metrics, errors, fairness, factors, ablation
    split_ids.json   uniqid of each split, to audit that they do not overlap
    report.md        human-readable evaluation report with figures
    model_card.md    intended use, excluded uses, data, metrics, fairness, limitations
    panel.json       aggregated output for the panel: no ids, no individual predictions
    model.joblib     the selected fitted pipeline
    figures/*.png
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING, Any

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from sklearn.calibration import calibration_curve  # noqa: E402
from sklearn.metrics import precision_recall_curve  # noqa: E402

from cci.eda import NAVY, GREY, OSH_LABELS  # noqa: E402

if TYPE_CHECKING:  # pragma: no cover
    from cci.model import ModelConfig, PreparedData, Split, TrainingResult

FEATURE_LABELS = {
    **OSH_LABELS,
    "a1_1": "Tecnología digital: más carga de trabajo",
    "a1_2": "Tecnología digital: marca el ritmo",
    "a1_3": "Tecnología digital: menos margen de decisión",
    "a1_4": "Tecnología digital: aislamiento",
    "a1_5": "Tecnología digital: tareas triviales",
    "a1_6": "Tecnología digital: menos uso de capacidades",
    "dx5a": "Tipo de contrato",
    "dx5b": "Funciones de supervisión",
    "dx5c": "Tipo de trabajo",
    "dx5d": "Sector",
    "dx5e": "Trabajo en plataformas",
    "dx5f": "Tamaño del centro de trabajo",
    "dx6": "Lugar de trabajo principal",
    "isocntry": "País",
}
MODEL_LABELS = {
    "baseline": "Línea base (prevalencia)",
    "logistic_regression": "Regresión logística",
    "random_forest": "Random forest",
    "gradient_boosting": "Gradient boosting",
}
GROUP_LABELS = {
    "d2": {"1": "Hombre", "2": "Mujer", "3": "Otra forma / prefiere no decirlo"},
    "d1r1": {"1": "15-24", "2": "25-39", "3": "40-54", "4": "55+"},
    "dx5f": {"1": "1-9", "2": "10-49", "3": "50-249", "4": "250-499", "5": "500+", "6": "Sin empleados", "98": "No sabe"},
}


def _fmt(value: Any, digits: int = 3) -> str:
    if value is None:
        return "—"
    if isinstance(value, float):
        return f"{value:.{digits}f}"
    return str(value)


def _table(header: list[str], rows: list[list[Any]], digits: int = 3) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "| " + " | ".join("---" for _ in header) + " |"]
    lines += ["| " + " | ".join(_fmt(cell, digits) for cell in row) + " |" for row in rows]
    return lines + [""]


def _json(path: Path, data: Any) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=float) + "\n", encoding="utf-8", newline="\n")


def _figures(directory: Path, result: "TrainingResult", y_test, p_test, y_val, p_val) -> None:
    figures = directory / "figures"
    figures.mkdir(parents=True, exist_ok=True)

    figure, axis = plt.subplots(figsize=(6, 4.5))
    precision, recall, _ = precision_recall_curve(y_test, p_test)
    axis.plot(recall, precision, color=NAVY, label=f"{MODEL_LABELS[result.selected]} (PR-AUC {result.test['pr_auc']:.3f})")
    axis.axhline(result.test["prevalence"], color=GREY, linestyle="--", label=f"Línea base ({result.test['prevalence']:.3f})")
    axis.set_xlabel("Recall")
    axis.set_ylabel("Precisión")
    axis.legend(frameon=False)
    figure.savefig(figures / "pr_curve.png", dpi=150, bbox_inches="tight", metadata={"Software": None})
    plt.close(figure)

    figure, axis = plt.subplots(figsize=(6, 4.5))
    observed, predicted = calibration_curve(y_test, p_test, n_bins=10, strategy="quantile")
    axis.plot([0, 1], [0, 1], color=GREY, linestyle="--", label="Calibración perfecta")
    axis.plot(predicted, observed, marker="o", color=NAVY, label="Modelo")
    axis.set_xlabel("Probabilidad predicha (media por decil)")
    axis.set_ylabel("Frecuencia observada de acoso")
    axis.legend(frameon=False)
    figure.savefig(figures / "calibration.png", dpi=150, bbox_inches="tight", metadata={"Software": None})
    plt.close(figure)

    top = result.factors[:12]
    if top:
        figure, axis = plt.subplots(figsize=(7, 0.4 * len(top) + 1))
        axis.barh([FEATURE_LABELS.get(r["feature"], r["feature"]) for r in top], [r["importance"] for r in top],
                  xerr=[r["std"] for r in top], color=NAVY)
        axis.invert_yaxis()
        axis.set_xlabel("Descenso de PR-AUC al permutar la variable (validación)")
        figure.savefig(figures / "importance.png", dpi=150, bbox_inches="tight", metadata={"Software": None})
        plt.close(figure)


def _limitations(result: "TrainingResult") -> list[str]:
    notes = [
        "Encuesta transversal y autodeclarada: las asociaciones no son causas y la variable objetivo y las "
        "variables de entrada comparten método (sesgo de método común).",
        "El modelo describe a la muestra de asalariados de la encuesta (sin ponderar), no a una organización concreta.",
        "Los modelos con pesos de clase equilibrados sobreestiman la probabilidad: el valor absoluto no es un riesgo "
        "individual y la calibración se muestra solo como diagnóstico.",
    ]
    for column, info in result.fairness.items():
        if info.get("flagged"):
            notes.append(
                f"Diferencia entre grupos de `{column}` mayor que el margen declarado "
                f"(recall {_fmt(info['recall_gap'], 2)}, calibración {_fmt(info['calibration_gap'], 2)})."
            )
    calibration = result.test.get("calibration")
    if calibration and calibration["worse_than_reference"]:
        notes.append(calibration["notice"])
    if result.spain.get("insufficient_sample"):
        notes.append(SPAIN_NOTICE.format(n=result.spain.get("n", 0), positives=result.spain.get("positives", 0),
                                         minimum=MIN_POSITIVES_LABEL))
    if result.selected == "baseline":
        notes.append("Ningún modelo superó a la línea base en validación.")
    return notes


MIN_POSITIVES_LABEL = "del mínimo de positivos fijado para comparar grupos"
SPAIN_NOTICE = ("Muestra insuficiente en España ({n} casos, {positives} positivos, por debajo {minimum}): sus "
                "métricas no permiten conclusiones.")
ALLOWED_READING = ("Lectura permitida: capacidad de discriminación y orden relativo de los factores asociados, en "
                   "conjunto. Nunca una probabilidad para valorar a una persona, un área o una empresa.")


def panel_notices(calibration: dict, min_positives: int) -> dict:
    """What the panel may show of the calibration, and the reading it allows (no probability as risk)."""
    keys = ("brier", "brier_reference", "brier_skill_score", "mean_probability", "observed_rate", "worse_than_reference", "notice")
    return {"calibration": {k: calibration[k] for k in keys}, "min_positives": min_positives, "allowed_reading": ALLOWED_READING}


def backfill_notices(run_dir: Path, train_positives: int) -> dict:
    """Add the calibration and sample-size notices to an existing run **without retraining**.

    Exact from the stored aggregates: the reference Brier from the test counts and the training
    prevalence (``train_positives`` over the stored training size); the mean probability from the
    per-country groups, which must cover the whole test set. Discrimination metrics are untouched.
    """
    from cci.model import calibration_summary, insufficient_sample

    run_dir = Path(run_dir)
    metrics = json.loads((run_dir / "metrics.json").read_text(encoding="utf-8"))
    config = json.loads((run_dir / "config.json").read_text(encoding="utf-8"))
    panel = json.loads((run_dir / "panel.json").read_text(encoding="utf-8"))
    test, minimum = metrics["test"], int(config["fairness"]["min_positives"])
    countries = metrics["errors"]["country"]
    if sum(r["n"] for r in countries) != test["n"]:
        raise ValueError("Los grupos por país no cubren todo el conjunto de prueba: no se puede calcular la media exacta.")
    mean_probability = sum(r["n"] * r["mean_probability"] for r in countries) / test["n"]
    train_n = int(config["split_sizes"]["train"])
    test["calibration"] = calibration_summary(test["n"], test["positives"], test["brier"], mean_probability,
                                              train_positives / train_n)
    metrics["spain"]["insufficient_sample"] = insufficient_sample(metrics["spain"].get("positives", 0), minimum)
    for rows in [*metrics["errors"].values(), *(f["groups"] for f in metrics["fairness"].values())]:
        for row in rows:
            row["insufficient_sample"] = insufficient_sample(row["positives"], minimum)
    panel["spain"]["insufficient_sample"] = metrics["spain"]["insufficient_sample"]
    panel.update(panel_notices(test["calibration"], minimum))
    notes = [n for n in panel["limitations"] if not n.startswith(("Las probabilidades del modelo", "Muestra insuficiente"))]
    if test["calibration"]["worse_than_reference"]:
        notes.append(test["calibration"]["notice"])
    if metrics["spain"]["insufficient_sample"]:
        notes.append(SPAIN_NOTICE.format(n=metrics["spain"]["n"], positives=metrics["spain"]["positives"], minimum=MIN_POSITIVES_LABEL))
    panel["limitations"] = notes
    for name, payload in (("metrics.json", metrics), ("panel.json", panel)):
        _json(run_dir / name, payload)
    return test["calibration"]


def write_artifacts(
    result: "TrainingResult",
    config: "ModelConfig",
    model,
    prepared: "PreparedData",
    split: "Split",
    p_test: np.ndarray,
    y_test: np.ndarray,
    y_val: np.ndarray,
    p_val: np.ndarray,
) -> None:
    directory = result.directory
    directory.mkdir(parents=True, exist_ok=True)

    _json(directory / "config.json", {**dict(config.raw), **result.extra, "split_sizes": result.split_sizes, "run_id": result.run_id})
    metrics = {
        "selected": result.selected,
        "threshold": result.threshold,
        "candidates": result.candidates,
        "test": result.test,
        "spain": result.spain,
        "errors": result.errors,
        "fairness": result.fairness,
        "factors": result.factors,
        "odds_ratios": result.odds,
        "ablation": result.ablation,
    }
    _json(directory / "metrics.json", metrics)
    if "uniqid" in prepared.meta.columns:
        ids = prepared.meta["uniqid"].to_numpy()
        _json(directory / "split_ids.json", {name: sorted(ids[getattr(split, name)].tolist())
                                             for name in ("train", "validation", "test")})
    joblib.dump(model, directory / "model.joblib")
    _figures(directory, result, y_test, p_test, y_val, p_val)

    limitations = _limitations(result)
    panel = {
        "model": config.name,
        "run_id": result.run_id,
        "data_reference": result.extra["data_reference"],
        "task": "Clasificación de la exposición declarada a acoso o intimidación (asalariados, OSH Pulse 2025).",
        "intended_use": _intended_use(),
        "excluded_uses": _excluded_uses(),
        "selected_model": MODEL_LABELS[result.selected],
        "metrics": {key: result.test[key] for key in ("pr_auc", "pr_auc_ci95", "roc_auc", "prevalence", "baseline_pr_auc", "n", "positives")},
        "spain": {key: result.spain.get(key) for key in ("pr_auc", "roc_auc", "prevalence", "n", "positives", "insufficient_sample")},
        **panel_notices(result.test["calibration"], config.min_positives),
        "associated_factors": [
            {"factor": FEATURE_LABELS.get(row["feature"], row["feature"]), "importance": row["importance"]}
            for row in result.factors[:10]
        ],
        "fairness": {column: {k: info[k] for k in ("recall_gap", "calibration_gap", "flagged")} for column, info in result.fairness.items()},
        "limitations": limitations,
        "source_citation": "Flash Eurobarometer OSH Pulse 2025, GESIS ZA9142, versión 2.0.0, DOI 10.4232/1.14869.",
    }
    _json(directory / "panel.json", panel)

    (directory / "report.md").write_text(_report(result, config, limitations), encoding="utf-8", newline="\n")
    (directory / "model_card.md").write_text(_model_card(result, config, limitations), encoding="utf-8", newline="\n")


def _intended_use() -> str:
    from cci.model import INTENDED_USE

    return INTENDED_USE


def _excluded_uses() -> list[str]:
    from cci.model import EXCLUDED_USES

    return list(EXCLUDED_USES)


def _metric_rows(metrics: dict[str, Any]) -> list[list[Any]]:
    ci = metrics.get("pr_auc_ci95")
    return [
        ["PR-AUC (principal)", metrics.get("pr_auc")],
        ["PR-AUC IC 95 % (bootstrap)", f"{ci[0]:.3f} – {ci[1]:.3f}" if ci else None],
        ["ROC-AUC", metrics.get("roc_auc")],
        ["Brier", metrics.get("brier")],
        ["Precisión (umbral)", metrics.get("precision")],
        ["Recall (umbral)", metrics.get("recall")],
        ["F1 (umbral)", metrics.get("f1")],
        ["Casos / positivos", f"{metrics.get('n')} / {metrics.get('positives')}"],
        ["Prevalencia", metrics.get("prevalence")],
    ]


def _report(result: "TrainingResult", config: "ModelConfig", limitations: list[str]) -> str:
    extra = result.extra
    lines = [
        f"# Modelo de factores asociados al acoso · `{result.run_id}`",
        "",
        f"**Datos:** `{extra['data_reference']}` · {extra['n']} asalariados con respuesta sí/no en `b1_3` · "
        f"prevalencia {extra['prevalence']:.3f} · {extra['excluded_dont_know']} «No sabe» excluidos · "
        f"partición {result.split_sizes['train']}/{result.split_sizes['validation']}/{result.split_sizes['test']} "
        f"(semilla {config.seed}).",
        "",
        f"**Uso previsto:** {_intended_use()} **No** sirve para puntuar ni señalar a personas.",
        "",
        "## 1. Modelos candidatos",
        "",
        "Hiperparámetros elegidos por validación cruzada estratificada sobre entrenamiento (PR-AUC); "
        "comparación en validación. Se selecciona el mejor que supere a la línea base.",
        "",
    ]
    baseline = result.candidates["baseline"]["validation_pr_auc"]
    lines += _table(
        ["Modelo", "Hiperparámetros", "PR-AUC CV", "PR-AUC validación", "Supera la línea base"],
        [
            [MODEL_LABELS[name], json.dumps(info["best_params"]) if info["best_params"] else "—", info["cv_pr_auc"],
             info["validation_pr_auc"], "—" if name == "baseline" else ("sí" if info["validation_pr_auc"] > baseline else "no")]
            for name, info in result.candidates.items()
        ],
    )
    lines += [
        f"**Modelo seleccionado:** {MODEL_LABELS[result.selected]}. **Umbral:** {result.threshold:.3f}, el que "
        "maximiza el F1 en validación (equilibrio entre precisión y recall para una clase minoritaria).",
        "",
        "## 2. Evaluación final en el conjunto de prueba",
        "",
        "El conjunto de prueba solo se usa aquí, una vez. Referencia: la PR-AUC de la línea base es igual a la prevalencia "
        f"({result.test['baseline_pr_auc']:.3f}).",
        "",
    ]
    lines += _table(["Métrica", "Total"], _metric_rows(result.test))
    lines += ["![Curva precisión-recall](figures/pr_curve.png)", "", "![Calibración](figures/calibration.png)", ""]
    lines += ["### España", ""]
    lines += _table(["Métrica", "España"], _metric_rows(result.spain)) if result.spain.get("n") else ["Sin casos de España en prueba.", ""]

    lines += ["## 3. Análisis de errores", "", f"Grupos con al menos {config.min_group_size} casos en prueba.", ""]
    for label, rows in result.errors.items():
        column = config.error_groups[label]
        names = GROUP_LABELS.get(column, {})
        lines += [f"**{label.capitalize()} (`{column}`)**", ""]
        lines += _table(
            ["Grupo", "n", "Positivos", "Recall", "Precisión", "Tasa observada", "Tasa predicha"],
            [[names.get(r["group"], r["group"]), r["n"], r["positives"], r["recall"], r["precision"],
              r["observed_rate"], r["predicted_rate"]] for r in rows],
            2,
        )

    lines += ["## 4. Equidad (atributos solo de evaluación)", "",
              f"Margen declarado: recall {config.recall_margin:.2f}, calibración {config.calibration_margin:.2f}; "
              f"solo se comparan grupos con al menos {config.min_positives} positivos.", ""]
    for column, info in result.fairness.items():
        names = GROUP_LABELS.get(column, {})
        lines += [f"**`{column}`** · diferencia de recall {_fmt(info['recall_gap'], 2)} · diferencia de calibración "
                  f"{_fmt(info['calibration_gap'], 2)} · {'**señalada**' if info['flagged'] else 'dentro del margen'}", ""]
        lines += _table(
            ["Grupo", "n", "Positivos", "Recall", "Precisión", "Prob. media", "Tasa observada"],
            [[names.get(r["group"], r["group"]), r["n"], r["positives"], r["recall"], r["precision"],
              r["mean_probability"], r["observed_rate"]] for r in info["groups"]],
            2,
        )

    lines += ["## 5. Factores asociados (agregado)", "",
              "Importancia por permutación en validación: cuánto baja la PR-AUC al desordenar cada variable. "
              "Son asociaciones, no causas.", ""]
    lines += _table(["Variable", "Importancia", "Desviación"],
                    [[FEATURE_LABELS.get(r["feature"], r["feature"]), r["importance"], r["std"]] for r in result.factors[:15]], 4)
    if result.factors:
        lines += ["![Importancia de las variables](figures/importance.png)", ""]
    if result.odds:
        conditions = [r for r in result.odds if r["feature"] != config.spain_column]
        countries = [r for r in result.odds if r["feature"] == config.spain_column]
        lines += ["**Regresión logística: condiciones con mayor asociación** (razón de probabilidades de cada categoría; "
                  ">1 se asocia a más acoso, <1 a menos; códigos: 1 = sí, 2 = no, 98 = no sabe).", ""]
        lines += _table(["Variable", "Categoría", "Razón"],
                        [[FEATURE_LABELS.get(r["feature"], r["feature"]), r["category"], r["odds_ratio"]] for r in conditions[:12]], 2)
        if countries:
            lines += ["**Efectos de país** (diferencias de nivel entre países que el modelo controla; no son condiciones "
                      "de trabajo): " + ", ".join(f"{r['category']} {r['odds_ratio']:.2f}" for r in countries[:6]) + ".", ""]

    ablation = result.ablation
    if "test_pr_auc" in ablation:
        lines += ["## 6. Ablación", "",
                  f"Modelo {MODEL_LABELS[ablation['model']]} sin {', '.join(f'`{c}`' for c in ablation['removed'])}:", ""]
        lines += _table(["", "Completo", "Sin la variable", "Diferencia"], [
            ["PR-AUC validación", ablation["full_validation_pr_auc"], ablation["validation_pr_auc"],
             ablation["validation_pr_auc"] - ablation["full_validation_pr_auc"]],
            ["PR-AUC prueba", ablation["full_test_pr_auc"], ablation["test_pr_auc"],
             ablation["test_pr_auc"] - ablation["full_test_pr_auc"]],
        ])

    lines += ["## 7. Limitaciones", ""] + [f"- {note}" for note in limitations] + [""]
    lines += ["**Versiones:** " + ", ".join(f"{k} {v}" for k, v in result.extra["versions"].items()) + ".", ""]
    return "\n".join(lines)


def _model_card(result: "TrainingResult", config: "ModelConfig", limitations: list[str]) -> str:
    test = result.test
    ci = test.get("pr_auc_ci95")
    lines = [
        f"# Ficha del modelo · {config.name}",
        "",
        f"**Ejecución:** `{result.run_id}` · **Modelo:** {MODEL_LABELS[result.selected]} · **Umbral:** {result.threshold:.3f}",
        "",
        "## Uso previsto",
        "",
        _intended_use(),
        "",
        "## Usos excluidos",
        "",
        *[f"- {use}" for use in _excluded_uses()],
        "",
        "## Datos",
        "",
        f"- Fuente: Flash Eurobarometer OSH Pulse 2025 (GESIS ZA9142, v2.0.0, DOI 10.4232/1.14869), `{result.extra['data_reference']}`.",
        f"- Población: asalariados con respuesta sí/no en `b1_3`: {result.extra['n']} casos, prevalencia {result.extra['prevalence']:.3f}.",
        f"- Variables de entrada: {len(config.features)} condiciones del trabajo y de la organización. "
        "Sexo, edad, origen migrante, identificadores y pesos no son variables de entrada.",
        f"- Partición estratificada {result.split_sizes['train']}/{result.split_sizes['validation']}/{result.split_sizes['test']}, semilla {config.seed}.",
        "",
        "## Rendimiento (prueba)",
        "",
        f"- PR-AUC {_fmt(test.get('pr_auc'))}" + (f" (IC 95 % {ci[0]:.3f}–{ci[1]:.3f})" if ci else "") +
        f" frente a {test['baseline_pr_auc']:.3f} de la línea base; ROC-AUC {_fmt(test.get('roc_auc'))}.",
        f"- Con el umbral: precisión {_fmt(test.get('precision'))}, recall {_fmt(test.get('recall'))}, F1 {_fmt(test.get('f1'))}.",
        f"- España: PR-AUC {_fmt(result.spain.get('pr_auc'))} con {result.spain.get('n', 0)} casos ({result.spain.get('positives', 0)} positivos)"
        + (" · **muestra insuficiente**." if result.spain.get("insufficient_sample") else "."),
        f"- Calibración: Brier {_fmt(test['calibration']['brier'], 4)} frente a {_fmt(test['calibration']['brier_reference'], 4)} de la "
        f"referencia (Brier skill score {_fmt(test['calibration']['brier_skill_score'], 2)}); probabilidad media "
        f"{_fmt(test['calibration']['mean_probability'])} frente a una tasa observada de {_fmt(test['calibration']['observed_rate'])}.",
        "",
        "## Equidad",
        "",
        *[f"- `{column}`: diferencia de recall {_fmt(info['recall_gap'], 2)}, de calibración {_fmt(info['calibration_gap'], 2)}"
          f" ({'señalada' if info['flagged'] else 'dentro del margen'})." for column, info in result.fairness.items()],
        "",
        "## Limitaciones",
        "",
        *[f"- {note}" for note in limitations],
        "",
        "## Reproducibilidad",
        "",
        f"- Configuración: `models/{config.name}.yaml`. Versiones: "
        + ", ".join(f"{k} {v}" for k, v in result.extra["versions"].items()) + ".",
        "",
    ]
    return "\n".join(lines)
