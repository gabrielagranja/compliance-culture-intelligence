"""Grounded generation over the evidence catalogue (``add-consultancy-mvp`` task 4.3).

Reusable by any model-written text about a company (the hypotheses of this
task now, the conversational copilot later), so that both share one context
builder, one output contract and one verifier:

1. **Context.** Only evidence the user may see: published values of the
   selected company (``cci.findings.Catalog``) and pertinent public references.
   Independent external evidence (Malaysia) is listed apart and may not support
   statements about the company's staff. Each item gets a short alias
   (``E1``, ``E2``...) so small models cite reliably.
2. **Structured output.** Every claim carries the aliases it relies on.
3. **Verification of every claim**, before anything is stored:
   - citations must exist in the context and there must be at least one;
   - every number must be a value of the cited evidence (rounded);
   - no causal language (also hedged links between a factor and the observed
     value, such as "lo que podría explicar"), no predictions, no risk or
     probability for the company; hypotheses must be worded as possibilities;
   - no comparison between the company and public studies: they measure other
     populations with other instruments;
   - **semantic coherence**: a valid reference is not enough. The claim must
     talk about what it cites (indicator, block or area), and its direction
     (improves/declines) and level (strength/weakness) must agree with the
     cited values. An optional second model call ("judge") can add an
     entailment check; it never replaces the deterministic one.
4. **Metrics.** Latency, tokens and estimated cost of every call, when the
   provider reports them.

The deterministic templates of ``cci.findings`` remain the fallback when no
model is available.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence

from cci.findings import CAUSAL, TENTATIVE, Catalog, Evidence
from cci.llm import Completion, LLMError
from cci.pulse import Questionnaire

# USD per million tokens (input, output). Anthropic first-party prices cached on 2026-11-03;
# a local model costs nothing per call. Unknown models report no cost rather than a guess.
PRICES: dict[str, tuple[float, float]] = {
    "claude-opus-5-5": (4.0, 20.0),
    "claude-sonnet-5-5": (2.0, 10.0),
    "claude-haiku-5-5": (0.10, 0.50),
}

PREDICTIVE = re.compile(
    r"\b(aumentará|disminuirá|empeorará|mejorará|bajará|subirá|ocurrirá|se producirá|sucederá|"
    r"predic\w*|pronóstic\w*|probabilidad|probable que|riesgo de acoso|riesgo de incumplimiento|"
    r"riesgo (alto|elevado) de)\b",
    re.IGNORECASE,
)
# Linking a factor to the observed result ("lo que podría explicar que solo el 43 %...") is a causal
# claim even when hedged; a hypothesis names a situation to contrast, not the reason for a value.
EXPLANATORY = re.compile(
    r"\b(explica|explican|explicar|explicaría|explicarían|explicando|se traduce\w*|da lugar a|dan lugar a|"
    r"conduce a|conducen a|a causa de|por culpa de|como consecuencia|como resultado de|es la razón|el motivo de|origina\w*|se deba a|se deban a|deberse a|"
    r"(?:ha|haya|han|hayan) sido afectad[oa]s? por|afectad[oa]s? por|influid[oa]s? por|influenciad[oa]s? por)\b",
    re.IGNORECASE,
)
# The Pulse and public studies measure different populations with different instruments: no comparison.
PUBLIC_TERMS = re.compile(r"\b(contexto público|datos públicos|estudios? públicos?|fuentes? públicas?|referencias? públicas?|"
                          r"osh pulse|osh|malasia|europe\w*|media europea)\b", re.IGNORECASE)
COMPARATIVE = re.compile(r"\b(más|menos|mayor|menor|superior|inferior|por encima|por debajo|igual que|similar a)\b",
                         re.IGNORECASE)
UP = re.compile(r"\b(mejor\w*|aument\w*|sub\w*|crec\w*|increment\w*|avanz\w*)\b", re.IGNORECASE)
DOWN = re.compile(r"\b(empeor\w*|deterior\w*|baj\w*|descen\w*|desciend\w*|ca[ií]\w*|disminu\w*|retroce\w*|reduc\w*)\b",
                  re.IGNORECASE)
HIGH = re.compile(r"\b(fortaleza\w*|elevad\w*|alt[oa]s?|buen\w*|positiv\w*)\b", re.IGNORECASE)
LOW = re.compile(r"\b(débil\w*|debilidad\w*|oportunidad\w* de mejora|insuficiente\w*|escas\w*|baj[oa]s?)\b", re.IGNORECASE)
NUMBER = re.compile(r"(?<![\w.])[-+−]?\d+(?:[.,]\d+)?")

CLAIMS_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "claims": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "evidence": {"type": "array", "items": {"type": "string"}},
                    "text": {"type": "string"},
                    "kind": {"type": "string", "enum": ["hipotesis", "hecho"]},
                },
                "required": ["evidence", "text", "kind"],
                "additionalProperties": False,
            },
        },
        "abstain": {"type": "boolean"},
        "reason": {"type": "string"},
    },
    "required": ["claims", "abstain", "reason"],
    "additionalProperties": False,
}

JUDGE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "verdicts": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "claim": {"type": "integer"},
                    "supported": {"type": "string", "enum": ["si", "parcial", "no"]},
                    "reason": {"type": "string"},
                },
                "required": ["claim", "supported", "reason"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["verdicts"],
    "additionalProperties": False,
}

JUDGE_PROMPT = """Evalúas si cada afirmación está respaldada por las evidencias que cita. Respondes en español.
Para cada afirmación numerada indica "si" cuando las evidencias la respaldan, "parcial" cuando la
respaldan solo en parte o es una hipótesis compatible con ellas, y "no" cuando las contradicen o
hablan de otra cosa. No uses conocimiento externo."""


def _plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")


# --- context ------------------------------------------------------------------------------


@dataclass
class GroundingContext:
    """The evidence a model may see and cite, with aliases ``E1``, ``E2``..."""

    company_id: str
    aliases: dict[str, Evidence]
    questionnaire: Questionnaire

    @classmethod
    def build(cls, catalog: Catalog, company_id: str, evidence_ids: Sequence[str], questionnaire: Questionnaire) -> GroundingContext:
        aliases: dict[str, Evidence] = {}
        for evidence_id in dict.fromkeys(evidence_ids):
            item = catalog.evidence.get(evidence_id)
            if item is None or item.company_id not in (None, company_id):
                continue  # never another company's value, nor a protected or unknown one
            aliases[f"E{len(aliases) + 1}"] = item
        return cls(company_id, aliases, questionnaire)

    def resolve(self, alias: str) -> Evidence | None:
        return self.aliases.get(alias.strip().strip("[]").upper())

    def describe(self, alias: str, item: Evidence) -> str:
        parts = [f"[{alias}]"]
        if item.kind in ("indicador_pulse", "cambio_pulse"):
            parts.append(f"{item.population.label if item.population else ''} · {item.indicator.label if item.indicator else ''}")
            parts.append("campañas " + " → ".join(item.campaign_ids) if item.kind == "cambio_pulse" else f"campaña {item.campaign_ids[0]}")
            if item.kind == "indicador_pulse":
                parts.append(f"fortaleza {item.value:.1f} % (n = {item.denominator})")
            else:
                low, high = item.interval95 or (None, None)
                parts.append(f"cambio {item.value:+.1f} puntos (IC 95 %: {low:+.1f} a {high:+.1f})")
        elif item.kind == "indicador_publico":
            scope = "INDEPENDIENTE: no describe a la plantilla de la empresa" if item.independent else "contexto público"
            parts.append(f"{scope} · {item.source} · {item.value:.1f} % (n = {item.denominator})")
        else:
            parts.append(f"factor asociado en datos públicos (OSH Pulse 2025), sin valor para la empresa: {item.id.split(':')[-1]}")
        return " · ".join(p for p in parts if p)

    def render(self) -> str:
        return "\n".join(self.describe(alias, item) for alias, item in self.aliases.items())


# --- verification -------------------------------------------------------------------------


def _numbers(text: str) -> list[float]:
    found = []
    for raw in NUMBER.findall(text):
        if re.fullmatch(r"P\d+", raw):
            continue
        found.append(float(raw.replace("−", "-").replace(",", ".")))
    return found


def _allowed_numbers(items: Sequence[Evidence]) -> list[float]:
    allowed: list[float] = [95.0]  # the confidence level of the intervals
    for item in items:
        for campaign in item.campaign_ids:
            allowed += [float(part) for part in re.findall(r"\d+", campaign)]
        for value in (item.value, item.denominator, *(item.interval95 or ())):
            if value is not None:
                allowed += [float(value), abs(float(value))]
        if item.value is not None and item.kind == "indicador_pulse":
            allowed.append(100 - float(item.value))  # improvement percent, the complement
    return allowed


def _matches(number: float, allowed: Sequence[float]) -> bool:
    return any(abs(number - a) <= 0.05 + 1e-9 or (number.is_integer() and abs(number - a) < 0.5) for a in allowed)


def _topic_terms(item: Evidence, questionnaire: Questionnaire) -> set[str]:
    terms: set[str] = set()
    if item.indicator is not None:
        terms.add(_plain(item.indicator.id))
        dimension = item.indicator.id if item.indicator.type == "bloque" else next(
            (q.dimension for q in questionnaire.questions if q.id == item.indicator.id), None)
        if dimension:
            terms |= {w for w in _plain(questionnaire.dimensions[dimension]).split() if len(w) > 4}
            terms |= {w for w in _plain(dimension).split("_") if len(w) > 4}
    if item.population is not None and item.population.type == "area":
        terms |= {w for w in _plain(item.population.label).split() if len(w) > 3 and w not in ("area",)}
    return terms


def verify_claim(text: str, kind: str, cited: Sequence[str], context: GroundingContext) -> list[str]:
    """Reasons to reject one generated claim; empty when it is grounded and coherent."""
    reasons: list[str] = []
    if not cited:
        return ["afirmación sin evidencia citada"]
    items = []
    for alias in cited:
        item = context.resolve(alias)
        if item is None:
            reasons.append(f"cita una evidencia inexistente o no autorizada: {alias}")
        else:
            items.append(item)
    if reasons:
        return reasons
    if any(i.independent for i in items):
        reasons.append("una evidencia externa independiente no puede sustentar afirmaciones sobre la plantilla")
    if CAUSAL.search(text) or EXPLANATORY.search(text):
        reasons.append("atribuye causas")
    if PREDICTIVE.search(text):
        reasons.append("formula predicciones, probabilidades o riesgo para la empresa")
    if kind == "hipotesis" and not TENTATIVE.search(text):
        reasons.append("la hipótesis no se formula como posibilidad")
    if COMPARATIVE.search(text) and (PUBLIC_TERMS.search(text) or any(
            i.kind not in ("indicador_pulse", "cambio_pulse") for i in items)):
        reasons.append("compara la empresa con estudios públicos sin una correspondencia validada")
    allowed = _allowed_numbers(items)
    for number in _numbers(text):
        if not _matches(number, allowed):
            reasons.append(f"cifra no respaldada por la evidencia citada: {number:g}")
    # Semantic coherence: about what it cites, in the direction and level the values show.
    company_items = [i for i in items if i.kind in ("indicador_pulse", "cambio_pulse")]
    plain = _plain(text)
    if company_items:
        terms = set().union(*(_topic_terms(i, context.questionnaire) for i in company_items))
        if terms and not any(t in plain for t in terms):
            reasons.append("no trata del indicador, bloque o área que cita")
        cited_areas = {i.population.id for i in company_items if i.population and i.population.type == "area"}
        for item in context.aliases.values():
            if item.population and item.population.type == "area" and item.population.id not in cited_areas:
                label = _plain(item.population.label.removeprefix("el área "))
                if label and re.search(rf"\b{re.escape(label)}\b", plain):
                    reasons.append(f"menciona un área cuya evidencia no cita: {item.population.label}")
                    break
    changes = [i.value for i in items if i.kind == "cambio_pulse" and i.value is not None]
    if changes:
        says_up, says_down = bool(UP.search(text)), bool(DOWN.search(text))
        if says_up and not says_down and all(v < 0 for v in changes):
            reasons.append("afirma una mejora y la evidencia citada muestra un descenso")
        if says_down and not says_up and all(v > 0 for v in changes):
            reasons.append("afirma un descenso y la evidencia citada muestra una mejora")
    levels = [i.value for i in items if i.kind == "indicador_pulse" and i.value is not None]
    if levels and not changes:
        says_high, says_low = bool(HIGH.search(text)), bool(LOW.search(text))
        if says_high and not says_low and all(v < 50 for v in levels):
            reasons.append("presenta como fortaleza un valor bajo")
        if says_low and not says_high and all(v >= 70 for v in levels):
            reasons.append("presenta como debilidad un valor alto")
    return reasons


# --- generation ---------------------------------------------------------------------------


@dataclass
class Claim:
    text: str
    kind: str
    evidence: list[str]  # catalogue ids, resolved from the aliases
    reasons: list[str] = field(default_factory=list)
    judge: dict[str, Any] | None = None

    @property
    def accepted(self) -> bool:
        return not self.reasons


@dataclass
class GroundedResult:
    claims: list[Claim]
    abstained: bool
    reason: str
    metrics: list[dict[str, Any]]

    @property
    def accepted(self) -> list[Claim]:
        return [c for c in self.claims if c.accepted]

    @property
    def rejected(self) -> list[Claim]:
        return [c for c in self.claims if not c.accepted]


def metrics(completion: Completion, provider: str, purpose: str) -> dict[str, Any]:
    price = PRICES.get(completion.model)
    cost = None
    if provider.startswith("ollama"):
        cost = 0.0
    elif price and completion.input_tokens is not None and completion.output_tokens is not None:
        cost = (completion.input_tokens * price[0] + completion.output_tokens * price[1]) / 1_000_000
    return {"purpose": purpose, "provider": provider, "model": completion.model, "latency_ms": round(completion.latency_ms, 1),
            "input_tokens": completion.input_tokens, "output_tokens": completion.output_tokens,
            "cost_usd": None if cost is None else round(cost, 6), "refused": completion.refused}


def generate(generator, system: str, task: str, context: GroundingContext, judge=None) -> GroundedResult:
    """Ask ``generator`` for claims over ``context`` and verify every one of them.

    ``generator`` is any adapter of ``cci.llm`` (``complete_json``). Raises
    ``LLMError`` when the provider fails, so callers can fall back.
    """
    user = f"Evidencias disponibles (cita solo estos identificadores):\n{context.render()}\n\nTarea:\n{task}"
    completion = generator.complete_json(system, user, CLAIMS_SCHEMA, "grounded_claims")
    run_metrics = [metrics(completion, generator.name, "generacion")]
    if completion.refused:
        return GroundedResult([], True, "El modelo rechazó la petición.", run_metrics)
    try:
        data = json.loads(completion.text)
        raw_claims = list(data["claims"])
        if not isinstance(data["abstain"], bool):  # required by the contract; the claims decide
            raise ValueError("abstain")
        reason = str(data.get("reason") or "")
    except (KeyError, TypeError, ValueError):
        return GroundedResult([], True, "La respuesta del modelo no tiene el formato esperado.", run_metrics)
    claims = []
    for raw in raw_claims:
        aliases = [str(a) for a in raw.get("evidence", [])]
        text, kind = str(raw.get("text", "")).strip(), str(raw.get("kind", "hipotesis"))
        reasons = verify_claim(text, kind, aliases, context) if text else ["afirmación vacía"]
        resolved = [context.resolve(a).id for a in aliases if context.resolve(a) is not None]
        claims.append(Claim(text, kind, resolved, reasons))
    if judge is not None and any(c.accepted for c in claims):
        run_metrics.append(_judge(judge, claims, context))
    return GroundedResult(claims, not claims, reason, run_metrics)  # no claims is an abstention, declared or not


def _judge(judge, claims: list[Claim], context: GroundingContext) -> dict[str, Any]:
    """Second opinion on entailment; a claim judged unsupported is rejected, never the reverse."""
    candidates = [(i, c) for i, c in enumerate(claims) if c.accepted]
    by_id = {item.id: alias for alias, item in context.aliases.items()}
    lines = []
    for i, claim in candidates:
        cited = "\n".join("   " + context.describe(by_id[e], context.aliases[by_id[e]]) for e in claim.evidence)
        lines.append(f"Afirmación {i}: {claim.text}\n   Evidencias citadas:\n{cited}")
    completion = judge.complete_json(JUDGE_PROMPT, "\n\n".join(lines), JUDGE_SCHEMA, "claim_support")
    try:
        verdicts = {int(v["claim"]): v for v in json.loads(completion.text)["verdicts"]}
    except (KeyError, TypeError, ValueError):
        verdicts = {}
    for i, claim in candidates:
        verdict = verdicts.get(i)
        claim.judge = verdict
        if verdict is None:
            claim.reasons.append("el juez no evaluó la afirmación")
        elif verdict.get("supported") == "no":
            claim.reasons.append(f"el juez no la considera respaldada: {verdict.get('reason', '')}".strip())
    return metrics(completion, judge.name, "juez")


__all__ = ["CLAIMS_SCHEMA", "GroundingContext", "GroundedResult", "LLMError", "generate", "metrics", "verify_claim"]
