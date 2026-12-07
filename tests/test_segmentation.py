"""Protected segmentation, area × variable (add-consultancy-mvp 3.1): adversarial and property tests.

The brute-force checker below is independent of the linear-programming audit
in ``cci.segmentation``: it enumerates every integer table consistent with what
is published and checks what an attacker could deduce from it.
"""

import random

import pandas as pd
import pytest

from cci.privacy import PRIVACY_RULES, SMALL_GROUP, suppress_partition
from cci.pulse import DONT_KNOW, Area, aggregate, load_questionnaire, responses_frame
from cci.segmentation import PROTECTED, align_across_campaigns, bounds_for_reason, crossing, protect_two_way

MINIMUM = PRIVACY_RULES.minimum_publication


def _compositions(total, parts):
    if parts == 1:
        yield (total,)
        return
    for first in range(total + 1):
        for rest in _compositions(total - first, parts - 1):
            yield (first, *rest)


def _brute_force_ranges(table, hidden, row_bounds, col_totals, grand):
    """Range of every hidden cell over all integer tables consistent with the published values."""
    rows, cols = len(table), len(table[0])
    ranges = {}
    row_options = []
    for r in range(rows):
        low, high = row_bounds[r]
        options = []
        for total in range(low, high + 1):
            for values in _compositions(total, cols):
                if all(values[c] == table[r][c] for c in range(cols) if (r, c) not in hidden):
                    options.append(values)
        row_options.append(options)

    # Exact, but by dynamic programming over the column sums of the rows placed so far instead of
    # every combination of rows: a value is possible in a cell if some prefix of rows reaches a
    # state from which that row and some suffix complete every published total.
    def fits(state):
        return sum(state) <= grand and all(t is None or s <= t for s, t in zip(state, col_totals))

    def add(state, values):
        return tuple(s + v for s, v in zip(state, values))

    forward = [{(0,) * cols}]
    for r in range(rows):
        forward.append({add(s, o) for s in forward[r] for o in row_options[r] if fits(add(s, o))})
    complete = {s for s in forward[rows]
                if sum(s) == grand and all(t is None or s[c] == t for c, t in enumerate(col_totals))}
    for r in reversed(range(rows)):
        reachable = set()
        for state in forward[r]:
            for values in row_options[r]:
                if add(state, values) in complete:
                    reachable.add(state)
                    for c in range(cols):
                        if (r, c) in hidden:
                            low, high = ranges.get((r, c), (values[c], values[c]))
                            ranges[(r, c)] = (min(low, values[c]), max(high, values[c]))
        complete = reachable
    return ranges


def _protect(table):
    """Run the protection as the backend does: rows are areas, columns are categories.

    The one-way rules decide first which area and category totals are published
    (``suppress_partition``); what their reasons reveal becomes public bounds.
    """
    rows, cols = len(table), len(table[0])
    counts = {(f"r{r}", f"c{c}"): table[r][c] for r in range(rows) for c in range(cols)}
    row_totals = [sum(row) for row in table]
    col_totals = [sum(table[r][c] for r in range(rows)) for c in range(cols)]
    grand = sum(row_totals)
    hidden_rows = suppress_partition({r: row_totals[r] for r in range(rows)}, MINIMUM)
    hidden_cols = suppress_partition({c: col_totals[c] for c in range(cols)}, MINIMUM)
    row_known, row_bounds = {}, []
    for r in range(rows):
        bounds = bounds_for_reason(hidden_rows[r], MINIMUM) if r in hidden_rows else (row_totals[r],) * 2
        row_known[f"r{r}"] = bounds
        row_bounds.append((bounds[0], grand if bounds[1] is None else bounds[1]))
    initial = {(f"r{r}", f"c{c}") for r in hidden_rows for c in range(cols)}
    hidden, hidden_columns = protect_two_way(
        counts, row_known, {f"c{c}": col_totals[c] for c in range(cols)}, (grand, grand), MINIMUM,
        initial, {f"c{c}" for c in hidden_cols},
    )
    as_index = {(int(r[1:]), int(c[1:])) for r, c in hidden}
    published_cols = [None if f"c{c}" in hidden_columns else col_totals[c] for c in range(cols)]
    return as_index, row_bounds, published_cols, grand


def _assert_safe(table, hidden, row_bounds, col_totals, grand):
    for r, row in enumerate(table):
        for c, value in enumerate(row):
            if (r, c) not in hidden:
                assert value >= MINIMUM, "a published cell is below the minimum"
    ranges = _brute_force_ranges(table, hidden, row_bounds, col_totals, grand)
    for cell, (low, high) in ranges.items():
        if 0 < table[cell[0]][cell[1]] < MINIMUM:
            assert low == 0 or high - low >= MINIMUM, (table, cell, low, high)
    for c, total in enumerate(col_totals):
        if total is None and 0 < sum(row[c] for row in table) < MINIMUM:
            assert any((r, c) in hidden for r in range(len(table))), "a hidden category is the sum of published cells"


