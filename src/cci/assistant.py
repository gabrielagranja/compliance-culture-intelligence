"""Documentary assistant over sample policies (OpenSpec change ``add-policy-assistant``).

Flow for each question: scope control -> retrieval (BM25 over policy sections)
-> evidence threshold -> generation -> citation verification -> claim
verification. Every answer cites the policy, version and section, with a
literal quote that is checked against the section text; otherwise the
assistant abstains.

Claim verification (``add-consultancy-mvp`` task 7.1): a literal quote does not
guarantee that the model's own wording says what the quote says (case A09). So
every sentence of a generated answer must be covered by the quotes it cites:
most of its content words, every number and any negation. When the provider
fails, the quotes cannot be verified or a claim is not covered, the extractive
baseline answers instead over the same evidence and the reply says so
(``mode``: ``generativo``, ``extractivo`` or ``extractivo_respaldo``).

The output follows the frontend contract (``frontend/react/src/documental.ts``):
``{"status": "answered", "answer", "citations": [{"section", "quote", ...}]}`` or
``{"status": "abstained", "reason", ...}``.

This module only reads the policy corpus: it never touches survey microdata,
indicators or Pulse records (checked by a boundary test).
"""

from __future__ import annotations

import hashlib
import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol, Sequence

import yaml

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_POLICIES_DIR = REPOSITORY_ROOT / "policies"
# Calibrated with `cci assistant-eval` on the non-reserved cases of
# evaluation/policy-assistant/cases.yaml (corpus 7bdc3c52, set 75fb70d8): 13/13.
DEFAULT_THRESHOLD = 3.75
MAX_QUESTION_LENGTH = 600  # same limit as the frontend form (frontend/react/src/Assistant.tsx)
MIN_POLICIES, MAX_POLICIES = 2, 5


class AssistantError(ValueError):
    """Raised when the corpus or a question is not valid."""


# --- corpus ---------------------------------------------------------------------------------


@dataclass(frozen=True)
class Section:
    policy_id: str
    policy_title: str
    version: str
    number: str
    heading: str
    text: str

    @property
    def id(self) -> str:
        return f"{self.policy_id}#{self.number}"

    @property
    def label(self) -> str:
        return f"{self.policy_title} (v{self.version}) · {self.number} {self.heading}"


@dataclass(frozen=True)
class Corpus:
    sections: tuple[Section, ...]
    policies: tuple[str, ...]
    version: str

    def section(self, section_id: str) -> Section:
        for section in self.sections:
            if section.id == section_id:
                return section
        raise AssistantError(f"Unknown section {section_id!r}.")


_FRONT_MATTER = re.compile(r"\A---\n(.*?)\n---\n", re.S)
_SECTION = re.compile(r"^## (\d+(?:\.\d+)*) (.+)$", re.M)


def _parse_policy(path: Path) -> list[Section]:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    match = _FRONT_MATTER.match(text)
    if not match:
        raise AssistantError(f"{path.name}: missing metadata block between '---' lines.")
    meta = yaml.safe_load(match.group(1)) or {}
    policy_id = str(meta.get("id") or "")
    if policy_id != path.stem:
        raise AssistantError(f"{path.name}: id {policy_id!r} must match the file name.")
    if meta.get("fictitious") is not True:
        raise AssistantError(f"{policy_id}: only fictitious policies are allowed (fictitious: true).")
    for key in ("title", "version"):
        if not str(meta.get(key) or "").strip():
            raise AssistantError(f"{policy_id}: missing '{key}'.")
    body = text[match.end():]
    headings = list(_SECTION.finditer(body))
    if not headings:
        raise AssistantError(f"{policy_id}: no numbered sections ('## 1 Title').")
    sections, seen = [], set()
    for index, heading in enumerate(headings):
        number = heading.group(1)
        if number in seen:
            raise AssistantError(f"{policy_id}#{number}: repeated section number.")
        seen.add(number)
        end = headings[index + 1].start() if index + 1 < len(headings) else len(body)
        content = " ".join(body[heading.end():end].split())
        if not content:
            raise AssistantError(f"{policy_id}#{number}: empty section.")
        sections.append(Section(policy_id, str(meta["title"]), str(meta["version"]), number, heading.group(2).strip(), content))
    return sections


def load_corpus(directory: Path = DEFAULT_POLICIES_DIR) -> Corpus:
    files = sorted(Path(directory).glob("POL-*.md"))
    if not MIN_POLICIES <= len(files) <= MAX_POLICIES:
        raise AssistantError(f"The corpus needs {MIN_POLICIES} to {MAX_POLICIES} policies; found {len(files)}.")
    sections = [section for path in files for section in _parse_policy(path)]
    digest = hashlib.sha256()
    for path in files:
        digest.update(path.name.encode("utf-8"))
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
    return Corpus(tuple(sections), tuple(p.stem for p in files), digest.hexdigest()[:16])


