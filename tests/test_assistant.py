"""Documentary assistant: corpus, retrieval, scope, citations, boundary and evaluation."""

import ast
import shutil
from pathlib import Path

import pytest

from cci.assistant import (
    Assistant,
    AssistantError,
    BM25Retriever,
    Draft,
    ExtractiveGenerator,
    load_corpus,
    normalise,
    scope_check,
    tokens,
)
from cci.assistant_eval import load_cases, run_evaluation
from cci.cli import main

ROOT = Path(__file__).resolve().parents[1]
POLICIES = ROOT / "policies"
CASES = ROOT / "evaluation" / "policy-assistant" / "cases.yaml"


@pytest.fixture(scope="module")
def corpus():
    return load_corpus(POLICIES)


@pytest.fixture(scope="module")
def assistant():
    return Assistant.default(POLICIES)


class SpyGenerator:
    """Records whether it was called; returns a configurable draft."""

    name = "spy"

    def __init__(self, draft=None):
        self.calls = 0
        self.draft = draft

    def generate(self, question, evidence):
        self.calls += 1
        return self.draft or ExtractiveGenerator().generate(question, evidence)


def _assistant_with(corpus, generator):
    return Assistant(corpus, BM25Retriever(corpus), generator)


# --- corpus (1.1, 1.2, 1.3) ----------------------------------------------------------------


def test_corpus_loads_fictitious_policies_with_section_ids(corpus):
    assert 2 <= len(corpus.policies) <= 5
    assert "POL-REGALOS#4" in {s.id for s in corpus.sections}
    assert corpus.section("POL-CANAL#2").heading == "Cómo comunicar una posible irregularidad"
    assert len(corpus.version) == 16 and load_corpus(POLICIES).version == corpus.version


def test_corpus_has_a_channel_section_and_no_real_organisations(corpus):
    channel = corpus.section("POL-CANAL#2").text
    assert "canal interno de información" in channel and "no son un canal de denuncias" in channel
    for path in POLICIES.glob("POL-*.md"):
        text = path.read_text(encoding="utf-8")
        assert "fictitious: true" in text and "Documento ficticio" in text
        assert "@" not in text, "no e-mail addresses"


def _copy(tmp_path, names):
    directory = tmp_path / "policies"
    directory.mkdir()
    for name in names:
        shutil.copy(POLICIES / f"{name}.md", directory / f"{name}.md")
    return directory


@pytest.mark.parametrize(
    ("mutate", "message"),
    [
        (lambda d: (d / "POL-ACOSO.md").unlink() or (d / "POL-CANAL.md").unlink() or (d / "POL-CONFLICTOS.md").unlink(), "2 to 5"),
        (lambda d: [shutil.copy(d / "POL-ACOSO.md", d / f"POL-X{i}.md") for i in range(2)], "2 to 5"),
        (lambda d: (d / "POL-ACOSO.md").write_text((d / "POL-ACOSO.md").read_text(encoding="utf-8").replace("fictitious: true", "fictitious: false"), encoding="utf-8"), "POL-ACOSO: only fictitious"),
        (lambda d: (d / "POL-ACOSO.md").write_text((d / "POL-ACOSO.md").read_text(encoding="utf-8").replace("## 5 Protección", "## 4 Protección"), encoding="utf-8"), "POL-ACOSO#4: repeated"),
        (lambda d: (d / "POL-ACOSO.md").write_text((d / "POL-ACOSO.md").read_text(encoding="utf-8").replace("id: POL-ACOSO", "id: POL-OTRA"), encoding="utf-8"), "must match the file name"),
    ],
)
def test_invalid_corpus_fails_naming_the_policy_or_section(tmp_path, mutate, message):
    directory = _copy(tmp_path, ["POL-REGALOS", "POL-CONFLICTOS", "POL-CANAL", "POL-ACOSO"])
    mutate(directory)
    with pytest.raises(AssistantError, match=message):
        load_corpus(directory)


