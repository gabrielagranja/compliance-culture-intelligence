"""Exploratory data analysis (EDA) per source.

The EDA reads the validated layer produced by the ETL and writes, for each data
version, a Markdown report, PNG figures and a JSON summary:

    data/eda/<source_id>/<version>/
      report.md
      summary.json
      figures/*.png

It is descriptive: distributions, scale reliability, relations between
dimensions, group comparisons, data quality checks and, for OSH Pulse, the
preparation of the model (target prevalence, missing answers and associations).
Associations are not causal, and nothing here scores individual people.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Iterable, Sequence

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

from cci.indicators import DIMENSIONS  # noqa: E402
from cci.storage import REPOSITORY_ROOT  # noqa: E402
from cci.transform import ValidatedDataset  # noqa: E402

DEFAULT_EDA_ROOT = REPOSITORY_ROOT / "data" / "eda"

# Colour tokens kept in one place (navy primary, neutral grey, accessible green).
NAVY, GREY, GREEN, LIGHT = "#10264D", "#78889A", "#365C19", "#D2D9E1"


class EdaError(ValueError):
    """Raised when a source has no EDA definition or lacks required columns."""


# --- statistics -----------------------------------------------------------------


def numeric(frame: pd.DataFrame, columns: Iterable[str]) -> pd.DataFrame:
    """Convert text columns from the validated layer to numbers (blanks become NaN)."""
    return pd.DataFrame({column: pd.to_numeric(frame[column], errors="coerce") for column in columns})


def cronbach_alpha(items: pd.DataFrame) -> float | None:
    """Internal consistency of a set of items (complete cases only)."""
    data = items.dropna()
    k = data.shape[1]
    if k < 2 or len(data) < 2:
        return None
    total_variance = data.sum(axis=1).var(ddof=1)
    if total_variance == 0:
        return None
    return float(k / (k - 1) * (1 - data.var(ddof=1).sum() / total_variance))


def spearman(frame: pd.DataFrame) -> pd.DataFrame:
    """Spearman correlation (Pearson on ranks), pairwise on available values."""
    return frame.rank().corr(method="pearson")


def weighted_share(
    values: pd.Series,
    positive: Sequence[float],
    weights: pd.Series | None = None,
    exclude: Sequence[float] = (),
) -> tuple[float | None, int]:
    """Share (%) of ``positive`` answers among answers not in ``exclude``."""
    keep = values.notna() & ~values.isin(list(exclude))
    if not keep.any():
        return None, 0
    w = weights[keep] if weights is not None else pd.Series(1.0, index=values[keep].index)
    hits = values[keep].isin(list(positive))
    total = float(w.sum())
    return (float(w[hits].sum()) / total * 100 if total > 0 else None), int(keep.sum())


def rate_by_group(
    target: pd.Series,
    group: pd.Series,
    positive: Sequence[float],
    exclude: Sequence[float] = (),
) -> pd.DataFrame:
    """Unweighted rate (%) of the positive target class for each group value."""
    keep = target.notna() & ~target.isin(list(exclude)) & group.notna()
    frame = pd.DataFrame({"group": group[keep], "hit": target[keep].isin(list(positive))})
    result = frame.groupby("group")["hit"].agg(n="size", rate="mean").reset_index()
    result["rate"] = result["rate"] * 100
    return result


def straight_lining(items: pd.DataFrame) -> int:
    """Rows that give exactly the same answer to every item."""
    complete = items.dropna()
    return int((complete.nunique(axis=1) == 1).sum())


# --- report writer ---------------------------------------------------------------


def _fmt(value: Any, digits: int = 1) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return "—"
    if isinstance(value, float):
        return f"{value:.{digits}f}"
    return str(value)


@dataclass
class Report:
    title: str
    directory: Path
    lines: list[str] = field(default_factory=list)
    summary: dict[str, Any] = field(default_factory=dict)
    figures: list[str] = field(default_factory=list)

    def heading(self, text: str, level: int = 2) -> None:
        self.lines += ["", f"{'#' * level} {text}", ""]

    def paragraph(self, text: str) -> None:
        self.lines += [text, ""]

    def table(self, header: Sequence[str], rows: Iterable[Sequence[Any]], digits: int = 1) -> None:
        self.lines.append("| " + " | ".join(header) + " |")
        self.lines.append("| " + " | ".join("---" for _ in header) + " |")
        for row in rows:
            self.lines.append("| " + " | ".join(_fmt(cell, digits) for cell in row) + " |")
        self.lines.append("")

    def figure(self, name: str, draw: Callable[[], plt.Figure], caption: str) -> None:
        path = self.directory / "figures" / f"{name}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        figure = draw()
        figure.savefig(path, dpi=150, bbox_inches="tight", metadata={"Software": None})
        plt.close(figure)
        self.figures.append(path.name)
        self.lines += [f"![{caption}](figures/{path.name})", "", f"*{caption}*", ""]

    def write(self) -> Path:
        self.directory.mkdir(parents=True, exist_ok=True)
        text = "\n".join([f"# {self.title}", *self.lines]).rstrip() + "\n"
        (self.directory / "report.md").write_text(text, encoding="utf-8", newline="\n")
        (self.directory / "summary.json").write_text(
            json.dumps(self.summary, ensure_ascii=False, indent=2, default=float) + "\n",
            encoding="utf-8",
            newline="\n",
        )
        return self.directory / "report.md"


def _provenance(report: Report, dataset: ValidatedDataset) -> None:
    report.paragraph(
        f"**Datos:** `{dataset.reference}` · {dataset.validation.rows_valid} registros validados · "
        f"SHA-256 de la capa validada `{dataset.data_sha256[:16]}…`. "
        "Análisis descriptivo y reproducible generado con `cci eda`; las asociaciones no implican causalidad."
    )
    report.summary["data_reference"] = dataset.reference


# --- Malaysia: ethical culture ----------------------------------------------------

LIKERT_5 = [1, 2, 3, 4, 5]


def eda_malaysia(dataset: ValidatedDataset, report: Report) -> None:
    manifest = dataset.manifest
    items = [definition.column for definition in manifest.indicators]
    by_dimension: dict[str, list[str]] = {}
    for definition in manifest.indicators:
        by_dimension.setdefault(definition.dimension, []).append(definition.column)
    frame = dataset.frame
    scores = numeric(frame, items)

    _provenance(report, dataset)

    report.heading("1. Muestra")
    position = frame["Position "].str.strip().value_counts()
    report.table(["Perfil", "n", "%"], [(k, int(v), v / len(frame) * 100) for k, v in position.items()])
    size = frame["SME Type"].str.strip().value_counts()
    report.table(["Tamaño de pyme", "n", "%"], [(k, int(v), v / len(frame) * 100) for k, v in size.items()])
    report.summary["sample"] = {"n": len(frame), "position": position.to_dict(), "sme_type": size.to_dict()}

    report.heading("2. Distribución de respuestas por ítem")
    report.paragraph("Escala 1–5 (muy en desacuerdo → muy de acuerdo). Favorable (fortaleza) = 4 y 5.")
    rows, favourable = [], {}
    for definition in manifest.indicators:
        values = scores[definition.column]
        shares = [(values == code).mean() * 100 for code in LIKERT_5]
        favourable[definition.column] = (values >= 4).mean() * 100
        rows.append([definition.column, DIMENSIONS.get(definition.dimension, ""), *shares, values.mean(),
                     favourable[definition.column]])
    report.table(["Ítem", "Dimensión", "% 1", "% 2", "% 3", "% 4", "% 5", "Media", "% favorable"], rows)
    report.summary["favourable_by_item"] = favourable

    def draw_distribution() -> plt.Figure:
        ordered = [column for dimension in by_dimension for column in by_dimension[dimension]]
        figure, axis = plt.subplots(figsize=(8, 0.32 * len(ordered) + 1))
        left = pd.Series(0.0, index=ordered)
        colours = ["#9B2531", "#D98C8C", LIGHT, "#7FA3D1", NAVY]
        for code, colour in zip(LIKERT_5, colours):
            share = pd.Series({c: (scores[c] == code).mean() * 100 for c in ordered})
            axis.barh(ordered, share, left=left, color=colour, label=str(code))
            left += share
        axis.invert_yaxis()
        axis.set_xlabel("% de respuestas")
        axis.legend(title="Respuesta", ncol=5, loc="lower center", bbox_to_anchor=(0.5, 1.0), frameon=False)
        return figure

    report.figure("malaysia_item_distribution", draw_distribution, "Distribución de respuestas por ítem (1–5).")

    report.heading("3. Fiabilidad de las escalas (alfa de Cronbach)")
    report.paragraph("Valores ≥ 0,70 suelen considerarse aceptables para agrupar ítems en un índice.")
    blocks = {
        "Bloque B · sistemas formales (sin B8)": [c for c in items if c.startswith("B")],
        "Bloque C · sistemas informales (sin C4)": [c for c in items if c.startswith("C")],
        "Bloque D · liderazgo (sin D5)": [c for c in items if c.startswith("D")],
    }
    blocks.update({f"Dimensión · {DIMENSIONS.get(k, k)}": v for k, v in by_dimension.items()})
    alphas = {name: cronbach_alpha(scores[columns]) for name, columns in blocks.items()}
    report.table(["Conjunto", "Ítems", "Alfa"], [(name, len(blocks[name]), alpha) for name, alpha in alphas.items()], 2)
    report.summary["cronbach_alpha"] = alphas

    report.heading("4. Relación entre dimensiones")
    means = pd.DataFrame({DIMENSIONS.get(k, k): scores[v].mean(axis=1) for k, v in by_dimension.items()})
    correlation = spearman(means)
    report.table(["", *correlation.columns], [(index, *row) for index, row in correlation.iterrows()], 2)
    report.paragraph("Correlación de Spearman entre la puntuación media de cada persona en cada dimensión.")

    report.heading("5. Propietarios-gerentes frente a contables")
    report.paragraph(
        "Porcentaje favorable agregado por dimensión. Comparación descriptiva con grupos pequeños: "
        "orienta preguntas, no permite concluir diferencias."
    )
    groups = frame["Position "].str.strip()
    comparison = []
    for key, columns in by_dimension.items():
        row = [DIMENSIONS.get(key, key)]
        for label in ("Owner-manager", "Accountant"):
            subset = scores.loc[groups == label, columns]
            row.append((subset >= 4).to_numpy().mean() * 100 if len(subset) else None)
        row.append(row[1] - row[2] if None not in row[1:3] else None)
        comparison.append(row)
    report.table(["Dimensión", "Gerentes %", "Contables %", "Diferencia (p.p.)"], comparison)
    report.summary["position_comparison"] = {row[0]: row[1:] for row in comparison}

    report.heading("6. Calidad del dato")
    flat = straight_lining(scores)
    report.paragraph(
        f"**Respuestas en línea recta** en los 24 ítems de cultura ética: {flat} de {len(frame)} "
        "(los autores ya descartaron 26 antes de publicar)."
    )
    reverse = {"F2": ["F1", "F3", "F4"], "G5": ["G1", "G2", "G3", "G4"], "I4": ["I1", "I2", "I3"]}
    financial = numeric(frame, [c for pair in reverse.items() for c in (pair[0], *pair[1])])
    rows = []
    for item, others in reverse.items():
        correlations = spearman(financial[[item, *others]]).loc[item, others]
        rows.append([item, financial[item].mean(), financial[others].mean().mean(), correlations.min(), correlations.max()])
    report.paragraph(
        "**Preguntas inversas F2, G5 e I4** (sección financiera, escala 1–7): si se leyeran en sentido "
        "negativo, su correlación con las demás preguntas de su bloque debería ser negativa. Es positiva y "
        "sus medias son similares: probable sesgo de aquiescencia. Por decisión de Ethical Strategists no "
        "se usan como indicadores."
    )
    report.table(["Ítem", "Media", "Media del resto del bloque", "Spearman mín.", "Spearman máx."], rows, 2)
    report.summary["data_quality"] = {"straight_lining": flat, "reverse_items": {r[0]: r[1:] for r in rows}}


# --- OSH Pulse: working conditions -------------------------------------------------

OSH_LABELS = {
    "b1_1": "Presión de tiempo o sobrecarga",
    "b1_2": "Violencia o abuso de terceros",
    "b1_3": "Acoso o intimidación",
    "b1_4": "Comunicación o cooperación deficiente",
    "b1_5": "Falta de autonomía",
    "b1_6": "Falta de reconocimiento",
    "e1_1": "Formación sobre bienestar y estrés",
    "e1_2": "Apoyo psicológico",
    "e1_3": "Consulta a los trabajadores",
    "e1_4": "Otras medidas frente al estrés",
    "e2_1": "Revelar salud mental perjudicaría mi carrera (acuerdo)",
    "e2_2": "Cómodo/a hablando con mi responsable (acuerdo)",
    "a2_1": "Monitorización digital personal",
    "a2_2": "Asignación automática de tareas",
    "a2_3": "Valoración por terceros vía digital",
    "a2_4": "Monitorización del entorno",
    "a2_5": "Monitorización biométrica",
    "a2_6": "Instrucciones automatizadas",
}
YES, NO, DK = 1.0, 2.0, 98.0
EMPLOYEES = (2.0, 3.0)  # dx5a: permanent or temporary contract
TARGET = "b1_3"


def _context_rows(numbers: pd.DataFrame, columns: Sequence[str], positive: Sequence[float]) -> list[list[Any]]:
    spain = numbers["isocntry_es"] == 1
    eu = numbers["eu27"] == 1
    rows = []
    for column in columns:
        es, _ = weighted_share(numbers.loc[spain, column], positive, numbers.loc[spain, "w1"], (DK,))
        ue, _ = weighted_share(numbers.loc[eu, column], positive, numbers.loc[eu, "w116"], (DK,))
        dk = (numbers.loc[spain, column] == DK).mean() * 100
        rows.append([OSH_LABELS[column], es, ue, (es - ue) if None not in (es, ue) else None, dk])
    return rows


def eda_osh(dataset: ValidatedDataset, report: Report) -> None:
    frame = dataset.frame
    needed = ["eu27", "dx5a", "w1", "w116", "d1r1", "d2", "dx5f", "nace", *OSH_LABELS]
    missing = [column for column in needed if column not in frame.columns]
    if missing:
        raise EdaError(f"OSH Pulse EDA needs columns: {', '.join(missing)}")
    numbers = numeric(frame, needed)
    numbers["isocntry_es"] = (frame["isocntry"] == "ES").astype(int)

    _provenance(report, dataset)

    report.heading("1. Muestra")
    status = numbers["dx5a"].map({1.0: "Autónomo/a", 2.0: "Asalariado/a indefinido", 3.0: "Asalariado/a temporal"})
    report.table(
        ["Ámbito", "n"],
        [
            ("Total (30 países)", len(frame)),
            ("UE-27", int((numbers["eu27"] == 1).sum())),
            ("España", int(numbers["isocntry_es"].sum())),
            *[(label, int(n)) for label, n in status.value_counts().items()],
        ],
    )
    report.summary["sample"] = {"n": len(frame), "spain": int(numbers["isocntry_es"].sum())}

    report.heading("2. España frente a la UE-27 (ponderado)")
    report.paragraph(
        "Porcentajes ponderados (España: `w1`; UE-27: `w116` con `eu27 = 1`), con «No sabe» fuera de la base. "
        "Las cifras publicadas por el barómetro incluyen «No sabe» en la base y pueden diferir unas décimas."
    )
    exposure = _context_rows(numbers, ["b1_1", "b1_2", "b1_3", "b1_4", "b1_5", "b1_6"], (YES,))
    report.paragraph("**Exposición declarada a riesgos psicosociales (% sí):**")
    report.table(["Riesgo", "España %", "UE-27 %", "Diferencia (p.p.)", "España «No sabe» %"], exposure)
    support = _context_rows(numbers, ["e1_1", "e1_2", "e1_3", "e1_4"], (YES,))
    support += _context_rows(numbers, ["e2_1", "e2_2"], (1.0, 2.0))
    report.paragraph("**Prevención y voz (% sí o % de acuerdo):**")
    report.table(["Aspecto", "España %", "UE-27 %", "Diferencia (p.p.)", "España «No sabe» %"], support)
    report.summary["spain_vs_eu27"] = {row[0]: {"es": row[1], "eu27": row[2]} for row in exposure + support}

    def draw_context() -> plt.Figure:
        rows = exposure + support
        labels = [row[0] for row in rows]
        figure, axis = plt.subplots(figsize=(8, 0.42 * len(rows) + 1))
        positions = range(len(rows))
        axis.barh([p + 0.2 for p in positions], [row[1] or 0 for row in rows], height=0.4, color=NAVY, label="España")
        axis.barh([p - 0.2 for p in positions], [row[2] or 0 for row in rows], height=0.4, color=GREY, label="UE-27")
        axis.set_yticks(list(positions), labels)
        axis.invert_yaxis()
        axis.set_xlabel("% ponderado")
        axis.legend(frameon=False)
        return figure

    report.figure("osh_spain_vs_eu27", draw_context, "España frente a la UE-27, porcentajes ponderados.")

    report.heading("3. Preparación del modelo: acoso o intimidación (`b1_3`)")
    employees = numbers[numbers["dx5a"].isin(EMPLOYEES)]
    target = employees[TARGET]
    known = target.isin([YES, NO])
    prevalence = (target[known] == YES).mean() * 100
    report.paragraph(
        f"Población del modelo: **asalariados** ({len(employees)} personas). Prevalencia de acoso declarado: "
        f"**{prevalence:.1f} %** ({int((target == YES).sum())} casos positivos); «No sabe»: "
        f"{int((target == DK).sum())} ({(target == DK).mean() * 100:.1f} %), que se excluirán del entrenamiento. "
        "Clases desbalanceadas: la exactitud no es una métrica adecuada; se usará PR-AUC."
    )
    report.summary["model_target"] = {
        "population": len(employees),
        "positives": int((target == YES).sum()),
        "prevalence_percent": prevalence,
        "dont_know": int((target == DK).sum()),
    }

    report.paragraph("**Respuestas «No sabe» por variable candidata (asalariados):**")
    candidates = [c for c in OSH_LABELS if c != TARGET]
    dk_rows = [(OSH_LABELS[c], (employees[c] == DK).mean() * 100) for c in candidates]
    report.table(["Variable", "% «No sabe»"], dk_rows)
    report.paragraph(f"`nace` (sector) sin dato en {int(numbers['nace'].isna().sum())} registros del total.")

    report.paragraph(
        "**Asociación univariante con el acoso** (tasa de acoso según la respuesta; sin ponderar; "
        "razón = tasa con «sí» / tasa con «no»). Orienta la selección de variables; no es causal."
    )
    association = []
    for column in candidates:
        if column in ("e2_1", "e2_2"):
            yes_values, no_values = (1.0, 2.0), (3.0, 4.0)
        else:
            yes_values, no_values = (YES,), (NO,)
        valid = employees[known]
        rate_yes = (valid.loc[valid[column].isin(yes_values), TARGET] == YES).mean() * 100
        rate_no = (valid.loc[valid[column].isin(no_values), TARGET] == YES).mean() * 100
        ratio = rate_yes / rate_no if rate_no else None
        association.append([OSH_LABELS[column], rate_yes, rate_no, ratio])
    association.sort(key=lambda row: -(row[3] or 0))
    report.table(["Variable", "Acoso % si «sí»", "Acoso % si «no»", "Razón"], association, 2)
    report.summary["univariate_ratio"] = {row[0]: row[3] for row in association}

    def draw_association() -> plt.Figure:
        rows = [row for row in association if row[3] is not None]
        figure, axis = plt.subplots(figsize=(8, 0.38 * len(rows) + 1))
        axis.barh([row[0] for row in rows], [row[3] for row in rows], color=NAVY)
        axis.axvline(1, color=GREY, linestyle="--", linewidth=1)
        axis.invert_yaxis()
        axis.set_xlabel("Razón de tasas de acoso («sí» / «no»)")
        return figure

    report.figure("osh_harassment_association", draw_association, "Asociación univariante con el acoso declarado.")

    report.paragraph("**Tasa de acoso por grupo** (asalariados; descriptivo, para revisar equidad y contexto):")
    groups = {
        "Sexo (`d2`, solo control de equidad)": ("d2", {1.0: "Hombre", 2.0: "Mujer", 3.0: "Otra forma / prefiere no decirlo"}),
        "Edad (`d1r1`, solo control de equidad)": ("d1r1", {1.0: "15-24", 2.0: "25-39", 3.0: "40-54", 4.0: "55+"}),
        "Tamaño de la empresa (`dx5f`)": ("dx5f", {1.0: "1-9", 2.0: "10-49", 3.0: "50-249", 4.0: "250-499", 5.0: "500+", 6.0: "Sin empleados", 98.0: "No sabe"}),
    }
    for title, (column, labels) in groups.items():
        table = rate_by_group(employees[TARGET], employees[column], (YES,), (DK,))
        report.paragraph(f"*{title}*")
        report.table(["Grupo", "n", "Acoso %"], [(labels.get(g, g), int(n), r) for g, n, r in table.itertuples(index=False)])

    report.heading("4. Relación entre riesgos psicosociales")
    risks = employees[["b1_1", "b1_2", "b1_3", "b1_4", "b1_5", "b1_6"]].where(lambda d: d != DK)
    correlation = spearman(risks)
    correlation.index = correlation.columns = [OSH_LABELS[c] for c in correlation.columns]
    report.table(["", *correlation.columns], [(index, *row) for index, row in correlation.iterrows()], 2)
    report.paragraph(
        "Correlación de Spearman entre exposiciones (sí/no, «No sabe» excluido). Correlaciones altas con "
        "`b1_3` señalan variables que podrían dominar el modelo; se compararán modelos con y sin ellas."
    )


EDA_BY_SOURCE: dict[str, tuple[str, Callable[[ValidatedDataset, Report], None]]] = {
    "malaysia_sme_ethics": ("EDA · Cultura ética en pymes de Malasia", eda_malaysia),
    "osh_pulse_2025": ("EDA · OSH Pulse 2025 (España y UE-27)", eda_osh),
}


def run_eda(dataset: ValidatedDataset, root: Path = DEFAULT_EDA_ROOT) -> Path:
    if dataset.source_id not in EDA_BY_SOURCE:
        raise EdaError(f"No EDA is defined for source '{dataset.source_id}'.")
    title, build = EDA_BY_SOURCE[dataset.source_id]
    report = Report(title, Path(root) / dataset.source_id / dataset.version)
    build(dataset, report)
    report.summary["figures"] = report.figures
    return report.write()
