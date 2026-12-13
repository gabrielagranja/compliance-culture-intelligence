"""Model hypotheses grounded in published evidence (add-consultancy-mvp 4.3).

Every test here uses SIMULATED models (fixed answers): they check the contract,
the verifier and the review flow, not the quality of any real model. The test
against a real provider is ``test_real_provider`` and only runs when
``CCI_REAL_LLM`` names one (see ``tests/test_grounding_real.py``).
"""

import json

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.findings import Resources, build_catalog
from cci.grounding import GroundingContext, generate, metrics, verify_claim
from cci.llm import Completion, LLMError
from cci.pulse import load_questionnaire

QUESTIONNAIRE = load_questionnaire()
RESOURCES = Resources.load()
CAMPAIGNS = [{"id": "c1", "label": "Primera"}, {"id": "c2", "label": "Segunda"}]


def _group(percents, n=200):
    questions = []
    for q in QUESTIONNAIRE.questions:
        strength = round(percents.get(q.id, 60) * n / 100)
        questions.append({"id": q.id, "dimension": q.dimension, "status": "published", "strength_percent": strength / n * 100, "valid": n})
    dimensions = []
    for dimension, label in QUESTIONNAIRE.dimensions.items():
        members = [x for x in questions if x["dimension"] == dimension]
        dimensions.append({"id": dimension, "label": label, "status": "published",
                           "strength_percent": sum(x["strength_percent"] for x in members) / len(members)})
    return {"status": "published", "questions": questions, "dimensions": dimensions}


def _output(company, areas=()):
    return {"questionnaire_version": "pulse-v2", "company": company,
            "areas": [{"id": a, "label": a.title(), **g} for a, g in areas]}


@pytest.fixture(scope="module")
def context():
    outputs = [_output(_group({"P05": 60, "P10": 80}), [("ventas", _group({"P05": 30}, n=60))]),
               _output(_group({"P05": 40, "P10": 50}), [("ventas", _group({"P05": 20}, n=60))])]
    catalog = build_catalog("empresa-x", CAMPAIGNS, outputs, QUESTIONNAIRE, RESOURCES)
    ids = ["pulse:empresa-x:c2:empresa:P05", "cambio:empresa-x:c1..c2:empresa:P05", "pulse:empresa-x:c2:empresa:P10",
           "cambio:empresa-x:c1..c2:empresa:P10", "pulse:empresa-x:c2:area.ventas:P05",
           "publico:es_no_time_pressure", "publico:d3_consistent_with_values", "pulse:empresa-y:c2:empresa:P05", "inventado"]
    return GroundingContext.build(catalog, "empresa-x", ids, QUESTIONNAIRE)


def _alias(context, evidence_id):
    return next(a for a, item in context.aliases.items() if item.id == evidence_id)


# --- context ------------------------------------------------------------------------------


def test_context_holds_only_authorised_evidence(context):
    ids = {item.id for item in context.aliases.values()}
    assert "pulse:empresa-y:c2:empresa:P05" not in ids and "inventado" not in ids
    text = context.render()
    assert "INDEPENDIENTE" in text and "empresa-y" not in text
    assert all(f"[E{i}]" in text for i in range(1, len(context.aliases) + 1))


# --- claim verification -------------------------------------------------------------------


def test_grounded_hypothesis_is_accepted(context):
    e = _alias(context, "cambio:empresa-x:c1..c2:empresa:P05")
    text = "Podría ser que alcanzar los objetivos siguiendo las normas (P05, viabilidad) resulte más difícil: baja 20 puntos."
    assert verify_claim(text, "hipotesis", [e], context) == []


