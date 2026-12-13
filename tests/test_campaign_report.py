"""Versioned campaign report from published snapshots (add-consultancy-mvp 5.2)."""

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app

APPROVER, COLLABORATOR, CORPORATE = "alejandro", "consultora-e1", "corporativo-e1"
CAMPAIGN = "/companies/empresa-1/campaigns/2026-11"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("report") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def call(client, method, path, user=COLLABORATOR, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def test_report_needs_published_content(client):
    assert call(client, "POST", f"{CAMPAIGN}/reports").status_code == 409


def test_draft_is_hidden_from_the_company_until_approved(client):
    call(client, "POST", f"{CAMPAIGN}/insights/import")
    insight = call(client, "GET", f"{CAMPAIGN}/insights").json()[0]
    call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/approve", APPROVER, {"version": insight["current_version"]})
    call(client, "POST", f"/companies/empresa-1/insights/{insight['id']}/publish", APPROVER)
    call(client, "POST", f"{CAMPAIGN}/results-publications", APPROVER, {"dimensions": ["viabilidad"]})
    # An approved but unpublished insight must not enter the report.
    hidden = call(client, "GET", f"{CAMPAIGN}/insights").json()[1]
    call(client, "POST", f"/companies/empresa-1/insights/{hidden['id']}/approve", APPROVER, {"version": hidden["current_version"]})

    created = call(client, "POST", f"{CAMPAIGN}/reports")
    assert created.status_code == 201 and created.json() == {"campaign_id": "2026-11", "version": 1, "status": "borrador"}
    draft = call(client, "GET", f"{CAMPAIGN}/reports/1/pdf")
    assert draft.status_code == 200 and draft.content.startswith(b"%PDF") and draft.headers["X-Content-SHA256"]
    assert call(client, "GET", f"{CAMPAIGN}/reports/1/pdf", CORPORATE).status_code == 404
    assert call(client, "GET", "/companies/empresa-1/reports", CORPORATE).json() == []
    assert "reports" in call(client, "GET", "/companies/empresa-1/portal", CORPORATE).json()

    assert call(client, "POST", f"{CAMPAIGN}/reports/1/approve").status_code == 403
    assert call(client, "POST", f"{CAMPAIGN}/reports/1/approve", APPROVER).status_code == 200
    assert call(client, "POST", f"{CAMPAIGN}/reports/1/approve", APPROVER).status_code == 409
    approved = call(client, "GET", f"{CAMPAIGN}/reports/1/pdf", CORPORATE)
    assert approved.status_code == 200 and approved.content.startswith(b"%PDF")
    assert approved.headers["X-Content-SHA256"] != draft.headers["X-Content-SHA256"]  # stamped with its approval
    [listed] = call(client, "GET", "/companies/empresa-1/reports", CORPORATE).json()
    assert listed["version"] == 1 and listed["status"] == "aprobado"
    assert [r["insight_id"] for r in call(client, "GET", "/companies/empresa-1/portal", CORPORATE).json()["insights"]] == [insight["id"]]

    # A new version starts as a draft; the approved one stays downloadable.
    assert call(client, "POST", f"{CAMPAIGN}/reports").json()["version"] == 2
    assert [r["version"] for r in call(client, "GET", "/companies/empresa-1/reports", CORPORATE).json()] == [1]
    audit = [e["action"] for e in call(client, "GET", "/companies/empresa-1/audit").json()]
    assert {"crear_informe", "aprobar_informe"} <= set(audit)


def test_report_content_is_only_published_material():
    from cci.campaign_report import report_content

    portal = {"results": [], "actions": [{"insight_id": 9, "recommendation": "r"}],
              "insights": [{"insight_id": 1, "campaign_id": "2026-11", "version": 2, "published_at": "2026-12-07", "evidence": {}}]}
    content = report_content({"id": "e", "name": "E"}, "2026-11", portal)
    assert [i["insight_id"] for i in content["insights"]] == [1] and content["actions"] == []


PORTAL = {
    "results": [{"campaign": {"id": "2026-11", "label": "Noviembre"}, "published_at": "2026-12-07",
                 "company": {"status": "published", "dimensions": []}, "dimensions": [],
                 "evolution": {"company": {"status": "published"}, "campaigns": []}}],
    "insights": [{"insight_id": i, "campaign_id": "2026-11", "version": 1, "published_at": "2026-12-07", "evidence": {}, "title": f"H{i}"}
                 for i in (1, 2)],
    "actions": [{"insight_id": 1, "recommendation": "r"}, {"insight_id": 2, "recommendation": "s"}],
}
COMPANY = {"id": "e", "name": "E"}


def test_the_selection_only_narrows_what_is_published_and_records_what_was_chosen():
    from cci.campaign_report import report_content
    from cci.review import ReviewError

    full = report_content(COMPANY, "2026-11", PORTAL)
    assert full["selection"] == {"insight_ids": [1, 2], "include_results": True, "include_evolution": True,
                                 "include_actions": True, "note": ""}
    chosen = report_content(COMPANY, "2026-11", PORTAL, {"insight_ids": [2], "include_evolution": False,
                                                       "include_actions": False, "note": "  Resumen para la dirección.  "})
    assert [i["insight_id"] for i in chosen["insights"]] == [2] and chosen["actions"] == []
    assert "evolution" not in chosen["results"]
    assert chosen["selection"]["note"] == "Resumen para la dirección." and chosen["selection"]["include_evolution"] is False
    # Never anything unpublished, never an empty report, never an over-long note.
    for bad in ({"insight_ids": [3]}, {"insight_ids": [], "include_results": False}, {"note": "x" * 601}):
        with pytest.raises(ReviewError) as error:
            report_content(COMPANY, "2026-11", PORTAL, bad)
        assert error.value.status == 422


def test_a_report_version_keeps_its_selection_and_its_cover_note_reaches_the_pdf(client):
    # Uses the published content left by the previous test: findings and results of 2026-11.
    chosen = {"insight_ids": [], "include_results": True, "include_evolution": False, "include_actions": False,
              "note": "Nota para la dirección de la empresa."}
    assert call(client, "POST", f"{CAMPAIGN}/reports", COLLABORATOR, {**chosen, "extra": 1}).status_code == 422
    assert call(client, "POST", f"{CAMPAIGN}/reports", COLLABORATOR, {**chosen, "insight_ids": [999999]}).status_code == 422
    assert call(client, "POST", f"{CAMPAIGN}/reports", CORPORATE, chosen).status_code == 403
    created = call(client, "POST", f"{CAMPAIGN}/reports", COLLABORATOR, chosen)
    assert created.status_code == 201
    version = created.json()["version"]
    listed = {r["version"]: r for r in call(client, "GET", "/companies/empresa-1/reports").json()}
    assert listed[version]["selection"]["note"] == chosen["note"] and listed[version]["selection"]["insight_ids"] == []
    # The audit says what was chosen without storing the text of the note.
    audit = call(client, "GET", "/companies/empresa-1/audit").json()
    entry = [e for e in audit if e["action"] == "crear_informe"][-1]
    assert "Nota para la dirección" not in str(entry)
    assert call(client, "POST", f"{CAMPAIGN}/reports/{version}/approve", APPROVER).status_code == 200
