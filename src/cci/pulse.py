"""Pulse indicators (OpenSpec change ``add-pulse-indicators``).

Reads the single versioned questionnaire definition shared with the frontend
(``shared/pulse/questionnaire-v2.json``), validates anonymous responses,
simulates the MVP records and computes the aggregated panel output:

- question indicator: strength (options 3 and 4) / valid answers (1-4) * 100;
- "No lo sé" shown apart, as a share of the answers received to the question;
- dimension indicator: strengths over all valid answers of its questions
  (``pooled``), or the mean of the question percentages (``mean_of_questions``);
- participation: responses received / area headcount * 100, apart;
- minimum group size of five, with complementary suppression, applied here,
  before anything reaches the browser.

The two rules the client has not confirmed yet ("No lo sé" and the dimension
method) are configuration. The output never contains individual responses,
comments or identifiers.
"""

from __future__ import annotations

import hashlib
import json
import random
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

import pandas as pd

from cci.ingest import write_text_once
from cci.origin import ORIGIN_COLUMN, require_origin, tag_origin
from cci.storage import REPOSITORY_ROOT, DataLayout, Origin

SHARED_DIR = REPOSITORY_ROOT / "shared" / "pulse"
QUESTIONNAIRE_PATH = SHARED_DIR / "questionnaire-v2.json"
DEMO_AREAS_PATH = SHARED_DIR / "demo-areas.json"

DONT_KNOW = "dont_know"
VALID_VALUES = ("1", "2", "3", "4")
ALLOWED_RESPONSE_FIELDS = frozenset({"area", "comment"})


class PulseError(ValueError):
    """Raised when the questionnaire, a response or a calculation is not valid."""


class DontKnowMode(StrEnum):
    SEPARATE_OVER_RECEIVED = "separate_over_received"
    HIDDEN = "hidden"


class DimensionMethod(StrEnum):
    POOLED = "pooled"
    MEAN_OF_QUESTIONS = "mean_of_questions"


# --- questionnaire ----------------------------------------------------------------------


@dataclass(frozen=True)
class Question:
    id: str
    dimension: str
    text: str
    options: tuple[str, ...]


@dataclass(frozen=True)
class Questionnaire:
    version: str
    introduction: str
    dont_know_label: str
    strength_values: tuple[str, ...]
    dimensions: Mapping[str, str]
    questions: tuple[Question, ...]
    open_question: Mapping[str, Any]

    @property
    def question_ids(self) -> tuple[str, ...]:
        return tuple(question.id for question in self.questions)

    def questions_of(self, dimension: str) -> tuple[Question, ...]:
        return tuple(q for q in self.questions if q.dimension == dimension)


def load_questionnaire(path: Path = QUESTIONNAIRE_PATH) -> Questionnaire:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    dimensions = {item["id"]: item["label"] for item in data.get("dimensions", [])}
    scales = data.get("scales", {})
    questions, seen = [], set()
    for item in data.get("questions", []):
        identifier = str(item.get("id") or "")
        if not identifier or identifier in seen:
            raise PulseError(f"Question '{identifier}': missing or repeated id.")
        seen.add(identifier)
        if item.get("dimension") not in dimensions:
            raise PulseError(f"Question '{identifier}': unknown dimension {item.get('dimension')!r}.")
        options = item.get("options")
        if options is None:
            scale = item.get("scale")
            if scale not in scales:
                raise PulseError(f"Question '{identifier}': unknown scale {scale!r}.")
            options = scales[scale]
        if len(options) != 4:
            raise PulseError(f"Question '{identifier}': needs exactly four options, has {len(options)}.")
        questions.append(Question(identifier, item["dimension"], str(item.get("text") or ""), tuple(options)))
    if not questions:
        raise PulseError("The questionnaire has no questions.")
    unused = sorted(set(dimensions) - {q.dimension for q in questions})
    if unused:
        raise PulseError(f"Dimensions without questions: {', '.join(unused)}")
    open_question = dict(data.get("open_question") or {})
    if not str(open_question.get("notice") or "").strip():
        raise PulseError("The open question needs the ethics channel notice.")
    return Questionnaire(
        version=str(data.get("version") or ""),
        introduction=str(data.get("introduction") or ""),
        dont_know_label=str(data.get("dont_know_label") or ""),
        strength_values=tuple(str(v) for v in data.get("strength_values") or (3, 4)),
        dimensions=dimensions,
        questions=tuple(questions),
        open_question=open_question,
    )


