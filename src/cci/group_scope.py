"""Recommendations that name teams or areas without a published area result behind them (#94).

The check is orientative: it looks for a few words (equipo, área, departamento, sede, unidades, grupo) and may miss
other ways of referring to a group. It is not a privacy guarantee. It never edits or hides a text: it only asks the
person who publishes to confirm that they reviewed the flagged recommendations.
"""

from __future__ import annotations

import re
from typing import Any, Mapping

from cci.findings import Catalog

# Whole words only, accents included: «equipamiento» or «Departamental» are not flagged by «equipo» or «departamento».
GROUP_WORDS = re.compile(r"(?<![^\W\d_])(equipos?|áreas?|departamentos?|sedes?|unidades|grupos?)(?![^\W\d_])", re.IGNORECASE)

NOTICE = ("Detector orientativo: busca palabras como «equipo», «área» o «departamento» y puede no identificar todas las "
          "referencias a grupos. No es una garantía de privacidad.")


def area_backed(content: Mapping[str, Any], catalog: Catalog) -> bool:
    """True when the insight cites a published result of the company's own data for an area."""
    for evidence_id in content.get("evidence", []):
        item = catalog.evidence.get(evidence_id)
        if item and item.kind in ("indicador_pulse", "cambio_pulse") and item.population and item.population.type != "empresa":
            return True
    return False


def flagged_recommendations(content: Mapping[str, Any], catalog: Catalog) -> list[str]:
    """The recommendation texts that name a group while no published area result backs the insight."""
    if area_backed(content, catalog):
        return []
    return [r["text"] for r in content.get("recommendations", []) if GROUP_WORDS.search(r["text"])]
