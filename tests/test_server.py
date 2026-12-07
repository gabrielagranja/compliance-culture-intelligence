"""HTTP API of the documentary assistant: contract, errors and no logging of questions."""

import io
import json
import threading
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from cci.assistant import Assistant
from cci.server import API_PATH, HEALTH_PATH, MAX_BODY_BYTES, make_server

ROOT = Path(__file__).resolve().parents[1]
QUESTION = "¿Dónde registro un obsequio que me ha dado un proveedor?"


class BrokenGenerator:
    name = "broken"

    def generate(self, question, evidence):
        raise RuntimeError("provider down: secret details")


def _serve(assistant):
    log = io.StringIO()
    server = make_server(assistant, "127.0.0.1", 0, log_stream=log)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_address[1]}", log


@pytest.fixture(scope="module")
def api():
    server, base, log = _serve(Assistant.default(ROOT / "policies"))
    yield base, log
    server.shutdown()
    server.server_close()


def _call(base, path, body=None, method=None, content_type="application/json", raw=None):
    data = raw if raw is not None else (None if body is None else json.dumps(body).encode("utf-8"))
    request = urllib.request.Request(base + path, data=data, method=method or ("POST" if data is not None else "GET"))
    if data is not None:
        request.add_header("Content-Type", content_type)
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, dict(response.headers), json.loads(response.read())
    except urllib.error.HTTPError as error:
        return error.code, dict(error.headers), json.loads(error.read())


def test_health(api):
    base, _ = api
    status, _, body = _call(base, HEALTH_PATH)
    assert status == 200 and body["status"] == "ok" and body["generator"] == "extractive-v1"


def test_answer_follows_the_frontend_contract(api):
    base, _ = api
    status, headers, body = _call(base, API_PATH, {"question": QUESTION})
    assert status == 200
    assert headers["Content-Type"].startswith("application/json") and headers["Cache-Control"] == "no-store"
    # Same checks as parseReply in frontend/react/src/documental.ts
    assert body["status"] == "answered" and body["answer"].strip()
    assert body["citations"] and all(c["section"].strip() and c["quote"].strip() for c in body["citations"])
    assert "top_score" not in body, "internal diagnostics are not exposed"


def test_abstention_follows_the_contract(api):
    base, _ = api
    status, _, body = _call(base, API_PATH, {"question": "Quiero denunciar a un proveedor"})
    assert status == 200 and body["status"] == "abstained" and body["reason"].strip()
    assert body["referral"]["section"] == "POL-CANAL#2"


def test_rejected_bodies_do_not_reset_the_connection(api):
    """Regression (H27): replying without reading the body made Windows reset the connection
    in about 8 % of requests: 413/415 (diagnosed on 6-12-2026), and 404 to POST and 405 to
    PUT, DELETE and PATCH (5-8 %, diagnosed on 7-12-2026). Repeated to catch it."""
    base, _ = api
    for _ in range(60):
        assert _call(base, API_PATH, {"question": QUESTION}, content_type="text/plain")[0] == 415
        assert _call(base, API_PATH, raw=b"x" * (MAX_BODY_BYTES * 4))[0] == 413
        assert _call(base, "/api/otra", {"question": QUESTION})[0] == 404
        for method in ("PUT", "DELETE", "PATCH"):
            assert _call(base, API_PATH, {"question": QUESTION}, method=method)[0] == 405


@pytest.mark.parametrize(
    ("kwargs", "status"),
    [
        ({"body": {"question": "   "}}, 400),
        ({"body": {"pregunta": "x"}}, 400),
        ({"body": {"question": 42}}, 400),
        ({"raw": b"{not json"}, 400),
        ({"raw": json.dumps({"question": "x" * MAX_BODY_BYTES}).encode()}, 413),
        ({"body": {"question": QUESTION}, "content_type": "text/plain"}, 415),
    ],
)
def test_invalid_requests(api, kwargs, status):
    base, _ = api
    code, _, body = _call(base, API_PATH, **kwargs)
    assert code == status and body["error"]


def test_longest_question_allowed_by_the_frontend_is_accepted(api):
    base, _ = api
    frontend_limit = 600  # maxLength of the question textarea in frontend/react/src/Assistant.tsx
    status, _, body = _call(base, API_PATH, {"question": "¿Dónde registro un obsequio? " + "a" * (frontend_limit - 30)})
    assert status == 200 and body["status"] in {"answered", "abstained"}


def test_unknown_routes_and_methods(api):
    base, _ = api
    assert _call(base, "/api/otra")[0] == 404
    assert _call(base, API_PATH)[0] == 405
    assert _call(base, API_PATH, {"question": QUESTION}, method="PUT")[0] == 405


def test_questions_and_answers_are_not_logged(api):
    base, log = api
    _call(base, API_PATH + "?debug=1", {"question": QUESTION})
    text = log.getvalue()
    assert f"POST {API_PATH} 200" in text
    assert "obsequio" not in text and "registro" not in text and "debug" not in text


def test_provider_failure_returns_503_without_details():
    corpus_assistant = Assistant.default(ROOT / "policies")
    corpus_assistant.generator = BrokenGenerator()
    server, base, _ = _serve(corpus_assistant)
    try:
        status, _, body = _call(base, API_PATH, {"question": QUESTION})
    finally:
        server.shutdown()
        server.server_close()
    assert status == 503 and "secret" not in body["error"]
