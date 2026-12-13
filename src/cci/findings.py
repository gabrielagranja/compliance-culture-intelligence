"""Statistical findings with verifiable evidence (``add-consultancy-mvp`` task 4.1).

Engine 1 of the design: it reads only the aggregated, protected output of each
campaign (``cci.pulse.aggregate``) and proposes findings for human review.

- **Facts and hypotheses are separate.** The observation states what the
  published values show; hypotheses are possibilities to check, never causes.
- **Every number is evidence.** Each finding cites evidence ids from a catalogue
  built only from published values (company, campaign, population, indicator,
  value and denominator). ``verify_finding`` rejects any citation that does not
  exist, is protected or belongs to another company, and any hypothesis worded
  as a cause; the same check will apply to findings proposed by an LLM.
- **Statistics.** Proportions with Wilson intervals; differences with the
  Newcombe hybrid score interval and a two-proportion z test, with Holm's
  correction inside each family (one comparison of campaigns, or every area of
  one campaign). Questions are tested on their valid answers. A block pools
  answers of several questions from the same people, so it is tested on a
  conservative effective size: its valid answers divided by its questions.
  Stability is claimed only when the whole interval of the change lies inside
  the stability margin (equivalence); otherwise a non-significant change is
  "sin cambio concluyente" and produces no finding.
- **External context** comes only through the versioned map of client
  questions and only from sources declared pertinent in the templates. Public
  values are never compared with the company and the model is never applied to
  company data: its factors appear as associations in public data.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from dataclasses import asdict, dataclass
from pathlib import Path
from statistics import NormalDist
from typing import Any, Literal, Mapping, Sequence

from pydantic import BaseModel, Field

from cci.pulse import Questionnaire

ROOT = Path(__file__).resolve().parents[2]
TEMPLATES_PATH = ROOT / "shared" / "findings" / "templates-v1.json"
CLIENT_QUESTIONS_PATH = ROOT / "shared" / "panel" / "client-questions.json"
PUBLIC_INDICATORS_PATH = ROOT / "shared" / "panel" / "public-indicators.json"
MODEL_PATH = ROOT / "shared" / "panel" / "model.json"
SCHEMA_PATH = ROOT / "shared" / "contracts" / "findings-v1.schema.json"

COMPANY = "empresa"
Z95 = NormalDist().inv_cdf(0.975)


@dataclass(frozen=True)
class FindingRules:
    """Thresholds of the engine: a working proposal pending ratification, like the privacy minimum."""

    strength_min_percent: float = 70.0
    opportunity_max_percent: float = 50.0
    relevant_change_points: float = 5.0
    stability_margin_points: float = 5.0
    alpha: float = 0.05
    status: str = "pendiente_de_decision"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


FINDING_RULES = FindingRules()


# --- contracts (shared with the review workflow and the future copilot) -----------------


class Population(BaseModel):
    type: Literal["empresa", "area"]
    id: str
    label: str


class Indicator(BaseModel):
    type: Literal["pregunta", "bloque"]
    id: str
    label: str


class Evidence(BaseModel):
    """One published value, or a public source item, that a finding may cite."""

    id: str
    kind: Literal["indicador_pulse", "cambio_pulse", "indicador_publico", "factor_modelo"]
    company_id: str | None = None
    campaign_ids: list[str] = Field(default_factory=list)
    population: Population | None = None
    indicator: Indicator | None = None
    measure: str
    value: float | None = None
    denominator: int | None = None
    denominator_unit: str | None = None
    interval95: tuple[float, float] | None = None
    source: str | None = None
    independent: bool = False  # external evidence that never supports facts about the company's staff
    scope: str | None = None


Origin = Literal["motor_estadistico", "manual", "llm"]


class Hypothesis(BaseModel):
    kind: Literal["hipotesis"] = "hipotesis"
    text: str
    verify_with: str = "Contrastar con la consultora y con grupos de discusión antes de presentarla."
    origin: Origin = "motor_estadistico"


class Recommendation(BaseModel):
    text: str
    origin: Origin = "manual"


class Context(BaseModel):
    kind: Literal["publico", "modelo", "independiente"]
    statement: str
    evidence: list[str]
    limitations: list[str] = Field(default_factory=list)


class Finding(BaseModel):
    id: str
    type: Literal["fortaleza", "oportunidad", "mejora", "deterioro", "estabilidad", "divergencia", "otro"]
    status: Literal["propuesto"] = "propuesto"
    origin: Origin = "motor_estadistico"
    templates_version: str
    company_id: str
    campaign_id: str
    compared_campaign_id: str | None = None
    population: Population | None = None  # manual insights may span several populations
    indicator: Indicator | None = None
    title: str = Field(min_length=1)
    observation: str = Field(min_length=1)
    evidence: list[str] = Field(min_length=1)
    statistics: dict[str, Any] = Field(default_factory=dict)
    hypotheses: list[Hypothesis]
    context: list[Context] = Field(default_factory=list)
    limitations: list[str] = Field(min_length=1)
    interventions: list[str] = Field(default_factory=list)
    recommendations: list[Recommendation] = Field(default_factory=list)
    client_questions: list[str] = Field(default_factory=list)


class Priority(BaseModel):
    rank: int
    indicator: Indicator
    strength_percent: float
    improvement_percent: float
    criteria: list[str]
    finding_ids: list[str]
    client_questions: list[str]


def contract_schema() -> dict[str, Any]:
    """JSON Schema of the findings contract, versioned in ``shared/contracts``."""
    return {
        "$id": "findings-v1",
        "title": "Hallazgos propuestos con evidencias verificables",
        "$defs": {
            "Finding": Finding.model_json_schema(),
            "Evidence": Evidence.model_json_schema(),
            "Priority": Priority.model_json_schema(),
        },
    }


# --- statistics -------------------------------------------------------------------------


def wilson(p: float, n: float) -> tuple[float, float]:
    """95 % Wilson interval of a proportion (0–1) observed on ``n`` answers."""
    if n <= 0:
        return 0.0, 1.0
    z2 = Z95 * Z95
    centre = (p + z2 / (2 * n)) / (1 + z2 / n)
    half = Z95 * math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / (1 + z2 / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def newcombe(p1: float, n1: float, p2: float, n2: float) -> tuple[float, float]:
    """95 % interval of ``p2 - p1`` (Newcombe hybrid score, method 10)."""
    l1, u1 = wilson(p1, n1)
    l2, u2 = wilson(p2, n2)
    d = p2 - p1
    return (
        d - math.sqrt((p2 - l2) ** 2 + (u1 - p1) ** 2),
        d + math.sqrt((u2 - p2) ** 2 + (p1 - l1) ** 2),
    )


def two_proportion_p(p1: float, n1: float, p2: float, n2: float) -> float:
    """Two-sided p-value of the pooled two-proportion z test."""
    pooled = (p1 * n1 + p2 * n2) / (n1 + n2)
    variance = pooled * (1 - pooled) * (1 / n1 + 1 / n2)
    if variance <= 0:
        return 1.0
    return 2 * (1 - NormalDist().cdf(abs(p2 - p1) / math.sqrt(variance)))


def holm(p_values: Mapping[Any, float]) -> dict[Any, float]:
    """Holm-adjusted p-values (family-wise error control)."""
    ordered = sorted(p_values.items(), key=lambda item: item[1])
    m = len(ordered)
    adjusted, running = {}, 0.0
    for rank, (key, p) in enumerate(ordered):
        running = max(running, min(1.0, (m - rank) * p))
        adjusted[key] = running
    return adjusted


# --- published measures -----------------------------------------------------------------


@dataclass(frozen=True)
class Measure:
    percent: float
    denominator: int  # valid answers, as published
    effective_n: float  # size used by the tests

    @property
    def p(self) -> float:
        return self.percent / 100


def measures(group: Mapping[str, Any], questionnaire: Questionnaire) -> dict[tuple[str, str], Measure]:
    """Published strength of every question and block of one published group."""
    result: dict[tuple[str, str], Measure] = {}
    questions = {q["id"]: q for q in group.get("questions", [])}
    for q in questions.values():
        if q.get("status") == "published" and q.get("strength_percent") is not None:
            result[("pregunta", q["id"])] = Measure(q["strength_percent"], q["valid"], q["valid"])
    for d in group.get("dimensions", []):
        if d.get("status") != "published" or d.get("strength_percent") is None:
            continue
        members = [questions[q.id] for q in questionnaire.questions_of(d["id"])]
        valid = sum(m["valid"] for m in members)
        result[("bloque", d["id"])] = Measure(d["strength_percent"], valid, valid / len(members))
    return result


def excluded_keys(outputs: Sequence[Mapping[str, Any]]) -> set[tuple[str, str]]:
    """Questions and blocks left out of the figures of any of these campaigns (REQ-27).

    An official question rewritten or removed in one campaign measures something else there: no change
    is computed for it, or for its block, across a set of campaigns that includes that one.
    """
    keys: set[tuple[str, str]] = set()
    for output in outputs:
        for item in output.get("excluded_questions", []):
            keys |= {("pregunta", item["id"]), ("bloque", item["dimension"])}
    return keys


def _published(group: Mapping[str, Any] | None) -> bool:
    return bool(group) and group.get("status") == "published"


# --- resources --------------------------------------------------------------------------


def _load(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


@dataclass(frozen=True)
class Resources:
    templates: dict[str, Any]
    client_questions: dict[str, Any]
    public: dict[str, Any]
    model: dict[str, Any]

    @classmethod
    def load(cls) -> Resources:
        return cls(_load(TEMPLATES_PATH), _load(CLIENT_QUESTIONS_PATH), _load(PUBLIC_INDICATORS_PATH), _load(MODEL_PATH))


def _slug(text: str) -> str:
    table = str.maketrans("áéíóúüñÁÉÍÓÚÜÑ", "aeiouunAEIOUUN")
    return re.sub(r"[^a-z0-9]+", "-", text.translate(table).lower()).strip("-")


def _pct(value: float) -> str:
    return f"{value:.1f}".replace(".", ",") + " %"


def _points(value: float) -> str:
    return f"{value:+.1f}".replace(".", ",") + " p.p."


def _interval(low: float, high: float) -> str:
    return f"{_points(low * 100)} a {_points(high * 100)}"


# --- evidence catalogue -----------------------------------------------------------------


def pulse_id(company_id: str, campaign_id: str, population: str, indicator: str) -> str:
    return f"pulse:{company_id}:{campaign_id}:{population}:{indicator}"


def change_id(company_id: str, start: str, end: str, population: str, indicator: str) -> str:
    return f"cambio:{company_id}:{start}..{end}:{population}:{indicator}"


@dataclass
class Catalog:
    evidence: dict[str, Evidence]
    protected: dict[str, str]  # ids that would cite a protected value, and why

    def __contains__(self, evidence_id: str) -> bool:
        return evidence_id in self.evidence


def _indicator(kind: str, indicator_id: str, questionnaire: Questionnaire) -> Indicator:
    if kind == "pregunta":
        question = next(q for q in questionnaire.questions if q.id == indicator_id)
        return Indicator(type="pregunta", id=indicator_id, label=f"{indicator_id} ({questionnaire.dimensions[question.dimension]})")
    return Indicator(type="bloque", id=indicator_id, label=f"el bloque {questionnaire.dimensions[indicator_id]}")


def _populations(output: Mapping[str, Any]) -> list[tuple[Population, Mapping[str, Any]]]:
    result = [(Population(type="empresa", id=COMPANY, label="la empresa"), output["company"])]
    result += [(Population(type="area", id=f"area.{a['id']}", label=f"el área {a['label']}"), a) for a in output["areas"]]
    return result


def build_catalog(
    company_id: str,
    campaigns: Sequence[Mapping[str, Any]],
    outputs: Sequence[Mapping[str, Any]],
    questionnaire: Questionnaire,
    resources: Resources,
) -> Catalog:
    """Every value a finding may cite: published Pulse values, their changes and public context."""
    evidence: dict[str, Evidence] = {}
    protected: dict[str, str] = {}
    unit = {"pregunta": "respuestas válidas", "bloque": "respuestas válidas a las preguntas del bloque"}
    for campaign, output in zip(campaigns, outputs):
        for population, group in _populations(output):
            if not _published(group):
                for kind, ids in (("pregunta", questionnaire.question_ids), ("bloque", list(questionnaire.dimensions))):
                    for indicator_id in ids:
                        protected[pulse_id(company_id, campaign["id"], population.id, indicator_id)] = "segmento protegido"
                continue
            published = measures(group, questionnaire)
            for kind, ids in (("pregunta", questionnaire.question_ids), ("bloque", list(questionnaire.dimensions))):
                for indicator_id in ids:
                    key = pulse_id(company_id, campaign["id"], population.id, indicator_id)
                    measure = published.get((kind, indicator_id))
                    if measure is None:
                        protected[key] = "valor no publicado"
                        continue
                    low, high = wilson(measure.p, measure.effective_n)
                    evidence[key] = Evidence(
                        id=key, kind="indicador_pulse", company_id=company_id, campaign_ids=[campaign["id"]],
                        population=population, indicator=_indicator(kind, indicator_id, questionnaire),
                        measure="fortaleza_porcentaje", value=measure.percent, denominator=measure.denominator,
                        denominator_unit=unit[kind], interval95=(low * 100, high * 100),
                    )
    for comparable in _comparable_sets(campaigns, outputs):
        changed = excluded_keys([o for _, o in comparable])
        for start, end in _pairs(len(comparable)):
            (c1, o1), (c2, o2) = comparable[start], comparable[end]
            populations_2 = {p.id: (p, g) for p, g in _populations(o2)}
            for population, group_1 in _populations(o1):
                population_2, group_2 = populations_2.get(population.id, (population, None))
                if not (_published(group_1) and _published(group_2)):
                    continue
                m1, m2 = measures(group_1, questionnaire), measures(group_2, questionnaire)
                for key in (m1.keys() & m2.keys()) - changed:
                    a, b = m1[key], m2[key]
                    low, high = newcombe(a.p, a.effective_n, b.p, b.effective_n)
                    cid = change_id(company_id, c1["id"], c2["id"], population.id, key[1])
                    evidence[cid] = Evidence(
                        id=cid, kind="cambio_pulse", company_id=company_id, campaign_ids=[c1["id"], c2["id"]],
                        population=population, indicator=_indicator(key[0], key[1], questionnaire),
                        measure="cambio_puntos_porcentuales", value=b.percent - a.percent,
                        interval95=(low * 100, high * 100),
                    )
    _public_evidence(resources, evidence)
    return Catalog(evidence, protected)


def _public_evidence(resources: Resources, evidence: dict[str, Evidence]) -> None:
    policy = resources.templates["external_sources"]
    sources = {s["source_id"]: s for s in resources.public["sources"]}
    for item in resources.public["indicators"]:
        source = sources.get(item["source_id"], {})
        if item["source_id"] not in policy or item.get("status") != "available" or source.get("status") != "available":
            continue
        rules = policy[item["source_id"]]
        key = f"publico:{item['indicator_id']}"
        evidence[key] = Evidence(
            id=key, kind="indicador_publico", measure="porcentaje_favorable", value=item["value_percent"],
            denominator=item["valid_responses"], denominator_unit="respuestas válidas (sin ponderar)",
            source=f"{source['name']} · {item.get('population') or 'muestra completa'} · {item['question']}",
            independent=not rules["pertinent"], scope=rules["respondents"],
        )
    factors = {f["factor"] for f in resources.model["associated_factors"]}
    for link in resources.client_questions["model_links"]:
        if link["factor"] in factors:
            key = model_id(resources, link["factor"])
            evidence[key] = Evidence(
                id=key, kind="factor_modelo", measure="factor_asociado", source=resources.model["source_citation"],
            )


def model_id(resources: Resources, factor: str) -> str:
    return f"modelo:{resources.model['run_id']}:{_slug(factor)}"


def _comparable_sets(campaigns, outputs) -> list[list[tuple[Mapping[str, Any], Mapping[str, Any]]]]:
    groups: dict[str, list] = {}
    for campaign, output in zip(campaigns, outputs):
        groups.setdefault(output["questionnaire_version"], []).append((campaign, output))
    return list(groups.values())


def _pairs(count: int) -> list[tuple[int, int]]:
    """Consecutive campaigns and, when different, first against last."""
    pairs = [(i, i + 1) for i in range(count - 1)]
    if count > 2:
        pairs.append((0, count - 1))
    return pairs


# --- verification -----------------------------------------------------------------------

CAUSAL = re.compile(
    r"\b(causa|causan|causó|provoca|provocan|provocó|demuestra|demuestran|se debe a|debido a|"
    r"es consecuencia|probabilidad de|riesgo de (la|esta) empresa|predice|predicen)\b",
    re.IGNORECASE,
)
TENTATIVE = re.compile(r"\b(podría|podrían|puede|pueden|posible|posiblemente|quizá|quizás)\b", re.IGNORECASE)


def verify_finding(finding: Finding | Mapping[str, Any], catalog: Catalog) -> list[str]:
    """Reasons to reject a finding before anyone sees it; empty when it can be shown."""
    try:
        item = finding if isinstance(finding, Finding) else Finding.model_validate(finding)
    except ValueError as error:
        return [f"contrato inválido: {error.errors()[0]['msg'] if hasattr(error, 'errors') else error}"]
    reasons = []
    for evidence_id in item.evidence:
        if evidence_id in catalog and catalog.evidence[evidence_id].independent:
            reasons.append(f"una evidencia externa independiente no puede sustentar hechos sobre la plantilla: {evidence_id}")
    for context in item.context:
        for evidence_id in context.evidence:
            if evidence_id in catalog and catalog.evidence[evidence_id].independent and context.kind != "independiente":
                reasons.append(f"una evidencia externa independiente debe citarse aparte, como contexto independiente: {evidence_id}")
    cited = list(item.evidence) + [e for c in item.context for e in c.evidence]
    for evidence_id in cited:
        if evidence_id in catalog.protected:
            reasons.append(f"cita un valor protegido o no publicado: {evidence_id}")
        elif evidence_id not in catalog:
            reasons.append(f"cita una evidencia inexistente: {evidence_id}")
        elif catalog.evidence[evidence_id].company_id not in (None, item.company_id):
            reasons.append(f"cita una evidencia de otra empresa: {evidence_id}")
    for hypothesis in item.hypotheses:
        if CAUSAL.search(hypothesis.text):
            reasons.append(f"hipótesis formulada como causa o predicción: {hypothesis.text}")
        elif not TENTATIVE.search(hypothesis.text):
            reasons.append(f"hipótesis no formulada como posibilidad: {hypothesis.text}")
    if CAUSAL.search(item.observation):
        reasons.append("la observación atribuye causas o predicciones")
    return reasons


# --- engine -----------------------------------------------------------------------------


def _repeats_question(kind: str, indicator_id: str, questionnaire: Questionnaire) -> bool:
    """A block of one question has the same value as its question: no separate finding or test."""
    return kind == "bloque" and len(questionnaire.questions_of(indicator_id)) == 1


def _finding_id(*parts: str) -> str:
    return "hallazgo:" + hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:16]


class _Builder:
    def __init__(self, company_id, questionnaire, resources, rules, catalog):
        self.company_id = company_id
        self.questionnaire = questionnaire
        self.resources = resources
        self.rules = rules
        self.catalog = catalog
        self.templates = resources.templates
        self.client_questions = resources.client_questions

    def dimension_of(self, indicator: Indicator) -> str:
        if indicator.type == "bloque":
            return indicator.id
        return next(q.dimension for q in self.questionnaire.questions if q.id == indicator.id)

    def related_client_questions(self, indicator: Indicator) -> list[dict[str, Any]]:
        dimension = self.dimension_of(indicator)
        return [q for q in self.client_questions["questions"] if dimension in q["pulse_dimensions"]]

    def context(self, indicator: Indicator, finding_type: str) -> list[Context]:
        result = []
        evidence_ids = self.catalog.evidence
        for question in self.related_client_questions(indicator):
            ids = [
                key for key, item in evidence_ids.items()
                if item.kind == "indicador_publico" and not item.independent
                and self._public_dimension(key) in question["public_dimensions"]
            ]
            if ids:
                statement = self.templates["context_statement"].format(
                    client_question=question["title"], map_version=self.client_questions["version"])
                result.append(Context(kind="publico", statement=statement, evidence=sorted(ids), limitations=[question["gap"]]))
        if finding_type in ("oportunidad", "deterioro"):
            members = (
                [q.id for q in self.questionnaire.questions_of(indicator.id)] if indicator.type == "bloque" else [indicator.id]
            )
            for link in self.client_questions["model_links"]:
                key = model_id(self.resources, link["factor"])
                if key in evidence_ids and set(link["pulse_questions"]) & set(members):
                    statement = self.templates["model_statement"].format(
                        model=self.resources.model["model"], factor=link["factor"],
                        questions=" y ".join(link["pulse_questions"]))
                    result.append(Context(kind="modelo", statement=statement, evidence=[key],
                                          limitations=list(self.resources.model["limitations"])))
        return result

    def _public_dimension(self, evidence_id: str) -> str | None:
        indicator_id = evidence_id.removeprefix("publico:")
        item = next((i for i in self.resources.public["indicators"] if i["indicator_id"] == indicator_id), None)
        return item["dimension"]["id"] if item else None

    def finding(self, finding_type, campaign_id, population, indicator, evidence, statistics, values,
                compared=None) -> Finding:
        template = self.templates["types"][finding_type]
        dimension = self.templates["dimensions"][self.dimension_of(indicator)]
        values = {"population": population.label, "indicator": indicator.label, **values}
        hypotheses = [] if finding_type in ("fortaleza", "mejora", "estabilidad") else [
            Hypothesis(text=t) for t in dimension["hypotheses"]]
        limitations = list(template["limitations"]) + list(self.templates["common_limitations"])
        if finding_type in ("oportunidad", "deterioro", "divergencia"):
            limitations += dimension["limitations"]
        title = template["title"].format(**values)
        return Finding(
            id=_finding_id(self.company_id, campaign_id, compared or "", finding_type, population.id, indicator.id),
            type=finding_type,
            templates_version=self.templates["version"],
            company_id=self.company_id,
            campaign_id=campaign_id,
            compared_campaign_id=compared,
            population=population,
            indicator=indicator,
            title=title[0].upper() + title[1:],
            observation=template["observation"].format(**values),
            evidence=evidence,
            statistics=statistics,
            hypotheses=hypotheses,
            context=self.context(indicator, finding_type),
            limitations=limitations,
            interventions=list(dimension["interventions"]) if finding_type in ("oportunidad", "deterioro", "divergencia") else [],
            client_questions=[q["id"] for q in self.related_client_questions(indicator)],
        )


def findings_report(
    company_id: str,
    campaigns: Sequence[Mapping[str, Any]],
    outputs: Sequence[Mapping[str, Any]],
    campaign_id: str,
    questionnaire: Questionnaire,
    resources: Resources | None = None,
    rules: FindingRules = FINDING_RULES,
) -> dict[str, Any]:
    """Proposed findings and priorities of one campaign, verified against the evidence catalogue.

    ``campaigns`` and ``outputs`` are every campaign of the company in order
    and its protected aggregated output; only campaigns up to ``campaign_id``
    with the same questionnaire version are compared.
    """
    resources = resources or Resources.load()
    index = next(i for i, c in enumerate(campaigns) if c["id"] == campaign_id)
    target_output = outputs[index]
    history = [
        (c, o) for c, o in zip(campaigns[: index + 1], outputs[: index + 1])
        if o["questionnaire_version"] == target_output["questionnaire_version"]
    ]
    catalog = build_catalog(company_id, campaigns, outputs, questionnaire, resources)
    builder = _Builder(company_id, questionnaire, resources, rules, catalog)
    findings: list[Finding] = []
    changes: list[dict[str, Any]] = []
    company_population = Population(type="empresa", id=COMPANY, label="la empresa")

    # 1. Strengths and opportunities of the company in the campaign.
    current = measures(target_output["company"], questionnaire) if _published(target_output["company"]) else {}
    for (kind, indicator_id), m in sorted(current.items()):
        if _repeats_question(kind, indicator_id, questionnaire):
            continue
        if m.percent >= rules.strength_min_percent:
            finding_type = "fortaleza"
        elif m.percent < rules.opportunity_max_percent:
            finding_type = "oportunidad"
        else:
            continue
        low, high = wilson(m.p, m.effective_n)
        indicator = _indicator(kind, indicator_id, questionnaire)
        statistics = {"strength_percent": m.percent, "interval95": [low * 100, high * 100], "test": "Wilson 95 %",
                      "crosses_threshold": low * 100 < rules.strength_min_percent <= high * 100
                      if finding_type == "fortaleza" else low * 100 < rules.opportunity_max_percent <= high * 100}
        findings.append(builder.finding(
            finding_type, campaign_id, company_population, indicator,
            [pulse_id(company_id, campaign_id, COMPANY, indicator_id)], statistics,
            {"value": _pct(m.percent), "denominator": m.denominator, "campaign": campaigns[index]["label"]},
        ))

    # 2. Changes against earlier comparable campaigns (previous and first).
    if len(history) > 1 and _published(target_output["company"]):
        changed = excluded_keys([o for _, o in history])
        starts = sorted({len(history) - 2, 0})
        for start in starts:
            first_campaign, first_output = history[start]
            if not _published(first_output["company"]):
                continue
            before = measures(first_output["company"], questionnaire)
            for kind in ("pregunta", "bloque"):
                keys = sorted(k for k in (before.keys() & current.keys()) - changed
                              if k[0] == kind and not _repeats_question(*k, questionnaire))
                p_values = {k: two_proportion_p(before[k].p, before[k].effective_n, current[k].p, current[k].effective_n) for k in keys}
                adjusted = holm(p_values)
                for key in keys:
                    a, b = before[key], current[key]
                    low, high = newcombe(a.p, a.effective_n, b.p, b.effective_n)
                    diff = b.percent - a.percent
                    significant = adjusted[key] < rules.alpha and abs(diff) >= rules.relevant_change_points
                    margin = rules.stability_margin_points
                    if significant:
                        classification = "mejora" if diff > 0 else "deterioro"
                    elif -margin < low * 100 and high * 100 < margin:
                        classification = "estabilidad"
                    else:
                        classification = "sin_cambio_concluyente"
                    statistics = {
                        "change_points": diff, "interval95": [low * 100, high * 100], "p_value": p_values[key],
                        "p_value_holm": adjusted[key], "family_size": len(keys),
                        "test": "z de dos proporciones con corrección de Holm; intervalo de Newcombe",
                        "effective_n": [a.effective_n, b.effective_n], "classification": classification,
                    }
                    changes.append({"from": first_campaign["id"], "to": campaign_id, "indicator": {"type": kind, "id": key[1]}, **statistics})
                    if classification == "sin_cambio_concluyente":
                        continue
                    indicator = _indicator(kind, key[1], questionnaire)
                    findings.append(builder.finding(
                        classification, campaign_id, company_population, indicator,
                        [pulse_id(company_id, first_campaign["id"], COMPANY, key[1]),
                         pulse_id(company_id, campaign_id, COMPANY, key[1]),
                         change_id(company_id, first_campaign["id"], campaign_id, COMPANY, key[1])],
                        statistics,
                        {"value_from": _pct(a.percent), "value_to": _pct(b.percent), "denominator_from": a.denominator,
                         "denominator_to": b.denominator, "campaign_from": first_campaign["label"],
                         "campaign_to": campaigns[index]["label"], "change": _points(diff),
                         "interval": _interval(low, high), "margin": f"{margin:g}"},
                        compared=first_campaign["id"],
                    ))

    # 3. Areas that diverge from the rest of the company (questions, one Holm family per campaign).
    divergent: dict[tuple[str, str], dict[str, Any]] = {}
    if _published(target_output["company"]):
        for area in target_output["areas"]:
            if not _published(area):
                continue
            for key, m in measures(area, questionnaire).items():
                if key[0] != "pregunta" or key not in current:
                    continue
                c = current[key]
                rest_n = c.denominator - m.denominator
                if rest_n <= 0:
                    continue
                rest_p = (c.p * c.denominator - m.p * m.denominator) / rest_n
                divergent[(area["id"], key[1])] = {"area": area, "m": m, "c": c, "rest_p": rest_p, "rest_n": rest_n,
                                                   "p": two_proportion_p(rest_p, rest_n, m.p, m.denominator)}
    adjusted_areas = holm({k: v["p"] for k, v in divergent.items()})
    for (area_id, question_id), v in sorted(divergent.items()):
        low, high = newcombe(v["rest_p"], v["rest_n"], v["m"].p, v["m"].denominator)
        diff = (v["m"].p - v["rest_p"]) * 100
        if adjusted_areas[(area_id, question_id)] >= rules.alpha or abs(diff) < rules.relevant_change_points:
            continue
        population = Population(type="area", id=f"area.{area_id}", label=f"el área {v['area']['label']}")
        indicator = _indicator("pregunta", question_id, questionnaire)
        statistics = {"difference_vs_rest_points": diff, "interval95": [low * 100, high * 100], "p_value": v["p"],
                      "p_value_holm": adjusted_areas[(area_id, question_id)], "family_size": len(divergent),
                      "test": "z de dos proporciones, área frente al resto de la empresa, con corrección de Holm"}
        findings.append(builder.finding(
            "divergencia", campaign_id, population, indicator,
            [pulse_id(company_id, campaign_id, population.id, question_id), pulse_id(company_id, campaign_id, COMPANY, question_id)],
            statistics,
            {"value": _pct(v["m"].percent), "denominator": v["m"].denominator, "reference_value": _pct(v["c"].percent),
             "campaign": campaigns[index]["label"], "change": _points(diff), "interval": _interval(low, high)},
        ))

    # 4. Verification before anything is shown.
    accepted, rejected = [], []
    for finding in findings:
        reasons = verify_finding(finding, catalog)
        (rejected if reasons else accepted).append(finding if not reasons else {"id": finding.id, "reasons": reasons})

    return {
        "company_id": company_id,
        "campaign": {"id": campaign_id, "label": campaigns[index]["label"]},
        "compared_campaigns": [c["id"] for c, _ in history[:-1]],
        "status": "propuesto",
        "notice": resources.templates["notice"],
        "rules": rules.to_dict(),
        "templates_version": resources.templates["version"],
        "client_questions_version": resources.client_questions["version"],
        "context_policy": resources.templates["external_sources"],
        "findings": [f.model_dump() for f in accepted],
        "priorities": [p.model_dump() for p in priorities(current, accepted, questionnaire, builder, rules)],
        "changes": changes,
        "rejected": rejected,
    }


def priorities(
    current: Mapping[tuple[str, str], Measure],
    findings: Sequence[Finding],
    questionnaire: Questionnaire,
    builder: _Builder,
    rules: FindingRules,
) -> list[Priority]:
    """Questions to review first, in a reproducible order.

    1. opportunity that also deteriorates; 2. opportunity; 3. deterioration
    above the opportunity threshold. Inside each tier, the lowest strength
    first, then the question id.
    """
    by_question: dict[str, list[Finding]] = {}
    for f in findings:
        if f.population.type == "empresa" and f.indicator.type == "pregunta":
            by_question.setdefault(f.indicator.id, []).append(f)
    ranked = []
    for (kind, question_id), m in current.items():
        if kind != "pregunta":
            continue
        related = by_question.get(question_id, [])
        opportunity = any(f.type == "oportunidad" for f in related)
        deterioration = any(f.type == "deterioro" for f in related)
        if not (opportunity or deterioration):
            continue
        tier = 1 if opportunity and deterioration else 2 if opportunity else 3
        criteria = []
        if opportunity:
            criteria.append(f"fortaleza inferior al {rules.opportunity_max_percent:g} %")
        if deterioration:
            criteria.append("deterioro significativo frente a una campaña comparable")
        ranked.append((tier, m.percent, question_id, m, criteria, related))
    result = []
    for rank, (_tier, _percent, question_id, m, criteria, related) in enumerate(sorted(ranked), start=1):
        indicator = _indicator("pregunta", question_id, questionnaire)
        result.append(Priority(
            rank=rank, indicator=indicator, strength_percent=m.percent, improvement_percent=100 - m.percent,
            criteria=criteria, finding_ids=[f.id for f in related if f.type in ("oportunidad", "deterioro")],
            client_questions=[q["id"] for q in builder.related_client_questions(indicator)],
        ))
    return result
