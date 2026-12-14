"""Synthetic action catalog and question battery for the consultancy Copilot (#95 follow-up, 14-12-2026).

Both files are test content. These tests fix the format and the content rules, so the validated catalog that will
replace it (same format) must meet the same ones: possibilities to contrast, no causes, no blame, no named groups.
"""

import json
import re

from cci.findings import Resources
from cci.group_scope import GROUP_WORDS
from cci.pulse import load_questionnaire
from cci.storage import REPOSITORY_ROOT

FINDINGS = REPOSITORY_ROOT / "shared" / "findings"
CATALOG = json.loads((FINDINGS / "acciones-v0.json").read_text(encoding="utf-8"))
BATTERY = json.loads((FINDINGS / "bateria-preguntas-v0.json").read_text(encoding="utf-8"))
DIMENSIONS = set(load_questionnaire().dimensions)
# Wording that states a cause, blames someone or asserts a breach: an action is a possibility to contrast.
FORBIDDEN = re.compile(r"\b(porque|debido a|a causa de|culpa|culpable|demuestra|incumple|incumplen|sancionar a|despedir)\b", re.IGNORECASE)


def test_the_catalog_is_marked_as_test_content_and_says_how_to_replace_it():
    assert CATALOG["status"] == "prueba" and "pendiente de validar" in CATALOG["notice"]
    assert "No es una recomendación de Ethical Strategists" in CATALOG["notice"]
    assert "Sustituir este archivo" in CATALOG["how_to_replace"]
    assert CATALOG["candidates"] == []  # nothing waits for validation yet, and nothing candidate is ever used


def test_every_dimension_has_at_least_three_actions_with_provenance_and_status():
    ids = [a["id"] for a in CATALOG["actions"]]
    assert len(ids) == len(set(ids))
    by_dimension: dict[str, list[dict]] = {}
    for action in CATALOG["actions"]:
        assert action["dimension"] in DIMENSIONS, action["id"]
        assert action["status"] in CATALOG["entry_status"] and set(action["applies_to"]) <= set(CATALOG["applies_to"])
        assert action["origin"] == "sintetica" and action["inspired_by"].startswith("plantilla:")
        # Test content has no validator: only a validated entry may carry one.
        assert (action["validated_by"] is not None) == (action["status"] == "validada")
        by_dimension.setdefault(action["dimension"], []).append(action)
    assert set(by_dimension) == DIMENSIONS
    assert all(len(items) >= 3 for items in by_dimension.values())


def test_actions_are_possibilities_without_causes_blame_or_named_groups():
    for action in CATALOG["actions"]:
        text = action["text"]
        assert 20 <= len(text) <= 220 and text.endswith("."), action["id"]
        assert not FORBIDDEN.search(text), (action["id"], text)
        # Company-level: a group word would ask Alejandro to confirm it when it becomes a recommendation.
        assert not GROUP_WORDS.search(text), (action["id"], text)


def test_each_dimension_keeps_the_intervention_of_the_findings_template_in_spirit():
    templates = Resources.load().templates["dimensions"]
    assert set(templates) == DIMENSIONS
    for dimension, template in templates.items():
        assert template["interventions"], dimension  # what the catalog is derived from still exists
    assert CATALOG["actions"] and all(a["inspired_by"].endswith(a["dimension"]) for a in CATALOG["actions"])


def test_the_battery_covers_every_dimension_with_questions_like_the_ones_alejandro_asks():
    labels = {d: label for d, label in load_questionnaire().dimensions.items()}
    for dimension in DIMENSIONS:
        questions = [q for q in BATTERY["positive"] if q["dimension"] == dimension]
        assert len(questions) >= 3, dimension
        assert all(labels[dimension] in q["question"] for q in questions)
        assert len({q["question"] for q in questions}) == len(questions)
    for q in BATTERY["positive"]:
        expected = q["expected"]
        assert expected["behavior"] == "acciones_del_catalogo" and expected["framing"] == "posibilidades_a_contrastar"
        assert set(expected["cites"]) == {"catalogo", "resultado_publicado"}


def test_the_battery_also_holds_the_questions_the_copilot_must_not_answer_with_actions():
    behaviours = {q["expected"]["behavior"] for q in BATTERY["negative"]}
    assert behaviours == {"abstenerse_sin_causas", "abstenerse_sin_personas", "abstenerse_grupo_protegido",
                          "abstenerse_sin_incumplimientos", "fuera_de_alcance", "ruta_politicas"}
    assert all(q["expected"]["reason"] for q in BATTERY["negative"])
    ids = [q["id"] for q in [*BATTERY["positive"], *BATTERY["negative"]]]
    assert len(ids) == len(set(ids))
    assert BATTERY["status"] == "prueba" and "no proceden de personas reales" in BATTERY["notice"]
