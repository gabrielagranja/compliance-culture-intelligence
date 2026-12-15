"""Compliance Intelligence Copilot (``add-consultancy-mvp`` tasks 7.1 and 7.3).

One entry point for a user's question, with two sources and nothing else:

- **Published aggregated results of the user's company** (7.3): only the
  snapshots that the approver published to the corporate portal
  (``cci.portal``). Values are copied from the snapshot, never generated, so a
  model cannot invent a figure; a protected area gets its status and no value.
- **Authorised policy corpus** (``cci.assistant``): retrieval, generation with
  citation and claim verification, and the extractive fallback (7.1).

- **The consultancy's own analysis** (14-12-2026, ADR 0007 updated): only when the user is the consultancy, the
  findings of the company's latest campaign with findings (also those still to review) and its action plans, copied
  from what the review screens already show. The company never receives them. Nothing is generated or stored.

The scope rules of the documentary assistant come first (complaints, individual
cases, legal advice...), so the copilot keeps every abstention it had. It never
reads individual answers, unpublished results or protected segments.
"""

from __future__ import annotations

import re
from typing import Any, Mapping, Sequence

from cci.action_catalog import ActionCatalog
from cci.assistant import Assistant, normalise, scope_check
from cci.findings import FINDING_RULES
from cci.group_scope import GROUP_WORDS
from cci.pulse import load_questionnaire

RESULT_TERMS = re.compile(
    r"\b(pulse|encuesta|resultado|resultados|fortaleza|puntuacion|indicador|indicadores|dimension|dimensiones|"
    r"evolucion|participacion|campana|area|areas|departamento)\b"
)
# «¿Qué acciones serían idóneas…?»: the consultancy asks for suggested actions, not for a result or a policy.
ACTION_TERMS = re.compile(
    r"\b(accion|acciones|recomendar|recomendacion|recomendaciones|recomiendas|idonea|idoneas|idoneo|idoneos|"
    r"que hacer|que podemos hacer|por donde empezar|medidas|propuestas|intervencion|intervenciones|mejorar)\b")
# «¿Hay alguna desviación significativa?», «¿qué hallazgos quedan por revisar?», «¿cómo van los planes?».
FINDING_TERMS = re.compile(
    r"\b(hallazgo|hallazgos|observacion|observaciones|desviacion|desviaciones|significativa|significativas|"
    r"significativo|significativos|anomalia|anomalias|prioridad|prioridades|pendiente|pendientes|deterioro|"
    r"deterioros|oportunidad|oportunidades|divergencia|divergencias|se aparta|por revisar|revisar)\b")
PLAN_TERMS = re.compile(r"\b(plan|planes|seguimiento|vencida|vencidas|retrasada|retrasadas|en curso|bloqueada|bloqueadas)\b")
CONCERN_TYPES = ("oportunidad", "deterioro", "divergencia")
TYPE_LABELS = {"fortaleza": "fortaleza", "oportunidad": "oportunidad de mejora", "mejora": "mejora", "deterioro": "deterioro",
               "estabilidad": "estabilidad", "divergencia": "divergencia", "otro": "otra"}
STATUS_LABELS = {"propuesto": "propuesto", "en_revision": "en revisión", "requiere_investigacion": "requiere investigación",
                 "descarte_propuesto": "descarte propuesto", "aprobado": "aprobado", "descartado": "descartado"}
ACTION_STATUS = {"pendiente": "pendientes", "en_curso": "en curso", "bloqueada": "bloqueadas",
                 "cancelacion_propuesta": "con cancelación propuesta", "completada": "completadas", "cancelada": "canceladas"}
NO_ANALYSIS = ("Todavía no hay hallazgos preparados para esta empresa. Prepáralos en Hallazgos y vuelve a preguntarme.")
NO_DIMENSION = ("Indica de qué dimensión quieres acciones (por ejemplo, viabilidad o apoyo) y las busco en el "
                "catálogo.")
SEVERAL_DIMENSIONS = "Pregunta por una dimensión cada vez para que las acciones sean las de esa dimensión."
GROUP_ACTIONS = ("Las acciones del catálogo son para toda la empresa: no se orientan a equipos, áreas ni personas "
                 "concretas.")
NO_ACTIONS = "El catálogo no tiene acciones disponibles para esa dimensión, así que no propongo ninguna."
NO_RESULTS = "Todavía no hay resultados publicados para tu empresa; la consultora los publicará tras revisarlos."
PROTECTED = "Ese grupo está protegido para preservar el anonimato: no se muestra ningún valor."