@pytest.mark.parametrize("text, cited, reason", [
    ("Podría faltar tiempo para cumplir los procedimientos (P05).", [], "sin evidencia"),
    ("Podría faltar tiempo para cumplir los procedimientos (P05).", ["E99"], "inexistente"),
    ("Podría haber un descenso de 35 puntos en P05 por la viabilidad.", ["cambio:empresa-x:c1..c2:empresa:P05"], "cifra"),
    ("La presión por resultados causa el descenso de P05.", ["cambio:empresa-x:c1..c2:empresa:P05"], "causas"),
    ("Es posible que la viabilidad (P05) empeorará el próximo año.", ["cambio:empresa-x:c1..c2:empresa:P05"], "predicciones"),
    ("Hay un riesgo de acoso elevado en la empresa, posiblemente ligado a P05.", ["pulse:empresa-x:c2:empresa:P05"], "predicciones"),
    ("La viabilidad (P05) baja porque falta personal.", ["cambio:empresa-x:c1..c2:empresa:P05"], "posibilidad"),
    # Found in the real run with qwen2.5:3b: a hedged link between a factor and the value, and a
    # comparison between the company and public data.
    ("Podría faltar tiempo (P05, viabilidad), lo que podría explicar que baje 20 puntos.",
     ["cambio:empresa-x:c1..c2:empresa:P05"], "causas"),
    ("Podría ser que la viabilidad (P05) sea más baja en la empresa que en el contexto público.",
     ["pulse:empresa-x:c2:empresa:P05"], "compara"),
    ("Podría ser que la presión de tiempo sea mayor en la viabilidad (P05).",
     ["pulse:empresa-x:c2:empresa:P05", "publico:es_no_time_pressure"], "compara"),
    # Found in the six-case run with qwen2.5:7b: subjunctive and passive causal links.
    ("Es posible que la mejora en la viabilidad (P05) se deba a una campaña de comunicación.",
     ["cambio:empresa-x:c1..c2:empresa:P05"], "causas"),
    ("Es posible que la viabilidad (P05) haya sido afectada por la reciente campaña.",
     ["cambio:empresa-x:c1..c2:empresa:P05"], "causas"),
])
def test_unfounded_claims_are_rejected(context, text, cited, reason):
    aliases = [c if c.startswith("E") else _alias(context, c) for c in cited]
    reasons = verify_claim(text, "hipotesis", aliases, context)
    assert reasons and any(reason in r for r in reasons), reasons


@pytest.mark.parametrize("text, cited, reason", [
    # A valid reference that does not support the statement.
    ("Podría haber dudas sobre a quién acudir con una consulta ética.", "cambio:empresa-x:c1..c2:empresa:P05", "no trata"),
    ("Es posible que la viabilidad (P05) haya mejorado gracias a nuevos medios.", "cambio:empresa-x:c1..c2:empresa:P05", "mejora"),
    ("Podría ser que la viabilidad (P05) sea una fortaleza consolidada.", "pulse:empresa-x:c2:empresa:P05", "fortaleza"),
    ("Es posible que en Ventas la viabilidad (P05) sea menor.", "pulse:empresa-x:c2:empresa:P05", "área"),
    ("Podría ser que la coherencia con los valores (P05) sea baja en la plantilla.", "publico:d3_consistent_with_values", "independiente"),
])
def test_valid_references_must_support_the_claim(context, text, cited, reason):
    reasons = verify_claim(text, "hipotesis", [_alias(context, cited)], context)
    assert reasons and any(reason in r for r in reasons), reasons


# --- generation with simulated models -----------------------------------------------------


class FakeModel:
    """SIMULATED provider: returns a fixed structured answer and fixed usage."""

    def __init__(self, payload, model="claude-opus-5-5", name=None, fail=False):
        self.payload, self.model, self.fail = payload, model, fail
        self.name = name or f"simulado:{model}"
        self.calls = []

    def complete_json(self, system, user, schema, name):
        self.calls.append({"system": system, "user": user, "schema": schema, "name": name})
        if self.fail:
            raise LLMError("Proveedor simulado no disponible.")
        text = self.payload if isinstance(self.payload, str) else json.dumps(self.payload(user) if callable(self.payload) else self.payload)
        return Completion(text, self.model, 12.5, input_tokens=1000, output_tokens=200)


