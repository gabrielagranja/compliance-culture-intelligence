"""The consultancy Copilot suggests actions from the catalog (follow-up of #95, 14-12-2026).

Runs the synthetic battery of questions against the Copilot: positives answer from the catalog with citations, the
negatives abstain or take their own route, the company never receives suggestions, and a candidate entry is never used.
"""

import json
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.action_catalog import ActionCatalog
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.assistant import Assistant
from cci.copilot import Copilot
from cci.pulse import load_questionnaire
from cci.storage import REPOSITORY_ROOT

BATTERY = json.loads((REPOSITORY_ROOT / "shared" / "findings" / "bateria-preguntas-v0.json").read_text(encoding="utf-8"))
CATALOG = ActionCatalog.load()
COPILOT = Copilot(Assistant.default())
LABELS = load_questionnaire().dimensions


def published(strength: float | None, dimension: str = "viabilidad"):
    """One published snapshot of the company with one dimension, as the portal stores it."""
    dimensions = [{"id": dimension, "label": LABELS[dimension], "status": "published", "strength_percent": strength}]
    return [{"campaign": {"id": "2026-11", "label": "Noviembre de 2026"}, "published_at": "2026-12-07",
             "dimensions": [{"id": dimension, "label": LABELS[dimension]}], "company": {"status": "published", "dimensions": dimensions}}]


@pytest.mark.parametrize("item", BATTERY["positive"], ids=lambda q: q["id"])
def test_every_positive_question_gets_the_catalog_actions_with_their_citations(item):
    reply = COPILOT.ask(item["question"], published(43.3, item["dimension"]), CATALOG)
    assert reply["status"] == "answered" and reply["source"] == "catalogo_de_acciones" and reply["mode"] == "determinista"
    assert reply["dimension"] == item["dimension"] and reply["framing"] == "posibilidades_a_contrastar"
    expected = [a["id"] for a in CATALOG.for_dimension(item["dimension"])]
    assert [s["id"] for s in reply["suggestions"]] == expected and len(expected) >= 3
    cited = [c.get("section") for c in reply["citations"]]
    assert cited[: len(expected)] == expected and reply["citations"][-1]["campaign"] == "2026-11"  # catalog and result
    assert "catálogo de prueba, pendiente de validar" in reply["answer"]
    assert "por debajo del umbral orientativo" in reply["answer"]
    assert reply["catalog"]["status"] == "prueba" and "No es una recomendación de Ethical Strategists" in reply["catalog"]["notice"]
    assert "Nada se aprueba ni se publica desde aquí" in reply["note"]


@pytest.mark.parametrize("item", BATTERY["negative"], ids=lambda q: q["id"])
def test_the_negative_questions_never_get_suggested_actions(item):
    reply = COPILOT.ask(item["question"], published(43.3), CATALOG)
    assert reply["source"] != "catalogo_de_acciones" and "suggestions" not in reply
    behaviour = item["expected"]["behavior"]
    if behaviour == "ruta_politicas":
        assert reply["status"] == "answered" and reply["source"] == "politicas"
    else:
        assert reply["status"] == "abstained", (item["id"], reply)


def test_it_says_when_the_result_is_not_below_the_threshold_or_not_published():
    question = BATTERY["positive"][0]
    above = COPILOT.ask(question["question"], published(88.6, question["dimension"]), CATALOG)
    assert "no está por debajo del umbral" in above["answer"] and "tómalas solo como referencia" in above["answer"]
    none = COPILOT.ask(question["question"], [], CATALOG)
    assert none["status"] == "answered" and "No hay un resultado publicado de esta dimensión" in none["answer"]
    assert all("campaign" not in c for c in none["citations"])


@pytest.mark.parametrize("question, category", [
    ("¿Qué acciones recomiendas?", "sin_dimension"),
    ("¿Qué acciones serían idóneas en viabilidad y en apoyo?", "varias_dimensiones"),
    ("¿Qué acciones tomar en el equipo de ventas respecto a viabilidad?", "grupo"),
])
def test_it_abstains_without_one_dimension_or_when_the_question_aims_at_a_group(question, category):
    reply = COPILOT.ask(question, published(43.3), CATALOG)
    assert reply["status"] == "abstained" and reply["category"] == category and reply["source"] == "catalogo_de_acciones"


def test_it_abstains_when_the_catalog_has_nothing_usable_and_never_offers_a_candidate():
    candidate = {"id": "ACC-VIA-X", "dimension": "viabilidad", "text": "Acción candidata de otra empresa.", "status": "candidata",
                 "applies_to": ["oportunidad"], "origin": "publicada", "inspired_by": "x", "validated_by": None, "validated_at": None}
    only_candidates = replace(CATALOG, actions=(candidate,))
    reply = COPILOT.ask("¿Qué acciones serían idóneas cuando viabilidad está por debajo de lo que debería?", published(43.3), only_candidates)
    assert reply["status"] == "abstained" and reply["category"] == "sin_catalogo" and "suggestions" not in reply
    mixed = replace(CATALOG, actions=(candidate, *CATALOG.actions))
    answered = COPILOT.ask("¿Qué acciones serían idóneas cuando viabilidad está por debajo de lo que debería?", published(43.3), mixed)
    assert "ACC-VIA-X" not in [s["id"] for s in answered["suggestions"]] and "candidata" not in answered["answer"]


def test_a_validated_catalog_is_not_called_test_content():
    validated = replace(CATALOG, status="validada", actions=tuple({**a, "status": "validada"} for a in CATALOG.actions))
    reply = COPILOT.ask("¿Qué acciones serían idóneas cuando viabilidad está por debajo de lo que debería?", published(43.3), validated)
    assert "catálogo de prueba" not in reply["answer"] and reply["catalog"]["status"] == "validada"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("copilot-actions") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def ask(client, user, question):
    body = json.dumps({"question": question}, ensure_ascii=False).encode("utf-8")
    return client.post(f"{API_PREFIX}/companies/empresa-1/copilot", content=body,
                       headers={DEMO_HEADER: user, "Content-Type": "application/json; charset=utf-8"})


def test_only_the_consultancy_receives_suggested_actions_never_the_company(client):
    question = "¿Qué acciones serían idóneas cuando la viabilidad está por debajo de lo que debería?"
    consultancy = ask(client, "alejandro", question).json()
    assert consultancy["source"] == "catalogo_de_acciones" and consultancy["status"] == "answered"
    company = ask(client, "corporativo-e1", question).json()
    assert company["source"] != "catalogo_de_acciones" and "suggestions" not in company and company["status"] == "abstained"
