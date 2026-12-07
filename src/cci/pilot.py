"""Synthetic consultancy pilot (OpenSpec change ``add-consultancy-mvp``, increment 1).

Builds a reproducible multi-company SQLite database from a versioned scenario
(``shared/pilot/scenario-v1.json``), a seed and the generator version. The
responses come from the Pulse generator (``cci.pulse.simulate_response``) and
the official questionnaire; results are computed with ``cci.pulse.aggregate``
and the central privacy rules.

Anonymity by design: the responses table has no key to users and no personal
identifier; headcount is stored per area and campaign as a total, with no
employee records. The database file stays out of Git (``data/``); the schema,
scenario, seed and generator are versioned.
"""

from __future__ import annotations

import hashlib
import json
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping, Sequence

import pandas as pd
from sqlalchemy import (
    Column,
    Engine,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    create_engine,
    event,
    select,
)

from cci.origin import ORIGIN_COLUMN
from cci.pulse import (
    QUESTIONNAIRE_PATH,
    Area,
    Questionnaire,
    load_questionnaire,
    simulate_response,
)
from cci.storage import REPOSITORY_ROOT, DataLayout, Origin

# 2: records the declared dimension trends in the generation metadata.
GENERATOR_VERSION = "pilot-generator-2"
SCENARIO_PATH = REPOSITORY_ROOT / "shared" / "pilot" / "scenario-v1.json"
ROLES = ("consultor", "corporativo", "empleado")
VARIABLE_STATUSES = ("propuesta", "ratificada")


class PilotError(ValueError):
    """Raised when the scenario or the pilot database is not valid."""


# --- schema -------------------------------------------------------------------------------

metadata = MetaData()

generation = Table("generation", metadata, Column("key", String, primary_key=True), Column("value", Text, nullable=False))
companies = Table(
    "companies", metadata,
    Column("id", String, primary_key=True),
    Column("name", String, nullable=False),
    Column("origin", String, nullable=False),
)
areas = Table(
    "areas", metadata,
    Column("company_id", String, ForeignKey("companies.id"), primary_key=True),
    Column("id", String, primary_key=True),
    Column("label", String, nullable=False),
    Column("position", Integer, nullable=False),
)
campaigns = Table(
    "campaigns", metadata,
    Column("company_id", String, ForeignKey("companies.id"), primary_key=True),
    Column("id", String, primary_key=True),
    Column("label", String, nullable=False),
    Column("questionnaire_version", String, nullable=False),
    Column("status", String, nullable=False),
)
campaign_areas = Table(
    "campaign_areas", metadata,
    Column("company_id", String, primary_key=True),
    Column("campaign_id", String, primary_key=True),
    Column("area_id", String, primary_key=True),
    Column("headcount", Integer, nullable=False),
    ForeignKeyConstraint(["company_id", "campaign_id"], ["campaigns.company_id", "campaigns.id"]),
    ForeignKeyConstraint(["company_id", "area_id"], ["areas.company_id", "areas.id"]),
)
# No key to users and no identifying field, by design.
responses = Table(
    "responses", metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", String, nullable=False),
    Column("campaign_id", String, nullable=False),
    Column("area_id", String, nullable=False),
    Column("origin", String, nullable=False),
    Column("comment", Text, nullable=False),
    ForeignKeyConstraint(["company_id", "campaign_id"], ["campaigns.company_id", "campaigns.id"]),
    ForeignKeyConstraint(["company_id", "area_id"], ["areas.company_id", "areas.id"]),
)
answers = Table(
    "answers", metadata,
    Column("response_id", Integer, ForeignKey("responses.id"), primary_key=True),
    Column("question_id", String, primary_key=True),
    Column("value", String, nullable=False),
)
segmentation_variables = Table(
    "segmentation_variables", metadata,
    Column("id", String, primary_key=True),
    Column("label", String, nullable=False),
    Column("status", String, nullable=False),
    Column("categories", Text, nullable=False),
)
response_segments = Table(
    "response_segments", metadata,
    Column("response_id", Integer, ForeignKey("responses.id"), primary_key=True),
    Column("variable_id", String, ForeignKey("segmentation_variables.id"), primary_key=True),
    Column("value", String, nullable=False),
)
users = Table(
    "users", metadata,
    Column("id", String, primary_key=True),
    Column("label", String, nullable=False),
    Column("role", String, nullable=False),
    Column("company_id", String, ForeignKey("companies.id"), nullable=True),
    Column("permissions", Text, nullable=False, default=""),  # comma-separated, e.g. "aprobar,publicar"
)
portfolio = Table(
    "portfolio", metadata,
    Column("user_id", String, ForeignKey("users.id"), primary_key=True),
    Column("company_id", String, ForeignKey("companies.id"), primary_key=True),
)


