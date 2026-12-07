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
