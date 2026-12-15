"""The consultancy Copilot reads the findings under review and the action plans (14-12-2026, ADR 0007 updated)."""

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.assistant import Assistant
from cci.copilot import Copilot

CONSULTANT, CORPORATE, OTHER = "consultora-e1", "corporativo-e1", "consultor-e2"
COPILOT = Copilot(Assistant.default())
CAMPAIGN = {"id": "2026-11", "label": "Noviembre de 2026"}


def insight(id, type_, title, status="propuesto", strength=None, interval=None, crosses=False):
    stats = {} if strength is None else {"strength_percent": strength, "interval95": interval, "crosses_threshold": crosses}
    return {"id": id, "type": type_, "title": title, "status": status, "statistics": stats}


ANALYSIS = {"campaign": CAMPAIGN, "actions": {"actions": [], "counts": {}, "overdue": 0}, "insights": [
    insight(1, "fortaleza", "Fortaleza en P03", "aprobado", 78.7, [72.7, 83.8]),
    insight(2, "oportunidad", "Oportunidad de mejora en P06 (Viabilidad)", "en_revision", 43.3, [38.1, 51.0], True),
    insight(3, "deterioro", "Deterioro en Apoyo", "propuesto"),
    {"id": 4, "type": "divergencia", "title": "Comercial se aparta en P03", "status": "propuesto",
     "statistics": {"interval95": [-39.3, -9.5], "crosses_threshold": False}},
]}


@pytest.mark.parametrize("question", [
    "¿Encuentras alguna desviación significativa en los hallazgos?",
    "¿Qué hallazgos quedan pendientes de revisar?",
    "¿Cuáles son las oportunidades de mejora?",
])
def test_findings_questions_are_answered_from_the_findings_under_review(question):
    reply = COPILOT.ask(question, [], None, ANALYSIS)
    assert reply["status"] == "answered" and reply["source"] == "analisis_de_la_consultora"
    assert "4 hallazgos" in reply["answer"] and "3 pendientes de aprobar" in reply["answer"]
    # The engine's figures are copied, not computed, and a limit case says so.
    assert "Oportunidad de mejora en P06 (Viabilidad) · en revisión (43,3 % de respuestas favorables; intervalo del 95 %: de 38,1 a 51,0 %" in reply["answer"]
    assert "lectura menos firme" in reply["answer"] and "Deterioro en Apoyo · propuesto" in reply["answer"]
    assert "intervalo del 95 %: de -39,3 a -9,5 puntos" in reply["answer"]  # a difference is in points, not in %
    assert "Fortaleza en P03" not in reply["answer"]  # a strength is not a deviation
    assert reply["citations"][0]["campaign"] == "2026-11" and "no son conclusiones" not in reply["note"]


def test_without_findings_it_says_so_and_without_analysis_nothing_changes():
    empty = {"campaign": None, "insights": [], "actions": {}}
    assert COPILOT.ask("¿Hay hallazgos pendientes?", [], None, empty)["category"] == "sin_hallazgos"
    # The company gets no analysis: the question follows the old route (policies) and abstains.
    reply = COPILOT.ask("¿Encuentras alguna desviación significativa?", [], None, None)
    assert reply["source"] == "politicas" and reply["status"] == "abstained"


def test_plans_are_summarised_with_their_state():
    plans = {"actions": [
        {"recommendation": "Revisar objetivos con los mandos.", "status": "en_curso", "priority": "alta", "due_date": "2026-12-01", "overdue": True},
        {"recommendation": "Formar a los mandos.", "status": "completada", "priority": "media", "due_date": "2026-11-01", "overdue": False}],
        "counts": {"pendiente": 0, "en_curso": 1, "completada": 1}, "overdue": 1}
    reply = COPILOT.ask("¿Cómo van los planes de acción?", [], None, {**ANALYSIS, "actions": plans})
    assert reply["source"] == "analisis_de_la_consultora" and "2 planes de acción: 1 en curso, 1 completadas" in reply["answer"]
    assert "1 vencidos" in reply["answer"] and "Revisar objetivos con los mandos." in reply["answer"]
    assert "Formar a los mandos." not in reply["answer"]  # closed plans are only counted
    assert "sin planes" in COPILOT.ask("¿Hay planes de acción?", [], None, ANALYSIS)["citations"][0]["quote"].lower()


def test_naming_a_dimension_and_asking_for_actions_still_goes_to_the_catalog():
    from cci.action_catalog import ActionCatalog
    reply = COPILOT.ask("¿Qué acciones serían idóneas para mejorar la viabilidad?", [], ActionCatalog.load(), ANALYSIS)
    assert reply["source"] == "catalogo_de_acciones" and reply["status"] == "answered"


def test_the_scope_rules_still_refuse_individual_cases():
    reply = COPILOT.ask("¿Qué hallazgo dice quién denunció a mi jefe?", [], None, ANALYSIS)
    assert reply["status"] == "abstained" and reply["source"] != "analisis_de_la_consultora"


@pytest.fixture()
def client(tmp_path):
    app = create_app(pilot.generate(tmp_path / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def ask(client, user, question, company="empresa-1"):
    return client.post(f"{API_PREFIX}/companies/{company}/copilot", headers={DEMO_HEADER: user}, json={"question": question})


def test_through_the_api_only_the_consultancy_reads_the_findings_under_review(client):
    campaign = "2026-11"
    assert client.post(f"{API_PREFIX}/companies/empresa-1/campaigns/{campaign}/insights/import", headers={DEMO_HEADER: CONSULTANT}).status_code in (200, 201)
    reply = ask(client, CONSULTANT, "¿Encuentras alguna desviación significativa en los hallazgos?").json()
    assert reply["source"] == "analisis_de_la_consultora" and reply["status"] == "answered" and "hallazgos" in reply["answer"]
    # The company's user and another company's consultant get nothing of it.
    mine = ask(client, CORPORATE, "¿Encuentras alguna desviación significativa en los hallazgos?").json()
    assert mine["source"] != "analisis_de_la_consultora" and "hallazgos (" not in str(mine)
    assert ask(client, OTHER, "¿Qué hallazgos hay pendientes?").status_code == 404