def connect(path: Path) -> Engine:
    engine = create_engine(f"sqlite:///{Path(path).as_posix()}")

    @event.listens_for(engine, "connect")
    def _foreign_keys(dbapi_connection, _record):  # pragma: no cover - driver hook
        dbapi_connection.execute("PRAGMA foreign_keys = ON")

    return engine


# --- scenario -----------------------------------------------------------------------------


def load_scenario(path: Path = SCENARIO_PATH, questionnaire: Questionnaire | None = None) -> dict[str, Any]:
    scenario = json.loads(Path(path).read_text(encoding="utf-8"))
    questionnaire = questionnaire or load_questionnaire()
    if scenario.get("questionnaire_version") != questionnaire.version:
        raise PilotError("The scenario and the official questionnaire have different versions.")
    trends = scenario.get("dimension_trends", {})
    if set(trends) != set(questionnaire.dimensions):
        raise PilotError("The scenario must declare a trend for every questionnaire dimension.")
    for dimension, trend in trends.items():
        if trend.get("trend") not in {"mejora", "estable", "empeora"}:
            raise PilotError(f"Dimension '{dimension}': trend must be mejora, estable or empeora.")
    for variable in scenario.get("segmentation_variables", []):
        if variable.get("status") not in VARIABLE_STATUSES:
            raise PilotError(f"Variable '{variable.get('id')}': status must be propuesta or ratificada.")
        if len(variable["categories"]) != len(variable["weights"]):
            raise PilotError(f"Variable '{variable['id']}': one weight per category.")
    company_ids = {c["id"] for c in scenario["companies"]}
    for company in scenario["companies"]:
        headcount = sum(a["headcount"] for a in company["areas"])
        for campaign in company["campaigns"]:
            if not 0 < campaign["responses"] <= headcount:
                raise PilotError(f"{company['id']}/{campaign['id']}: responses must be between 1 and the headcount.")
            for dimension, trend in trends.items():
                if campaign["trend_step"] >= len(trend["shift"]):
                    raise PilotError(f"{company['id']}/{campaign['id']}: no shift for step {campaign['trend_step']}.")
    for user in scenario["demo_users"]:
        if user["role"] not in ROLES:
            raise PilotError(f"User '{user['id']}': unknown role.")
        if not set(user.get("portfolio", [])) | ({user["company"]} if "company" in user else set()) <= company_ids:
            raise PilotError(f"User '{user['id']}': unknown company.")
    return scenario


def allocate(total: int, headcounts: Mapping[str, int]) -> dict[str, int]:
    """Responses per area proportional to headcount (largest remainder, ties by order)."""
    population = sum(headcounts.values())
    exact = {area: total * n / population for area, n in headcounts.items()}
    result = {area: int(value) for area, value in exact.items()}
    order = sorted(headcounts, key=lambda area: (-(exact[area] - result[area]), list(headcounts).index(area)))
    for area in order[: total - sum(result.values())]:
        result[area] += 1
    return result


# --- generation ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Generation:
    path: Path
    seed: int
    scenario_version: str
    generator_version: str
    digest: str


