"""Statistical findings with verifiable evidence (add-consultancy-mvp 4.1)."""

import json
import re

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.findings import (
    SCHEMA_PATH,
    Finding,
    Resources,
    build_catalog,
    contract_schema,
    findings_report,
    holm,
    newcombe,
    pulse_id,
    verify_finding,
    wilson,
)
from cci.pulse import load_questionnaire

QUESTIONNAIRE = load_questionnaire()
RESOURCES = Resources.load()
CAMPAIGNS = [{"id": "c1", "label": "Primera"}, {"id": "c2", "label": "Segunda"}]


def _group(percents, n=200, status="published"):
    """A published group with every question at ``percents.get(id, 60)`` over ``n`` valid answers."""
    if status != "published":
        return {"status": status, "reason": "small_group"}
    questions = []
    for q in QUESTIONNAIRE.questions:
        strength = round(percents.get(q.id, 60) * n / 100)
        questions.append({"id": q.id, "dimension": q.dimension, "status": "published",
                          "strength_percent": strength / n * 100, "valid": n})
    dimensions = []
    for dimension, label in QUESTIONNAIRE.dimensions.items():
        members = [x for x in questions if x["dimension"] == dimension]
        pooled = sum(x["strength_percent"] * x["valid"] for x in members) / sum(x["valid"] for x in members)
        dimensions.append({"id": dimension, "label": label, "status": "published", "strength_percent": pooled})
    return {"status": "published", "responses": n, "questions": questions, "dimensions": dimensions}


def _output(company, areas=(), version="pulse-v2"):
    return {
        "questionnaire_version": version,
        "company": company,
        "areas": [{"id": area_id, "label": area_id.title(), **group} for area_id, group in areas],
    }


def _report(outputs, campaigns=CAMPAIGNS, company_id="empresa-x"):
    return findings_report(company_id, campaigns, outputs, campaigns[-1]["id"], QUESTIONNAIRE, RESOURCES)


def _of(report, finding_type, indicator=None):
    return [f for f in report["findings"] if f["type"] == finding_type and (indicator is None or f["indicator"]["id"] == indicator)]


# --- statistics ---------------------------------------------------------------------------


def test_wilson_and_newcombe_match_published_examples():
    low, high = wilson(0.5, 100)
    assert (round(low, 4), round(high, 4)) == (0.4038, 0.5962)
    # Newcombe (1998), example 56/70 against 48/80: 0.0524 to 0.3339.
    low, high = newcombe(48 / 80, 80, 56 / 70, 70)
    assert (round(low, 4), round(high, 4)) == (0.0524, 0.3339)


def test_holm_adjustment():
    assert holm({"a": 0.01, "b": 0.04, "c": 0.03}) == pytest.approx({"a": 0.03, "b": 0.06, "c": 0.06})


# --- findings -----------------------------------------------------------------------------


def test_drop_in_channel_confidence_is_a_cautious_finding():
    """Spec scenario: cites questions and campaigns, hypothesis as a possibility, no reprisal or cause."""
    report = _report([_output(_group({"P10": 80})), _output(_group({"P10": 50}))])
    [finding] = _of(report, "deterioro", "P10")
    assert finding["evidence"] == [
        pulse_id("empresa-x", "c1", "empresa", "P10"), pulse_id("empresa-x", "c2", "empresa", "P10"),
        "cambio:empresa-x:c1..c2:empresa:P10",
    ]
    assert "Primera" in finding["observation"] and "Segunda" in finding["observation"] and "-30,0 p.p." in finding["observation"]
    assert finding["hypotheses"] and all(re.search(r"\b(posible|podría|puede)", h["text"], re.I) for h in finding["hypotheses"])
    assert "Un descenso no demuestra represalias ni identifica causas." in finding["limitations"]
    assert "canales" in finding["client_questions"]
    assert finding["statistics"]["p_value_holm"] < 0.05


def test_strengths_and_opportunities_of_questions_and_blocks():
    report = _report([_output(_group({"P05": 30, "P06": 35, "P01": 90}))], campaigns=CAMPAIGNS[:1])
    assert {f["indicator"]["id"] for f in _of(report, "oportunidad")} == {"P05", "P06", "viabilidad"}
    assert {f["indicator"]["id"] for f in _of(report, "fortaleza")} == {"P01"}  # Claridad has one question: no duplicate
    assert report["compared_campaigns"] == [] and report["changes"] == []


