"""Language model generators for the documentary assistant (task 5.1 of ``add-policy-assistant``).

All providers share the same contract so they can be compared fairly:

- the model only receives the question and the sentences of the policy
  sections retrieved as evidence, each numbered ``[S1]``, ``[S2]``...;
- it returns a structured JSON choosing the supporting sentences by number,
  a short answer, and whether it abstains;
- the literal quotes are taken from the corpus by number, and the assistant
  verifies them exactly as it does for the extractive baseline.

Choosing sentences by number instead of copying them keeps quotes literal even
with small local models, which tend to paraphrase long quotes.

Providers also offer ``complete_json(system, user, schema, name)``: any structured
task (for example the grounded hypotheses of ``cci.grounding``) reuses the same
adapters and gets back a ``Completion`` with the text, latency and token usage.

Providers:

- ``OllamaGenerator`` (this module): local model, nothing leaves the computer.
  ``CCI_OLLAMA_URL`` (default http://127.0.0.1:11434), ``CCI_OLLAMA_MODEL``
  (default qwen2.5:7b-instruct, chosen in December 2026 for a 16 GB laptop
  without a dedicated GPU; see ``docs/assistant/ollama-modelo-local.md``),
  ``CCI_OLLAMA_TIMEOUT`` (seconds, default 600: CPU inference is slow) and
  ``CCI_OLLAMA_NUM_CTX`` (context window, default 8192).
- ``ClaudeGenerator`` (``cci.llm_claude``): Anthropic API, ``ANTHROPIC_API_KEY``.
- ``OpenAIGenerator`` (``cci.llm_openai``): OpenAI API, ``OPENAI_API_KEY`` and
  ``CCI_OPENAI_MODEL``.
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Callable, Sequence

from cci.assistant import Draft, Section, sentences

SEED = 7

# Shared structured output. Field order matters for small models: evidence first,
# then the answer, then the decision to abstain. Every field is required and no
# extra fields are allowed, as strict structured outputs require.
RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "evidence": {"type": "array", "items": {"type": "string"}},
        "answer": {"type": "string"},
        "abstain": {"type": "boolean"},
        "reason": {"type": "string"},
    },
    "required": ["evidence", "answer", "abstain", "reason"],
    "additionalProperties": False,
}

SYSTEM_PROMPT = """Eres el asistente documental de una organización ficticia. Respondes en español,
solo con la información de las frases de políticas que se te proporcionan. Cada frase tiene un
número entre corchetes, por ejemplo [S3].

Sigue este orden:
1. "evidence": lista los números de las frases que responden a la pregunta, por ejemplo ["S3"].
   Normalmente basta con una o dos frases.
2. "answer": responde en una o dos frases claras usando solo la información de esas frases.
3. "abstain": false si alguna frase responde a la pregunta. true solo si ninguna frase permite
   responder; en ese caso explica el motivo en "reason", deja "answer" vacío y "evidence" vacía.
   Si no te abstienes, deja "reason" vacío.
No des asesoramiento jurídico, no valores a personas concretas y no gestiones denuncias.

Devuelve solo el JSON pedido."""


class LLMError(RuntimeError):
    """Raised when a model provider is not configured or not reachable."""


# Kept for callers written for the first local adapter.
OllamaError = LLMError


def numbered_sentences(evidence: Sequence[Section]) -> dict[str, tuple[str, str]]:
    """S1, S2... -> (section id, literal sentence), over the retrieved sections in order."""
    numbered: dict[str, tuple[str, str]] = {}
    for section in evidence:
        for sentence in sentences(section.text):
            numbered[f"S{len(numbered) + 1}"] = (section.id, sentence)
    return numbered


def user_message(question: str, evidence: Sequence[Section], numbered: dict[str, tuple[str, str]]) -> str:
    blocks = []
    for section in evidence:
        lines = [f"Sección {section.id} · {section.number} {section.heading}"]
        lines += [f"[{key}] {text}" for key, (section_id, text) in numbered.items() if section_id == section.id]
        blocks.append("\n".join(lines))
    return f"Pregunta: {question}\n\nFrases disponibles:\n\n" + "\n\n".join(blocks)


def parse_selection(content: str, numbered: dict[str, tuple[str, str]]) -> Draft:
    """Turn the model's JSON into a draft whose quotes come from the corpus."""
    try:
        data = json.loads(content)
        abstain = bool(data["abstain"])
        chosen = [str(key).strip().strip("[]") for key in data.get("evidence") or []]
        answer = str(data.get("answer") or "").strip()
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        return Draft(abstain=True, reason="La respuesta del modelo no tiene el formato esperado.")
    if abstain:
        return Draft(abstain=True, reason=str(data.get("reason") or "").strip())
    # Unknown ids become citations to a non-existent section, so verification rejects them.
    # Repeated ids are cited once, in the order the model gave them.
    citations = tuple(numbered.get(key, ("desconocida", key)) for key in dict.fromkeys(chosen))
    return Draft(abstain=False, answer=answer, citations=citations)