def default_database_path(layout: DataLayout | None = None, scenario_version: str = "pilot-scenario-v1", seed: int = 0) -> Path:
    layout = layout or DataLayout()
    return layout.pulse_dir / "pilot" / f"{scenario_version}-seed{seed}.sqlite"


def generate(
    path: Path | None = None,
    scenario_path: Path = SCENARIO_PATH,
    seed: int | None = None,
    questionnaire_path: Path = QUESTIONNAIRE_PATH,
) -> Generation:
    """Write the synthetic pilot database. It is regenerable, so an existing file is replaced."""
    questionnaire = load_questionnaire(questionnaire_path)
    scenario = load_scenario(scenario_path, questionnaire)
    seed = int(scenario["seed"] if seed is None else seed)
    path = Path(path or default_database_path(scenario_version=scenario["version"], seed=seed))
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        path.unlink()
    engine = connect(path)
    metadata.create_all(engine)
    scenario_digest = hashlib.sha256(Path(scenario_path).read_bytes()).hexdigest()
    variables = scenario.get("segmentation_variables", [])
    with engine.begin() as conn:
        conn.execute(generation.insert(), [
            {"key": "seed", "value": str(seed)},
            {"key": "scenario_version", "value": scenario["version"]},
            {"key": "scenario_sha256", "value": scenario_digest},
            {"key": "generator_version", "value": GENERATOR_VERSION},
            {"key": "questionnaire_version", "value": questionnaire.version},
            {"key": "dimension_trends", "value": json.dumps({d: t["trend"] for d, t in scenario["dimension_trends"].items()}, ensure_ascii=False)},
        ])
        conn.execute(segmentation_variables.insert(), [
            {"id": v["id"], "label": v["label"], "status": v["status"], "categories": json.dumps(v["categories"], ensure_ascii=False)}
            for v in variables
        ])
        next_id = 1
        for company in scenario["companies"]:
            conn.execute(companies.insert(), {"id": company["id"], "name": company["name"], "origin": Origin.PULSE_SIMULATED.value})
            conn.execute(areas.insert(), [{"company_id": company["id"], "id": a["id"], "label": a["label"], "position": i} for i, a in enumerate(company["areas"])])
            headcounts = {a["id"]: a["headcount"] for a in company["areas"]}
            offsets = {a["id"]: a.get("offset", 0.0) for a in company["areas"]}
            for campaign in company["campaigns"]:
                conn.execute(campaigns.insert(), {
                    "company_id": company["id"], "id": campaign["id"], "label": campaign["label"],
                    "questionnaire_version": questionnaire.version, "status": "cerrada",
                })
                conn.execute(campaign_areas.insert(), [
                    {"company_id": company["id"], "campaign_id": campaign["id"], "area_id": area, "headcount": n}
                    for area, n in headcounts.items()
                ])
                rows = _campaign_rows(questionnaire, scenario, company, campaign, seed, headcounts, offsets)
                for row in rows:
                    response_id, next_id = next_id, next_id + 1
                    conn.execute(responses.insert(), {
                        "id": response_id, "company_id": company["id"], "campaign_id": campaign["id"],
                        "area_id": row["area"], "origin": Origin.PULSE_SIMULATED.value, "comment": row["comment"],
                    })
                    conn.execute(answers.insert(), [
                        {"response_id": response_id, "question_id": q, "value": row[q]} for q in questionnaire.question_ids
                    ])
                    conn.execute(response_segments.insert(), [
                        {"response_id": response_id, "variable_id": v, "value": value} for v, value in row["segments"].items()
                    ])
        for user in scenario["demo_users"]:
            conn.execute(users.insert(), {
                "id": user["id"], "label": user["label"], "role": user["role"], "company_id": user.get("company"),
                "permissions": ",".join(user.get("permissions", [])),
            })
            if user.get("portfolio"):
                conn.execute(portfolio.insert(), [{"user_id": user["id"], "company_id": c} for c in user["portfolio"]])
    digest = database_digest(engine)
    engine.dispose()
    return Generation(path, seed, scenario["version"], GENERATOR_VERSION, digest)


