"""Minimal HTTP API for the documentary assistant.

Serves the contract the frontend already expects (``frontend/react/src/documental.ts``):

    POST /api/policy-assistant   {"question": "..."}
        200 {"status": "answered", "answer", "citations": [{"section", "label", "version", "quote"}], ...}
        200 {"status": "abstained", "reason", "category", "referral"?}
        400 invalid JSON or question · 413 body too large · 415 not JSON
        503 the language model provider is not available
    GET  /api/health             {"status": "ok", "corpus_version", "generator"}

Safeguards for an MVP demo:

- binds to 127.0.0.1 by default; the Vite dev server proxies ``/api`` so the
  frontend and the API share an origin and no CORS is needed;
- accepts only JSON bodies up to 4 KB;
- never logs questions or answers: access logs contain method, path and status;
- answers only come from the fictitious policy corpus, with verified citations.

Standard library only (``http.server``): enough for a local demonstration,
not a production deployment.
"""

from __future__ import annotations

import json
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from cci.assistant import Assistant, AssistantError

API_PATH = "/api/policy-assistant"
HEALTH_PATH = "/api/health"
MAX_BODY_BYTES = 4096
# A rejected body is read and discarded up to this size before replying: closing a
# socket with unread data makes Windows reset the connection, and the client then
# loses the error response. Larger bodies are not read; the connection is closed.
MAX_DISCARD_BYTES = 64 * 1024
PUBLIC_FIELDS = ("status", "answer", "citations", "reason", "category", "referral", "generator", "corpus_version")


def public_reply(reply: dict[str, Any]) -> dict[str, Any]:
    """Keep the contract fields; drop internal diagnostics such as retrieval scores."""
    return {key: reply[key] for key in PUBLIC_FIELDS if key in reply}


def make_handler(assistant: Assistant, log_stream=None) -> type[BaseHTTPRequestHandler]:
    stream = log_stream or sys.stderr

    class AssistantHandler(BaseHTTPRequestHandler):
        server_version = "cci-assistant"
        sys_version = ""

        # --- responses ---------------------------------------------------------------
        def _send(self, status: HTTPStatus, payload: dict[str, Any]) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def _error(self, status: HTTPStatus, message: str) -> None:
            self._send(status, {"error": message})

        def _discard_body(self) -> None:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if 0 <= length <= MAX_DISCARD_BYTES:
                self.rfile.read(length)
            else:
                self.close_connection = True

        # --- logging: never the body, never the query string --------------------------------
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002 (stdlib signature)
            return

        def log_request(self, code: Any = "-", size: Any = "-") -> None:
            path = self.path.split("?", 1)[0]
            stream.write(f"{self.command} {path} {int(code) if str(code).isdigit() else code}\n")

        # --- routes ----------------------------------------------------------------------
        def do_GET(self) -> None:  # noqa: N802 (stdlib naming)
            self._discard_body()
            path = self.path.split("?", 1)[0]
            if path == HEALTH_PATH:
                self._send(HTTPStatus.OK, {"status": "ok", "corpus_version": assistant.corpus.version,
                                           "generator": assistant.generator.name})
            elif path == API_PATH:
                self._error(HTTPStatus.METHOD_NOT_ALLOWED, "Usa POST con un cuerpo JSON {\"question\": \"...\"}.")
            else:
                self._error(HTTPStatus.NOT_FOUND, "Ruta no encontrada.")

        def do_POST(self) -> None:  # noqa: N802
            if self.path.split("?", 1)[0] != API_PATH:
                self._discard_body()
                self._error(HTTPStatus.NOT_FOUND, "Ruta no encontrada.")
                return
            content_type = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
            if content_type != "application/json":
                self._discard_body()
                self._error(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "El cuerpo debe ser JSON (Content-Type: application/json).")
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if length < 0 or length > MAX_BODY_BYTES:
                self._discard_body()
                self._error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, f"El cuerpo no puede superar {MAX_BODY_BYTES} bytes.")
                return
            try:
                data = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                question = data["question"]
                if not isinstance(question, str):
                    raise TypeError
            except (ValueError, KeyError, TypeError, UnicodeDecodeError):
                self._error(HTTPStatus.BAD_REQUEST, "Envía un JSON con el campo de texto \"question\".")
                return
            try:
                reply = assistant.ask(question)
            except AssistantError as exc:
                self._error(HTTPStatus.BAD_REQUEST, str(exc))
                return
            except Exception:  # provider unavailable or failing: do not leak details
                self._error(HTTPStatus.SERVICE_UNAVAILABLE, "El servicio documental no está disponible en este momento.")
                return
            self._send(HTTPStatus.OK, public_reply(reply))

        def do_PUT(self) -> None:  # noqa: N802
            self._discard_body()
            self._error(HTTPStatus.METHOD_NOT_ALLOWED, "Método no permitido.")

        do_DELETE = do_PATCH = do_PUT

    return AssistantHandler


def make_server(assistant: Assistant, host: str = "127.0.0.1", port: int = 8787, log_stream=None) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer((host, port), make_handler(assistant, log_stream))
    server.daemon_threads = True
    return server
