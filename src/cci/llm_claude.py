"""Claude (Anthropic API) generator for the documentary assistant.

Uses the official ``anthropic`` SDK with structured outputs (JSON schema), so
the reply always follows the shared sentence-selection contract of
``cci.llm``. Only the question and the retrieved fictitious policy sentences
are sent.

Configuration (environment variables; never stored in the repository):

    ANTHROPIC_API_KEY   API key (or an ``ant auth login`` profile)
    CCI_CLAUDE_MODEL    model, default claude-opus-5-5

The task (choose supporting sentences and write one or two sentences) is
simple, so effort is ``low``. If the model declines the request for safety
reasons, the API's server-side fallback re-runs it on a fallback model; a
final refusal becomes an abstention.
"""

from __future__ import annotations

import os
import time
from typing import Any

import anthropic

from cci.llm import LLMError, SentenceSelectionGenerator, Completion

ENV_MODEL = "CCI_CLAUDE_MODEL"
DEFAULT_MODEL = "claude-opus-5-5"
EFFORT = "low"
REFUSAL_JSON = '{"evidence": [], "answer": "", "abstain": true, "reason": "El modelo rechazó la petición."}'


class ClaudeGenerator(SentenceSelectionGenerator):
    def __init__(self, model: str | None = None, client: Any = None) -> None:
        self.model = model or os.environ.get(ENV_MODEL) or DEFAULT_MODEL
        self.name = f"claude:{self.model}"
        self._client = client

    @property
    def client(self) -> Any:
        if self._client is None:
            self._client = anthropic.Anthropic()
        return self._client

    def check(self) -> None:
        """Fail early, naming the variable to set, when credentials or the model are missing.

        The client resolves credentials lazily, so this asks the Models API (no tokens billed).
        """
        try:
            self.client.models.retrieve(self.model)
        except anthropic.NotFoundError as exc:
            raise LLMError(f"El modelo {self.model!r} no existe; revisa {ENV_MODEL}.") from exc
        except anthropic.APIConnectionError as exc:
            raise LLMError("No se puede conectar con la API de Anthropic.") from exc
        except (anthropic.AuthenticationError, anthropic.PermissionDeniedError, anthropic.AnthropicError, TypeError) as exc:
            raise LLMError(
                "No hay credenciales válidas de Anthropic. Define la variable de entorno ANTHROPIC_API_KEY "
                "(o inicia sesión con `ant auth login`)."
            ) from exc

    def version_info(self) -> dict[str, Any]:
        return {"generator": self.name, "model": self.model, "effort": EFFORT,
                "fallbacks": "default (server-side, on refusal)"}

    def complete_json(self, system: str, user: str, schema: dict[str, Any], name: str) -> Completion:
        start = time.perf_counter()
        try:
            response = self.client.beta.messages.create(
                model=self.model,
                max_tokens=16000,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                system=system,
                messages=[{"role": "user", "content": user}],
                output_config={
                    "effort": EFFORT,
                    "format": {"type": "json_schema", "schema": schema},
                },
            )
        except anthropic.AuthenticationError as exc:
            raise LLMError("La clave de Anthropic no es válida (ANTHROPIC_API_KEY).") from exc
        except anthropic.NotFoundError as exc:
            raise LLMError(f"El modelo {self.model!r} no existe; revisa {ENV_MODEL}.") from exc
        except anthropic.APIConnectionError as exc:
            raise LLMError("No se puede conectar con la API de Anthropic.") from exc
        latency = (time.perf_counter() - start) * 1000
        usage = getattr(response, "usage", None)
        served_by = getattr(response, "model", None) or self.model
        tokens = {"input_tokens": getattr(usage, "input_tokens", None), "output_tokens": getattr(usage, "output_tokens", None)}
        if response.stop_reason == "refusal":
            return Completion(REFUSAL_JSON if name == "evidence_selection" else "", served_by, latency, refused=True, **tokens)
        text = next((block.text for block in response.content if block.type == "text"), "")
        return Completion(text, served_by, latency, **tokens)
