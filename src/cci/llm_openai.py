"""GPT (OpenAI API) generator for the documentary assistant.

Uses the official ``openai`` SDK (Responses API) with strict structured outputs,
following the shared sentence-selection contract of ``cci.llm``. Only the
question and the retrieved fictitious policy sentences are sent.

Configuration (environment variables; never stored in the repository):

    OPENAI_API_KEY    API key
    CCI_OPENAI_MODEL  model id to use (required: choose a current GPT model)
"""

from __future__ import annotations

import os
import time
from typing import Any

import openai

from cci.llm import Completion, LLMError, SentenceSelectionGenerator

ENV_MODEL = "CCI_OPENAI_MODEL"


class OpenAIGenerator(SentenceSelectionGenerator):
    def __init__(self, model: str | None = None, client: Any = None) -> None:
        self.model = model or os.environ.get(ENV_MODEL) or ""
        self.name = f"openai:{self.model or 'sin-modelo'}"
        self._client = client

    @property
    def client(self) -> Any:
        if self._client is None:
            self._client = openai.OpenAI()
        return self._client

    def check(self) -> None:
        """Fail early, naming the variable to set, when the model or the key is missing."""
        if not self.model:
            raise LLMError(f"Indica el modelo de OpenAI con --model o con la variable de entorno {ENV_MODEL}.")
        try:
            self.client.models.retrieve(self.model)  # no tokens billed
        except openai.NotFoundError as exc:
            raise LLMError(f"El modelo {self.model!r} no existe; revisa {ENV_MODEL}.") from exc
        except openai.APIConnectionError as exc:
            raise LLMError("No se puede conectar con la API de OpenAI.") from exc
        except (openai.AuthenticationError, openai.OpenAIError) as exc:
            raise LLMError("No hay credenciales válidas de OpenAI. Define la variable de entorno OPENAI_API_KEY.") from exc

    def complete_json(self, system: str, user: str, schema: dict[str, Any], name: str) -> Completion:
        start = time.perf_counter()
        try:
            response = self.client.responses.create(
                model=self.model,
                instructions=system,
                input=user,
                text={"format": {"type": "json_schema", "name": name, "schema": schema, "strict": True}},
            )
        except openai.AuthenticationError as exc:
            raise LLMError("La clave de OpenAI no es válida (OPENAI_API_KEY).") from exc
        except openai.NotFoundError as exc:
            raise LLMError(f"El modelo {self.model!r} no existe; revisa {ENV_MODEL}.") from exc
        except openai.APIConnectionError as exc:
            raise LLMError("No se puede conectar con la API de OpenAI.") from exc
        usage = getattr(response, "usage", None)
        return Completion(response.output_text or "", getattr(response, "model", None) or self.model,
                          (time.perf_counter() - start) * 1000,
                          getattr(usage, "input_tokens", None), getattr(usage, "output_tokens", None))
