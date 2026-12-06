"""Central privacy rules (OpenSpec change ``harden-privacy-controls``, ADR 0004).

Single place where the publication minimum, the small-area alert and the
allowed crossings are defined. Every aggregated output applies them before it
leaves the backend, and clients receive them instead of hard-coding them.
Changing a value requires an approved, recorded decision.

Suppression works on a *partition* whose total is published (the areas of a
company, for example). A cell below the minimum is hidden, and further cells
are hidden while the hidden cells add up to a positive number below the
minimum: otherwise subtracting the published cells from the total would
reveal a group smaller than the minimum.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping

NO_RESPONSES = "sin_respuestas"
SMALL_GROUP = "grupo_pequeno"
COMPLEMENTARY = "supresion_complementaria"
GROUPING_ALERT = "agrupacion_recomendada"


class PrivacyError(ValueError):
    """Raised when the privacy rules are inconsistent."""


@dataclass(frozen=True)
class PrivacyRules:
    # Valid responses needed to publish any result. The definitive value is
    # pending with Ethical Strategists (5 or 10); 5 is the approved value.
    minimum_publication: int = 5
    minimum_publication_status: str = "pendiente_de_decision"
    # Headcount below which the consultant is advised to group the area.
    # It never publishes or hides anything by itself.
    small_area_alert: int = 10
    # Pairs of variables that may be crossed. None is ratified yet.
    allowed_crossings: tuple[tuple[str, str], ...] = ()

    def __post_init__(self) -> None:
        if self.minimum_publication < 1:
            raise PrivacyError("The publication minimum must be at least 1.")
        if self.small_area_alert < self.minimum_publication:
            raise PrivacyError("The small-area alert cannot be lower than the publication minimum.")

    def to_dict(self) -> dict[str, Any]:
        return {
            "minimum_publication": self.minimum_publication,
            "minimum_publication_status": self.minimum_publication_status,
            "small_area_alert": self.small_area_alert,
            "allowed_crossings": [list(pair) for pair in self.allowed_crossings],
        }


PRIVACY_RULES = PrivacyRules()


def suppress_partition(
    counts: Mapping[str, int], minimum: int, hidden: Mapping[str, str] | None = None
) -> dict[str, str]:
    """Cells to hide in a partition with a published total, and why.

    ``hidden`` holds cells already hidden for another reason; their counts
    still add to what could be deduced by difference. Empty cells are marked
    but reveal nothing, so they never trigger complementary suppression.
    Complementary cells are the smallest published ones (ties by id).
    """
    result = dict(hidden or {})
    for cell, n in counts.items():
        if cell in result:
            continue
        if n == 0:
            result[cell] = NO_RESPONSES
        elif n < minimum:
            result[cell] = SMALL_GROUP
    while 0 < sum(counts[cell] for cell in result) < minimum:
        candidates = sorted((n, cell) for cell, n in counts.items() if cell not in result and n > 0)
        if not candidates:
            break  # the total itself is below the minimum and must be hidden by the caller
        result[candidates[0][1]] = COMPLEMENTARY
    return result


def deducible_residue(total: int, published: Mapping[str, int]) -> int:
    """What subtracting the published cells from the total reveals."""
    return total - sum(published.values())


def is_safe_residue(residue: int, minimum: int) -> bool:
    return residue == 0 or residue >= minimum


def small_area_alerts(headcounts: Mapping[str, int], rules: PrivacyRules = PRIVACY_RULES) -> list[dict[str, Any]]:
    """Areas the consultant should consider grouping. Independent of suppression."""
    return [
        {"area": area, "type": GROUPING_ALERT, "below": rules.small_area_alert}
        for area, headcount in headcounts.items()
        if headcount < rules.small_area_alert
    ]