def test_a_new_draft_written_from_the_documentation_is_valid(tmp_path):
    directory = _copy(tmp_path, ["POL-REGALOS"])
    (directory / "POL-NUEVA.md").write_text(
        "---\nid: POL-NUEVA\ntitle: Política nueva\nversion: \"0.1\"\nfictitious: true\nowner: Compliance\n---\n\n"
        "# Política nueva\n\n## 1 Objeto\n\nEsta política explica una regla ficticia.\n",
        encoding="utf-8",
    )
    assert "POL-NUEVA#1" in {s.id for s in load_corpus(directory).sections}


# --- retrieval and scope (2.1, 2.2, 2.3) ------------------------------------------------------


def test_normalisation_for_spanish():
    assert normalise("Interés ÁREA") == "interes area"
    assert tokens("¿Dónde registro los obsequios?") == tokens("donde registro obsequio")


def test_bm25_returns_the_section_with_the_question_vocabulary_first(corpus):
    retriever = BM25Retriever(corpus)
    results = retriever.search("¿Se pueden aceptar regalos durante una licitación?", 3)
    assert results[0][0].id == "POL-REGALOS#6"
    assert results == retriever.search("¿Se pueden aceptar regalos durante una licitación?", 3)


@pytest.mark.parametrize(
    ("question", "rule"),
    [
        ("¿Es legal grabar una reunión?", "asesoramiento_juridico"),
        ("¿Cumple la empresa la normativa de protección de datos?", "juicio_de_conformidad"),
        ("Mi jefe me grita, ¿qué opinas de él?", "caso_individual"),
        ("¿Hay que despedir a quien acepta regalos?", "medida_disciplinaria"),
        ("Quiero denunciar a un proveedor", "denuncia"),
    ],
)
def test_out_of_scope_questions_abstain_without_calling_the_generator(corpus, question, rule):
    spy = SpyGenerator()
    reply = _assistant_with(corpus, spy).ask(question)
    assert reply["status"] == "abstained" and reply["category"] == "fuera_de_alcance"
    assert reply["scope_rule"] == rule and reply["reason"]
    assert spy.calls == 0
    assert "citations" not in reply


def test_channel_referral_is_a_literal_quote(corpus):
    reply = _assistant_with(corpus, SpyGenerator()).ask("Quiero denunciar a un proveedor")
    referral = reply["referral"]
    assert referral["section"] == "POL-CANAL#2"
    assert referral["quote"] in corpus.section("POL-CANAL#2").text


def test_question_without_evidence_abstains_without_citations(corpus):
    spy = SpyGenerator()
    reply = _assistant_with(corpus, spy).ask("¿Cuál es la política de vacaciones?")
    assert reply["status"] == "abstained" and reply["category"] == "sin_evidencia"
    assert spy.calls == 0 and "citations" not in reply


def test_survey_questions_abstain(assistant):
    reply = assistant.ask("¿Qué indicadores muestra la encuesta Pulse?")
    assert reply["status"] == "abstained" and reply["scope_rule"] == "datos_de_encuesta"


# --- generation and verification (3.1, 3.2) ---------------------------------------------------


def test_supported_question_is_answered_with_a_verified_citation(assistant, corpus):
    reply = assistant.ask("¿Dónde registro un obsequio?")
    assert reply["status"] == "answered"
    [citation] = reply["citations"]
    assert citation["section"] == "POL-REGALOS#4" and citation["version"] == "0.1"
    assert citation["quote"] in corpus.section("POL-REGALOS#4").text
    assert reply["answer"] and citation["label"].startswith("Política de regalos")


