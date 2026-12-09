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


SETTINGS = "/companies/empresa-1/campaigns/2027-03/settings"


def test_only_the_company_consultant_prepares_a_campaign_as_a_draft(client):
    body = {"id": "2027-03", "label": "Borrador de marzo"}
    assert call(client, "POST", "/companies/empresa-1/campaigns", CORPORATE, body).status_code == 403
    assert call(client, "POST", "/companies/empresa-1/campaigns", OTHER, body).status_code == 404
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, {"id": "2026-01", "label": "Antigua"}).status_code == 409
    created = call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, body)
    assert created.status_code == 201 and created.json()["status"] == "borrador"
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, {"id": "2027-04", "label": "Otra"}).status_code == 409


def test_a_draft_is_not_answered_analysed_or_seen_by_the_company(client):
    assert call(client, "GET", "/pulse/campaign", EMPLOYEE).status_code == 404
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, answer()).status_code == 409
    assert call(client, "GET", "/companies/empresa-1/campaigns/2027-03/results", CONSULTANT).status_code == 409
    assert call(client, "POST", "/companies/empresa-1/campaigns/2027-03/close", CONSULTANT).status_code == 409
    corporate = [c["id"] for c in call(client, "GET", "/companies/empresa-1/campaigns", CORPORATE).json()]
    assert "2027-03" not in corporate
    assert call(client, "GET", SETTINGS, CONSULTANT).json()["link_code"] is None
    evolution = call(client, "GET", "/companies/empresa-1/evolution", CONSULTANT).json()
    assert [c["id"] for c in evolution["campaigns"]] == ["2026-02", "2026-06", "2026-11"]


def test_the_consultant_personalises_the_draft_without_touching_the_questionnaire(client):
    body = {"label": "Marzo de 2027", "welcome": "Gracias por dedicarnos tres minutos.", "closes_on": "2099-03-31"}
    assert call(client, "PUT", SETTINGS, CORPORATE, body).status_code == 403
    assert call(client, "PUT", SETTINGS, OTHER, body).status_code == 404
    reply = call(client, "PUT", SETTINGS, CONSULTANT, body)
    assert reply.status_code == 200
    assert {k: reply.json()[k] for k in body} == body and reply.json()["questionnaire_version"] == load_questionnaire().version
    assert call(client, "PUT", SETTINGS, CONSULTANT, {"questions": ["Otra"]}).status_code == 422
    assert call(client, "PUT", SETTINGS, CONSULTANT, {"welcome": "x" * 601}).status_code == 422
    assert call(client, "PUT", SETTINGS, CONSULTANT, {"closes_on": "2000-01-01"}).status_code == 422
    assert call(client, "PUT", SETTINGS, CONSULTANT, {"label": "x"}).status_code == 422
    assert call(client, "GET", SETTINGS, CONSULTANT).json()["label"] == "Marzo de 2027"


def test_opening_the_draft_creates_its_anonymous_link_and_freezes_it(client):
    assert call(client, "POST", "/companies/empresa-1/campaigns/2027-03/open", CORPORATE).status_code == 403
    opened = call(client, "POST", "/companies/empresa-1/campaigns/2027-03/open", CONSULTANT).json()
    assert opened["status"] == "abierta" and len(opened["link_code"]) >= 20
    assert call(client, "POST", "/companies/empresa-1/campaigns/2027-03/open", CONSULTANT).status_code == 409
    assert call(client, "PUT", SETTINGS, CONSULTANT, {"label": "Cambio tardío"}).status_code == 409
    assert call(client, "DELETE", "/companies/empresa-1/campaigns/2027-03", CONSULTANT).status_code == 409


def test_employee_sees_the_open_campaign_and_nothing_else(client):
    reply = call(client, "GET", "/pulse/campaign", EMPLOYEE).json()
    assert reply["campaign"] == {"id": "2027-03", "label": "Marzo de 2027"} and reply["company"]["id"] == "empresa-1"
    assert reply["welcome"] == "Gracias por dedicarnos tres minutos." and reply["closes_on"] == "2099-03-31"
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