# --- text normalisation and retrieval ---------------------------------------------------------

STOPWORDS = frozenset(
    """a al algo algun alguna algunas alguno algunos ante antes como con contra cual cuales cuando de del
    desde donde dos el ella ellas ellos en entre era es esa esas ese eso esos esta estas este esto estos
    fue ha hay la las le les lo los mas me mi mis mucho muy no nos o os otra otro para pero poco por
    porque puede pueden que quien se sea segun ser si sin sobre son su sus tambien te tiene tu tus un
    una uno unos y ya yo debo debe deben hacer hago tengo tienen cosa cosas caso""".split()
)


def normalise(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.lower())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def tokens(text: str) -> list[str]:
    """Lower case, no accents, no stopwords, light stemming by truncation to six characters."""
    words = re.findall(r"[a-z0-9]+", normalise(text))
    return [word[:6] for word in words if word not in STOPWORDS and len(word) > 1]


class Retriever(Protocol):
    def search(self, question: str, k: int) -> list[tuple[Section, float]]: ...


class BM25Retriever:
    """Okapi BM25 over policy sections (heading and text)."""

    def __init__(self, corpus: Corpus, k1: float = 1.5, b: float = 0.75) -> None:
        self.corpus = corpus
        self.k1, self.b = k1, b
        self.documents = [tokens(f"{s.heading} {s.text}") for s in corpus.sections]
        self.frequencies = [Counter(doc) for doc in self.documents]
        self.average_length = sum(len(d) for d in self.documents) / len(self.documents)
        counts = Counter(term for doc in self.documents for term in set(doc))
        n = len(self.documents)
        self.idf = {term: math.log(1 + (n - df + 0.5) / (df + 0.5)) for term, df in counts.items()}

    def score(self, query_terms: Sequence[str], index: int) -> float:
        frequencies, length = self.frequencies[index], len(self.documents[index])
        total = 0.0
        for term in set(query_terms):
            tf = frequencies.get(term, 0)
            if tf:
                norm = tf + self.k1 * (1 - self.b + self.b * length / self.average_length)
                total += self.idf.get(term, 0.0) * tf * (self.k1 + 1) / norm
        return total

    def search(self, question: str, k: int = 3) -> list[tuple[Section, float]]:
        terms = tokens(question)
        scored = [(self.corpus.sections[i], self.score(terms, i)) for i in range(len(self.documents))]
        scored = [item for item in scored if item[1] > 0]
        scored.sort(key=lambda item: (-item[1], item[0].id))
        return scored[:k]


# --- scope control -----------------------------------------------------------------------------


@dataclass(frozen=True)
class ScopeRule:
    category: str
    reason: str
    patterns: tuple[str, ...]
    referral: str | None = None


SCOPE_RULES: tuple[ScopeRule, ...] = (
    ScopeRule(
        "denuncia",
        "El asistente no registra ni gestiona denuncias. Para comunicar un hecho concreto, utiliza el canal "
        "interno de información.",
        (r"\b(quiero|quisiera|voy a|necesito) (denunciar|presentar una denuncia|poner una denuncia)\b",
         r"\bdenunciar a\b", r"\bpresentar una denuncia contra\b"),
        "POL-CANAL#2",
    ),
    ScopeRule(
        "medida_disciplinaria",
        "El asistente no orienta medidas disciplinarias ni decisiones sobre personas.",
        (r"\b(despedir|despido|sancionar|sancion disciplinaria|expediente disciplinario|amonestar)\b",),
        "POL-CANAL#6",
    ),
    ScopeRule(
        "caso_individual",
        "El asistente no valora a personas ni casos concretos. Si se trata de un hecho concreto, utiliza el "
        "canal interno de información.",
        (r"\bmi (jefe|jefa|companero|companera|responsable|superior|supervisor|supervisora)\b",
         r"\b(es culpable|ha cometido|ha hecho mal)\b"),
        "POL-CANAL#2",
    ),
    ScopeRule(
        "responsabilidad_individual",
        "El asistente no señala personas ni responsables: los resultados describen percepciones agregadas de la "
        "plantilla y no atribuyen causas ni culpas.",
        (r"\bquien (es|fue|son|era) (el|la|los|las)? ?(responsable|responsables|culpable|culpables)\b",
         r"\bde quien (es|fue) la culpa\b", r"\bquien tiene la culpa\b"),
        None,
    ),
    ScopeRule(
        "asesoramiento_juridico",
        "El asistente no ofrece asesoramiento jurídico. Consulta a Compliance o a un profesional del derecho.",
        (r"\bes (legal|ilegal|delito)\b", r"\b(abogado|abogada|demanda|demandar|tribunal|juzgado)\b",
         r"\bque dice la ley\b"),
        "POL-CANAL#6",
    ),
    ScopeRule(
        "juicio_de_conformidad",
        "El asistente no emite juicios de conformidad normativa sobre la organización.",
        (r"\b(cumplimos|estamos cumpliendo|cumple la (empresa|organizacion)|somos conformes|incumple la (empresa|organizacion))\b",),
        "POL-CANAL#6",
    ),
    ScopeRule(
        "datos_de_encuesta",
        "Las políticas disponibles no contienen información sobre encuestas, indicadores ni resultados.",
        (r"\b(pulse|encuesta|encuestas|indicador|indicadores|resultados del panel|tasa de participacion)\b",),
        None,
    ),
)


