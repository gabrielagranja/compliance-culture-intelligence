"""The company's logo on its survey (REQ-29): who changes it, what is accepted and where it is shown."""

import base64

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.company_logo import MAX_BYTES
from cci.review import audit_log

CONSULTANT, OTHER, CORPORATE, EMPLOYEE = "consultora-e1", "consultor-e2", "corporativo-e1", "empleado-e1"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
LOGO = "/companies/empresa-1/logo"


def data_url(raw: bytes, media_type: str = "image/png") -> str:
    return f"data:{media_type};base64,{base64.b64encode(raw).decode()}"


@pytest.fixture()
def client(tmp_path):
    app = create_app(pilot.generate(tmp_path / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def call(client, method, path, user, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def test_the_portfolio_consultant_sets_and_removes_the_logo_and_it_is_audited(client):
    assert call(client, "GET", LOGO, CONSULTANT).json() == {"logo": None}
    saved = call(client, "PUT", LOGO, CONSULTANT, {"data_url": data_url(PNG)})
    assert saved.status_code == 200 and saved.json()["logo"] == data_url(PNG)
    assert call(client, "GET", LOGO, CONSULTANT).json()["logo"] == data_url(PNG)
    assert call(client, "DELETE", LOGO, CONSULTANT).status_code == 204
    assert call(client, "GET", LOGO, CONSULTANT).json() == {"logo": None}
    with client.app.state.engine.connect() as conn:
        actions = [r.action for r in conn.execute(select(audit_log).where(audit_log.c.company_id == "empresa-1"))]
    assert actions[-2:] == ["cambiar_logo_empresa", "quitar_logo_empresa"]


def test_nobody_else_reads_or_changes_the_logo(client):
    # Another company's consultant gets a 404, like a missing company; the client company and the staff, a 403.
    assert call(client, "PUT", LOGO, OTHER, {"data_url": data_url(PNG)}).status_code == 404
    for user in (CORPORATE, EMPLOYEE):
        assert call(client, "PUT", LOGO, user, {"data_url": data_url(PNG)}).status_code in (403, 404)
        assert call(client, "GET", LOGO, user).status_code in (403, 404)
    assert call(client, "GET", LOGO, CONSULTANT).json() == {"logo": None}


@pytest.mark.parametrize("value", [
    data_url(b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", "image/svg+xml"),
    data_url(b"GIF89a" + b"\x00" * 16, "image/png"),  # a GIF renamed as PNG
    data_url(b"\xff\xd8\xff" + b"\x00" * 16, "image/png"),  # a JPEG declared as PNG
    data_url(PNG + b"\x00" * MAX_BYTES),  # too large
    "data:image/png;base64,@@@",
    "https://example.com/logo.png",
])
def test_only_small_png_jpeg_or_webp_images_are_accepted(client, value):
    assert call(client, "PUT", LOGO, CONSULTANT, {"data_url": value}).status_code == 422
    assert call(client, "GET", LOGO, CONSULTANT).json() == {"logo": None}


def test_jpeg_and_webp_are_accepted(client):
    for raw, media_type in ((b"\xff\xd8\xff\xe0" + b"\x00" * 16, "image/jpeg"),
                            (b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 16, "image/webp")):
        assert call(client, "PUT", LOGO, CONSULTANT, {"data_url": data_url(raw, media_type)}).status_code == 200


def test_the_anonymous_link_shows_the_company_logo(client):
    settings = "/companies/empresa-1/campaigns/2027-03"
    assert call(client, "POST", "/companies/empresa-1/campaigns", CONSULTANT, {"id": "2027-03", "label": "Marzo"}).status_code == 201
    code = call(client, "POST", f"{settings}/open", CONSULTANT).json()["link_code"]
    assert client.get(f"{API_PREFIX}/pulse/link/{code}").json()["company"]["logo"] is None
    call(client, "PUT", LOGO, CONSULTANT, {"data_url": data_url(PNG)})
    assert client.get(f"{API_PREFIX}/pulse/link/{code}").json()["company"]["logo"] == data_url(PNG)