@dataclass
class Completion:
    """Text of a structured completion and what it cost, when the provider reports it."""

    text: str
    model: str
    latency_ms: float
    input_tokens: int | None = None
    output_tokens: int | None = None
    refused: bool = False
    extra: dict[str, Any] = field(default_factory=dict)


class SentenceSelectionGenerator:
    """Common flow for every provider; subclasses implement ``complete_json`` and ``check``."""

    name = "llm"
    model = ""

    def complete_json(self, system: str, user: str, schema: dict[str, Any], name: str) -> Completion:  # pragma: no cover
        raise NotImplementedError

    def complete(self, system: str, user: str) -> str:
        return self.complete_json(system, user, RESPONSE_SCHEMA, "evidence_selection").text

    def check(self) -> None:  # pragma: no cover - provider specific
        raise NotImplementedError

    def version_info(self) -> dict[str, Any]:
        return {"generator": self.name, "model": self.model}

    def generate(self, question: str, evidence: Sequence[Section]) -> Draft:
        if not evidence:
            return Draft(abstain=True, reason="Sin evidencia.")
        numbered = numbered_sentences(evidence)
        content = self.complete(SYSTEM_PROMPT, user_message(question, evidence, numbered))
        return parse_selection(content, numbered)


# --- Ollama (local) --------------------------------------------------------------------------

ENV_URL = "CCI_OLLAMA_URL"
ENV_MODEL = "CCI_OLLAMA_MODEL"
DEFAULT_URL = "http://127.0.0.1:11434"
ENV_TIMEOUT = "CCI_OLLAMA_TIMEOUT"
ENV_NUM_CTX = "CCI_OLLAMA_NUM_CTX"
DEFAULT_MODEL = "qwen2.5:7b-instruct"
DEFAULT_TIMEOUT = 600.0
DEFAULT_NUM_CTX = 8192
KEEP_ALIVE = "30m"  # keep the model loaded between calls: loading it on a CPU takes seconds

PostJson = Callable[[str, dict[str, Any] | None, float], dict[str, Any]]


def _request(url: str, payload: dict[str, Any] | None, timeout: float) -> dict[str, Any]:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"},
                                     method="GET" if payload is None else "POST")
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310 (local server)
            return json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
        raise LLMError(
            f"No se puede conectar con Ollama en {url}. Comprueba que Ollama está en marcha "
            f"o ajusta la variable de entorno {ENV_URL}."
        ) from exc


class OllamaGenerator(SentenceSelectionGenerator):
    """Local model served by Ollama, with structured output. Nothing leaves the computer."""

    def __init__(self, model: str | None = None, url: str | None = None, timeout: float | None = None,
                 post: PostJson | None = None, num_ctx: int | None = None) -> None:
        self.model = model or os.environ.get(ENV_MODEL) or DEFAULT_MODEL
        self.url = (url or os.environ.get(ENV_URL) or DEFAULT_URL).rstrip("/")
        self.timeout = timeout or float(os.environ.get(ENV_TIMEOUT) or DEFAULT_TIMEOUT)
        self.num_ctx = num_ctx or int(os.environ.get(ENV_NUM_CTX) or DEFAULT_NUM_CTX)
        self._post = post or _request
        self.name = f"ollama:{self.model}"
        self.digest: str | None = None

    def check(self) -> None:
        tags = self._post(f"{self.url}/api/tags", None, 10.0)
        models = {item.get("name"): item.get("digest") for item in tags.get("models", [])}
        if self.model not in models:
            raise LLMError(
                f"El modelo {self.model!r} no está disponible en Ollama ({', '.join(models) or 'ninguno'}). "
                f"Descárgalo con `ollama pull {self.model}` o ajusta la variable de entorno {ENV_MODEL}."
            )
        self.digest = models[self.model]

    def version_info(self) -> dict[str, Any]:
        return {"generator": self.name, "model": self.model, "model_digest": self.digest,
                "temperature": 0, "seed": SEED, "num_ctx": self.num_ctx}

    def complete_json(self, system: str, user: str, schema: dict[str, Any], name: str) -> Completion:
        payload = {
            "model": self.model,
            "stream": False,
            "format": schema,
            "options": {"temperature": 0, "seed": SEED, "num_ctx": self.num_ctx},
            "keep_alive": KEEP_ALIVE,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        }
        start = time.perf_counter()
        response = self._post(f"{self.url}/api/chat", payload, self.timeout)
        latency = (time.perf_counter() - start) * 1000
        try:
            text = str(response["message"]["content"])
        except (KeyError, TypeError):
            text = ""
        return Completion(text, self.model, latency, response.get("prompt_eval_count"), response.get("eval_count"))
