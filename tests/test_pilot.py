"""Synthetic consultancy pilot: scenario, reproducible database and anonymity (add-consultancy-mvp 1.2, 2.1)."""

import json

import pytest
from sqlalchemy import func, inspect, select

from cci import pilot
from cci.origin import ORIGIN_COLUMN, OriginError
from cci.pulse import aggregate, load_questionnaire, responses_frame


@pytest.fixture(scope="module")
def questionnaire():
    return load_questionnaire()


@pytest.fixture(scope="module")
def database(tmp_path_factory):
    return pilot.generate(tmp_path_factory.mktemp("pilot") / "pilot.sqlite")


@pytest.fixture(scope="module")
def engine(database):
    engine = pilot.connect(database.path)
    yield engine
    engine.dispose()


def test_generation_is_reproducible_and_records_its_inputs(database, tmp_path):
    again = pilot.generate(tmp_path / "again.sqlite")
    assert again.digest == database.digest
    engine = pilot.connect(again.path)
    with engine.connect() as conn:
        meta = pilot.generation_metadata(conn)
    engine.dispose()
    assert meta["seed"] == "20261206" and meta["scenario_version"] == "pilot-scenario-v1"
    assert meta["generator_version"] == pilot.GENERATOR_VERSION
    assert pilot.generate(tmp_path / "other.sqlite", seed=1).digest != database.digest


def test_company_1_structure(engine):
    with engine.connect() as conn:
        headcount = dict(conn.execute(
            select(pilot.campaign_areas.c.area_id, pilot.campaign_areas.c.headcount)
            .where(pilot.campaign_areas.c.company_id == "empresa-1", pilot.campaign_areas.c.campaign_id == "2026-02")
        ).all())
    assert headcount == {
        "operaciones": 75, "comercial": 55, "tecnologia": 35, "administracion": 30,
        "rrhh": 20, "marketing": 18, "legal": 9, "direccion": 8,
    }


def test_company_1_campaigns_totals(engine):
    with engine.connect() as conn:
        per_campaign = dict(conn.execute(
            select(pilot.responses.c.campaign_id, func.count())
            .where(pilot.responses.c.company_id == "empresa-1").group_by(pilot.responses.c.campaign_id)
        ).all())
        answers = conn.execute(
            select(func.count()).select_from(pilot.answers.join(pilot.responses))
            .where(pilot.responses.c.company_id == "empresa-1")
        ).scalar_one()
    assert per_campaign == {"2026-02": 180, "2026-06": 200, "2026-11": 215}
    assert sum(per_campaign.values()) == 595 and answers == 7140
    assert [round(n / 250 * 100) for n in per_campaign.values()] == [72, 80, 86]


def test_company_2_is_minimal(engine):
    with engine.connect() as conn:
        campaigns = conn.execute(select(pilot.campaigns.c.id).where(pilot.campaigns.c.company_id == "empresa-2")).scalars().all()
    assert campaigns == ["2026-10"]


def test_responses_have_no_link_to_users_or_identifiers(engine):
    inspector = inspect(engine)
    for table in ("responses", "answers", "response_segments"):
        keys = inspector.get_foreign_keys(table)
        assert all(key["referred_table"] != "users" for key in keys)
        columns = {c["name"] for c in inspector.get_columns(table)}
        assert not columns & {"user_id", "name", "email", "ip", "employee_id", "token"}
    assert "employees" not in inspector.get_table_names()


def test_segmentation_variables_are_only_proposed(engine):
    with engine.connect() as conn:
        statuses = set(conn.execute(select(pilot.segmentation_variables.c.status)).scalars())
    assert statuses == {"propuesta"}


def test_designed_trends_appear_in_the_results(engine, questionnaire):
    scenario = pilot.load_scenario()
    values = {}
    with engine.connect() as conn:
        for campaign in ("2026-02", "2026-11"):
            frame, areas = pilot.campaign_frame(conn, "empresa-1", campaign, questionnaire)
            output = aggregate(frame, questionnaire, areas)
            values[campaign] = {d["id"]: d["strength_percent"] for d in output["company"]["dimensions"]}
    for dimension, trend in scenario["dimension_trends"].items():
        change = values["2026-11"][dimension] - values["2026-02"][dimension]
        if trend["trend"] == "mejora":
            assert change >= 3, dimension
        elif trend["trend"] == "empeora":
            assert change <= -3, dimension
        else:
            assert abs(change) < 6, dimension


def test_database_results_match_the_existing_calculation(engine, questionnaire):
    """Spec: same responses, same results, through the validated Pulse path."""
    with engine.connect() as conn:
        frame, areas = pilot.campaign_frame(conn, "empresa-1", "2026-06", questionnaire)
    from_database = aggregate(frame, questionnaire, areas)
    records = frame.drop(columns=[ORIGIN_COLUMN]).to_dict(orient="records")
    recomputed = aggregate(responses_frame(records, questionnaire, areas), questionnaire, areas)
    assert json.dumps(from_database, default=float) == json.dumps(recomputed, default=float)


def test_mixed_origins_fail_visibly(engine, questionnaire):
    with engine.connect() as conn:
        frame, areas = pilot.campaign_frame(conn, "empresa-1", "2026-02", questionnaire)
    frame.loc[0, ORIGIN_COLUMN] = "public"
    with pytest.raises(OriginError, match="public"):
        aggregate(frame, questionnaire, areas)


def test_allocation_is_proportional_and_exact():
    result = pilot.allocate(100, {"a": 75, "b": 55, "c": 9})
    assert sum(result.values()) == 100 and all(result[k] <= n for k, n in {"a": 75, "b": 55, "c": 9}.items())


def test_scenario_without_a_trend_for_every_dimension_fails(tmp_path, questionnaire):
    scenario = json.loads(pilot.SCENARIO_PATH.read_text(encoding="utf-8"))
    del scenario["dimension_trends"]["apoyo"]
    path = tmp_path / "scenario.json"
    path.write_text(json.dumps(scenario), encoding="utf-8")
    with pytest.raises(pilot.PilotError, match="trend"):
        pilot.load_scenario(path, questionnaire)
