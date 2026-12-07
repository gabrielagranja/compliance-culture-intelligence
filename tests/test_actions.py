"""Action plans for approved recommendations (add-consultancy-mvp 4.4)."""

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app

APPROVER = "alejandro"
COLLABORATOR = "consultora-e1"
CORPORATE = "corporativo-e1"
SOON = (date.today() + timedelta(days=30)).isoformat()
LATER = (date.today() + timedelta(days=90)).isoformat()


@pytest.fixture(scope="module")
def app(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("actions") / "pilot.sqlite").path)
    yield app
    app.state.engine.dispose()


@pytest.fixture(scope="module")
def client(app):
    with TestClient(app) as client:
        yield client


def call(client, method, path, user=COLLABORATOR, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def _insight(client, approve=True):
    """A manual insight with two recommendations, approved by the approver."""
    call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insights/import")
    listed = call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json()
    base = call(client, "GET", f"/companies/empresa-1/insights/{listed[0]['id']}").json()["content"]
    created = call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insights", body={
        "title": "Viabilidad en descenso", "observation": base["observation"], "evidence": base["evidence"],
        "limitations": base["limitations"], "hypotheses": ["Podría faltar tiempo para seguir los procedimientos."],
        "recommendations": ["Revisar con los mandos los objetivos del trimestre.", "Formar en el uso del canal de consultas."],
    }).json()
    if approve:
        call(client, "POST", f"/companies/empresa-1/insights/{created['id']}/approve", APPROVER,
             {"version": created["current_version"]})
    return call(client, "GET", f"/companies/empresa-1/insights/{created['id']}").json()


def _action(**overrides):
    return {"recommendation": 0, "title": "Taller con mandos de Operaciones", "owner": "Dirección de Operaciones",
            "priority": "alta", "due_date": SOON, **overrides}


def test_action_from_an_approved_recommendation_keeps_its_links(client):
    insight = _insight(client)
    response = call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/actions", body=_action())
    assert response.status_code == 201, response.json()
    action = response.json()
    assert action["status"] == "pendiente" and action["revision"] == 1 and not action["overdue"]
    assert action["insight_version"] == insight["approved_version"]
    assert action["recommendation"] == insight["content"]["recommendations"][0]["text"]
    assert action["evidence"] == insight["content"]["evidence"]  # linked to the facts that justified it
    assert action["history"][0]["author"] == COLLABORATOR
    detail = call(client, "GET", f"/companies/empresa-1/insights/{insight['id']}").json()
    assert detail["status"] == "aprobado" and detail["current_version"] == insight["current_version"]
    assert [a["id"] for a in detail["actions"]] == [action["id"]]


@pytest.mark.parametrize("change, status, reason", [
    ({"recommendation": 5}, 422, "no existe"),
    ({"evidence": ["pulse:empresa-2:2026-11:empresa:P01"]}, 422, "evidencias del hallazgo"),
    ({"due_date": "2020-01-01"}, 422, "fecha pasada"),
    ({"due_date": "pronto"}, 422, "AAAA-MM-DD"),
    ({"owner": " "}, 422, "responsable"),
    ({"priority": "urgente"}, 422, ""),
])
def test_invalid_actions_are_refused(client, change, status, reason):
    insight = _insight(client)
    response = call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/actions", body=_action(**change))
    assert response.status_code == status
    assert reason in str(response.json())


def test_only_approved_insights_get_actions(client):
    draft = _insight(client, approve=False)
    response = call(client, "POST", f"/companies/empresa-1/insights/{draft['id']}/actions", body=_action())
    assert response.status_code == 409


def test_updates_are_revisions_with_notes_and_audit(client):
    insight = _insight(client)
    action = call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/actions", body=_action()).json()
    path = f"/companies/empresa-1/actions/{action['id']}/revisions"
    moved = call(client, "POST", path, body={"base_revision": 1, "status": "en_curso", "owner": "Compliance",
                                              "priority": "media", "due_date": LATER})
    assert moved.status_code == 201 and moved.json()["revision"] == 2
    assert moved.json()["history"][1]["changed"] == ["due_date", "owner", "priority", "status"]
    assert call(client, "POST", path, body={"base_revision": 1, "status": "completada"}).status_code == 409
    assert call(client, "POST", path, body={"base_revision": 2, "status": "bloqueada"}).status_code == 422  # needs a note
    blocked = call(client, "POST", path, body={"base_revision": 2, "status": "bloqueada", "note": "Pendiente del comité."})
    assert blocked.json()["status"] == "bloqueada"
    done = call(client, "POST", path, body={"base_revision": 3, "status": "completada"}).json()
    assert call(client, "POST", path, body={"base_revision": 4, "status": "en_curso"}).status_code == 422  # reopen: note
    assert call(client, "POST", path, body={"base_revision": 4, "status": "completada"}).status_code == 422  # no change
    assert done["status"] == "completada"
    audit = [e for e in call(client, "GET", "/companies/empresa-1/audit").json() if e["detail"].get("action_id") == action["id"]]
    assert [e["action"] for e in audit] == ["crear_accion"] + ["actualizar_accion"] * 3
    assert audit[2]["detail"]["note"] == "Pendiente del comité." and audit[1]["user"] == COLLABORATOR


def test_overdue_and_ordering(app, client):
    insight = _insight(client)
    path = f"/companies/empresa-1/insights/{insight['id']}/actions"
    low = call(client, "POST", path, body=_action(priority="baja", due_date=SOON)).json()
    high = call(client, "POST", path, body=_action(recommendation=1, priority="alta", due_date=LATER)).json()
    listed = call(client, "GET", f"/companies/empresa-1/actions?insight_id={insight['id']}").json()
    assert [a["id"] for a in listed["actions"]] == [high["id"], low["id"]]
    clock = app.state.review.clock
    app.state.review.clock = lambda: f"{(date.today() + timedelta(days=60)).isoformat()}T09:00:00+00:00"
    try:
        listed = call(client, "GET", f"/companies/empresa-1/actions?insight_id={insight['id']}").json()
        assert {a["id"]: a["overdue"] for a in listed["actions"]} == {high["id"]: False, low["id"]: True}
        assert listed["overdue"] == 1 and listed["counts"]["pendiente"] == 2
    finally:
        app.state.review.clock = clock


def test_later_edits_of_the_insight_are_flagged(client):
    insight = _insight(client)
    action = call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/actions", body=_action()).json()
    call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/versions", body={
        "base_version": insight["current_version"], "recommendations": ["Otra recomendación."]})
    after = call(client, "GET", f"/companies/empresa-1/actions/{action['id']}").json()
    assert after["insight_status"] == "en_revision" and after["recommendation_current"] is False
    assert after["insight_version"] == insight["approved_version"]  # still tied to what was approved


def test_actions_are_consultancy_only(client):
    insight = _insight(client)
    action = call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/actions", body=_action()).json()
    for method, path in [("GET", "/companies/empresa-1/actions"), ("GET", f"/companies/empresa-1/actions/{action['id']}"),
                         ("POST", f"/companies/empresa-1/insights/{insight['id']}/actions")]:
        assert call(client, method, path, CORPORATE, _action()).status_code == 403
    assert call(client, "GET", f"/companies/empresa-2/actions/{action['id']}", "consultor-e2").status_code == 404
    assert "Taller" not in str(call(client, "GET", "/companies/empresa-1/published-insights", CORPORATE).json())