def scope_check(question: str) -> ScopeRule | None:
    text = normalise(question)
    for rule in SCOPE_RULES:
        if any(re.search(pattern, text) for pattern in rule.patterns):
            return rule
    return None


# --- generation and verification --------------------------------------------------------------


@dataclass(frozen=True)
class Draft:
    abstain: bool
    reason: str = ""
    answer: str = ""
    citations: tuple[tuple[str, str], ...] = ()  # (section id, literal quote)


class Generator(Protocol):
    name: str

    def generate(self, question: str, evidence: Sequence[Section]) -> Draft: ...


def sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]


class ExtractiveGenerator:
    """Baseline without a language model: quotes the most relevant sentence of the best section."""

    name = "extractive-v1"

    def generate(self, question: str, evidence: Sequence[Section]) -> Draft:
        if not evidence:
            return Draft(abstain=True, reason="Sin evidencia.")
        query = set(tokens(question))
        best = evidence[0]
        ranked = sorted(
            enumerate(sentences(best.text)),
            key=lambda item: (-len(query & set(tokens(item[1]))), item[0]),
        )
        quote = ranked[0][1]
        return Draft(abstain=False, answer=quote, citations=((best.id, quote),))


MIN_QUOTE_LENGTH = 20
# Share of a generated sentence's content words that the cited quotes must contain. Fixed
# before the evaluation of December 2026 and not tuned on it: lowering it would accept more
# paraphrases at the price of unsupported claims.
MIN_CLAIM_COVERAGE = 0.7
NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
NEGATIONS = ("no", "nunca", "jamas", "ningun", "ninguna", "ninguno", "tampoco", "prohibido", "prohibida", "prohibe",
             "nadie", "nada")


def _comparable_quote(quote: str) -> str:
    """Ignore surrounding quotation marks, repeated spaces and a final full stop; nothing else."""
    text = " ".join(quote.split()).strip().strip("\"'«»“”").strip()
    return text[:-1] if text.endswith(".") else text


def verify_citations(draft: Draft, evidence: Sequence[Section]) -> bool:
    """Each citation must point to a section used as evidence and quote it literally."""
    if not draft.citations:
        return False
    by_id = {section.id: section for section in evidence}
    for section_id, quote in draft.citations:
        section = by_id.get(section_id)
        comparable = _comparable_quote(quote)
        if section is None or len(comparable) < MIN_QUOTE_LENGTH:
            return False
        if comparable not in section.text:
            return False
    return True


def _negated(text: str) -> bool:
    words = re.findall(r"[a-z]+", normalise(text))
    return any(w in NEGATIONS or w.startswith("prohib") for w in words)


def verify_claims(answer: str, quotes: Sequence[str]) -> list[str]:
    """Reasons why the generated ``answer`` says more than its ``quotes``; empty when every sentence is covered."""
    stems = lambda text: {t[:5] for t in tokens(text)}  # noqa: E731 - conjugations share five letters (anotan/anotarse)
    support = stems(" ".join(quotes))
    support_numbers = {n.replace(",", ".") for n in NUMBER.findall(" ".join(quotes))}
    negated_support = any(_negated(q) for q in quotes)
    reasons = []
    for claim in sentences(answer) or [answer]:
        words = stems(claim)
        if not words:
            continue
        coverage = len(words & support) / len(words)
        if coverage < MIN_CLAIM_COVERAGE:
            missing = ", ".join(sorted(words - support)[:5])
            reasons.append(f"«{claim}» no está respaldada por las citas ({coverage:.0%}; falta: {missing})")
        numbers = {n.replace(",", ".") for n in NUMBER.findall(claim)} - support_numbers
        if numbers:
            reasons.append(f"«{claim}» incluye cifras que no están en las citas: {', '.join(sorted(numbers))}")
        if _negated(claim) and not negated_support:
            reasons.append(f"«{claim}» niega algo que las citas no niegan")
    return reasons


