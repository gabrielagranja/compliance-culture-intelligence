"""Language model generators (Ollama, Claude, GPT) with fake clients: no network, no keys."""

import json
from pathlib import Path
from types import SimpleNamespace

import anthropic
import openai
import pytest

from cci.assistant import Assistant, BM25Retriever, load_corpus
from cci.cli import main
from cci.llm import (
    RESPONSE_SCHEMA,
    LLMError,
    OllamaGenerator,
    numbered_sentences,
    parse_selection,
    user_message,
)
from cci.llm_claude import DEFAULT_MODEL as CLAUDE_DEFAULT
from cci.llm_claude import ClaudeGenerator
from cci.llm_openai import OpenAIGenerator

ROOT = Path(__file__).resolve().parents[1]
QUESTION = "¿Dónde registro un obsequio que me ha dado un proveedor?"
REGISTRY = "Los obsequios recibidos deben anotarse en el registro de regalos en un plazo de cinco días hábiles, indicando quién los ofrece, su valor estimado y el motivo."


@pytest.fixture(scope="module")
def corpus():
    return load_corpus(ROOT / "policies")


@pytest.fixture(scope="module")
def evidence(corpus):
    return [section for section, _ in BM25Retriever(corpus).search(QUESTION, 3)]


def _sentence_id(evidence, text):
    return next(key for key, (_, sentence) in numbered_sentences(evidence).items() if sentence == text)


def _selection(ids, answer="Se anotan en el registro de regalos.", abstain=False, reason=""):
    return json.dumps({"evidence": ids, "answer": answer, "abstain": abstain, "reason": reason})


# --- shared contract ----------------------------------------------------------------------------


def test_sentences_are_numbered_with_their_section(evidence):
    numbered = numbered_sentences(evidence)
    assert list(numbered)[0] == "S1"
    assert numbered[_sentence_id(evidence, REGISTRY)] == ("POL-REGALOS#4", REGISTRY)
    message = user_message(QUESTION, evidence, numbered)
    assert QUESTION in message and "Sección POL-REGALOS#4" in message and "[S1]" in message


def test_schema_is_strict():
    assert RESPONSE_SCHEMA["additionalProperties"] is False
    assert set(RESPONSE_SCHEMA["required"]) == set(RESPONSE_SCHEMA["properties"])


def test_selection_becomes_literal_citations(evidence):
    numbered = numbered_sentences(evidence)
    draft = parse_selection(_selection([_sentence_id(evidence, REGISTRY)]), numbered)
    assert not draft.abstain and draft.citations == (("POL-REGALOS#4", REGISTRY),)


def test_repeated_sentence_ids_are_cited_once(evidence):
    key = _sentence_id(evidence, REGISTRY)
    draft = parse_selection(_selection([key, key, f"[{key}]"]), numbered_sentences(evidence))
    assert draft.citations == (("POL-REGALOS#4", REGISTRY),)


@pytest.mark.parametrize("content", ["no es json", json.dumps({"answer": "x"})])
def test_malformed_model_output_abstains(evidence, content):
    assert parse_selection(content, numbered_sentences(evidence)).abstain


def test_unknown_sentence_id_falls_back_to_the_extractive_answer(corpus):
    generator = _FakeOllama(_selection(["S99"]))
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["status"] == "answered" and reply["mode"] == "extractivo_respaldo"
    assert reply["fallback_reason"] == "citas no verificables" and reply["generator"] == "extractive-v1"


# --- claim verification (add-consultancy-mvp 7.1) -------------------------------------------------


@pytest.mark.parametrize("answer, reason", [
    # A09: a valid quote, but the model's own sentence says something the quote does not.
    ("Compliance responde a cada comunicación del canal en cuanto se recibe.", "no está respaldada"),
    ("Se anotan en el registro de regalos en un plazo de 10 días.", "cifras"),
    ("No se anotan en el registro de regalos.", "niega"),
])
def test_unsupported_claims_fall_back_to_the_extractive_answer(corpus, evidence, answer, reason):
    generator = _FakeOllama(_selection([_sentence_id(evidence, REGISTRY)], answer=answer))
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["status"] == "answered" and reply["mode"] == "extractivo_respaldo"
    assert reply["fallback_reason"] == "afirmaciones no respaldadas"
    assert any(reason in d for d in reply["fallback_details"]) and reply["answer"] != answer
    assert reply["requested_generator"] == "ollama:qwen2.5:3b-instruct"


def test_supported_paraphrase_is_shown_as_generative(corpus, evidence):
    answer = "Los obsequios se anotan en el registro de regalos en un plazo de cinco días hábiles."
    generator = _FakeOllama(_selection([_sentence_id(evidence, REGISTRY)], answer=answer))
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["mode"] == "generativo" and reply["answer"] == answer


def test_unavailable_provider_falls_back_and_says_so(corpus):
    class Down(_FakeOllama):
        def complete_json(self, *args):
            raise LLMError("sin conexión")

    reply = Assistant(corpus, BM25Retriever(corpus), Down("")).ask(QUESTION)
    assert reply["mode"] == "extractivo_respaldo" and "proveedor no disponible" in reply["fallback_reason"]