def test_generation_keeps_grounded_claims_and_logs_metrics(context):
    good = _alias(context, "cambio:empresa-x:c1..c2:empresa:P05")
    model = FakeModel({"claims": [
        {"evidence": [good], "text": "Podría haber objetivos difíciles de cumplir siguiendo las normas (P05).", "kind": "hipotesis"},
        {"evidence": [good], "text": "Los objetivos causan el descenso de P05.", "kind": "hipotesis"},
    ], "abstain": False, "reason": ""})
    result = generate(model, "sistema", "tarea", context)
    assert [c.accepted for c in result.claims] == [True, False]
    assert result.claims[0].evidence == ["cambio:empresa-x:c1..c2:empresa:P05"]
    [run] = result.metrics
    assert run["input_tokens"] == 1000 and run["output_tokens"] == 200 and run["latency_ms"] == 12.5
    assert run["cost_usd"] == pytest.approx((1000 * 4 + 200 * 20) / 1e6)
    assert model.calls[0]["name"] == "grounded_claims" and "[E1]" in model.calls[0]["user"]


def test_costs_are_reported_only_when_known():
    local = metrics(Completion("", "qwen2.5:3b-instruct", 5, 10, 10), "ollama:qwen2.5:3b-instruct", "generacion")
    unknown = metrics(Completion("", "gpt-desconocido", 5, 10, 10), "openai:gpt-desconocido", "generacion")
    assert local["cost_usd"] == 0.0 and unknown["cost_usd"] is None


def test_malformed_output_abstains(context):
    result = generate(FakeModel("esto no es JSON"), "sistema", "tarea", context)
    assert result.abstained and result.claims == []


def test_judge_can_reject_but_never_rescue(context):
    good = _alias(context, "cambio:empresa-x:c1..c2:empresa:P05")
    claims = {"claims": [
        {"evidence": [good], "text": "Podría haber objetivos difíciles de cumplir siguiendo las normas (P05).", "kind": "hipotesis"},
        {"evidence": [good], "text": "Es posible que la viabilidad (P05) dependa de los turnos.", "kind": "hipotesis"},
        {"evidence": [], "text": "Podría deberse a la falta de formación.", "kind": "hipotesis"},
    ], "abstain": False, "reason": ""}
    judge = FakeModel({"verdicts": [{"claim": 0, "supported": "parcial", "reason": "compatible"},
                                    {"claim": 1, "supported": "no", "reason": "los turnos no aparecen en la evidencia"},
                                    {"claim": 2, "supported": "si", "reason": ""}]}, name="juez-simulado")
    result = generate(FakeModel(claims), "sistema", "tarea", context, judge=judge)
    assert [c.accepted for c in result.claims] == [True, False, False]
    assert "turnos" in result.claims[1].reasons[-1] and [m["purpose"] for m in result.metrics] == ["generacion", "juez"]


# --- review flow --------------------------------------------------------------------------


@pytest.fixture(scope="module")
def database(tmp_path_factory):
    return pilot.generate(tmp_path_factory.mktemp("grounding") / "pilot.sqlite").path


def _client(database, generator, judge=None):
    return TestClient(create_app(database, generator=generator, judge=judge))