# --- adversarial cases --------------------------------------------------------------------


def test_one_small_cell_needs_a_full_rectangle():
    table = [[10, 2], [8, 9]]
    hidden, *rest = _protect(table)
    assert hidden == {(0, 0), (0, 1), (1, 0), (1, 1)}
    _assert_safe(table, hidden, *rest)


def test_small_cell_cannot_be_recovered_from_area_and_category_totals():
    """Totals, subtotals and successive filters: row, column and company totals all published."""
    table = [[12, 9, 3], [10, 11, 7], [15, 6, 8]]
    hidden, *rest = _protect(table)
    assert (0, 2) in hidden and len(hidden) >= 4
    _assert_safe(table, hidden, *rest)


def test_small_area_cells_add_nothing_to_what_is_public():
    table = [[1, 2], [9, 8], [7, 6]]
    hidden, *rest = _protect(table)
    assert {(0, 0), (0, 1)} <= hidden
    _assert_safe(table, hidden, *rest)


def test_small_category_hidden_in_the_company_breakdown_is_not_rebuilt_from_cells():
    table = [[6, 1], [7, 1], [8, 2]]  # category c1 has 4 people in the company
    hidden, *rest = _protect(table)
    assert {(0, 1), (1, 1), (2, 1)} <= hidden
    _assert_safe(table, hidden, *rest)


@pytest.mark.parametrize("seed", range(600))
def test_random_small_tables_leak_nothing(seed):
    generator = random.Random(seed)
    rows, cols = generator.choice([(2, 2), (2, 3), (3, 2), (3, 3)])
    table = [[generator.choice([0, 1, 2, 3, 4, 5, 6, 8, 11]) for _ in range(cols)] for _ in range(rows)]
    if sum(map(sum, table)) < MINIMUM:
        return
    hidden, *rest = _protect(table)
    _assert_safe(table, hidden, *rest)


# --- crossing on Pulse responses ----------------------------------------------------------


@pytest.fixture(scope="module")
def questionnaire():
    return load_questionnaire()


VARIABLE = {"id": "genero", "label": "Género", "status": "propuesta", "categories": ["Mujer", "Hombre", "Otro"]}


def _frame(questionnaire, rows):
    records = [{"area": area, **{q: value for q in questionnaire.question_ids}, "comment": ""} for area, _, value in rows]
    frame = responses_frame(records, questionnaire, AREAS)
    frame["genero"] = [category for _, category, _ in rows]
    return frame


AREAS = (Area("a", "A", 40), Area("b", "B", 40), Area("c", "C", 8))


def _rows(spec):
    return [(area, category, value) for (area, category, n, value) in spec for _ in range(n)]


def test_crossing_hides_small_cells_and_never_publishes_comment_counts(questionnaire):
    frame = _frame(questionnaire, _rows([
        ("a", "Mujer", 9, "3"), ("a", "Hombre", 8, "2"), ("a", "Otro", 1, "4"),
        ("b", "Mujer", 7, "4"), ("b", "Hombre", 10, "3"), ("b", "Otro", 1, "1"),
        ("c", "Mujer", 2, "3"), ("c", "Hombre", 1, "3"),
    ]))
    main = aggregate(frame, questionnaire, AREAS)
    result = crossing(frame, questionnaire, main, VARIABLE)
    by_cell = {(c["area"], c["category"]): c for c in result["cells"]}
    assert by_cell[("a", "Otro")]["status"] == "protected" and set(by_cell[("a", "Otro")]) == {"area", "category", "status", "reason"}
    assert all(by_cell[("c", k)]["status"] == "protected" for k in VARIABLE["categories"])
    assert all(c["status"] == "protected" or c["responses"] >= MINIMUM for c in result["cells"])
    assert next(c for c in result["categories"] if c["id"] == "Otro")["status"] == "protected"
    assert {c.get("reason") for c in result["cells"] if c["status"] == "protected"} == {PROTECTED}
    assert "comments" not in str(result)


def test_question_with_few_valid_answers_in_a_cell_is_protected_by_difference(questionnaire):
    rows = _rows([("a", "Mujer", 10, "3"), ("a", "Hombre", 10, "3"), ("b", "Mujer", 10, "3"), ("b", "Hombre", 10, "3")])
    frame = _frame(questionnaire, rows)
    frame.loc[frame.index[:7], "P05"] = DONT_KNOW  # area a, Mujer: 3 valid answers to P05
    main = aggregate(frame, questionnaire, AREAS)
    result = crossing(frame, questionnaire, main, VARIABLE)
    p05 = {(c["area"], c["category"]): next(q for q in c["questions"] if q["id"] == "P05")["status"]
           for c in result["cells"] if c["status"] == "published"}
    assert p05[("a", "Mujer")] != "published"
    assert sum(status != "published" for status in p05.values()) >= 2, "a single hidden value would be deducible"


