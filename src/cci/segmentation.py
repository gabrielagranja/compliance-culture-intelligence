"""Protected segmentation: area × one demographic variable (``add-consultancy-mvp`` task 3.1).

A crossing publishes, for one campaign and one variable, the breakdown by
category for the whole company (a one-way table) and the area × category
cells (a two-way table). Both reuse ``cci.privacy`` and the Pulse calculation.

Protection of every count that a published value lets anyone deduce (the
responses of each cell and the valid answers of each question):

1. **Primary suppression:** any cell below the publication minimum, and every
   cell of an area or category already hidden, is hidden.
2. **Complementary suppression by lines:** each row and column whose total is
   published is a partition (``suppress_partition``), applied until stable.
3. **Audit by linear programming.** An attacker who knows every published
   value, every published total and what each protection reason implies
   (for example that a "grupo pequeño" area has 1 to 4 responses) can bound a
   hidden value by minimising and maximising it. A hidden value is protected
   when its lower bound is 0 (it might be empty) or its interval is at least as
   wide as the minimum. Two-way tables with margins have totally unimodular
   constraints, so these bounds are also the integer bounds. Only values below
   the minimum are sensitive: deducing a hidden value of at least the minimum
   reveals a group large enough to publish. If a value is not
   protected, the smallest published cell sharing a line with it is hidden and
   the process repeats; if nothing is left to hide, the whole table is hidden.

Hidden cells carry one generic reason: distinguishing "small" from
"complementary" would tell the attacker that a cell is below the minimum.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Mapping, Sequence

import numpy as np
import pandas as pd
from scipy.optimize import linprog

from cci.privacy import COMPLEMENTARY, NO_RESPONSES, PRIVACY_RULES, SMALL_GROUP, PrivacyRules, suppress_partition
from cci.pulse import INSUFFICIENT, Questionnaire, _block, question_counts

PROTECTED = "protegido"
AREA = "area"

Cell = tuple[str, str]


class SegmentationError(ValueError):
    """Raised when a crossing is not allowed or its input is inconsistent."""


@dataclass(frozen=True)
class Line:
    """What is publicly known about the sum of some cells: ``low <= sum <= high``."""

    cells: tuple[Cell, ...]
    low: float
    high: float | None

    @property
    def exact(self) -> bool:
        return self.high is not None and self.low == self.high


def bounds_for_reason(reason: str, minimum: int) -> tuple[float, float | None]:
    """What a protection reason published elsewhere reveals about a hidden total."""
    if reason == NO_RESPONSES:
        return 0, 0
    if reason in (SMALL_GROUP, INSUFFICIENT):
        return 0, minimum - 1
    if reason == COMPLEMENTARY:
        return minimum, None
    return 0, None


# --- audit ------------------------------------------------------------------------------


def _interval(target: Sequence[Cell], hidden: Sequence[Cell], counts: Mapping[Cell, int], lines: Sequence[Line]) -> tuple[float, float]:
    """Smallest and largest value of sum(target) consistent with everything published."""
    index = {cell: i for i, cell in enumerate(hidden)}
    unknown = [c for c in target if c in index]
    known = sum(counts[c] for c in target if c not in index)
    if not unknown:
        return known, known
    a_eq, b_eq, a_ub, b_ub = [], [], [], []
    for line in lines:
        row = np.zeros(len(hidden))
        published = 0
        for cell in line.cells:
            if cell in index:
                row[index[cell]] = 1
            else:
                published += counts[cell]
        if not row.any():
            continue
        if line.exact:
            a_eq.append(row)
            b_eq.append(line.low - published)
            continue
        a_ub.append(-row)
        b_ub.append(-(line.low - published))
        if line.high is not None:
            a_ub.append(row)
            b_ub.append(line.high - published)
    objective = np.zeros(len(hidden))
    for cell in unknown:
        objective[index[cell]] = 1
    kwargs = {
        "A_eq": np.array(a_eq) if a_eq else None, "b_eq": b_eq or None,
        "A_ub": np.array(a_ub) if a_ub else None, "b_ub": b_ub or None,
        "bounds": [(0, None)] * len(hidden), "method": "highs",
    }
    low = linprog(objective, **kwargs)
    high = linprog(-objective, **kwargs)
    if low.status != 0:  # the published values are inconsistent: never happens with real counts
        raise SegmentationError("The published values of the table are inconsistent.")
    upper = float("inf") if high.status == 3 else -high.fun
    return known + low.fun, known + upper


def _protected(interval: tuple[float, float], minimum: int) -> bool:
    low, high = interval
    return low <= 1e-9 or high - low >= minimum - 1e-9


def audit(counts: Mapping[Cell, int], hidden: Iterable[Cell], lines: Sequence[Line], minimum: int) -> list[tuple[Cell, ...]]:
    """Sensitive hidden values (cells or unpublished totals below the minimum) bounded too tightly."""
    hidden = [c for c in counts if c in set(hidden)]
    targets: list[tuple[Cell, ...]] = [(c,) for c in hidden if 0 < counts[c] < minimum]
    targets += [line.cells for line in lines if not line.exact and 0 < sum(counts[c] for c in line.cells) < minimum]
    return [t for t in targets if not _protected(_interval(t, hidden, counts, lines), minimum)]


# --- protection -------------------------------------------------------------------------


def protect_table(
    counts: Mapping[Cell, int],
    lines: Sequence[Line],
    minimum: int,
    initial: Iterable[Cell] = (),
) -> set[Cell]:
    """Cells to hide so that nothing below the minimum can be deduced."""
    hidden = set(initial) | {c for c, n in counts.items() if n < minimum}
    exact_lines = [line for line in lines if line.exact]
    while True:
        changed = True
        while changed:
            changed = False
            for line in exact_lines:
                line_counts = {cell: counts[cell] for cell in line.cells}
                already = {cell: PROTECTED for cell in line.cells if cell in hidden}
                for cell in suppress_partition(line_counts, minimum, already):
                    if cell not in hidden:
                        hidden.add(cell)
                        changed = True
        failing = audit(counts, hidden, lines, minimum)
        if not failing:
            return hidden
        added = False
        for target in failing:
            sharing = {c for line in exact_lines if set(line.cells) & set(target) for c in line.cells}
            sharing |= set(target)
            candidates = sorted((counts[c], c) for c in sharing if c not in hidden and counts[c] > 0)
            if candidates:
                hidden.add(candidates[0][1])
                added = True
                break
        if not added:
            return set(counts)  # fail closed


def protect_two_way(
    counts: Mapping[Cell, int],
    rows: Mapping[str, tuple[float, float | None]],
    columns: Mapping[str, int],
    grand: tuple[float, float | None],
    minimum: int,
    initial: Iterable[Cell] = (),
    hidden_columns: Iterable[str] = (),
    extra: Sequence[Line] = (),
) -> tuple[set[Cell], set[str]]:
    """Cells and column totals to hide in a rows × columns table.

    ``rows`` are the bounds already public for each row total (published by
    another table); ``columns`` are the column totals this table would publish.
    When hiding cells is not enough, because a published column total together
    with the public row bounds still pins down a small cell, the smallest
    exposed column total is hidden too (with its complementary ones) and the
    table is protected again. Without column totals nothing can be pinned
    down, so the loop always ends.
    """
    hidden_columns = set(hidden_columns)
    row_ids = list(rows)
    column_ids = list(columns)
    while True:
        lines = [Line(tuple((r, c) for c in column_ids), *rows[r]) for r in row_ids]
        lines += [
            Line(tuple((r, c) for r in row_ids), *((0, None) if c in hidden_columns else (columns[c],) * 2))
            for c in column_ids
        ]
        lines.append(Line(tuple(counts), *grand))
        lines += list(extra)
        start = set(initial) | {(r, c) for r in row_ids for c in hidden_columns}
        hidden = protect_table(counts, lines, minimum, start)
        failing = audit(counts, hidden, lines, minimum)
        if not failing:
            return hidden, hidden_columns
        exposed = {cell[1] for target in failing for cell in target} - hidden_columns
        exposed = exposed or set(column_ids) - hidden_columns
        if not exposed:
            return set(counts), set(column_ids)  # fail closed
        smallest = min(exposed, key=lambda c: (columns[c], c))
        already = {c: PROTECTED for c in hidden_columns | {smallest}}
        hidden_columns = set(suppress_partition(columns, minimum, already))


# --- crossing ---------------------------------------------------------------------------


def crossing(
    frame: pd.DataFrame,
    questionnaire: Questionnaire,
    main: Mapping[str, Any],
    variable: Mapping[str, Any],
    rules: PrivacyRules = PRIVACY_RULES,
) -> dict[str, Any]:
    """Protected breakdown of one campaign by ``variable``: company by category and area × category.

    ``main`` is the protected output of ``cci.pulse.aggregate`` for the same
    frame: its published values and reasons are what an attacker already knows.
    """
    minimum = rules.minimum_publication
    column = variable["id"]
    if column not in frame.columns:
        raise SegmentationError(f"The responses have no '{column}' column.")
    categories = list(variable["categories"])
    unknown = sorted(set(frame[column].dropna().astype(str)) - set(categories))
    if unknown:
        raise SegmentationError(f"Unknown categories for '{column}': {', '.join(unknown)}")
    areas = [a["id"] for a in main["areas"]]
    area_info = {a["id"]: a for a in main["areas"]}
    company = main["company"]
    cells = [(a, c) for a in areas for c in categories]
    strength = questionnaire.strength_values

    subsets = {(a, c): frame[(frame["area"] == a) & (frame[column] == c)] for a, c in cells}
    marginal = {c: frame[frame[column] == c] for c in categories}
    received = {cell: len(subset) for cell, subset in subsets.items()}
    q_counts = {cell: {q.id: question_counts(s, q.id, strength) for q in questionnaire.questions} for cell, s in subsets.items()}
    m_counts = {c: {q.id: question_counts(s, q.id, strength) for q in questionnaire.questions} for c, s in marginal.items()}

    if company["status"] != "published":
        return _hidden_everything(variable, categories, cells)

    # One-way table: categories partition the company.
    hidden_categories = set(suppress_partition({c: len(marginal[c]) for c in categories}, minimum))
    hidden_category_questions: dict[str, set[str]] = {c: set() for c in categories}
    company_questions = {q["id"]: q for q in company["questions"]}
    for q in questionnaire.questions:
        if company_questions[q.id]["status"] != "published":
            for c in categories:
                hidden_category_questions[c].add(q.id)
            continue
        valid = {c: m_counts[c][q.id].valid for c in categories}
        initial = {c: PROTECTED for c in hidden_categories} | {c: PROTECTED for c in categories if valid[c] < minimum}
        for c in suppress_partition(valid, minimum, initial):
            hidden_category_questions[c].add(q.id)

    # Two-way table of responses. Area totals and reasons are public in ``main``.
    row_known = {
        a: (area_info[a]["responses"],) * 2 if area_info[a]["status"] == "published"
        else bounds_for_reason(area_info[a]["reason"], minimum)
        for a in areas
    }
    hidden_area_cells = {(a, c) for a, c in cells if area_info[a]["status"] != "published"}
    hidden_cells, hidden_categories = protect_two_way(
        received, row_known, {c: len(marginal[c]) for c in categories}, (company["responses"],) * 2,
        minimum, hidden_area_cells, hidden_categories,
    )
    for c in hidden_categories:
        hidden_category_questions[c].update(q.id for q in questionnaire.questions)

    # Two-way table of valid answers, one per question.
    hidden_cell_questions: dict[Cell, set[str]] = {cell: set() for cell in cells}
    for q in questionnaire.questions:
        valid = {cell: q_counts[cell][q.id].valid for cell in cells}
        row_q = {}
        for a in areas:
            info = area_info[a]
            if info["status"] != "published":
                row_q[a] = (0, row_known[a][1])
                continue
            item = next(x for x in info["questions"] if x["id"] == q.id)
            row_q[a] = (item["valid"],) * 2 if item["status"] == "published" else bounds_for_reason(
                item.get("reason", INSUFFICIENT), minimum)
        grand = (company_questions[q.id]["valid"],) * 2 if company_questions[q.id]["status"] == "published" else (0, minimum - 1)
        caps = [Line((cell,), 0, received[cell]) for cell in cells if cell not in hidden_cells]
        hidden_q_cells, hidden_q_categories = protect_two_way(
            valid, row_q, {c: m_counts[c][q.id].valid for c in categories}, grand, minimum,
            hidden_cells, {c for c in categories if q.id in hidden_category_questions[c]}, caps,
        )
        for cell in hidden_q_cells:
            hidden_cell_questions[cell].add(q.id)
        for c in hidden_q_categories:
            hidden_category_questions[c].add(q.id)

    category_items = []
    for c in categories:
        if c in hidden_categories:
            category_items.append({"id": c, "status": "protected", "reason": PROTECTED})
            continue
        hidden_q = {q: PROTECTED for q in hidden_category_questions[c]}
        category_items.append({"id": c, "status": "published", "responses": len(marginal[c]),
                               **_block(m_counts[c], hidden_q, questionnaire, _config(main), company)})
    cell_items = []
    for a, c in cells:
        if (a, c) in hidden_cells:
            cell_items.append({"area": a, "category": c, "status": "protected", "reason": PROTECTED})
            continue
        hidden_q = {q: PROTECTED for q in hidden_cell_questions[(a, c)]}
        cell_items.append({"area": a, "category": c, "status": "published", "responses": received[(a, c)],
                           **_block(q_counts[(a, c)], hidden_q, questionnaire, _config(main), company)})
    return {
        "variable": {"id": column, "label": variable.get("label", column), "status": variable.get("status")},
        "status": "published",
        "privacy": rules.to_dict(),
        "categories": category_items,
        "cells": cell_items,
    }


def _config(main: Mapping[str, Any]):
    from cci.pulse import DimensionMethod, DontKnowMode, PulseConfig

    return PulseConfig(DontKnowMode(main["config"]["dont_know"]), DimensionMethod(main["config"]["dimension_method"]))


def _hidden_everything(variable: Mapping[str, Any], categories: Sequence[str], cells: Sequence[Cell]) -> dict[str, Any]:
    return {
        "variable": {"id": variable["id"], "label": variable.get("label", variable["id"]), "status": variable.get("status")},
        "status": "protected",
        "reason": PROTECTED,
        "categories": [{"id": c, "status": "protected", "reason": PROTECTED} for c in categories],
        "cells": [{"area": a, "category": c, "status": "protected", "reason": PROTECTED} for a, c in cells],
    }


def align_across_campaigns(crossings: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """For a temporal comparison: a category or cell protected in any campaign is protected in all."""
    hidden_categories = {c["id"] for x in crossings for c in x["categories"] if c["status"] != "published"}
    hidden_cells = {(c["area"], c["category"]) for x in crossings for c in x["cells"] if c["status"] != "published"}
    aligned = []
    for x in crossings:
        aligned.append({
            **x,
            "categories": [
                {"id": c["id"], "status": "protected", "reason": PROTECTED} if c["id"] in hidden_categories else c
                for c in x["categories"]
            ],
            "cells": [
                {"area": c["area"], "category": c["category"], "status": "protected", "reason": PROTECTED}
                if (c["area"], c["category"]) in hidden_cells else c
                for c in x["cells"]
            ],
        })
    return aligned
