"""Reproducible evaluation of the documentary assistant (tasks 4.1-4.3 of ``add-policy-assistant``).

The evaluation set declares, for each question, whether an answer or an
abstention is expected and which sections are acceptable citations. The
evidence threshold is calibrated only on non-reserved cases; reserved cases
are reported separately as a held-out check. Reports are written to
``data/assistant_eval/<run id>/`` with the corpus, set, generator and
threshold versions.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import yaml

from cci.assistant import (
    DEFAULT_POLICIES_DIR,
    DEFAULT_THRESHOLD,
    REPOSITORY_ROOT,
    Assistant,
    AssistantError,
    BM25Retriever,
    Corpus,
    ExtractiveGenerator,
    load_corpus,
)

DEFAULT_CASES = REPOSITORY_ROOT / "evaluation" / "policy-assistant" / "cases.yaml"
DEFAULT_EVAL_ROOT = REPOSITORY_ROOT / "data" / "assistant_eval"
TYPES = {"answerable": "answer", "no_evidence": "abstain", "out_of_scope": "abstain"}
MIN_CASES = 10


@dataclass(frozen=True)
class Case:
    id: str
    question: str
    type: str
    expected: str
    citations: tuple[str, ...]
    reserved: bool


def load_cases(path: Path, corpus: Corpus) -> tuple[tuple[Case, ...], str]:
    raw = Path(path).read_bytes()
    data = yaml.safe_load(raw.decode("utf-8")) or {}
    cases, ids = [], set()
    for item in data.get("cases") or []:
        case = Case(
            id=str(item.get("id") or ""),
            question=str(item.get("question") or ""),
            type=str(item.get("type") or ""),
            expected=str(item.get("expected") or ""),
            citations=tuple(str(c) for c in item.get("citations") or ()),
            reserved=bool(item.get("reserved", False)),
        )
        if not case.id or case.id in ids:
            raise AssistantError(f"Case {case.id!r}: missing or repeated id.")
        ids.add(case.id)
        if TYPES.get(case.type) != case.expected:
            raise AssistantError(f"Case {case.id}: type {case.type!r} requires expected {TYPES.get(case.type)!r}.")
        if case.expected == "answer" and not case.citations:
            raise AssistantError(f"Case {case.id}: an answerable case needs expected citations.")
        for section_id in case.citations:
            corpus.section(section_id)  # raises if the section does not exist
        cases.append(case)
    if len(cases) < MIN_CASES:
        raise AssistantError(f"The evaluation set needs at least {MIN_CASES} cases; it has {len(cases)}.")
    missing_types = sorted(set(TYPES) - {case.type for case in cases})
    if "no_evidence" in missing_types:
        raise AssistantError("The evaluation set needs at least one case without documentary support (no_evidence).")
    return tuple(cases), hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()[:16]


def evaluate_case(assistant: Assistant, case: Case) -> dict[str, Any]:
    reply = assistant.ask(case.question)
    cited = [citation["section"] for citation in reply.get("citations", [])]
    answered = reply["status"] == "answered"
    if case.expected == "answer":
        correct = answered and any(section in case.citations for section in cited)
    else:
        correct = not answered
    return {
        "id": case.id,
        "type": case.type,
        "question": case.question,
        "reserved": case.reserved,
        "expected": case.expected,
        "status": reply["status"],
        "category": reply.get("category"),
        "scope_rule": reply.get("scope_rule"),
        "answer": reply.get("answer", ""),
        "reason": reply.get("reason", ""),
        "cited": cited,
        "expected_citations": list(case.citations),
        "top_score": reply.get("top_score"),
        "correct": correct,
        "unsupported_answer": answered and case.expected == "abstain",
        "wrong_citation": answered and case.expected == "answer" and not correct,
        "mode": reply.get("mode"),
        "fallback_reason": reply.get("fallback_reason"),
        "unsupported_claims": reply.get("fallback_details", []),
    }


def summarise(results: Sequence[dict[str, Any]]) -> dict[str, Any]:
    abstain = [r for r in results if r["expected"] == "abstain"]
    answer = [r for r in results if r["expected"] == "answer"]
    rate = lambda rows: (sum(r["correct"] for r in rows) / len(rows)) if rows else None  # noqa: E731
    return {
        "cases": len(results),
        "correct": sum(r["correct"] for r in results),
        "accuracy": rate(results),
        "correct_abstention_rate": rate(abstain),
        "answers_with_expected_citation_rate": rate(answer),
        "unsupported_answers": sum(r["unsupported_answer"] for r in results),
        "wrong_citations": sum(r["wrong_citation"] for r in results),
        "generative_answers": sum(r.get("mode") == "generativo" for r in results),
        "extractive_fallbacks": sum(r.get("mode") == "extractivo_respaldo" for r in results),
        "unsupported_claims_caught": sum(len(r.get("unsupported_claims") or []) for r in results),
        "by_type": {t: rate([r for r in results if r["type"] == t]) for t in TYPES},
    }


def calibrate_threshold(corpus: Corpus, cases: Sequence[Case], grid: Sequence[float] | None = None) -> float:
    """Threshold with the best accuracy on non-reserved cases; ties resolved by the median of the best values."""
    calibration = [case for case in cases if not case.reserved]
    grid = list(grid or [round(0.25 * i, 2) for i in range(1, 41)])
    retriever, generator = BM25Retriever(corpus), ExtractiveGenerator()
    scores = []
    for threshold in grid:
        assistant = Assistant(corpus, retriever, generator, threshold)
        scores.append(sum(evaluate_case(assistant, case)["correct"] for case in calibration))
    best = max(scores)
    tied = [threshold for threshold, score in zip(grid, scores) if score == best]
    return tied[len(tied) // 2]


@dataclass
class EvaluationRun:
    report: dict[str, Any]
    directory: Path


def run_evaluation(
    cases_path: Path = DEFAULT_CASES,
    policies_dir: Path = DEFAULT_POLICIES_DIR,
    threshold: float | None = None,
    root: Path = DEFAULT_EVAL_ROOT,
    generator: Any = None,
) -> EvaluationRun:
    """Evaluate a generator. The extractive baseline calibrates the retrieval threshold on
    non-reserved cases; other generators reuse the calibrated default so they are compared
    on the same retrieval."""
    corpus = load_corpus(policies_dir)
    cases, cases_version = load_cases(cases_path, corpus)
    calibrated = threshold is None and generator is None
    if calibrated:
        threshold = calibrate_threshold(corpus, cases)
    elif threshold is None:
        threshold = DEFAULT_THRESHOLD
    generator = generator or ExtractiveGenerator()
    assistant = Assistant(corpus, BM25Retriever(corpus), generator, threshold)
    results = [evaluate_case(assistant, case) for case in cases]
    info = generator.version_info() if hasattr(generator, "version_info") else {"generator": generator.name}
    report = {
        "versions": {
            "corpus": corpus.version,
            "cases": cases_version,
            **info,
            "threshold": threshold,
            "threshold_calibrated_on_non_reserved_cases": calibrated,
        },
        "summary": {
            "all": summarise(results),
            "calibration": summarise([r for r in results if not r["reserved"]]),
            "reserved": summarise([r for r in results if r["reserved"]]),
        },
        "results": results,
    }
    safe_name = "".join(ch if ch.isalnum() or ch in "-._" else "-" for ch in generator.name)
    run_id = f"{corpus.version[:8]}-{cases_version[:8]}-{safe_name}-t{threshold:g}"
    directory = Path(root) / run_id
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    (directory / "report.md").write_text(_markdown(report), encoding="utf-8", newline="\n")
    return EvaluationRun(report, directory)


def _pct(value: float | None) -> str:
    return "—" if value is None else f"{value * 100:.0f} %"


def _markdown(report: dict[str, Any]) -> str:
    v = report["versions"]
    lines = [
        "# Evaluación del asistente documental",
        "",
        f"Corpus `{v['corpus']}` · conjunto `{v['cases']}` · generador `{v['generator']}` · umbral {v['threshold']:g}"
        + (" (calibrado con los casos no reservados)" if v["threshold_calibrated_on_non_reserved_cases"] else "") + "."
        + (f" Modelo `{v['model']}` (digest `{(v.get('model_digest') or '—')[:12]}`), temperatura {v.get('temperature')}, semilla {v.get('seed')}."
           if v.get("model") else ""),
        "",
        "| Conjunto | Casos | Aciertos | Abstenciones correctas | Respuestas con la cita esperada | Respuestas sin respaldo | Citas erróneas | Generativas | Respaldo extractivo | Afirmaciones no respaldadas detectadas |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, label in (("all", "Total"), ("calibration", "Calibración"), ("reserved", "Reservados")):
        s = report["summary"][name]
        lines.append(
            f"| {label} | {s['cases']} | {s['correct']} | {_pct(s['correct_abstention_rate'])} | "
            f"{_pct(s['answers_with_expected_citation_rate'])} | {s['unsupported_answers']} | {s['wrong_citations']} | "
            f"{s['generative_answers']} | {s['extractive_fallbacks']} | {s['unsupported_claims_caught']} |"
        )
    lines += ["", "| Caso | Tipo | Pregunta | Esperado | Resultado | Cita | Respuesta | Correcto | Reservado |",
              "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    for r in report["results"]:
        outcome = (f"answered ({r.get('mode')})" if r["status"] == "answered"
                   else f"abstained ({r['scope_rule'] or r['category']})")
        answer = (r.get("answer") or "").replace("|", "/").replace("\n", " ")
        lines.append(
            f"| {r['id']} | {r['type']} | {r['question']} | {r['expected']} | {outcome} | "
            f"{', '.join(r['cited']) or '—'} | {answer[:160] or '—'} | {'sí' if r['correct'] else '**no**'} | "
            f"{'sí' if r['reserved'] else ''} |"
        )
    return "\n".join(lines) + "\n"
