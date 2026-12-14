"""Pulse indicators (OpenSpec change ``add-pulse-indicators``).

Reads the single versioned questionnaire definition shared with the frontend
(``shared/pulse/questionnaire-v2.json``), validates anonymous responses,
simulates the MVP records and computes the aggregated panel output:

- question indicator: strength (options 3 and 4) / valid answers (1-4) * 100;
- "No lo sé" shown apart, as a share of the answers received to the question;
- dimension indicator: strengths over all valid answers of its questions
  (``pooled``), or the mean of the question percentages (``mean_of_questions``);
- participation: responses received / area headcount * 100, apart;
- the privacy rules of ``cci.privacy`` (minimum of five, suppression of any
  count deducible by difference, small-area alert), applied here, before
  anything reaches the browser.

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
from cci.privacy import PRIVACY_RULES, SMALL_GROUP, PrivacyRules, small_area_alerts, suppress_partition
from cci.storage import REPOSITORY_ROOT, DataLayout, Origin

SHARED_DIR = REPOSITORY_ROOT / "shared" / "pulse"
QUESTIONNAIRE_PATH = SHARED_DIR / "questionnaire-v2.json"
DEMO_AREAS_PATH = SHARED_DIR / "demo-areas.json"

DONT_KNOW = "dont_know"
# «Prefiero no indicarlo» (#70): a response with no area. It counts in the company total and in the complementary
# suppression of the areas, but it is never published as a group.
UNSPECIFIED = "sin_indicar"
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
    if area != UNSPECIFIED and area not in {a.id for a in areas}:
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


def simulate_response(
    generator: random.Random,
    questionnaire: Questionnaire,
    area_id: str,
    area_offset: float = 0.0,
    dimension_shift: Mapping[str, float] | None = None,
) -> dict[str, str]:
    """One fictitious response. ``dimension_shift`` moves the strength of a dimension (pilot scenario)."""
    shift = dimension_shift or {}
    response = {"area": area_id}
    for question in questionnaire.questions:
        if generator.random() < 0.06:
            response[question.id] = DONT_KNOW
            continue
        strength = _BASE_STRENGTH.get(question.id, 0.6) + area_offset + shift.get(question.dimension, 0.0)
        if generator.random() < strength:
            response[question.id] = generator.choice(["3", "4"])
        else:
            response[question.id] = generator.choice(["1", "2"])
    response["comment"] = "Comentario simulado." if generator.random() < 0.3 else ""
    return response


def simulate_responses(questionnaire: Questionnaire, areas: Sequence[Area], seed: int) -> list[dict[str, str]]:
    """Deterministic fictitious responses for the MVP demonstration."""
    generator = random.Random(seed)
    return [
        simulate_response(generator, questionnaire, area.id, _AREA_OFFSET.get(area.id, 0.0))
        for area in areas
        for _ in range(area.responses)
    ]


# --- indicators -------------------------------------------------------------------------


@dataclass(frozen=True)
class PulseConfig:
    """Calculation rules still pending client confirmation. Privacy thresholds live in ``cci.privacy``."""

    dont_know: DontKnowMode = DontKnowMode.SEPARATE_OVER_RECEIVED
    dimension_method: DimensionMethod = DimensionMethod.POOLED

    def to_dict(self) -> dict[str, Any]:
        return {"dont_know": self.dont_know.value, "dimension_method": self.dimension_method.value}


@dataclass(frozen=True)
class QuestionCounts:
    received: int
    valid: int
    strength: int
    dont_know: int
    # Answers to each of the four options, in order (1 to 4); they add up to ``valid``.
    options: tuple[int, ...] = (0, 0, 0, 0)

    @property
    def option_percent(self) -> dict[str, float | None]:
        """Share of each option over the valid answers: the four of the scale, apart from «No lo sé»."""
        return {value: (n / self.valid * 100 if self.valid else None) for value, n in zip(VALID_VALUES, self.options)}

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
        options=tuple(int((answers == value).sum()) for value in VALID_VALUES),
    )


def dimension_percent(counts: Sequence[QuestionCounts], method: DimensionMethod) -> float | None:
    if method is DimensionMethod.POOLED:
        valid = sum(c.valid for c in counts)
        return sum(c.strength for c in counts) / valid * 100 if valid else None
    percents = [c.strength_percent for c in counts]
    if any(p is None for p in percents):
        return None
    return sum(percents) / len(percents)


INSUFFICIENT = "insufficient"
# An official question the consultancy rewrote or removed in a campaign (REQ-27): it measures something else,
# so it and its dimension stay out of every official figure of that campaign.
EXCLUDED = "excluded"
MODIFIED = "modificada"
REMOVED = "quitada"


def protected_areas(received: Mapping[str, int], minimum: int, hidden: Mapping[str, str] | None = None) -> dict[str, str]:
    """Areas to hide and why: no responses, small groups, plus complementary suppression.

    An area with no responses has nothing to protect, so it does not trigger
    complementary suppression. Small areas do, one or several, until the hidden
    areas add up to the minimum (``cci.privacy.suppress_partition``).
    """
    return suppress_partition(received, minimum, hidden)


def _hidden_cells(counts: Mapping[str, int], minimum: int, hidden_areas: Mapping[str, str]) -> dict[str, str]:
    """Cells of published areas to hide for one count (valid answers of a question, comments).

    Hidden areas still add to what the company total reveals by difference.
    """
    initial = dict(hidden_areas)
    initial.update({a: INSUFFICIENT for a, n in counts.items() if a not in hidden_areas and n < minimum})
    return {a: reason for a, reason in suppress_partition(counts, minimum, initial).items() if a not in hidden_areas}


def _block(
    counts: Mapping[str, QuestionCounts],
    hidden: Mapping[str, str],
    questionnaire: Questionnaire,
    config: PulseConfig,
    reference: Mapping[str, Any] | None,
    excluded: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Questions and dimensions of one published group, with the company as reference.

    ``hidden`` maps the questions that cannot be published to their reason. A
    dimension is published only when all its questions are, so it never adds
    information about a hidden question. ``excluded`` maps the official questions
    rewritten or removed in the campaign to why: they and their dimensions carry
    no figure at all.
    """
    excluded = excluded or {}
    questions = []
    for question in questionnaire.questions:
        c = counts[question.id]
        item: dict[str, Any] = {"id": question.id, "dimension": question.dimension}
        if question.id in excluded:
            item.update(status=EXCLUDED, reason=excluded[question.id])
            questions.append(item)
            continue
        if question.id in hidden:
            if hidden[question.id] == INSUFFICIENT:
                item["status"] = INSUFFICIENT
            else:
                item.update(status="protected", reason=hidden[question.id])
            questions.append(item)
            continue
        item.update(
            status="published",
            strength_percent=c.strength_percent,
            improvement_percent=100 - c.strength_percent,
            valid=c.valid,
        )
        if config.dont_know is DontKnowMode.SEPARATE_OVER_RECEIVED:
            item["dont_know_percent"] = c.dont_know / c.received * 100 if c.received else None
        if reference is None:
            # The whole company only, once the question itself is published: the same group and the same valid
            # answers as the strength above, split by option. Never for an area.
            item["option_percent"] = c.option_percent
        _compare(item, reference, "questions")
        questions.append(item)
    dimensions = []
    for dimension_id, label in questionnaire.dimensions.items():
        members = questionnaire.questions_of(dimension_id)
        if any(q.id in excluded for q in members):
            dimensions.append({"id": dimension_id, "label": label, "status": EXCLUDED, "reason": MODIFIED})
            continue
        enough = all(q.id not in hidden for q in members)
        item = {"id": dimension_id, "label": label, "status": "published" if enough else INSUFFICIENT}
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
    rules: PrivacyRules = PRIVACY_RULES,
    excluded: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Aggregated, protected panel output. Never includes responses, comments or ids.

    Every count below the publication minimum is hidden, and so is any count
    that could be deduced by subtracting the published areas from the company:
    areas, the valid answers of each question and the number of comments.
    ``excluded``: official questions rewritten or removed in this campaign (question id to
    ``modificada`` or ``quitada``); neither they nor their dimensions are calculated.
    """
    excluded = dict(excluded or {})
    unknown = sorted(set(excluded) - set(questionnaire.question_ids))
    if unknown or any(reason not in (MODIFIED, REMOVED) for reason in excluded.values()):
        raise PulseError(f"Excluded questions not valid: {excluded!r}")
    require_origin(frame, Origin.PULSE_SIMULATED)
    minimum = rules.minimum_publication
    has_comment = frame["comment"].astype(str).str.strip() != ""
    subsets = {area.id: frame[frame["area"] == area.id] for area in areas}
    received = {area_id: int(len(subset)) for area_id, subset in subsets.items()}
    # Responses with no area: hidden from the start, but still part of what the company total reveals by difference.
    unspecified = frame[frame["area"] == UNSPECIFIED]
    comments = {area_id: int(has_comment[frame["area"] == area_id].sum()) for area_id in subsets}
    strength = questionnaire.strength_values
    counts = {
        area_id: {q.id: question_counts(subset, q.id, strength) for q in questionnaire.questions}
        for area_id, subset in subsets.items()
    }
    company_counts = {q.id: question_counts(frame, q.id, strength) for q in questionnaire.questions}
    total = int(len(frame))
    headcount = sum(area.headcount for area in areas)

    unspecified_hidden = {UNSPECIFIED: UNSPECIFIED}
    hidden_areas = protected_areas({**received, UNSPECIFIED: int(len(unspecified))}, minimum, unspecified_hidden)
    hidden_questions: dict[str, dict[str, str]] = {area_id: {} for area_id in subsets}
    for question in questionnaire.questions:
        valid = {area_id: counts[area_id][question.id].valid for area_id in subsets}
        valid[UNSPECIFIED] = question_counts(unspecified, question.id, strength).valid
        for area_id, reason in _hidden_cells(valid, minimum, hidden_areas).items():
            if area_id in subsets:
                hidden_questions[area_id][question.id] = reason
    hidden_comments = _hidden_cells({**comments, UNSPECIFIED: int(has_comment[frame["area"] == UNSPECIFIED].sum())},
                                    minimum, hidden_areas)

    company: dict[str, Any] = {"status": "published" if total >= minimum else "protected"}
    if company["status"] == "published":
        company.update(responses=total, headcount=headcount, participation_percent=total / headcount * 100)
        total_comments = int(has_comment.sum())
        if total_comments >= minimum:
            company["comments"] = total_comments
        company_hidden = {q: INSUFFICIENT for q, c in company_counts.items() if c.valid < minimum}
        company.update(_block(company_counts, company_hidden, questionnaire, config, None, excluded))
    else:
        company["reason"] = SMALL_GROUP

    reference = company if company["status"] == "published" else None
    published_areas = []
    for area in areas:
        if area.id in hidden_areas:
            published_areas.append({"id": area.id, "label": area.label, "status": "protected", "reason": hidden_areas[area.id]})
            continue
        item: dict[str, Any] = {
            "id": area.id,
            "label": area.label,
            "status": "published",
            "responses": received[area.id],
            "headcount": area.headcount,
            "participation_percent": received[area.id] / area.headcount * 100,
        }
        if area.id not in hidden_comments:
            item["comments"] = comments[area.id]
        item.update(_block(counts[area.id], hidden_questions[area.id], questionnaire, config, reference, excluded))
        published_areas.append(item)

    return {
        "questionnaire_version": questionnaire.version,
        # Whether every official question was asked as written; if not, which ones were not.
        "questionnaire_intact": not excluded,
        "excluded_questions": [
            {"id": q.id, "dimension": q.dimension, "reason": excluded[q.id]} for q in questionnaire.questions if q.id in excluded
        ],
        "config": config.to_dict(),
        "privacy": rules.to_dict(),
        "origin": Origin.PULSE_SIMULATED.value,
        "vocabulary": {"strength": "fortaleza", "improvement": "oportunidad de mejora"},
        "dimensions": [{"id": k, "label": v} for k, v in questionnaire.dimensions.items()],
        "alerts": small_area_alerts({area.id: area.headcount for area in areas}, rules),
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
    rules: PrivacyRules = PRIVACY_RULES,
    layout: DataLayout | None = None,
    questionnaire_path: Path = QUESTIONNAIRE_PATH,
    areas_path: Path = DEMO_AREAS_PATH,
) -> PulseRun:
    """Simulate the MVP responses, store them as Pulse records and write the panel output."""
    layout = (layout or DataLayout()).ensure()
    questionnaire = load_questionnaire(questionnaire_path)
    areas = load_areas(areas_path)
    frame = responses_frame(simulate_responses(questionnaire, areas, seed), questionnaire, areas)
    output = aggregate(frame, questionnaire, areas, config, rules)

    records = frame.drop(columns=[ORIGIN_COLUMN]).to_dict(orient="records")
    records_text = json.dumps({"origin": Origin.PULSE_SIMULATED.value, "seed": seed, "responses": records},
                              ensure_ascii=False, indent=2) + "\n"
    output_text = json.dumps(output, ensure_ascii=False, indent=2, default=float) + "\n"
    settings = {**config.to_dict(), **rules.to_dict()}
    key = hashlib.sha256((records_text + json.dumps(settings, sort_keys=True)).encode("utf-8")).hexdigest()[:12]
    directory = layout.pulse_dir / f"{questionnaire.version}-seed{seed}"
    responses_path = directory / "responses.json"
    output_path = directory / f"aggregated-{key}.json"
    write_text_once(responses_path, records_text)
    write_text_once(output_path, output_text)
    return PulseRun(output, responses_path, output_path, {"responses": len(records)})