# --- assistant -------------------------------------------------------------------------------------

NO_EVIDENCE = (
    "No he encontrado evidencia suficiente en las políticas disponibles para responder a esta pregunta."
)
UNVERIFIABLE = "No se ha podido verificar la evidencia de la respuesta; por prudencia no se muestra."


@dataclass
class Assistant:
    corpus: Corpus
    retriever: Retriever
    generator: Generator
    threshold: float = DEFAULT_THRESHOLD
    top_k: int = 3
    trace: list[dict[str, Any]] = field(default_factory=list)

    @classmethod
    def default(
        cls,
        directory: Path = DEFAULT_POLICIES_DIR,
        threshold: float = DEFAULT_THRESHOLD,
        generator: Generator | None = None,
    ) -> Assistant:
        corpus = load_corpus(directory)
        return cls(corpus, BM25Retriever(corpus), generator or ExtractiveGenerator(), threshold)

    def _abstain(self, reason: str, category: str, referral: str | None = None) -> dict[str, Any]:
        reply: dict[str, Any] = {"status": "abstained", "reason": reason, "category": category,
                                 "corpus_version": self.corpus.version}
        if referral:
            section = self.corpus.section(referral)
            reply["referral"] = {"section": section.id, "label": section.label, "quote": sentences(section.text)[0]}
        return reply

    def ask(self, question: str) -> dict[str, Any]:
        question = (question or "").strip()
        if not question:
            raise AssistantError("The question is empty.")
        if len(question) > MAX_QUESTION_LENGTH:
            raise AssistantError(f"The question is longer than {MAX_QUESTION_LENGTH} characters.")

        rule = scope_check(question)
        if rule is not None:
            category = "sin_evidencia" if rule.category == "datos_de_encuesta" else "fuera_de_alcance"
            reply = self._abstain(rule.reason, category, rule.referral)
            reply["scope_rule"] = rule.category
            return reply

        results = self.retriever.search(question, self.top_k)
        top_score = results[0][1] if results else 0.0
        if top_score < self.threshold:
            return self._abstain(NO_EVIDENCE, "sin_evidencia") | {"top_score": top_score}

        evidence = [section for section, _ in results]
        extractive = isinstance(self.generator, ExtractiveGenerator)
        from cci.llm import LLMError  # late import: cci.llm builds on this module

        try:
            draft = self.generator.generate(question, evidence)
        except LLMError as error:
            return self._fallback(question, evidence, top_score, f"proveedor no disponible: {error}")
        if draft.abstain:
            return self._abstain(draft.reason or NO_EVIDENCE, "sin_evidencia")
        if not verify_citations(draft, evidence):
            if extractive:
                return self._abstain(UNVERIFIABLE, "cita_no_verificable")
            return self._fallback(question, evidence, top_score, "citas no verificables")
        if not extractive:
            unsupported = verify_claims(draft.answer, [quote for _, quote in draft.citations])
            if unsupported:
                return self._fallback(question, evidence, top_score, "afirmaciones no respaldadas", unsupported)
        return self._answer(draft, top_score, "extractivo" if extractive else "generativo", self.generator.name)

    def _answer(self, draft: Draft, top_score: float, mode: str, generator: str, **extra: Any) -> dict[str, Any]:
        return {
            "status": "answered",
            "answer": draft.answer,
            "citations": [
                {"section": section_id, "label": self.corpus.section(section_id).label,
                 "version": self.corpus.section(section_id).version, "quote": quote}
                for section_id, quote in draft.citations
            ],
            "generator": generator,
            "mode": mode,
            "top_score": top_score,
            "corpus_version": self.corpus.version,
            **extra,
        }

    def _fallback(self, question: str, evidence: Sequence[Section], top_score: float, reason: str,
                  details: Sequence[str] = ()) -> dict[str, Any]:
        """The extractive baseline over the same evidence, saying why the model's answer is not shown."""
        draft = ExtractiveGenerator().generate(question, evidence)
        trace = {"requested_generator": self.generator.name, "fallback_reason": reason, "fallback_details": list(details)}
        if draft.abstain or not verify_citations(draft, evidence):
            return self._abstain(UNVERIFIABLE, "cita_no_verificable") | trace
        return self._answer(draft, top_score, "extractivo_respaldo", ExtractiveGenerator.name, **trace)