# --- areas and responses ----------------------------------------------------------------


@dataclass(frozen=True)
class Area:
    id: str
    label: str
    headcount: int
    responses: int = 0


def load_areas(path: Path = DEMO_AREAS_PATH) -> tuple[Area, ...]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    areas = tuple(Area(a["id"], a["label"], int(a["headcount"]), int(a.get("responses", 0))) for a in data["areas"])
    ids = [area.id for area in areas]
    if len(ids) != len(set(ids)):
        raise PulseError("Repeated area ids.")
    for area in areas:
        if area.headcount <= 0 or area.responses > area.headcount:
            raise PulseError(f"Area '{area.id}': headcount must be positive and not smaller than responses.")
    return areas


def validate_response(response: Mapping[str, Any], questionnaire: Questionnaire, areas: Sequence[Area]) -> dict[str, str]:
    """Return a clean response or raise naming the offending field.

    Only the area, the question answers and an optional comment are allowed:
    any other field (name, e-mail, IP address, token...) is rejected.
    """
    allowed = ALLOWED_RESPONSE_FIELDS | set(questionnaire.question_ids)
    extra = sorted(set(response) - allowed)
    if extra:
        raise PulseError(f"Field not allowed in an anonymous response: {', '.join(extra)}")
    area = str(response.get("area") or "")
    if area not in {a.id for a in areas}:
        raise PulseError(f"Field 'area': unknown area {area!r}.")
    clean = {"area": area}
    for question_id in questionnaire.question_ids:
        value = str(response.get(question_id, "")).strip()
        if value not in VALID_VALUES and value != DONT_KNOW:
            raise PulseError(f"Field '{question_id}': value {value!r} is not 1-4 or '{DONT_KNOW}'.")
        clean[question_id] = value
    comment = str(response.get("comment") or "")
    limit = int(questionnaire.open_question.get("max_length", 600))
    if len(comment) > limit:
        raise PulseError(f"Field 'comment': longer than {limit} characters.")
    clean["comment"] = comment
    return clean


def responses_frame(
    responses: Iterable[Mapping[str, Any]], questionnaire: Questionnaire, areas: Sequence[Area]
) -> pd.DataFrame:
    """Validate responses and tag them with the simulated Pulse origin."""
    rows = [validate_response(response, questionnaire, areas) for response in responses]
    frame = pd.DataFrame(rows, columns=["area", *questionnaire.question_ids, "comment"])
    return tag_origin(frame, Origin.PULSE_SIMULATED)


# --- simulation -------------------------------------------------------------------------

_BASE_STRENGTH = {
    "P01": 0.78, "P02": 0.66, "P03": 0.72, "P04": 0.62, "P05": 0.70, "P06": 0.52,
    "P07": 0.74, "P08": 0.60, "P09": 0.58, "P10": 0.55, "P11": 0.48, "P12": 0.57,
}
_AREA_OFFSET = {"operaciones": 0.03, "comercial": -0.08, "servicios": 0.05, "direccion": 0.02}


def simulate_responses(questionnaire: Questionnaire, areas: Sequence[Area], seed: int) -> list[dict[str, str]]:
    """Deterministic fictitious responses for the MVP demonstration."""
    generator = random.Random(seed)
    responses = []
    for area in areas:
        for _ in range(area.responses):
            response = {"area": area.id}
            for question in questionnaire.questions:
                if generator.random() < 0.06:
                    response[question.id] = DONT_KNOW
                    continue
                strength = _BASE_STRENGTH.get(question.id, 0.6) + _AREA_OFFSET.get(area.id, 0.0)
                if generator.random() < strength:
                    response[question.id] = generator.choice(["3", "4"])
                else:
                    response[question.id] = generator.choice(["1", "2"])
            response["comment"] = "Comentario simulado." if generator.random() < 0.3 else ""
            responses.append(response)
    return responses