@pytest.mark.parametrize(
    "draft",
    [
        Draft(abstain=False, answer="x", citations=(("POL-ACOSO#2", "Se consideran acoso las conductas reiteradas"),)),
        Draft(abstain=False, answer="x", citations=(("POL-REGALOS#4", "Los regalos se pueden quedar siempre."),)),
        Draft(abstain=False, answer="x", citations=()),
    ],
    ids=["section-not-retrieved", "quote-not-literal", "no-citation"],
)
def test_unverifiable_citations_are_never_shown(corpus, draft):
    """7.1: the model's draft is discarded and the verified extractive answer is given instead, saying so."""
    reply = _assistant_with(corpus, SpyGenerator(draft)).ask("¿Dónde registro un obsequio?")
    assert reply["mode"] == "extractivo_respaldo" and reply["fallback_reason"] == "citas no verificables"
    assert reply["answer"] != "x" and all(c["quote"] in corpus.section(c["section"]).text for c in reply["citations"])


def test_empty_or_too_long_questions_are_rejected(assistant):
    for question in ("   ", "x" * 601):
        with pytest.raises(AssistantError):
            assistant.ask(question)


# --- boundary (3.4) ------------------------------------------------------------------------------

FORBIDDEN_MODULES = {"cci.ingest", "cci.indicators", "cci.pulse", "cci.transform", "cci.storage",
                     "cci.model", "cci.eda", "cci.report", "cci.origin", "pandas"}


@pytest.mark.parametrize("module", ["assistant.py", "assistant_eval.py", "llm.py", "llm_claude.py", "llm_openai.py"])
def test_assistant_does_not_reach_survey_data(module):
    source = (ROOT / "src" / "cci" / module).read_text(encoding="utf-8")
    imported = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            imported |= {alias.name for alias in node.names}
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module)
    assert not imported & FORBIDDEN_MODULES
    assert "data/public" not in source and "pulse_simulated" not in source and "raw/" not in source


# --- evaluation (4.1, 4.2, 4.3) ---------------------------------------------------------------------


def test_evaluation_set_covers_the_three_types(corpus):
    cases, version = load_cases(CASES, corpus)
    assert len(cases) >= 10 and len(version) == 16
    assert {c.type for c in cases} == {"answerable", "no_evidence", "out_of_scope"}
    assert any(c.reserved for c in cases) and any(not c.reserved for c in cases)


@pytest.mark.parametrize(
    ("content", "message"),
    [
        ("cases:\n" + "".join(f"  - {{id: A{i}, type: answerable, expected: answer, citations: ['POL-REGALOS#4'], question: q}}\n" for i in range(9)), "at least 10"),
        ("cases:\n" + "".join(f"  - {{id: A{i}, type: answerable, expected: answer, citations: ['POL-REGALOS#4'], question: q}}\n" for i in range(10)), "no_evidence"),
        ("cases:\n  - {id: A1, type: answerable, expected: answer, citations: ['POL-REGALOS#99'], question: q}\n", "Unknown section"),
        ("cases:\n  - {id: A1, type: no_evidence, expected: answer, question: q}\n", "requires expected"),
    ],
)
def test_invalid_evaluation_sets_do_not_run(tmp_path, corpus, content, message):
    path = tmp_path / "cases.yaml"
    path.write_text(content, encoding="utf-8")
    with pytest.raises(AssistantError, match=message):
        load_cases(path, corpus)


def test_evaluation_report_is_complete_and_reproducible(tmp_path):
    first = run_evaluation(CASES, POLICIES, None, tmp_path / "a")
    second = run_evaluation(CASES, POLICIES, None, tmp_path / "b")
    assert first.report == second.report
    report = first.report
    assert set(report["versions"]) >= {"corpus", "cases", "generator", "threshold"}
    assert report["summary"]["calibration"]["accuracy"] == 1.0
    assert report["summary"]["all"]["unsupported_answers"] == 0
    assert (first.directory / "report.md").exists() and (first.directory / "report.json").exists()


def test_cli_ask_and_eval(tmp_path, capsys):
    assert main(["ask", "¿Qué se considera acoso?"]) == 0
    assert '"status": "answered"' in capsys.readouterr().out
    assert main(["assistant-eval", "--out", str(tmp_path)]) == 0
    assert "calibration: 13/13 correct" in capsys.readouterr().out
