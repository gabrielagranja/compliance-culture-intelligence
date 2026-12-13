"""Corporate portal: read-only, only what the approver published (add-consultancy-mvp 5.1)."""

from datetime import date, timedelta

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app

APPROVER = "alejandro"
COLLABORATOR = "consultora-e1"
CORPORATE = "corporativo-e1"
SOON = (date.today() + timedelta(days=30)).isoformat()


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("portal") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def call(client, method, path, user=COLLABORATOR, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def portal(client, user=CORPORATE):
    response = call(client, "GET", "/companies/empresa-1/portal", user)
    assert response.status_code == 200
    return response.json()


def _published_insight(client, publish=True):
    call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insights/import")
    listed = call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json()
    base = call(client, "GET", f"/companies/empresa-1/insights/{listed[0]['id']}").json()["content"]
    created = call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insights", body={
        "title": "Viabilidad en descenso", "observation": base["observation"], "evidence": base["evidence"],
        "limitations": base["limitations"], "hypotheses": ["Podría faltar tiempo para seguir los procedimientos."],
        "recommendations": ["Revisar con los mandos los objetivos del trimestre."],
    }).json()
    path = f"/companies/empresa-1/insights/{created['id']}"
    call(client, "POST", f"{path}/approve", APPROVER, {"version": created["current_version"]})
    if publish:
        assert call(client, "POST", f"{path}/publish", APPROVER).status_code == 200
    return created["id"]


def _action(client, insight_id):
    return call(client, "POST", f"/companies/empresa-1/insights/{insight_id}/actions", body={
        "recommendation": 0, "title": "Taller con mandos", "owner": "Dirección de Operaciones",
        "priority": "alta", "due_date": SOON}).json()


def _denied(client, requested):
    return [e for e in call(client, "GET", "/companies/empresa-1/audit").json()
            if e["action"] == "accion_denegada" and e["detail"].get("requested") == requested]


# --- action plans ---------------------------------------------------------------------------


def test_company_reads_only_approved_and_published_action_revisions(client):
    insight_id = _published_insight(client)
    action = _action(client, insight_id)
    base = f"/companies/empresa-1/actions/{action['id']}"
    assert all(a["action_id"] != action["id"] for a in portal(client)["actions"])  # a draft is not shown
    assert call(client, "POST", f"{base}/approve", COLLABORATOR, {"revision": 1}).status_code == 403
    assert _denied(client, "aprobar_accion")
    assert call(client, "POST", f"{base}/publish", APPROVER).status_code == 409  # not approved yet
    assert call(client, "POST", f"{base}/approve", APPROVER, {"revision": 1}).status_code == 200
    assert call(client, "POST", f"{base}/publish", COLLABORATOR).status_code == 403
    published = call(client, "POST", f"{base}/publish", APPROVER).json()
    assert published["published_revision"] == 1
    shown = next(a for a in portal(client)["actions"] if a["action_id"] == action["id"])
    assert shown["status"] == "pendiente" and shown["owner"] == "Dirección de Operaciones" and shown["evidence"]
    # Internal changes do not reach the company until a new revision is approved and published.
    call(client, "POST", f"{base}/revisions", body={"base_revision": 1, "status": "en_curso", "owner": "Compliance"})
    shown = next(a for a in portal(client)["actions"] if a["action_id"] == action["id"])
    assert shown["status"] == "pendiente" and shown["revision"] == 1
    assert call(client, "POST", f"{base}/publish", APPROVER).status_code == 409  # revision 2 is not approved
    call(client, "POST", f"{base}/approve", APPROVER, {"revision": 2})
    call(client, "POST", f"{base}/publish", APPROVER)
    shown = [a for a in portal(client)["actions"] if a["action_id"] == action["id"]]
    assert len(shown) == 1 and shown[0]["status"] == "en_curso" and shown[0]["revision"] == 2


def test_actions_need_a_published_insight_and_disappear_with_it(client):
    insight_id = _published_insight(client, publish=False)
    action = _action(client, insight_id)
    base = f"/companies/empresa-1/actions/{action['id']}"
    call(client, "POST", f"{base}/approve", APPROVER, {"revision": 1})
    assert call(client, "POST", f"{base}/publish", APPROVER).status_code == 409
    call(client, "POST", f"/companies/empresa-1/insights/{insight_id}/publish", APPROVER)
    assert call(client, "POST", f"{base}/publish", APPROVER).status_code == 200
    assert any(a["action_id"] == action["id"] for a in portal(client)["actions"])
    call(client, "POST", f"/companies/empresa-1/insights/{insight_id}/withdraw", APPROVER)
    assert all(a["action_id"] != action["id"] for a in portal(client)["actions"])