def test_extractive_baseline_declares_its_mode(corpus):
    assert Assistant.default(ROOT / "policies").ask(QUESTION)["mode"] == "extractivo"


# --- Ollama -----------------------------------------------------------------------------------------


class _FakeOllama(OllamaGenerator):
    def __init__(self, content):
        self.requests = []

        def post(url, payload, timeout):
            self.requests.append((url, payload))
            if url.endswith("/api/tags"):
                return {"models": [{"name": "qwen2.5:3b-instruct", "digest": "abc123"}]}
            return {"message": {"content": content}}

        super().__init__(model="qwen2.5:3b-instruct", url="http://ollama.test", post=post)


def test_ollama_answer_is_verified_end_to_end(corpus, evidence):
    generator = _FakeOllama(_selection([_sentence_id(evidence, REGISTRY)]))
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["status"] == "answered" and reply["generator"] == "ollama:qwen2.5:3b-instruct"
    assert reply["citations"][0]["quote"] == REGISTRY
    url, payload = generator.requests[-1]
    assert url == "http://ollama.test/api/chat"
    assert payload["format"] == RESPONSE_SCHEMA and payload["options"]["temperature"] == 0


def test_ollama_check_names_the_model_variable():
    generator = OllamaGenerator(model="otro:7b", url="http://ollama.test",
                                post=lambda url, payload, timeout: {"models": [{"name": "qwen2.5:3b-instruct"}]})
    with pytest.raises(LLMError, match="CCI_OLLAMA_MODEL"):
        generator.check()


# --- Claude -------------------------------------------------------------------------------------------


class _FakeAnthropic:
    def __init__(self, text, stop_reason="end_turn", retrieve_error=None):
        self.calls = []
        self.models = SimpleNamespace(retrieve=self._retrieve)
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))
        self._text, self._stop, self._error = text, stop_reason, retrieve_error

    def _retrieve(self, model):
        if self._error:
            raise self._error
        return SimpleNamespace(id=model)

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(stop_reason=self._stop, content=[SimpleNamespace(type="text", text=self._text)])


def test_claude_request_uses_structured_output_low_effort_and_fallbacks(corpus, evidence, monkeypatch):
    monkeypatch.delenv("CCI_CLAUDE_MODEL", raising=False)
    client = _FakeAnthropic(_selection([_sentence_id(evidence, REGISTRY)]))
    generator = ClaudeGenerator(client=client)
    generator.check()
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["status"] == "answered" and reply["generator"] == f"claude:{CLAUDE_DEFAULT}"
    request = client.calls[-1]
    assert request["model"] == "claude-opus-5-5"
    assert request["output_config"] == {"effort": "low", "format": {"type": "json_schema", "schema": RESPONSE_SCHEMA}}
    assert request["fallbacks"] == "default" and request["betas"] == ["server-side-fallback-2026-07-01"]
    assert "temperature" not in request


def test_claude_refusal_becomes_an_abstention(corpus):
    generator = ClaudeGenerator(client=_FakeAnthropic("", stop_reason="refusal"))
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["status"] == "abstained"


def test_claude_check_names_the_key_variable():
    generator = ClaudeGenerator(client=_FakeAnthropic("", retrieve_error=anthropic.AnthropicError("no auth")))
    with pytest.raises(LLMError, match="ANTHROPIC_API_KEY"):
        generator.check()


# --- GPT ------------------------------------------------------------------------------------------------


class _FakeOpenAI:
    def __init__(self, text, retrieve_error=None):
        self.calls = []
        self.models = SimpleNamespace(retrieve=self._retrieve)
        self.responses = SimpleNamespace(create=self._create)
        self._text, self._error = text, retrieve_error

    def _retrieve(self, model):
        if self._error:
            raise self._error
        return SimpleNamespace(id=model)

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(output_text=self._text)


def test_openai_request_uses_strict_structured_output(corpus, evidence):
    client = _FakeOpenAI(_selection([_sentence_id(evidence, REGISTRY)]))
    generator = OpenAIGenerator(model="gpt-test", client=client)
    generator.check()
    reply = Assistant(corpus, BM25Retriever(corpus), generator).ask(QUESTION)
    assert reply["status"] == "answered" and reply["generator"] == "openai:gpt-test"
    fmt = client.calls[-1]["text"]["format"]
    assert fmt["type"] == "json_schema" and fmt["strict"] is True and fmt["schema"] == RESPONSE_SCHEMA


def test_openai_requires_a_model(monkeypatch):
    monkeypatch.delenv("CCI_OPENAI_MODEL", raising=False)
    with pytest.raises(LLMError, match="CCI_OPENAI_MODEL"):
        OpenAIGenerator(client=_FakeOpenAI("")).check()


def test_openai_check_names_the_key_variable():
    generator = OpenAIGenerator(model="gpt-test", client=_FakeOpenAI("", retrieve_error=openai.OpenAIError("no key")))
    with pytest.raises(LLMError, match="OPENAI_API_KEY"):
        generator.check()


def test_cli_reports_missing_configuration_without_calling_a_model(monkeypatch, capsys):
    monkeypatch.delenv("CCI_OPENAI_MODEL", raising=False)
    assert main(["ask", "--generator", "openai", QUESTION]) == 1
    assert "CCI_OPENAI_MODEL" in capsys.readouterr().out