# --- indicators -------------------------------------------------------------------------


@dataclass(frozen=True)
class PulseConfig:
    dont_know: DontKnowMode = DontKnowMode.SEPARATE_OVER_RECEIVED
    dimension_method: DimensionMethod = DimensionMethod.POOLED
    minimum_group_size: int = 5

    def to_dict(self) -> dict[str, Any]:
        return {
            "dont_know": self.dont_know.value,
            "dimension_method": self.dimension_method.value,
            "minimum_group_size": self.minimum_group_size,
        }


@dataclass(frozen=True)
class QuestionCounts:
    received: int
    valid: int
    strength: int
    dont_know: int

    @property
    def strength_percent(self) -> float | None:
        return self.strength / self.valid * 100 if self.valid else None


def question_counts(frame: pd.DataFrame, question_id: str, strength_values: Sequence[str]) -> QuestionCounts:
    answers = frame[question_id].astype(str)
    valid = answers.isin(VALID_VALUES)
    return QuestionCounts(
        received=int(len(answers)),
        valid=int(valid.sum()),
        strength=int(answers.isin(list(strength_values)).sum()),
        dont_know=int((answers == DONT_KNOW).sum()),
    )


def dimension_percent(counts: Sequence[QuestionCounts], method: DimensionMethod) -> float | None:
    if method is DimensionMethod.POOLED:
        valid = sum(c.valid for c in counts)
        return sum(c.strength for c in counts) / valid * 100 if valid else None
    percents = [c.strength_percent for c in counts]
    if any(p is None for p in percents):
        return None
    return sum(percents) / len(percents)


def protected_areas(received: Mapping[str, int], minimum: int) -> dict[str, str]:
    """Areas to hide and why: no responses, small groups, plus complementary suppression.

    An area with no responses has nothing to protect, so it does not trigger
    complementary suppression; a single small group with responses does.
    """
    hidden = {area: "sin_respuestas" for area, n in received.items() if n == 0}
    small = {area: "grupo_pequeno" for area, n in received.items() if 0 < n < minimum}
    hidden.update(small)
    if len(small) == 1:
        candidates = sorted((n, area) for area, n in received.items() if area not in hidden)
        if candidates:
            hidden[candidates[0][1]] = "supresion_complementaria"
    return hidden


def _block(
    frame: pd.DataFrame,
    questionnaire: Questionnaire,
    config: PulseConfig,
    reference: Mapping[str, Any] | None,
) -> dict[str, Any]:
    """Questions and dimensions of one published group, with the company as reference."""
    counts = {q.id: question_counts(frame, q.id, questionnaire.strength_values) for q in questionnaire.questions}
    questions = []
    for question in questionnaire.questions:
        c = counts[question.id]
        enough = c.valid >= config.minimum_group_size
        item: dict[str, Any] = {"id": question.id, "dimension": question.dimension, "status": "published" if enough else "insufficient"}
        if enough:
            item["strength_percent"] = c.strength_percent
            item["improvement_percent"] = 100 - c.strength_percent
            item["valid"] = c.valid
            if config.dont_know is DontKnowMode.SEPARATE_OVER_RECEIVED:
                item["dont_know_percent"] = c.dont_know / c.received * 100 if c.received else None
            _compare(item, reference, "questions")
        questions.append(item)
    dimensions = []
    for dimension_id, label in questionnaire.dimensions.items():
        members = questionnaire.questions_of(dimension_id)
        enough = all(counts[q.id].valid >= config.minimum_group_size for q in members)
        item = {"id": dimension_id, "label": label, "status": "published" if enough else "insufficient"}
        if enough:
            value = dimension_percent([counts[q.id] for q in members], config.dimension_method)
            item["strength_percent"] = value
            item["improvement_percent"] = None if value is None else 100 - value
            _compare(item, reference, "dimensions")
        dimensions.append(item)
    return {"questions": questions, "dimensions": dimensions}