def test_noise_is_not_a_finding_and_stability_needs_equivalence():
    small = _report([_output(_group({"P01": 60})), _output(_group({"P01": 64}))])
    assert not _of(small, "mejora", "P01")
    assert next(c for c in small["changes"] if c["indicator"]["id"] == "P01")["classification"] == "sin_cambio_concluyente"
    large = _report([_output(_group({}, n=20000)), _output(_group({}, n=20000))])
    assert {f["indicator"]["id"] for f in _of(large, "estabilidad")} >= {"P01", "P12"}


def test_different_questionnaire_versions_are_not_compared():
    report = _report([_output(_group({"P10": 80}), version="pulse-v1"), _output(_group({"P10": 50}))])
    assert report["compared_campaigns"] == [] and not _of(report, "deterioro")


def test_three_campaigns_compare_previous_and_first():
    campaigns = CAMPAIGNS + [{"id": "c3", "label": "Tercera"}]
    report = _report([_output(_group({"P09": 40})), _output(_group({"P09": 55})), _output(_group({"P09": 75}))], campaigns)
    assert {f["compared_campaign_id"] for f in _of(report, "mejora", "P09")} == {"c1", "c2"}


def test_divergent_area_against_the_rest_of_the_company():
    areas = [("ventas", _group({"P03": 30}, n=60)), ("resto", _group({"P03": 70}, n=140))]
    company = _group({"P03": (30 * 60 + 70 * 140) / 200})
    report = _report([_output(company, areas)], campaigns=CAMPAIGNS[:1])
    found = {f["population"]["id"]: f for f in _of(report, "divergencia", "P03")}
    assert set(found) == {"area.ventas", "area.resto"}  # with two areas, each diverges from the other
    finding = found["area.ventas"]
    assert finding["population"] == {"type": "area", "id": "area.ventas", "label": "el área Ventas"}
    assert finding["statistics"]["difference_vs_rest_points"] == pytest.approx(-40)


def test_protected_areas_never_appear():
    areas = [("pequena", _group({}, status="protected")), ("grande", _group({"P03": 20}, n=150))]
    report = _report([_output(_group({"P03": 25}), areas)], campaigns=CAMPAIGNS[:1])
    assert "pequena" not in json.dumps(report["findings"]) + json.dumps(report["priorities"])


def test_priorities_are_ordered_by_tier_then_strength():
    report = _report([_output(_group({"P05": 45, "P11": 70, "P06": 30})), _output(_group({"P05": 40, "P11": 45, "P06": 35}))])
    order = [p["indicator"]["id"] for p in report["priorities"]]
    assert order == ["P11", "P06", "P05"]  # P11 opportunity + deterioration; then opportunities by strength
    assert report["priorities"][0]["criteria"][1].startswith("deterioro")


def test_report_is_deterministic():
    outputs = [_output(_group({"P10": 80})), _output(_group({"P10": 50}))]
    assert _report(outputs) == _report(outputs)


def test_every_finding_cites_existing_evidence_with_its_denominator():
    outputs = [_output(_group({"P10": 80, "P05": 30})), _output(_group({"P10": 50, "P05": 30}))]
    report = _report(outputs)
    catalog = build_catalog("empresa-x", CAMPAIGNS, outputs, QUESTIONNAIRE, RESOURCES)
    assert report["findings"] and not report["rejected"]
    for finding in report["findings"]:
        assert finding["limitations"] and finding["status"] == "propuesto"
        for evidence_id in finding["evidence"]:
            evidence = catalog.evidence[evidence_id]
            assert evidence.company_id == "empresa-x"
            if evidence.kind == "indicador_pulse":
                assert evidence.denominator and f"n = {evidence.denominator}" in finding["observation"]


# --- external context ---------------------------------------------------------------------


def test_context_uses_only_pertinent_sources_and_never_compares():
    report = _report([_output(_group({"P10": 80, "P05": 30})), _output(_group({"P10": 50, "P05": 30}))])
    contexts = [c for f in report["findings"] for c in f["context"]]
    assert contexts
    cited = {e for c in contexts for e in c["evidence"]}
    assert not any(e.startswith("publico:b") or e.startswith("publico:c") or e.startswith("publico:d") for e in cited)
    assert report["context_policy"]["malaysia_sme_ethics"]["pertinent"] is False
    for context in contexts:
        assert "No es una correspondencia" in context["statement"] or "no estima ningún riesgo" in context["statement"]


def test_model_context_is_an_association_without_probabilities():
    report = _report([_output(_group({"P05": 30}))], campaigns=CAMPAIGNS[:1])
    [finding] = _of(report, "oportunidad", "P05")
    [model] = [c for c in finding["context"] if c["kind"] == "modelo"]
    assert "Presión de tiempo o sobrecarga" in model["statement"] and "asociación" in model["statement"]
    assert not re.search(r"\d", model["statement"].replace("2025", "").replace("P05", "").replace("P06", "").replace("harassment-v1", ""))
    assert not any(c["kind"] == "modelo" for f in _of(report, "fortaleza") for c in f["context"])


