"""Consultancy API: demo identity, roles and server-side isolation (add-consultancy-mvp 1.3, 1.4)."""

import json
import re

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.pulse import aggregate, load_questionnaire

USERS = ("alejandro", "consultora-e1", "consultor-e2", "corporativo-e1", "corporativo-e2", "empleado-e1")
COMPANIES = {"empresa-1": "2026-02", "empresa-2": "2026-10"}
READABLE = {
    "alejandro": {"empresa-1", "empresa-2"},
    "consultora-e1": {"empresa-1"},
    "consultor-e2": {"empresa-2"},
    "corporativo-e1": {"empresa-1"},
    "corporativo-e2": {"empresa-2"},
    "empleado-e1": set(),
}


@pytest.fixture(scope="module")
def database(tmp_path_factory):
    return pilot.generate(tmp_path_factory.mktemp("api") / "pilot.sqlite").path


@pytest.fixture(scope="module")
def client(database):
    app = create_app(database)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def get(client, path, user=None, method="GET"):
    headers = {DEMO_HEADER: user} if user else {}
    if method == "GET":
        return client.get(API_PREFIX + path, headers=headers)
    return client.request(method, API_PREFIX + path, headers=headers, json={})


def company_routes(client):
    """Every route and method that touches company data: the battery must cover all of them."""
    return [(r.path, method) for r in client.app.routes if isinstance(r, APIRoute) and "{company_id}" in r.path
            for method in sorted(r.methods)]


def fill(path, company_id):
    return (path.replace("{company_id}", company_id).replace("{campaign_id}", COMPANIES[company_id])
            .replace("{variable_id}", "genero").replace("{insight_id}", "1").replace("{action_id}", "1").replace("{version}", "1"))[len(API_PREFIX):]


def test_identity_is_required_and_declared_as_demo(client):
    assert get(client, "/companies").status_code == 401
    assert get(client, "/companies", "intruso").status_code == 401
    response = get(client, "/me", "corporativo-e1")
    assert response.json()["identity"] == "demo" and "no es autenticación" in response.json()["notice"]
    assert response.headers["X-Demo-Identity"] == "true" and response.headers["Cache-Control"] == "no-store"
    assert response.json()["permissions"] == [] and get(client, "/me", "alejandro").json()["permissions"] == ["aprobar", "publicar"]


def test_demo_users_describe_the_same_permissions_as_me(client):
    """The selector lists each profile with the permissions the server will check, and grants nothing by itself."""
    listed = {u["id"]: u["permissions"] for u in get(client, "/demo-users").json()}
    assert listed == {user: get(client, "/me", user).json()["permissions"] for user in USERS}
    assert listed["alejandro"] == ["aprobar", "publicar"] and listed["consultora-e1"] == [] and listed["consultor-e2"] == []


@pytest.mark.parametrize("user", USERS)
def test_company_list_is_limited_to_the_user(client, user):
    assert {c["id"] for c in get(client, "/companies", user).json()} == READABLE[user]


@pytest.mark.parametrize("user", USERS)
def test_isolation_battery(client, user):
    """Spec: no route returns another company's data; denial does not reveal existence."""
    routes = company_routes(client)
    assert len(routes) >= 3
    for company_id, campaign_id in COMPANIES.items():
        if company_id in READABLE[user]:
            continue
        other = pilot.load_scenario()["companies"][list(COMPANIES).index(company_id)]
        for route, method in routes:
            response = get(client, fill(route, company_id), user, method)
            missing = get(client, fill(route, "empresa-1").replace("empresa-1", "empresa-404", 1), user, method)
            assert response.status_code == 404, (route, method)
            assert response.json() == missing.json() == {"error": "Recurso no encontrado."}
            assert other["name"] not in response.text


def test_campaign_of_another_company_through_own_path_is_not_found(client):
    response = get(client, "/companies/empresa-2/campaigns/2026-02/results", "consultor-e2")
    assert response.status_code == 404


def test_corporate_user_sees_no_unpublished_results(client):
    assert get(client, "/companies/empresa-1/campaigns", "corporativo-e1").status_code == 200
    response = get(client, "/companies/empresa-1/campaigns/2026-02/results", "corporativo-e1")
    assert response.status_code == 403 and "strength_percent" not in response.text


def test_employee_reads_no_company_data(client):
    for path in ("/companies/empresa-1", "/companies/empresa-1/campaigns", "/segmentation-variables"):
        assert get(client, path, "empleado-e1").status_code in {403, 404}


def test_results_match_the_existing_calculation(client, database):
    response = get(client, "/companies/empresa-1/campaigns/2026-11/results", "consultora-e1")
    assert response.status_code == 200
    body = response.json()
    questionnaire = load_questionnaire()
    engine = pilot.connect(database)
    with engine.connect() as conn:
        frame, areas = pilot.campaign_frame(conn, "empresa-1", "2026-11", questionnaire)
    engine.dispose()
    expected = json.loads(json.dumps(aggregate(frame, questionnaire, areas), default=float))
    assert {k: v for k, v in body.items() if k not in {"campaign", "synthetic_notice"}} == expected
    assert body["privacy"]["minimum_publication"] == 5
    assert {a["area"] for a in body["alerts"]} == {"legal", "direccion"}


def test_results_contain_no_individual_data(client):
    text = get(client, "/companies/empresa-1/campaigns/2026-02/results", "consultora-e1").text
    assert "Comentario simulado" not in text and "comment\"" not in text
    assert not re.search(r'"(genero|edad|antiguedad|nivel|modalidad)"', text)


def test_segmentation_catalogue_without_filters(client):
    body = get(client, "/segmentation-variables", "consultora-e1").json()
    assert body["filters_enabled"] is False and body["allowed_crossings"] == []
    assert {v["status"] for v in body["variables"]} == {"propuesta"}
    response = get(client, "/companies/empresa-1/campaigns/2026-02/results?genero=Mujer", "consultora-e1")
    assert "Mujer" not in response.text, "query filters are ignored, never applied"


def test_missing_database_is_reported(tmp_path):
    with pytest.raises(pilot.PilotError, match="uv run cci pilot"):
        create_app(tmp_path / "none.sqlite")
