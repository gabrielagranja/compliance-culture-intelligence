"""Compliance Intelligence Copilot in the company context (add-consultancy-mvp 7.1 and 7.3)."""

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.assistant import Assistant
from cci.copilot import Copilot

APPROVER, CORPORATE = "alejandro", "corporativo-e1"
RESULTS = "/companies/empresa-1/campaigns/2026-11/results-publications"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("copilot") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def ask(client, question, user=CORPORATE, company="empresa-1"):
    return client.post(f"{API_PREFIX}/companies/{company}/copilot", headers={DEMO_HEADER: user}, json={"question": question})


def test_results_questions_wait_for_publication(client):
    call = client.post(f"{API_PREFIX}{RESULTS}/withdraw", headers={DEMO_HEADER: APPROVER})
    assert call.status_code in (200, 409)
    reply = ask(client, "¿Qué resultado tenemos en viabilidad?").json()
    assert reply["status"] == "abstained" and reply["category"] == "sin_publicar" and "values" not in reply


def test_published_values_are_copied_never_generated(client):
    published = client.post(f"{API_PREFIX}{RESULTS}", headers={DEMO_HEADER: APPROVER},
                            json={"dimensions": ["viabilidad", "sancionabilidad"], "include_areas": True}).json()
    reply = ask(client, "¿Cómo ha evolucionado la viabilidad en la encuesta?").json()
    assert reply["source"] == "resultados_publicados" and reply["mode"] == "determinista"
    expected = next(d for d in published["company"]["dimensions"] if d["id"] == "viabilidad")["strength_percent"]
    assert reply["values"] == [{"dimension": "viabilidad", "population": "la empresa", "strength_percent": expected}]
    assert f"{expected:.1f}".replace(".", ",") in reply["answer"] and "cambio de" in reply["answer"]
    assert reply["citations"][0]["campaign"] == "2026-11"
    # An unpublished dimension is not answered with a value.
    other = ask(client, "¿Qué resultado tiene la claridad?").json()
    assert other["values"] == [] and "Viabilidad" in other["answer"]


def test_protected_area_gets_no_value():
    snapshot = {"campaign": {"id": "2026-11", "label": "Noviembre de 2026"},
                "dimensions": [{"id": "viabilidad", "label": "Viabilidad"}],
                "company": {"status": "published", "dimensions": [{"id": "viabilidad", "status": "published", "strength_percent": 61.0}]},
                "areas": [{"id": "legal", "label": "Legal", "status": "protected"}]}
    reply = Copilot(Assistant.default()).ask("¿Qué resultado tiene el área Legal en viabilidad?", [snapshot])
    assert reply["status"] == "abstained" and reply["category"] == "grupo_protegido"
    assert "61" not in str(reply)


def test_policy_questions_and_scope_rules_are_kept(client):
    policy = ask(client, "¿Dónde registro un obsequio?").json()
    assert policy["source"] == "politicas" and policy["status"] == "answered" and policy["mode"] == "extractivo"
    complaint = ask(client, "Quiero denunciar a mi jefe por los resultados de la encuesta").json()
    assert complaint["status"] == "abstained" and complaint["source"] == "politicas"


def test_copilot_follows_company_isolation(client):
    assert ask(client, "¿Qué resultado tenemos en viabilidad?", company="empresa-2").status_code == 404
    assert ask(client, "¿Qué resultado tenemos en viabilidad?", user="empleado-e1").status_code == 404
    assert ask(client, "", user=CORPORATE).status_code == 422