def test_only_the_approver_cancels_actions(client):
    action = _action(client, _published_insight(client))
    path = f"/companies/empresa-1/actions/{action['id']}/revisions"
    assert call(client, "POST", path, body={"base_revision": 1, "status": "cancelada", "note": "Ya no aplica."}).status_code == 403
    assert _denied(client, "cancelar_accion")
    assert call(client, "POST", path, body={"base_revision": 1, "status": "cancelacion_propuesta"}).status_code == 422
    proposed = call(client, "POST", path, body={"base_revision": 1, "status": "cancelacion_propuesta",
                                                "note": "El comité decidió otra medida."})
    assert proposed.json()["status"] == "cancelacion_propuesta"
    assert call(client, "POST", f"/companies/empresa-1/actions/{action['id']}/approve", APPROVER,
                {"revision": 2}).status_code == 409  # resolve the proposal first
    assert call(client, "POST", path, APPROVER, {"base_revision": 2, "status": "cancelada"}).status_code == 422  # note
    cancelled = call(client, "POST", path, APPROVER, {"base_revision": 2, "status": "cancelada", "note": "Confirmado."})
    assert cancelled.json()["status"] == "cancelada"
    assert call(client, "POST", path, body={"base_revision": 3, "status": "en_curso", "note": "Reabrir."}).status_code == 403
    assert call(client, "POST", path, body={"base_revision": 3, "owner": "Otra área"}).status_code == 403
    audit = [e for e in call(client, "GET", "/companies/empresa-1/audit").json()
             if e["action"] == "actualizar_accion" and e["detail"]["action_id"] == action["id"]]
    assert [(e["user"], e["detail"]["status"]) for e in audit] == [
        (COLLABORATOR, "cancelacion_propuesta"), (APPROVER, "cancelada")]
    assert audit[1]["detail"]["note"] == "Confirmado."


# --- results ----------------------------------------------------------------------------------


def test_results_are_a_published_selection(client):
    assert portal(client)["results"] == []  # nothing until the approver publishes
    selection = {"dimensions": ["viabilidad", "sancionabilidad"], "include_evolution": True}
    path = "/companies/empresa-1/campaigns/2026-11/results-publications"
    assert call(client, "POST", path, COLLABORATOR, selection).status_code == 403
    assert _denied(client, "publicar_resultados")
    assert call(client, "POST", path, APPROVER, {"dimensions": ["inventada"]}).status_code == 422
    assert call(client, "POST", path, APPROVER, selection).status_code == 201
    [results] = portal(client)["results"]
    assert results["campaign"]["id"] == "2026-11" and "areas" not in results
    assert {d["id"] for d in results["company"]["dimensions"]} == {"viabilidad", "sancionabilidad"}
    assert {q["dimension"] for q in results["company"]["questions"]} == {"viabilidad", "sancionabilidad"}
    assert [c["id"] for c in results["evolution"]["campaigns"]] == ["2026-02", "2026-06", "2026-11"]
    assert set(results["evolution"]["company"]["dimensions"]) == {"viabilidad", "sancionabilidad"}
    # A new publication replaces the previous one; with areas, protected ones keep only their status.
    call(client, "POST", path, APPROVER, {**selection, "include_areas": True})
    [results] = portal(client)["results"]
    assert results["alerts"] and all(set(a) <= {"id", "label", "status"} for a in results["areas"] if a["status"] != "published")
    assert call(client, "GET", "/companies/empresa-1/campaigns/2026-11/results", CORPORATE).status_code == 403  # no live data
    call(client, "POST", f"{path}/withdraw", APPROVER)
    assert portal(client)["results"] == []


# --- read only ----------------------------------------------------------------------------------


def test_portal_is_read_only_for_the_company(client):
    """No route that writes accepts the corporate user; the portal itself is a GET."""
    writes = [(r.path, m) for r in client.app.routes if isinstance(r, APIRoute) and "{company_id}" in r.path
              for m in r.methods if m != "GET"
              and not r.path.endswith("/copilot")]  # a question to the copilot stores nothing (tests/test_copilot.py)
    assert writes
    for route, method in writes:
        path = (route.replace("{company_id}", "empresa-1").replace("{campaign_id}", "2026-11")
                .replace("{insight_id}", "1").replace("{action_id}", "1").replace("{version}", "1"))[len(API_PREFIX):]
        assert call(client, method, path, CORPORATE, {}).status_code == 403, (route, method)
    body = portal(client)
    assert body["read_only"] is True and body["company"]["id"] == "empresa-1"
    assert call(client, "GET", "/companies/empresa-1/portal", "empleado-e1").status_code == 404