@pytest.mark.parametrize("seed", range(40))
def test_random_crossings_publish_nothing_below_the_minimum(questionnaire, seed):
    generator = random.Random(1000 + seed)
    spec = [(a, k, generator.choice([0, 1, 2, 3, 5, 7, 12]), generator.choice("1234"))
            for a in ("a", "b", "c") for k in VARIABLE["categories"]]
    rows = _rows(spec)
    if len(rows) < MINIMUM:
        return
    frame = _frame(questionnaire, rows)
    dk = generator.sample(range(len(frame)), k=len(frame) // 4)
    frame.loc[frame.index[dk], "P01"] = DONT_KNOW
    main = aggregate(frame, questionnaire, AREAS)
    result = crossing(frame, questionnaire, main, VARIABLE)
    for cell in result["cells"] + result["categories"]:
        if cell["status"] == "published":
            assert cell["responses"] >= MINIMUM
            assert all(q["valid"] >= MINIMUM for q in cell["questions"] if q["status"] == "published")
    for (area, _, _, _), cell in zip([(a, k, 0, 0) for a in ("a", "b", "c") for k in VARIABLE["categories"]], result["cells"]):
        if next(x for x in main["areas"] if x["id"] == area)["status"] != "published":
            assert cell["status"] == "protected"


def test_temporal_comparison_protects_a_cell_hidden_in_any_campaign():
    first = {"categories": [{"id": "Mujer", "status": "published"}],
             "cells": [{"area": "a", "category": "Mujer", "status": "published", "responses": 6}]}
    second = {"categories": [{"id": "Mujer", "status": "published"}],
              "cells": [{"area": "a", "category": "Mujer", "status": "protected", "reason": PROTECTED}]}
    aligned = align_across_campaigns([first, second])
    assert aligned[0]["cells"][0] == {"area": "a", "category": "Mujer", "status": "protected", "reason": PROTECTED}
    assert aligned[0]["categories"][0]["status"] == "published"


# --- API: crossings stay disabled until the variable is ratified and the crossing allowed --


from fastapi.testclient import TestClient
from sqlalchemy import update

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.privacy import PrivacyRules

SEGMENTS = "/companies/empresa-1/campaigns/2026-02/segments/genero"


@pytest.fixture(scope="module")
def database(tmp_path_factory):
    return pilot.generate(tmp_path_factory.mktemp("segments") / "pilot.sqlite").path


def _client(database, rules=PRIVACY_RULES):
    return TestClient(create_app(database, rules))


def _get(client, path, user="consultora-e1"):
    return client.get(API_PREFIX + path, headers={DEMO_HEADER: user})


def test_crossings_are_disabled_by_default(database):
    with _client(database) as client:
        assert _get(client, SEGMENTS).status_code == 403
        assert _get(client, "/segmentation-variables").json()["filters_enabled"] is False


def test_allowed_crossing_of_a_proposed_variable_stays_disabled(database):
    with _client(database, PrivacyRules(allowed_crossings=(("area", "genero"),))) as client:
        response = _get(client, SEGMENTS)
        assert response.status_code == 403 and "ratificada" in response.json()["error"]


def test_ratified_and_allowed_crossing_is_served_protected_and_isolated(database, tmp_path):
    ratified = tmp_path / "ratified.sqlite"
    ratified.write_bytes(database.read_bytes())
    engine = pilot.connect(ratified)
    with engine.begin() as conn:
        conn.execute(update(pilot.segmentation_variables).where(pilot.segmentation_variables.c.id == "genero")
                     .values(status="ratificada"))
    engine.dispose()
    with _client(ratified, PrivacyRules(allowed_crossings=(("area", "genero"),))) as client:
        body = _get(client, SEGMENTS).json()
        assert body["status"] == "published"
        assert all(c["status"] == "protected" or c["responses"] >= MINIMUM for c in body["cells"])
        assert any(c["status"] == "protected" for c in body["cells"])
        assert _get(client, SEGMENTS, "consultor-e2").status_code == 404
        assert _get(client, SEGMENTS, "corporativo-e1").status_code == 403
        assert _get(client, "/companies/empresa-1/campaigns/2026-02/segments/edad").status_code == 403
        evolution = _get(client, "/companies/empresa-1/segments/genero/evolution").json()
        hidden = [{(c["area"], c["category"]) for c in x["cells"] if c["status"] != "published"} for x in evolution["campaigns"]]
        assert hidden[0] == hidden[1] == hidden[2], "a cell protected in one campaign is protected in all"
        assert _get(client, "/segmentation-variables").json()["filters_enabled"] is True