def _campaign_rows(
    questionnaire: Questionnaire,
    scenario: Mapping[str, Any],
    company: Mapping[str, Any],
    campaign: Mapping[str, Any],
    seed: int,
    headcounts: Mapping[str, int],
    offsets: Mapping[str, float],
) -> list[dict[str, Any]]:
    answers_rng = random.Random(f"{seed}:{company['id']}:{campaign['id']}:answers")
    segments_rng = random.Random(f"{seed}:{company['id']}:{campaign['id']}:segments")
    step = campaign["trend_step"]
    shift = {d: t["shift"][step] for d, t in scenario["dimension_trends"].items()}
    rows = []
    for area, n in allocate(campaign["responses"], headcounts).items():
        for _ in range(n):
            row: dict[str, Any] = simulate_response(answers_rng, questionnaire, area, offsets[area], shift)
            row["segments"] = {
                v["id"]: segments_rng.choices(v["categories"], weights=v["weights"])[0]
                for v in scenario.get("segmentation_variables", [])
            }
            rows.append(row)
    # Storage order must not reveal the area or the order of generation.
    segments_rng.shuffle(rows)
    return rows


def database_digest(engine: Engine) -> str:
    """SHA-256 of every table's sorted content: equal digests mean identical databases."""
    digest = hashlib.sha256()
    with engine.connect() as conn:
        for table in metadata.sorted_tables:
            rows = sorted(tuple(str(v) for v in row) for row in conn.execute(select(table)))
            digest.update(table.name.encode())
            digest.update(json.dumps(rows, ensure_ascii=False).encode())
    return digest.hexdigest()


# --- reading ------------------------------------------------------------------------------


def campaign_frame(
    conn, company_id: str, campaign_id: str, questionnaire: Questionnaire, segments: Sequence[str] = ()
) -> tuple[pd.DataFrame, tuple[Area, ...]]:
    """Responses of one campaign as the Pulse frame, with the origin stored for each record.

    ``segments`` adds one column per segmentation variable, only for protected crossings.
    """
    area_rows = conn.execute(
        select(campaign_areas.c.area_id, areas.c.label, campaign_areas.c.headcount)
        .join(areas, (areas.c.company_id == campaign_areas.c.company_id) & (areas.c.id == campaign_areas.c.area_id))
        .where(campaign_areas.c.company_id == company_id, campaign_areas.c.campaign_id == campaign_id)
        .order_by(areas.c.position)
    ).all()
    campaign_areas_ = tuple(Area(r.area_id, r.label, r.headcount) for r in area_rows)
    response_rows = conn.execute(
        select(responses.c.id, responses.c.area_id, responses.c.origin, responses.c.comment)
        .where(responses.c.company_id == company_id, responses.c.campaign_id == campaign_id)
        .order_by(responses.c.id)
    ).all()
    ids = [r.id for r in response_rows]
    values: dict[int, dict[str, str]] = {i: {} for i in ids}
    if ids:
        for a in conn.execute(select(answers).where(answers.c.response_id.in_(ids))):
            values[a.response_id][a.question_id] = a.value
    records = [
        {"area": r.area_id, **values[r.id], "comment": r.comment, ORIGIN_COLUMN: r.origin} for r in response_rows
    ]
    frame = pd.DataFrame(records, columns=["area", *questionnaire.question_ids, "comment", ORIGIN_COLUMN])
    if segments and ids:
        by_response: dict[int, dict[str, str]] = {i: {} for i in ids}
        rows = conn.execute(select(response_segments).where(
            response_segments.c.response_id.in_(ids), response_segments.c.variable_id.in_(list(segments))))
        for row in rows:
            by_response[row.response_id][row.variable_id] = row.value
        for variable in segments:
            frame[variable] = [by_response[i].get(variable) for i in ids]
    return frame, campaign_areas_


def generation_metadata(conn) -> dict[str, str]:
    return {row.key: row.value for row in conn.execute(select(generation))}