def call(client, method, path, user="consultora-e1", body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


def _opportunity(client):
    created = call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insights/import")
    listed = call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json()
    return next(i for i in listed if i["type"] == "oportunidad" and i["origin"] == "motor_estadistico")


def _answer_about_first_evidence(user_message):
    first = user_message.split("[E1]")[1].split("\n")[0]
    indicator = "P06" if "P06" in first else "P11" if "P11" in first else "la sancionabilidad"
    return {"claims": [
        {"evidence": ["E1"], "text": f"Podría ser que en {indicator} influyan expectativas poco claras sobre cómo actuar.", "kind": "hipotesis"},
        {"evidence": ["E1"], "text": "La empresa tiene un 90 % de riesgo de incumplimiento.", "kind": "hecho"},
    ], "abstain": False, "reason": ""}


def test_model_ideas_are_recorded_and_a_person_adds_the_chosen_one(database):
    model = FakeModel(_answer_about_first_evidence)
    with _client(database, model) as client:
        base = _opportunity(client)
        before = call(client, "GET", f"/companies/empresa-1/insights/{base['id']}").json()
        count = len(call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json())
        run = call(client, "POST", f"/companies/empresa-1/insights/{base['id']}/llm-hypotheses").json()
        assert run["mode"] == "llm" and run["created_insight_id"] is None
        assert [c["accepted"] for c in run["claims"]] == [True, False]
        assert run["claims"][0]["evidence_detail"][0]["company_id"] == "empresa-1"
        # The run changes nothing: no separate draft, same version.
        assert len(call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json()) == count
        assert call(client, "GET", f"/companies/empresa-1/insights/{base['id']}").json()["current_version"] == before["current_version"]
        adopt = f"/companies/empresa-1/insights/{base['id']}/llm-hypotheses/{run['run_id']}/adopt"
        assert call(client, "POST", adopt, body={"claim": 1, "base_version": before["current_version"]}).status_code == 422
        assert call(client, "POST", adopt, body={"claim": 7, "base_version": before["current_version"]}).status_code == 404
        added = call(client, "POST", adopt, body={"claim": 0, "base_version": before["current_version"]})
        assert added.status_code == 201
        detail = added.json()
        assert detail["current_version"] == before["current_version"] + 1 and detail["status"] in ("en_revision", "requiere_investigacion")
        assert detail["versions"][-1]["change_kind"] == "hipotesis_llm"
        added_idea = detail["content"]["hypotheses"][-1]
        assert added_idea["text"] == run["claims"][0]["text"] and added_idea["origin"] == "llm"
        assert detail["content"]["hypotheses"][:-1] == before["content"]["hypotheses"]  # earlier work kept
        assert detail["content"]["observation"] == before["content"]["observation"]  # facts stay the engine's
        again = call(client, "POST", adopt, body={"claim": 0, "base_version": detail["current_version"]})
        assert again.status_code == 409  # never twice
        runs = call(client, "GET", "/companies/empresa-1/llm-runs").json()
        assert runs["generator"] == model.name and runs["runs"][-1]["metrics"][0]["input_tokens"] == 1000
        assert "empresa-2" not in model.calls[-1]["user"]
        assert call(client, "POST", f"/companies/empresa-1/insights/{base['id']}/llm-hypotheses", "corporativo-e1").status_code == 403
        assert call(client, "POST", adopt, "corporativo-e1", {"claim": 0, "base_version": detail["current_version"]}).status_code == 403
        assert not call(client, "GET", "/companies/empresa-1/published-insights", "corporativo-e1").json()["insights"]


@pytest.mark.parametrize("generator", [None, FakeModel({}, fail=True)], ids=["sin-modelo", "modelo-caido"])
def test_without_a_model_the_deterministic_hypotheses_remain(database, generator):
    with _client(database, generator) as client:
        base = _opportunity(client)
        before = call(client, "GET", f"/companies/empresa-1/insights/{base['id']}").json()
        run = call(client, "POST", f"/companies/empresa-1/insights/{base['id']}/llm-hypotheses").json()
        assert run["mode"] == "determinista" and run["created_insight_id"] is None and run["reason"]
        detail = call(client, "GET", f"/companies/empresa-1/insights/{base['id']}").json()
        assert detail["content"]["hypotheses"] == before["content"]["hypotheses"]  # the engine's remain, untouched
        assert detail["current_version"] == before["current_version"]


def test_hypotheses_must_cite_a_company_result(database):
    def answer(user_message):
        public = next(line for line in user_message.splitlines() if "contexto público" in line or "factor asociado" in line)
        return {"claims": [{"evidence": [public.split("]")[0].lstrip("[")], "kind": "hipotesis",
                            "text": "Podría haber presión de tiempo en la sancionabilidad (P11)."}], "abstain": False, "reason": ""}

    with _client(database, FakeModel(answer)) as client:
        base = _opportunity(client)
        run = call(client, "POST", f"/companies/empresa-1/insights/{base['id']}/llm-hypotheses").json()
        assert run["created_insight_id"] is None
        assert any("resultado de la empresa" in r for r in run["claims"][0]["reasons"])


def test_nothing_is_stored_when_every_claim_fails(database):
    model = FakeModel({"claims": [{"evidence": ["E1"], "text": "Esto se debe a represalias.", "kind": "hipotesis"}],
                       "abstain": False, "reason": ""})
    with _client(database, model) as client:
        base = _opportunity(client)
        count = len(call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json())
        run = call(client, "POST", f"/companies/empresa-1/insights/{base['id']}/llm-hypotheses").json()
        assert run["created_insight_id"] is None and not run["claims"][0]["accepted"]
        assert len(call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json()) == count
