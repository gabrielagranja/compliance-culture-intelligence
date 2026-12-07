"""Compliance Intelligence Copilot (``add-consultancy-mvp`` tasks 7.1 and 7.3).

One entry point for a user's question, with two sources and nothing else:

- **Published aggregated results of the user's company** (7.3): only the
  snapshots that the approver published to the corporate portal
  (``cci.portal``). Values are copied from the snapshot, never generated, so a
  model cannot invent a figure; a protected area gets its status and no value.
- **Authorised policy corpus** (``cci.assistant``): retrieval, generation with
  citation and claim verification, and the extractive fallback (7.1).

The scope rules of the documentary assistant come first (complaints, individual
cases, legal advice...), so the copilot keeps every abstention it had. It never
reads individual answers, unpublished results or protected segments.
"""

from __future__ import annotations

import re
from typing import Any, Mapping, Sequence

from cci.assistant import Assistant, normalise, scope_check

RESULT_TERMS = re.compile(
    r"\b(pulse|encuesta|resultado|resultados|fortaleza|puntuacion|indicador|indicadores|dimension|dimensiones|"
    r"evolucion|participacion|campana|area|areas|departamento)\b"
)
NO_RESULTS = "Todavía no hay resultados publicados para tu empresa; la consultora los publicará tras revisarlos."
PROTECTED = "Ese grupo está protegido para preservar el anonimato: no se muestra ningún valor."


def _percent(value: float | None) -> str:
    return "—" if value is None else f"{value:.1f} %".replace(".", ",")


def _mentions(question: str, label: str) -> bool:
    words = [w for w in re.findall(r"[a-z0-9]+", normalise(label)) if len(w) > 3]
    return bool(words) and all(re.search(rf"\b{re.escape(w[:6])}", question) for w in words)


class Copilot:
    def __init__(self, assistant: Assistant):
        self.assistant = assistant

    def ask(self, question: str, published_results: Sequence[Mapping[str, Any]] | None = None) -> dict[str, Any]:
        """``published_results`` are the company's portal snapshots; ``None`` when the user has no company context."""
        text = normalise(question or "")
        rule = scope_check(question or "")
        about_results = (rule is not None and rule.category == "datos_de_encuesta") or (
            rule is None and RESULT_TERMS.search(text) is not None)
        if about_results and published_results is not None:
            return self._results(text, published_results)
        reply = self.assistant.ask(question)
        return {**reply, "source": "politicas"}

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