def _compare(item: dict[str, Any], reference: Mapping[str, Any] | None, key: str) -> None:
    if reference is None:
        return
    match = next((r for r in reference[key] if r["id"] == item["id"]), None)
    if match and match.get("status") == "published" and item.get("strength_percent") is not None:
        item["company_strength_percent"] = match["strength_percent"]
        item["difference_points"] = item["strength_percent"] - match["strength_percent"]


def aggregate(
    frame: pd.DataFrame,
    questionnaire: Questionnaire,
    areas: Sequence[Area],
    config: PulseConfig = PulseConfig(),
) -> dict[str, Any]:
    """Aggregated, protected panel output. Never includes responses, comments or ids."""
    require_origin(frame, Origin.PULSE_SIMULATED)
    received = {area.id: int((frame["area"] == area.id).sum()) for area in areas}
    total = int(len(frame))
    headcount = sum(area.headcount for area in areas)
    comments = frame["comment"].astype(str).str.strip() != ""

    company: dict[str, Any] = {"status": "published" if total >= config.minimum_group_size else "protected"}
    if company["status"] == "published":
        company.update(
            responses=total,
            headcount=headcount,
            participation_percent=total / headcount * 100,
            comments=int(comments.sum()),
            **_block(frame, questionnaire, config, None),
        )

    hidden = protected_areas(received, config.minimum_group_size)
    reference = company if company["status"] == "published" else None
    published_areas = []
    for area in areas:
        if area.id in hidden:
            published_areas.append({"id": area.id, "label": area.label, "status": "protected", "reason": hidden[area.id]})
            continue
        subset = frame[frame["area"] == area.id]
        published_areas.append(
            {
                "id": area.id,
                "label": area.label,
                "status": "published",
                "responses": received[area.id],
                "headcount": area.headcount,
                "participation_percent": received[area.id] / area.headcount * 100,
                "comments": int(comments[frame["area"] == area.id].sum()),
                **_block(subset, questionnaire, config, reference),
            }
        )

    return {
        "questionnaire_version": questionnaire.version,
        "config": config.to_dict(),
        "origin": Origin.PULSE_SIMULATED.value,
        "vocabulary": {"strength": "fortaleza", "improvement": "oportunidad de mejora"},
        "dimensions": [{"id": k, "label": v} for k, v in questionnaire.dimensions.items()],
        "company": company,
        "areas": published_areas,
    }


# --- run --------------------------------------------------------------------------------


@dataclass
class PulseRun:
    output: dict[str, Any]
    responses_path: Path
    output_path: Path
    extra: dict[str, Any] = field(default_factory=dict)


def run_pulse(
    seed: int = 20261203,
    config: PulseConfig = PulseConfig(),
    layout: DataLayout | None = None,
    questionnaire_path: Path = QUESTIONNAIRE_PATH,
    areas_path: Path = DEMO_AREAS_PATH,
) -> PulseRun:
    """Simulate the MVP responses, store them as Pulse records and write the panel output."""
    layout = (layout or DataLayout()).ensure()
    questionnaire = load_questionnaire(questionnaire_path)
    areas = load_areas(areas_path)
    frame = responses_frame(simulate_responses(questionnaire, areas, seed), questionnaire, areas)
    output = aggregate(frame, questionnaire, areas, config)

    records = frame.drop(columns=[ORIGIN_COLUMN]).to_dict(orient="records")
    records_text = json.dumps({"origin": Origin.PULSE_SIMULATED.value, "seed": seed, "responses": records},
                              ensure_ascii=False, indent=2) + "\n"
    output_text = json.dumps(output, ensure_ascii=False, indent=2, default=float) + "\n"
    key = hashlib.sha256((records_text + json.dumps(config.to_dict(), sort_keys=True)).encode("utf-8")).hexdigest()[:12]
    directory = layout.pulse_dir / f"{questionnaire.version}-seed{seed}"
    responses_path = directory / "responses.json"
    output_path = directory / f"aggregated-{key}.json"
    write_text_once(responses_path, records_text)
    write_text_once(output_path, output_text)
    return PulseRun(output, responses_path, output_path, {"responses": len(records)})
