"""Editing an open survey with versions (#93; decisions of 12-12-2026).

Each saved change to an open campaign publishes a new version; a response keeps the version its person saw,
also when a newer one is published while answering; a question changed in any version stays out of the
figures of the whole campaign; nothing is counted or published per version.
"""

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.pulse import load_questionnaire

QUESTIONS = load_questionnaire().question_ids
CONSULTANT, CORPORATE = "consultora-e1", "corporativo-e1"
BASE = "/companies/empresa-1/campaigns"
SETTINGS = f"{BASE}/2027-05/settings"
REWORDED = "Tengo el tiempo y los medios para cumplir las normas en mi trabajo."


@pytest.fixture()
def opened(tmp_path):
    app = create_app(pilot.generate(tmp_path / "pilot.sqlite").path)
    with TestClient(app) as client:
        call(client, "POST", BASE, CONSULTANT, {"id": "2027-05", "label": "Mayo de 2027"})
        call(client, "PUT", SETTINGS, CONSULTANT, {"custom_questions": [{"text": "¿Conoces el protocolo?", "kind": "escala"}]})
        code = call(client, "POST", f"{BASE}/2027-05/open", CONSULTANT).json()["link_code"]
        client.code = code
        yield client
    app.state.engine.dispose()


def call(client, method, path, user, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def answers(skip=(), value="3"):
    return {q: value for q in QUESTIONS if q not in skip}


def respond(client, body):
    return client.post(f"{API_PREFIX}/pulse/link/{client.code}/responses", json=body)


def test_opening_publishes_version_1_and_each_saved_change_the_next_one(opened):
    from cci.review import audit_log

    settings = call(opened, "GET", SETTINGS, CONSULTANT).json()
    assert [v["version"] for v in settings["versions"]] == [1]
    # Only its number and date: never how many people answered it.
    assert set(settings["versions"][0]) == {"version", "published_at"}
    assert opened.get(f"{API_PREFIX}/pulse/link/{opened.code}").json()["version"] == 1
    # The version being edited is required, so nobody overwrites a version they have not seen.
    assert call(opened, "PUT", SETTINGS, CONSULTANT, {"welcome": "Hola"}).status_code == 409
    assert call(opened, "PUT", SETTINGS, CORPORATE, {"welcome": "Hola", "expected_version": 1}).status_code == 403
    saved = call(opened, "PUT", SETTINGS, CONSULTANT, {"welcome": "Hola", "expected_version": 1})
    assert saved.status_code == 200 and [v["version"] for v in saved.json()["versions"]] == [1, 2]
    stale = call(opened, "PUT", SETTINGS, CONSULTANT, {"welcome": "Otra", "expected_version": 1})
    assert stale.status_code == 409 and "versión 2" in stale.json()["error"]
    # Saving the same content publishes nothing new.
    assert len(call(opened, "PUT", SETTINGS, CONSULTANT, {"welcome": "Hola", "expected_version": 2}).json()["versions"]) == 2
    assert opened.get(f"{API_PREFIX}/pulse/link/{opened.code}").json()["welcome"] == "Hola"
    with opened.app.state.engine.connect() as conn:
        row = conn.execute(select(audit_log).where(audit_log.c.action == "publicar_version_encuesta")).one()
    assert row.version == 2 and json.loads(row.detail) == {"campaign": "2027-05"}
    call(opened, "POST", f"{BASE}/2027-05/close", CONSULTANT)
    assert call(opened, "PUT", SETTINGS, CONSULTANT, {"welcome": "Tarde", "expected_version": 2}).status_code == 409


def test_a_started_response_is_accepted_with_the_version_its_person_saw(opened):
    from cci.pulse_campaign import response_versions

    assert opened.get(f"{API_PREFIX}/pulse/link/{opened.code}").json()["version"] == 1
    # Version 2 rewrites P06 and removes P11 while someone is answering version 1.
    call(opened, "PUT", SETTINGS, CONSULTANT, {"base_changes": {"P06": REWORDED, "P11": None}, "expected_version": 1})
    public = opened.get(f"{API_PREFIX}/pulse/link/{opened.code}").json()
    assert public["version"] == 2 and public["base_changes"] == {"P06": REWORDED, "P11": None}
    started = {"area": "comercial", **answers(), "E1": "4", "version": 1}
    assert respond(opened, started).status_code == 201  # version 1 still asks P11
    assert respond(opened, {"area": "comercial", **answers(), "E1": "4", "version": 2}).status_code == 422  # v2 no longer
    assert respond(opened, {"area": "comercial", **answers(skip={"P11"}), "E1": "4", "version": 2}).status_code == 201
    assert respond(opened, {"area": "comercial", **answers(skip={"P11"}), "E1": "4"}).status_code == 201  # current
    for wrong in (9, "1", True):
        assert respond(opened, {"area": "comercial", **answers(), "E1": "4", "version": wrong}).status_code == 422
    with opened.app.state.engine.connect() as conn:
        assert sorted(r.version for r in conn.execute(select(response_versions))) == [1, 2, 2]


def test_a_question_changed_in_any_version_stays_out_of_the_whole_campaign(opened):
    call(opened, "PUT", SETTINGS, CONSULTANT, {"base_changes": {"P06": REWORDED}, "expected_version": 1})
    # Back to the official wording in version 3: P06 was still asked differently to some people.
    call(opened, "PUT", SETTINGS, CONSULTANT, {"base_changes": {}, "expected_version": 2})
    areas = opened.get(f"{API_PREFIX}/pulse/link/{opened.code}").json()["areas"]
    for area in areas:
        for version in (1, 2, 3):
            for _ in range(2):
                assert respond(opened, {"area": area["id"], **answers(), "E1": "3", "version": version}).status_code == 201
    call(opened, "POST", f"{BASE}/2027-05/close", CONSULTANT)
    results = call(opened, "GET", f"{BASE}/2027-05/results", CONSULTANT).json()
    assert [q["id"] for q in results["excluded_questions"]] == ["P06"]
    viability = next(d for d in results["company"]["dimensions"] if d["id"] == "viabilidad")
    assert viability["status"] == "excluded" and "strength_percent" not in viability
    # Nothing is calculated or shown per version.
    assert "version\"" not in json.dumps(results).replace("questionnaire_version\"", "")


def test_a_company_question_changed_in_place_shows_no_result(opened):
    call(opened, "PUT", SETTINGS, CONSULTANT, {"custom_questions": [{"text": "¿Sabes dónde está el protocolo?", "kind": "escala"},
                                                                    {"text": "¿Qué formación quieres?", "kind": "abierta"}],
                                               "expected_version": 1})
    for version in (1, 2):
        for _ in range(6):
            body = {"area": "comercial", **answers(), "E1": "4", "version": version}
            if version == 2:
                body["E2"] = "Más casos prácticos"
            assert respond(opened, body).status_code == 201
    call(opened, "POST", f"{BASE}/2027-05/close", CONSULTANT)
    custom = call(opened, "GET", f"{BASE}/2027-05/custom-results", CONSULTANT).json()["questions"]
    changed, added = custom
    assert changed["changed"] is True and changed["protected"] is True and "strength" not in changed
    # A question added in a later version was asked the same way to everyone who saw it.
    assert "changed" not in added and added["answered"] == 6
