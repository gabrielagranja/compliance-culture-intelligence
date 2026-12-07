"""Hypotheses proposed by a language model, as drafts for review (``add-consultancy-mvp`` task 4.3).

The facts of an insight always come from the deterministic engine; the model
only proposes hypotheses about them. It sees only the insight's evidence and
related published values of the same company (``cci.grounding``), every claim
is verified, and the accepted ones are stored through ``ReviewStore.save_proposal``
as a new draft (origin ``llm``) that a person must review. Without a model, or
when it fails, the deterministic hypotheses of the engine remain.
"""

from __future__ import annotations

from typing import Any, Mapping

from cci.findings import Catalog, Hypothesis
from cci.grounding import GroundingContext, generate
from cci.llm import LLMError
from cci.pulse import Questionnaire
from cci.review import ReviewStore

MAX_HYPOTHESES = 3

SYSTEM_PROMPT = """Ayudas a una consultora de cumplimiento normativo a formular hipótesis sobre resultados
agregados y anónimos de una encuesta de cultura ética. Respondes en español.

Reglas obligatorias:
- Propón hipótesis, nunca conclusiones: formúlalas como posibilidad ("podría", "es posible que").
- Cada hipótesis cita en "evidence" al menos un resultado de la empresa ([E1], [E2]...) y habla del
  indicador, bloque o área que cita.
- No atribuyas causas ni enlaces un factor con el resultado ("lo que explicaría..."): describe una
  situación que la consultora pueda contrastar. No hagas predicciones ni estimes riesgos o
  probabilidades para la empresa ni para personas.
- No compares la empresa con los datos públicos: miden otras poblaciones con otros instrumentos.
- No escribas cifras que no aparezcan en las evidencias citadas.
- Las evidencias marcadas como INDEPENDIENTE describen a otra población: no las uses para
  afirmar nada sobre la plantilla de la empresa.
- Usa "kind": "hipotesis". Si las evidencias no permiten ninguna hipótesis razonable, devuelve
  "abstain": true y explica el motivo en "reason"."""


def context_for(content: Mapping[str, Any], catalog: Catalog, questionnaire: Questionnaire) -> GroundingContext:
    """The insight's evidence plus the published values of the same indicators in other campaigns."""
    ids = list(content["evidence"]) + [e for c in content.get("context", []) for e in c["evidence"]]
    indicators = {catalog.evidence[e].indicator.id for e in content["evidence"]
                  if e in catalog.evidence and catalog.evidence[e].indicator is not None}
    related = [
        key for key, item in catalog.evidence.items()
        if item.company_id == content["company_id"] and item.indicator is not None and item.indicator.id in indicators
        and item.population is not None and item.population.type == "empresa"
    ]
    return GroundingContext.build(catalog, content["company_id"], ids + sorted(related), questionnaire)


def task_for(content: Mapping[str, Any]) -> str:
    return (
        f"Hecho observado (calculado por el motor estadístico, no lo modifiques):\n{content['observation']}\n\n"
        f"Propón como máximo {MAX_HYPOTHESES} hipótesis que la consultora pueda contrastar con la empresa."
    )


def propose(
    store: ReviewStore,
    user: str,
    company_id: str,
    insight_id: int,
    catalog: Catalog,
    questionnaire: Questionnaire,
    generator=None,
    judge=None,
) -> dict[str, Any]:
    """Ask the model for hypotheses on one stored insight and save the verified ones as a new draft."""
    detail = store.detail(company_id, insight_id)
    content = detail["content"]
    if generator is None:
        return store.record_llm_run(user, company_id, detail, mode="determinista",
                                    reason="No hay ningún modelo configurado: se mantienen las hipótesis del motor.")
    context = context_for(content, catalog, questionnaire)
    try:
        result = generate(generator, SYSTEM_PROMPT, task_for(content), context, judge=judge)
    except LLMError as error:
        return store.record_llm_run(user, company_id, detail, mode="determinista",
                                    reason=f"Modelo no disponible ({error}); se mantienen las hipótesis del motor.")
    for claim in result.claims:
        if claim.kind != "hipotesis":
            claim.reasons.append("los hechos los aporta el motor estadístico, no el modelo")
        if not any(catalog.evidence[e].kind in ("indicador_pulse", "cambio_pulse") for e in claim.evidence):
            claim.reasons.append("una hipótesis sobre la empresa debe citar al menos un resultado de la empresa")
    if not result.claims and not result.reason:
        result.reason = "El modelo no propuso hipótesis; se mantienen las del motor." 
    accepted = [c for c in result.claims if c.accepted][:MAX_HYPOTHESES]
    created = None
    if accepted:
        cited = [e for c in accepted for e in c.evidence if not catalog.evidence[e].independent
                 and catalog.evidence[e].kind in ("indicador_pulse", "cambio_pulse")]
        proposal = {
            **{k: v for k, v in content.items() if k != "recommendations"},
            "id": f"{content['id']}#llm:v{detail['current_version']}:{generator.name}",
            "origin": "llm",
            "hypotheses": [Hypothesis(text=c.text, origin="llm").model_dump() for c in accepted],
            "evidence": list(dict.fromkeys(list(content["evidence"]) + cited)),
            "recommendations": [],
        }
        created = store.save_proposal(user, proposal, change_kind="propuesta_llm")
    return store.record_llm_run(
        user, company_id, detail, mode="llm", reason=result.reason, created_insight_id=created,
        claims=[{"text": c.text, "kind": c.kind, "evidence": c.evidence, "accepted": c.accepted, "reasons": list(dict.fromkeys(c.reasons)),
                 "judge": c.judge} for c in result.claims],
        metrics=result.metrics, abstained=result.abstained,
    )