# --- isolation and protected groups in the dashboard (#94) -------------------------------------------


def test_each_company_reads_only_its_own_portal(client):
    """The portal of one company is never served to another company's users, and never mixes content."""
    path = "/companies/empresa-1/campaigns/2026-11/results-publications"
    assert call(client, "POST", path, APPROVER, {"dimensions": ["viabilidad"], "include_areas": True}).status_code == 201
    try:
        assert call(client, "GET", "/companies/empresa-1/portal", "corporativo-e2").status_code == 404
        assert call(client, "GET", "/companies/empresa-2/portal", CORPORATE).status_code == 404
        response = call(client, "GET", "/companies/empresa-2/portal", "corporativo-e2")
        assert response.status_code == 200
        other = response.json()
        assert other["company"]["id"] == "empresa-2" and other["results"] == []
        assert "empresa-1" not in str(other["insights"]) + str(other["actions"]) + str(other["reports"])
    finally:
        call(client, "POST", f"{path}/withdraw", APPROVER)


def test_area_filters_and_evolution_only_carry_published_values(client):
    """What the dashboard filters by: areas reduced to their status when protected, in the campaign and in its evolution."""
    path = "/companies/empresa-1/campaigns/2026-11/results-publications"
    call(client, "POST", path, APPROVER, {"dimensions": ["viabilidad", "apoyo"], "include_areas": True, "include_evolution": True})
    try:
        [results] = portal(client)["results"]
        minimum = results["privacy"]["minimum_publication"]
        for area in results["areas"]:
            if area["status"] == "published":
                assert area["responses"] >= minimum
                # A question protected inside a published area keeps no value.
                assert all("strength_percent" not in q for q in area["questions"] if q["status"] != "published")
            else:
                assert set(area) <= {"id", "label", "status"}
        for series in results["evolution"]["areas"]:
            if series["status"] != "published":
                assert "dimensions" not in series and "participation_percent" not in series
        assert {d["id"] for d in results["company"]["dimensions"]} == {"viabilidad", "apoyo"}
    finally:
        call(client, "POST", f"{path}/withdraw", APPROVER)


def test_portal_states_the_data_origin_once_and_the_map_status(client):
    """The origin notice comes from the company's real data origin, not from fixed text."""
    body = portal(client)
    assert body["data_origin"] == "simulado" and body["origin_notice"] == "Datos simulados: no corresponden a ninguna empresa real."
    assert not any(word in body["notice"].lower() for word in ("sintétic", "ficticia", "demostración"))
    assert body["context_map"]["version"] and "pendiente" in body["context_map"]["status"].lower()
    path = "/companies/empresa-1/campaigns/2026-11/results-publications"
    call(client, "POST", path, APPROVER, {"dimensions": ["viabilidad"]})
    try:
        [results] = portal(client)["results"]
        assert results["dimension_method"] == "pooled"  # how a dimension's share is computed, said precisely
    finally:
        call(client, "POST", f"{path}/withdraw", APPROVER)


def test_the_origin_notice_follows_each_published_evaluation(client):
    """Each evaluation states where its own answers come from: one with real answers carries no simulated notice."""
    responses = pilot.responses
    engine = client.app.state.engine
    paths = [f"/companies/empresa-1/campaigns/{c}/results-publications" for c in ("2026-06", "2026-11")]
    for path in paths:
        call(client, "POST", path, APPROVER, {"dimensions": ["viabilidad"]})
    # After publishing (only simulated answers can be aggregated today), 2026-06 as if its answers were real.
    with engine.begin() as conn:
        conn.execute(responses.update().where(responses.c.company_id == "empresa-1", responses.c.campaign_id == "2026-06")
                     .values(origin="pulse_pilot"))
    try:
        origins = portal(client)["evaluation_origins"]
        assert origins["2026-11"] == {"data_origin": "simulado", "origin_notice": "Datos simulados: no corresponden a ninguna empresa real."}
        assert origins["2026-06"] == {"data_origin": "real", "origin_notice": None}
        assert "2026-02" not in origins  # nothing published for it, nothing said about it
    finally:
        with engine.begin() as conn:
            conn.execute(responses.update().where(responses.c.company_id == "empresa-1", responses.c.campaign_id == "2026-06")
                         .values(origin="pulse_simulated"))
        for path in paths:
            call(client, "POST", f"{path}/withdraw", APPROVER)