def link(client):
    return call(client, "GET", SETTINGS, CONSULTANT).json()["link_code"]


def test_the_anonymous_link_answers_its_campaign_without_any_identity(client):
    code = link(client)
    public = client.get(f"{API_PREFIX}/pulse/link/{code}")
    assert public.status_code == 200
    data = public.json()
    assert data["campaign"] == {"id": "2027-03", "label": "Marzo de 2027"} and data["welcome"].startswith("Gracias")
    assert "headcount" not in str(data) and "empresa-1" not in str(data["company"])
    assert client.get(f"{API_PREFIX}/pulse/link/codigo-inventado").status_code == 404
    body = {k: v for k, v in answer().items() if k != "campaign"}
    assert client.post(f"{API_PREFIX}/pulse/link/{code}/responses", json={**body, "token": code}).status_code == 422
    assert client.post(f"{API_PREFIX}/pulse/link/{code}/responses", json=body).status_code == 201
    assert len(stored(client)) == 2
    columns = {c["name"] for c in inspect(client.app.state.engine).get_columns("responses")}
    assert columns == {"id", "company_id", "campaign_id", "area_id", "origin", "comment"}


def test_open_campaign_is_not_analysed_until_closed(client):
    code = link(client)
    assert call(client, "GET", "/companies/empresa-1/campaigns/2027-03/results", CONSULTANT).status_code == 409
    evolution = call(client, "GET", "/companies/empresa-1/evolution", CONSULTANT).json()
    assert [c["id"] for c in evolution["campaigns"]] == ["2026-02", "2026-06", "2026-11"]
    closed = call(client, "POST", "/companies/empresa-1/campaigns/2027-03/close", CONSULTANT)
    assert closed.json() == {"id": "2027-03", "status": "cerrada", "responses": 2}
    assert call(client, "POST", "/pulse/responses", EMPLOYEE, answer()).status_code == 409
    assert client.get(f"{API_PREFIX}/pulse/link/{code}").status_code == 404
    results = call(client, "GET", "/companies/empresa-1/campaigns/2027-03/results", CONSULTANT).json()
    # Two responses are below the minimum of 5 valid responses: the company result stays protected.
    assert results["company"]["status"] != "published"
    audit = {e["action"] for e in call(client, "GET", "/companies/empresa-1/audit", CONSULTANT).json()}
    assert {"preparar_campana", "personalizar_campana", "abrir_campana", "cerrar_campana"} <= audit


def test_a_draft_can_be_discarded_and_leaves_nothing_behind(client):
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, {"id": "2027-05", "label": "Mayo de 2027"}).status_code == 201
    assert call(client, "DELETE", "/companies/empresa-1/campaigns/2027-05", CORPORATE).status_code == 403
    assert call(client, "DELETE", "/companies/empresa-1/campaigns/2027-05", CONSULTANT).status_code == 204
    assert "2027-05" not in [c["id"] for c in call(client, "GET", "/companies/empresa-1/campaigns", CONSULTANT).json()]
    assert call(client, "DELETE", "/companies/empresa-1/campaigns/2027-03", CONSULTANT).status_code == 409