# --- verification -------------------------------------------------------------------------


@pytest.fixture
def verified():
    outputs = [_output(_group({"P10": 80}), [("pequena", _group({}, status="protected"))]),
               _output(_group({"P10": 50}), [("pequena", _group({}, status="protected"))])]
    report = _report(outputs)
    catalog = build_catalog("empresa-x", CAMPAIGNS, outputs, QUESTIONNAIRE, RESOURCES)
    return _of(report, "deterioro", "P10")[0], catalog


def _with(finding, **changes):
    return Finding.model_validate({**finding, **changes})


def test_valid_finding_passes(verified):
    finding, catalog = verified
    assert verify_finding(finding, catalog) == []


@pytest.mark.parametrize("evidence_id, reason", [
    ("pulse:empresa-x:c2:empresa:P99", "inexistente"),
    ("pulse:empresa-x:c2:area.pequena:P10", "protegido"),
])
def test_invented_or_protected_evidence_is_rejected(verified, evidence_id, reason):
    """Spec scenario: a nonexistent or protected reference discards the finding, with the reason."""
    finding, catalog = verified
    reasons = verify_finding(_with(finding, evidence=[*finding["evidence"], evidence_id]), catalog)
    assert reasons and reason in reasons[0] and evidence_id in reasons[0]


def test_evidence_of_another_company_is_rejected(verified):
    finding, catalog = verified
    assert "otra empresa" in verify_finding(_with(finding, company_id="empresa-y"), catalog)[0]


@pytest.mark.parametrize("text", [
    "La presión por resultados causa el descenso.",
    "El descenso se debe a represalias.",
    "El modelo predice acoso en esta área.",
    "Los mandos no escuchan.",
])
def test_hypotheses_must_be_possibilities_not_causes(verified, text):
    finding, catalog = verified
    assert verify_finding(_with(finding, hypotheses=[{"text": text}]), catalog)


def test_findings_without_limitation_or_evidence_break_the_contract(verified):
    finding, catalog = verified
    assert "contrato" in verify_finding({**finding, "limitations": []}, catalog)[0]
    assert "contrato" in verify_finding({**finding, "evidence": []}, catalog)[0]


def test_contract_schema_is_versioned():
    assert json.loads(SCHEMA_PATH.read_text(encoding="utf-8")) == json.loads(json.dumps(contract_schema()))


# --- API ----------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("findings") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def _get(client, path, user):
    return client.get(API_PREFIX + path, headers={DEMO_HEADER: user})


def test_api_findings_match_the_published_results(client):
    body = _get(client, "/companies/empresa-1/campaigns/2026-11/findings", "consultora-e1").json()
    results = _get(client, "/companies/empresa-1/campaigns/2026-11/results", "consultora-e1").json()
    assert body["compared_campaigns"] == ["2026-02", "2026-06"] and not body["rejected"]
    published = {q["id"]: q for q in results["company"]["questions"]}
    for finding in body["findings"]:
        Finding.model_validate(finding)
        if finding["type"] in ("fortaleza", "oportunidad") and finding["indicator"]["type"] == "pregunta":
            assert finding["statistics"]["strength_percent"] == published[finding["indicator"]["id"]]["strength_percent"]
    for priority in body["priorities"]:
        assert published[priority["indicator"]["id"]]["strength_percent"] == priority["strength_percent"]


def test_api_findings_are_reserved_to_the_consultancy(client):
    assert _get(client, "/companies/empresa-1/campaigns/2026-11/findings", "corporativo-e1").status_code == 403
    assert _get(client, "/companies/empresa-1/campaigns/2026-11/findings", "consultor-e2").status_code == 404
    assert _get(client, "/companies/empresa-2/campaigns/2026-10/findings", "consultor-e2").status_code == 200


def test_malaysia_stays_as_independent_evidence():
    """Kept in the catalogue, but never as a fact or automatic context about the company's staff."""
    outputs = [_output(_group({"P02": 30}))]
    catalog = build_catalog("empresa-x", CAMPAIGNS[:1], outputs, QUESTIONNAIRE, RESOURCES)
    malaysia = [e for e in catalog.evidence.values() if e.source and "Malaysian" in e.source]
    assert malaysia and all(e.independent and "Malasia" in e.scope for e in malaysia)
    report = _report(outputs, campaigns=CAMPAIGNS[:1])
    assert not any(e in {m.id for m in malaysia} for f in report["findings"] for c in f["context"] for e in c["evidence"])
