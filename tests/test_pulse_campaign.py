"""Pulse connected to campaigns (add-consultancy-mvp 6.1): anonymous answers to an open campaign."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.pulse import load_questionnaire

CONSULTANT, EMPLOYEE, CORPORATE, OTHER = "consultora-e1", "empleado-e1", "corporativo-e1", "consultor-e2"
QUESTIONS = load_questionnaire().question_ids


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("pulse") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def call(client, method, path, user, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def answer(area="comercial", **extra):
    return {"campaign": "2027-03", "area": area, **{q: "3" for q in QUESTIONS}, "P02": "dont_know", **extra}


def stored(client, campaign="2027-03"):
    with client.app.state.engine.connect() as conn:
        return conn.execute(select(pilot.responses).where(pilot.responses.c.campaign_id == campaign)).all()


def test_no_open_campaign_means_nothing_to_answer(client):
    assert call(client, "GET", "/pulse/campaign", EMPLOYEE).status_code == 404
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, answer()).status_code == 409


def test_only_the_company_consultant_opens_a_campaign(client):
    body = {"id": "2027-03", "label": "Marzo de 2027"}
    assert call(client, "POST", "/companies/empresa-1/campaigns", CORPORATE, body).status_code == 403
    assert call(client, "POST", "/companies/empresa-1/campaigns", OTHER, body).status_code == 404
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, {"id": "2026-01", "label": "Antigua"}).status_code == 409
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, body).status_code == 201
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, {"id": "2027-04", "label": "Otra"}).status_code == 409


def test_employee_sees_the_open_campaign_and_nothing_else(client):
    reply = call(client, "GET", "/pulse/campaign", EMPLOYEE).json()
    assert reply["campaign"] == {"id": "2027-03", "label": "Marzo de 2027"} and reply["company"]["id"] == "empresa-1"
    assert {"id", "label"} == set(reply["areas"][0]) and "headcount" not in str(reply)
    assert call(client, "GET", "/pulse/campaign", CORPORATE).status_code == 403
    assert call(client, "GET", "/companies/empresa-1/campaigns/2027-03/results", EMPLOYEE).status_code == 404


@pytest.mark.parametrize("field", ["email", "name", "employee_id", "ip", "token", "user"])
def test_identifying_fields_are_rejected_and_nothing_is_stored(client, field):
    reply = call(client, "POST", "/pulse/responses", EMPLOYEE, answer(**{field: "x"}))
    assert reply.status_code == 422 and field in reply.json()["error"]
    assert stored(client) == []


def test_incomplete_or_unknown_answers_are_rejected(client):
    incomplete = answer()
    del incomplete["P05"]
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, incomplete).status_code == 422
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, answer(area="inventada")).status_code == 422
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, {**answer(), "campaign": "2026-11"}).status_code == 409
    assert call(client, "POST", "/pulse/responses", CONSULTANT, answer()).status_code == 403
    assert stored(client) == []


def test_a_response_is_stored_without_anything_that_links_it_to_a_person(client):
    reply = call(client, "POST", "/pulse/responses", EMPLOYEE, answer(comment="Ejemplo inventado."))
    assert reply.status_code == 201 and reply.json() == {"status": "recibida"}
    [row] = stored(client)
    assert row.area_id == "comercial" and row.comment == "Ejemplo inventado." and row.origin == "pulse_simulated"
    columns = {c["name"] for c in inspect(client.app.state.engine).get_columns("responses")}
    assert columns == {"id", "company_id", "campaign_id", "area_id", "origin", "comment"}
    audit = call(client, "GET", "/companies/empresa-1/audit", CONSULTANT).json()
    assert not any(e.get("user") == EMPLOYEE or EMPLOYEE in str(e) for e in audit)


def test_open_campaign_is_not_analysed_until_closed(client):
    assert call(client, "GET", "/companies/empresa-1/campaigns/2027-03/results", CONSULTANT).status_code == 409
    evolution = call(client, "GET", "/companies/empresa-1/evolution", CONSULTANT).json()
    assert [c["id"] for c in evolution["campaigns"]] == ["2026-02", "2026-06", "2026-11"]
    closed = call(client, "POST", "/companies/empresa-1/campaigns/2027-03/close", CONSULTANT)
    assert closed.json() == {"id": "2027-03", "status": "cerrada", "responses": 1}
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, answer()).status_code == 409
    results = call(client, "GET", "/companies/empresa-1/campaigns/2027-03/results", CONSULTANT).json()
    # One response is below the minimum of 5 valid responses: the company result stays protected.
    assert results["company"]["status"] != "published"
    audit = {e["action"] for e in call(client, "GET", "/companies/empresa-1/audit", CONSULTANT).json()}
    assert {"abrir_campana", "cerrar_campana"} <= audit