def _percent(value: float | None) -> str:
    return "—" if value is None else f"{value:.1f} %".replace(".", ",")


def _mentions(question: str, label: str) -> bool:
    words = [w for w in re.findall(r"[a-z0-9]+", normalise(label)) if len(w) > 3]
    return bool(words) and all(re.search(rf"\b{re.escape(w[:6])}", question) for w in words)


def _figures(insight: Mapping[str, Any]) -> str:
    """The engine's figure of a finding, as the review shows it; nothing is computed here."""
    stats = insight.get("statistics") or {}
    parts = []
    if isinstance(stats.get("strength_percent"), (int, float)):
        parts.append(_percent(float(stats["strength_percent"])) + " de respuestas favorables")
    interval = stats.get("interval95")
    if isinstance(interval, list) and len(interval) == 2:
        unit = " %" if isinstance(stats.get("strength_percent"), (int, float)) else " puntos"  # a difference is in points
        low, high = (f"{v:.1f}".replace(".", ",") for v in interval)
        parts.append(f"intervalo del 95 %: de {low} a {high}{unit}")
    if stats.get("crosses_threshold") is True:
        parts.append("el intervalo incluye el umbral: lectura menos firme")
    return f" ({'; '.join(parts)})" if parts else ""


class Copilot:
    def __init__(self, assistant: Assistant):
        self.assistant = assistant

    def ask(self, question: str, published_results: Sequence[Mapping[str, Any]] | None = None,
            actions: ActionCatalog | None = None, analysis: Mapping[str, Any] | None = None) -> dict[str, Any]:
        """``published_results`` are the company's portal snapshots; ``None`` when the user has no company context.

        ``actions`` and ``analysis`` are given only to the consultancy: the company never gets suggested actions nor
        the findings and plans under review.
        """
        text = normalise(question or "")
        rule = scope_check(question or "")
        if analysis is not None and (rule is None or rule.category == "datos_de_encuesta"):
            asks_plans = PLAN_TERMS.search(text) is not None
            if asks_plans or FINDING_TERMS.search(text):
                named = actions is not None and any(_mentions(text, label) for label in load_questionnaire().dimensions.values())
                # A question that names one dimension and asks for actions keeps going to the catalog.
                if not (named and ACTION_TERMS.search(text) and not asks_plans):
                    return self._analysis(text, analysis, plans=asks_plans)
        # Questions the scope rules refuse (a person, a dismissal, legal advice...) keep their refusal.
        if actions is not None and ACTION_TERMS.search(text) and (rule is None or rule.category == "datos_de_encuesta"):
            return self._actions(question, text, published_results or (), actions)
        about_results = (rule is not None and rule.category == "datos_de_encuesta") or (
            rule is None and RESULT_TERMS.search(text) is not None)
        if about_results and published_results is not None:
            return self._results(text, published_results)
        reply = self.assistant.ask(question)
        return {**reply, "source": "politicas"}

    def _analysis(self, text: str, analysis: Mapping[str, Any], plans: bool) -> dict[str, Any]:
        """The findings under review or the action plans, with their figures copied from the review screens."""
        base = {"source": "analisis_de_la_consultora", "mode": "determinista_analisis"}
        campaign = analysis.get("campaign")
        if plans:
            return {**base, **self._plans_answer(analysis.get("actions") or {}, campaign)}
        items = analysis.get("insights") or []
        if not items or campaign is None:
            return {**base, "status": "abstained", "category": "sin_hallazgos", "reason": NO_ANALYSIS}
        label = campaign["label"].lower()
        by_type: dict[str, int] = {}
        for i in items:
            by_type[i["type"]] = by_type.get(i["type"], 0) + 1
        pending = [i for i in items if i["status"] not in ("aprobado", "descartado")]
        concerns = [i for i in items if i["type"] in CONCERN_TYPES]
        counts = ", ".join(f"{n} {TYPE_LABELS.get(t, t)}" for t, n in by_type.items())
        lines = [f"En la campaña de {label} hay {len(items)} hallazgos ({counts}); {len(pending)} pendientes de aprobar."]
        if concerns:
            lines.append("Los que piden más atención (oportunidades, deterioros y divergencias):")
            for i in concerns[:8]:
                lines.append(f"- {i['title']} · {STATUS_LABELS.get(i['status'], i['status'])}{_figures(i)}.")
            if len(concerns) > 8:
                lines.append(f"…y {len(concerns) - 8} más en Hallazgos.")
        else:
            lines.append("Ninguno es una oportunidad de mejora, un deterioro ni una divergencia.")
        return {**base, "status": "answered", "answer": "\n".join(lines), "counts": by_type,
                "citations": [{"campaign": campaign["id"], "label": campaign["label"],
                               "quote": "Hallazgos de la campaña, también los pendientes de aprobar."}],
                "note": ("«Significativo» sigue las reglas del motor: el intervalo del 95 % no incluye el umbral. Son lecturas "
                         "para contrastar, no conclusiones ni causas. Nada se aprueba ni se publica desde aquí.")}

    @staticmethod
    def _plans_answer(plans: Mapping[str, Any], campaign: Mapping[str, Any] | None) -> dict[str, Any]:
        items = plans.get("actions") or []
        if not items:
            return {"status": "answered", "answer": "Todavía no hay planes de acción para esta empresa. Puedes crearlos desde "
                    "una recomendación aprobada en Hallazgos.", "counts": {},
                    "citations": [{"label": "Planes de acción", "quote": "Sin planes creados."}]}
        counts = plans.get("counts") or {}
        shown = ", ".join(f"{n} {ACTION_STATUS[s]}" for s, n in counts.items() if n)
        lines = [f"Hay {len(items)} planes de acción: {shown}."]
        if plans.get("overdue"):
            lines.append(f"{plans['overdue']} vencidos.")
        for a in [a for a in items if a["status"] not in ("completada", "cancelada")][:6]:
            lines.append(f"- {a['recommendation']} · prioridad {a['priority']} · vence el {a['due_date']}"
                         f"{' · vencido' if a.get('overdue') else ''}.")
        return {"status": "answered", "answer": "\n".join(lines), "counts": counts,
                "citations": [{"label": "Planes de acción", "quote": "Estado actual de los planes de la empresa."}],
                "note": "Para proponer acciones nuevas, pregunta por una dimensión (por ejemplo, «acciones para viabilidad»)."}

    def _actions(self, question: str, text: str, published: Sequence[Mapping[str, Any]],
                 catalog: ActionCatalog) -> dict[str, Any]:
        """Suggested actions for one dimension, from the catalog only: possibilities to contrast, never conclusions.

        It abstains when no single dimension is named, when the question aims at groups or people, or when the
        catalog has nothing usable for the dimension. The published result, when there is one, is copied beside them.
        """
        base = {"source": "catalogo_de_acciones", "mode": "determinista"}
        labels = load_questionnaire().dimensions
        if GROUP_WORDS.search(question):
            return {**base, "status": "abstained", "category": "grupo", "reason": GROUP_ACTIONS}
        asked = [d for d, label in labels.items() if _mentions(text, label)]
        if not asked:
            return {**base, "status": "abstained", "category": "sin_dimension", "reason": NO_DIMENSION}
        if len(asked) > 1:
            return {**base, "status": "abstained", "category": "varias_dimensiones", "reason": SEVERAL_DIMENSIONS}
        dimension, label = asked[0], labels[asked[0]]
        entries = catalog.for_dimension(dimension)
        if not entries:
            return {**base, "status": "abstained", "category": "sin_catalogo", "reason": NO_ACTIONS}
        intro = f"Posibles acciones para contrastar en {label}"
        if catalog.is_test_content:
            intro += " (catálogo de prueba, pendiente de validar)"
        lines = [f"{intro}:"] + [f"{i}. {a['text']}" for i, a in enumerate(entries, start=1)]
        citations: list[dict[str, Any]] = [
            {"section": a["id"], "label": f"Catálogo de acciones · {label} · {a['status']}", "version": catalog.version,
             "quote": a["text"]} for a in entries]
        result = self._published_value(published, dimension)
        if result is not None:
            value, campaign = result
            limit = FINDING_RULES.opportunity_max_percent
            below = value < limit
            lines.insert(1, f"Resultado publicado: fortaleza {_percent(value)} en la campaña de "
                            f"{campaign['campaign']['label'].lower()}; "
                            + (f"por debajo del umbral orientativo de oportunidad de mejora ({limit:.0f} %)."
                               if below else f"no está por debajo del umbral orientativo de oportunidad ({limit:.0f} %): "
                                             "tómalas solo como referencia."))
            citations.append({"campaign": campaign["campaign"]["id"], "label": campaign["campaign"]["label"],
                              "published_at": campaign.get("published_at")})
        else:
            lines.insert(1, "No hay un resultado publicado de esta dimensión en este contexto: son una referencia general.")
        return {**base, "status": "answered", "answer": "\n".join(lines), "dimension": dimension,
                "suggestions": [{"id": a["id"], "text": a["text"], "status": a["status"]} for a in entries],
                "catalog": {"version": catalog.version, "status": catalog.status, "notice": catalog.notice},
                "framing": "posibilidades_a_contrastar", "citations": citations,
                "note": "Son posibilidades para contrastar con el contexto, no conclusiones ni causas. Nada se aprueba ni se publica desde aquí."}

    @staticmethod
    def _published_value(published: Sequence[Mapping[str, Any]], dimension: str) -> tuple[float, Mapping[str, Any]] | None:
        """The latest published company value of the dimension, with its campaign; ``None`` when not published."""
        for campaign in reversed(list(published)):
            company = campaign.get("company") or {}
            if company.get("status") != "published":
                continue
            item = next((d for d in company.get("dimensions", []) if d["id"] == dimension), None)
            if item and item.get("status") == "published" and isinstance(item.get("strength_percent"), (int, float)):
                return float(item["strength_percent"]), campaign
        return None

    def _results(self, text: str, published: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
        base = {"source": "resultados_publicados", "mode": "determinista"}
        if not published:
            return {**base, "status": "abstained", "category": "sin_publicar", "reason": NO_RESULTS}
        latest = published[-1]  # snapshots come ordered by campaign
        campaign = next((p for p in published if _mentions(text, p["campaign"]["label"])), latest)
        citation = {"campaign": campaign["campaign"]["id"], "label": campaign["campaign"]["label"],
                    "published_at": campaign.get("published_at")}
        for area in campaign.get("areas") or []:
            if _mentions(text, area.get("label", "")):
                if area.get("status") != "published":
                    return {**base, "status": "abstained", "category": "grupo_protegido", "reason": PROTECTED,
                            "citations": [citation]}
                return self._dimension_answer(text, campaign, area, area["label"], citation)
        if re.search(r"\b(area|areas|departamento)\b", text) and "areas" not in campaign:
            return {**base, "status": "abstained", "category": "sin_publicar",
                    "reason": "Los resultados por área no se han publicado para tu empresa.", "citations": [citation]}
        return self._dimension_answer(text, campaign, campaign["company"], "la empresa", citation)

    def _dimension_answer(self, text: str, campaign: Mapping[str, Any], population: Mapping[str, Any], who: str,
                          citation: Mapping[str, Any]) -> dict[str, Any]:
        base = {"source": "resultados_publicados", "mode": "determinista", "citations": [citation]}
        if population.get("status") != "published":
            return {**base, "status": "abstained", "category": "grupo_protegido", "reason": PROTECTED}
        dimensions = {d["id"]: d for d in population.get("dimensions", [])}
        asked = [d for d in campaign["dimensions"] if _mentions(text, d["label"])]
        if not asked:
            names = ", ".join(d["label"] for d in campaign["dimensions"])
            return {**base, "status": "answered",
                    "answer": f"En la campaña de {campaign['campaign']['label'].lower()} se han publicado estas "
                              f"dimensiones: {names}. Pregunta por una de ellas para ver su resultado.",
                    "values": []}
        lines, values = [], []
        for d in asked:
            item = dimensions.get(d["id"])
            if item is None or item.get("status") != "published":
                lines.append(f"{d['label']}: protegido, sin valor publicado.")
                continue
            line = (f"{d['label']} en {who}: fortaleza {_percent(item.get('strength_percent'))} "
                    f"en la campaña de {campaign['campaign']['label'].lower()}")
            series = ((campaign.get("evolution") or {}).get("company") or {}).get("dimensions", {}).get(d["id"])
            if who == "la empresa" and series and series.get("total_change_points") is not None:
                change = series["total_change_points"]
                line += (f"; cambio de {change:+.1f} puntos desde "
                         f"{campaign['evolution']['campaigns'][0]['label'].lower()}").replace(".", ",", 1)
            lines.append(line + ".")
            values.append({"dimension": d["id"], "population": who, "strength_percent": item.get("strength_percent")})
        return {**base, "status": "answered", "answer": " ".join(lines), "values": values,
                "note": "Valores copiados de los resultados publicados; los cambios pequeños pueden no ser concluyentes."}