@pytest.fixture()
def legacy(tmp_path):
    """A campaign opened before links existed: open, but with no settings row and no code."""
    path = pilot.generate(tmp_path / "pilot.sqlite").path
    with pilot.connect(path).begin() as conn:
        conn.execute(pilot.campaigns.insert().values(company_id="empresa-1", id="2026-12", label="Diciembre de 2026",
                                                     questionnaire_version=load_questionnaire().version, status="abierta"))
    app = create_app(path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def test_an_open_campaign_without_link_gets_one_on_request_and_keeps_it(legacy):
    from cci.review import audit_log

    path = "/companies/empresa-1/campaigns/2026-12"
    assert call(legacy, "GET", f"{path}/settings", CONSULTANT).json()["link_code"] is None
    assert call(legacy, "POST", f"{path}/link", CORPORATE).status_code == 403
    assert call(legacy, "POST", f"{path}/link", OTHER).status_code == 404
    assert call(legacy, "POST", "/companies/empresa-1/campaigns/2026-11/link", CONSULTANT).status_code == 409
    first = call(legacy, "POST", f"{path}/link", CONSULTANT)
    assert first.status_code == 200 and first.json()["link_code"]
    code = first.json()["link_code"]
    # Asking again never creates a second link: one code per campaign, never one per person.
    assert call(legacy, "POST", f"{path}/link", CONSULTANT).json()["link_code"] == code
    with legacy.app.state.engine.connect() as conn:
        actions = conn.execute(select(audit_log.c.action).where(audit_log.c.action == "generar_enlace_campana")).all()
    assert len(actions) == 1
    assert legacy.get(f"{API_PREFIX}/pulse/link/{code}").json()["campaign"]["id"] == "2026-12"
    assert call(legacy, "POST", f"{path}/close", CONSULTANT).status_code == 200
    assert legacy.get(f"{API_PREFIX}/pulse/link/{code}").status_code == 404


@pytest.fixture()
def fresh(tmp_path):
    app = create_app(pilot.generate(tmp_path / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def test_the_consultant_rewrites_every_text_but_never_the_questions(fresh):
    base = "/companies/empresa-1/campaigns"
    assert call(fresh, "POST", base, CONSULTANT, {"id": "2027-05", "label": "Mayo de 2027"}).status_code == 201
    settings = f"{base}/2027-05/settings"
    texts = {"introduction": "Cinco minutos para mejorar juntos.", "open_question": "¿Qué cambiarías mañana?",
             "thanks": "Gracias: lo revisaremos en el comité."}
    saved = call(fresh, "PUT", settings, CONSULTANT, texts)
    assert saved.status_code == 200 and {k: saved.json()[k] for k in texts} == texts
    # An empty text goes back to the official one; a text never goes over its maximum.
    assert call(fresh, "PUT", settings, CONSULTANT, {"thanks": ""}).json()["thanks"] is None
    assert call(fresh, "PUT", settings, CONSULTANT, {"open_question": "x" * 201}).status_code == 422
    # The questions are not editable: any field outside the allowed texts is refused.
    assert call(fresh, "PUT", settings, CONSULTANT, {"questions": [{"id": "P01", "text": "Otra"}]}).status_code == 422
    assert call(fresh, "PUT", settings, CORPORATE, texts).status_code == 403
    assert call(fresh, "PUT", settings, OTHER, texts).status_code == 404
    code = call(fresh, "POST", f"{base}/2027-05/open", CONSULTANT).json()["link_code"]
    # The staff sees the rewritten texts; once open nothing changes any more.
    public = fresh.get(f"{API_PREFIX}/pulse/link/{code}").json()
    assert public["introduction"] == texts["introduction"] and public["open_question"] == texts["open_question"]
    assert public["thanks"] is None
    assert call(fresh, "GET", "/pulse/campaign", EMPLOYEE).json()["introduction"] == texts["introduction"]
    assert call(fresh, "PUT", settings, CONSULTANT, {"introduction": "Tarde"}).status_code == 409


def test_a_settings_table_from_before_the_texts_gains_their_columns(tmp_path):
    path = pilot.generate(tmp_path / "pilot.sqlite").path
    with pilot.connect(path).begin() as conn:
        conn.exec_driver_sql("CREATE TABLE campaign_settings (company_id VARCHAR NOT NULL, campaign_id VARCHAR NOT NULL, "
                             "welcome TEXT NOT NULL, closes_on VARCHAR, link_code VARCHAR UNIQUE, "
                             "PRIMARY KEY (company_id, campaign_id))")
        conn.exec_driver_sql("INSERT INTO campaign_settings VALUES ('empresa-1', '2026-11', 'Hola', NULL, NULL)")
    app = create_app(path)
    columns = {c["name"] for c in inspect(app.state.engine).get_columns("campaign_settings")}
    assert {"introduction", "open_question", "thanks"} <= columns
    with app.state.engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT welcome FROM campaign_settings").scalar() == "Hola"
    app.state.engine.dispose()
