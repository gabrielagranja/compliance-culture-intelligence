"""Professional review, approval and publication of insights (add-consultancy-mvp 4.2)."""

import json

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.pulse import load_questionnaire as pilot_questionnaire
from cci.review import ReviewError

APPROVER = "alejandro"
COLLABORATOR = "consultora-e1"
CORPORATE = "corporativo-e1"
CAMPAIGN = "/companies/empresa-1/campaigns/2026-11"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    app = create_app(pilot.generate(tmp_path_factory.mktemp("review") / "pilot.sqlite").path)
    with TestClient(app) as client:
        yield client
    app.state.engine.dispose()


def call(client, method, path, user, body=None):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user}, json=body)


@pytest.fixture(scope="module")
def imported(client):
    first = call(client, "POST", f"{CAMPAIGN}/insights/import", COLLABORATOR).json()
    return first


def _insight(client, imported, index=0):
    return call(client, "GET", f"/companies/empresa-1/insights/{imported['created'][index]}", COLLABORATOR).json()


def _path(insight_id, action=""):
    return f"/companies/empresa-1/insights/{insight_id}" + (f"/{action}" if action else "")


def _published(client):
    return call(client, "GET", "/companies/empresa-1/published-insights", CORPORATE).json()["insights"]


# --- proposals ----------------------------------------------------------------------------


def test_engine_proposals_are_stored_once_as_drafts(client, imported):
    assert imported["created"] and not imported["rejected"]
    again = call(client, "POST", f"{CAMPAIGN}/insights/import", COLLABORATOR).json()
    assert again["created"] == [] and len(again["skipped"]) == len(imported["created"])
    listed = call(client, "GET", f"{CAMPAIGN}/insights", COLLABORATOR).json()
    assert {i["status"] for i in listed} <= {"propuesto", "en_revision", "requiere_investigacion", "aprobado", "descartado"}
    insight = _insight(client, imported)
    assert insight["origin"] == "motor_estadistico" and insight["versions"][0]["change_kind"] == "propuesta_automatica"


def test_list_carries_what_each_insight_measures_and_whether_a_person_retitled_it(client, imported):
    listed = {i["id"]: i for i in call(client, "GET", f"{CAMPAIGN}/insights", COLLABORATOR).json()}
    item = listed[imported["created"][0]]
    assert item["indicator"]["type"] in {"pregunta", "bloque"} and item["population"]["type"] in {"empresa", "area"}
    assert item["title_edited"] is False


def test_repeated_imports_log_each_rejected_proposal_once(client):
    store = client.app.state.review
    report = {"company_id": "empresa-1", "campaign": {"id": "2026-11"}, "findings": [],
              "rejected": [{"id": "prueba:rechazada", "reasons": ["sin evidencia"]}]}
    count = lambda: sum(1 for a in store.audit("empresa-1")
                        if a["action"] == "propuesta_rechazada" and a["detail"].get("source") == "prueba:rechazada")
    store.import_findings("consultora", report)
    store.import_findings("consultora", report)
    assert count() == 1


def test_detail_gives_the_wording_the_staff_read_only_when_it_is_certain(client, imported):
    from sqlalchemy import update
    store = client.app.state.review
    listed = call(client, "GET", f"{CAMPAIGN}/insights", COLLABORATOR).json()
    question = next(i for i in listed if i["indicator"]["type"] == "pregunta")
    detail = call(client, "GET", _path(question["id"]), COLLABORATOR).json()
    survey = detail["survey"]
    asked = next(q for q in pilot_questionnaire().questions if q.id == question["indicator"]["id"])
    assert survey["certain"] and survey["questions"] == [{"id": asked.id, "text": asked.text, "options": list(asked.options)}]
    assert survey["dimension"]["id"] == asked.dimension
    # A campaign answered with another questionnaire version: no text is offered rather than a guessed one.
    with store.engine.begin() as conn:
        conn.execute(update(pilot.campaigns).where(pilot.campaigns.c.company_id == "empresa-1",
                                                   pilot.campaigns.c.id == "2026-11").values(questionnaire_version="pulse-v1"))
    try:
        other = call(client, "GET", _path(question["id"]), COLLABORATOR).json()["survey"]
        assert other == {**other, "certain": False, "questions": [], "questionnaire_version": "pulse-v1"}
    finally:
        with store.engine.begin() as conn:
            conn.execute(update(pilot.campaigns).where(pilot.campaigns.c.company_id == "empresa-1",
                                                       pilot.campaigns.c.id == "2026-11").values(questionnaire_version=survey["questionnaire_version"]))


def test_detail_resolves_cited_values_thresholds_and_data_origin(client, imported):
    detail = call(client, "GET", _path(imported["created"][0]), COLLABORATOR).json()
    cited = detail["content"]["evidence"]
    assert [e["id"] for e in detail["evidence_detail"]] == cited  # only what the insight cites, as published
    first = detail["evidence_detail"][0]
    assert first["company_id"] == "empresa-1" and first["denominator"] >= 5
    assert detail["rules"]["status"] == "pendiente_de_decision" and detail["rules"]["opportunity_max_percent"] == 50.0
    assert detail["data_origins"] == ["pulse_simulated"]
    # One entry per context item, in order: its catalog sources and, for public or model context, the map it rests on.
    assert len(detail["context_detail"]) == len(detail["content"].get("context", []))
    for item, extra in zip(detail["content"].get("context", []), detail["context_detail"]):
        assert set(extra) == {"sources", "map_version", "map_status"}
        if item["kind"] in ("publico", "modelo"):
            assert extra["map_version"] and "pendiente de validar" in extra["map_status"].lower()
        else:
            assert extra["map_version"] is None and extra["map_status"] is None


def test_manual_insight_uses_the_same_evidence_check(client):
    body = {"title": "Lectura conjunta de viabilidad", "observation": "P05 y P06 se leen juntos en la revisión.",
            "evidence": ["pulse:empresa-1:2026-11:empresa:P05", "pulse:empresa-1:2026-11:empresa:P06"],
            "limitations": ["Lectura de la consultora pendiente de contrastar."],
            "hypotheses": ["Podría haber objetivos difíciles de cumplir con los medios actuales."],
            "recommendations": ["Revisar objetivos y medios con Operaciones."]}
    created = call(client, "POST", f"{CAMPAIGN}/insights", COLLABORATOR, body)
    assert created.status_code == 201
    insight = created.json()
    assert insight["origin"] == "manual" and insight["versions"][0]["change_kind"] == "creacion_manual"
    assert insight["content"]["hypotheses"][0]["origin"] == "manual"
    invented = call(client, "POST", f"{CAMPAIGN}/insights", COLLABORATOR, {**body, "evidence": ["pulse:empresa-1:2026-11:empresa:P99"]})
    assert invented.status_code == 422 and "inexistente" in invented.json()["reasons"][0]
    other = call(client, "POST", f"{CAMPAIGN}/insights", COLLABORATOR, {**body, "evidence": ["pulse:empresa-2:2026-10:empresa:P05"]})
    assert other.status_code == 422


def test_malaysia_is_independent_evidence_never_a_fact_about_staff(client, imported):
    insight = _insight(client, imported)
    as_fact = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR,
                   {"base_version": insight["current_version"], "add_evidence": ["publico:d3_consistent_with_values"]})
    assert as_fact.status_code == 422 and "independiente" in as_fact.json()["reasons"][0]
    context = {"kind": "independiente", "statement": "Visión de propietarios-gerentes de pymes de Malasia; no describe a la plantilla.",
               "evidence": ["publico:d3_consistent_with_values"]}
    edited = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR,
                  {"base_version": insight["current_version"], "add_context": [context]})
    assert edited.status_code == 201


def test_copilot_proposals_are_verified_drafts(client, imported):
    store = client.app.state.review
    content = {k: v for k, v in _insight(client, imported, 1)["original"].items()}
    content.update(id="llm:prueba", origin="llm", hypotheses=[{"text": "Podría deberse a la carga de trabajo.", "origin": "llm"}])
    insight_id = store.save_proposal("copiloto", content, change_kind="propuesta_llm")
    detail = store.detail("empresa-1", insight_id)
    assert detail["status"] == "propuesto" and detail["origin"] == "llm"
    with pytest.raises(ReviewError) as error:
        store.save_proposal("copiloto", {**content, "evidence": ["pulse:empresa-1:2026-11:empresa:P42"]}, change_kind="propuesta_llm")
    assert error.value.status == 422
    assert store.audit("empresa-1")[-1]["action"] == "propuesta_rechazada"


# --- editing ------------------------------------------------------------------------------


def test_editing_a_hypothesis_keeps_original_and_evidence(client, imported):
    insight = next(i for i in (_insight(client, imported, n) for n in range(len(imported["created"]))) if i["content"]["hypotheses"])
    kept = insight["content"]["hypotheses"][0]["text"]
    response = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR, {
        "base_version": insight["current_version"], "hypotheses": [kept, "Es posible que falte formación específica."],
        "recommendations": ["Contrastar en grupos de discusión."], "note": "Añado una hipótesis",
    })
    assert response.status_code == 201
    edited = response.json()
    assert edited["current_version"] == insight["current_version"] + 1
    assert edited["content"]["evidence"][: len(insight["original"]["evidence"])] == insight["original"]["evidence"]
    assert [h["origin"] for h in edited["content"]["hypotheses"]] == ["motor_estadistico", "manual"]
    assert edited["original"] == insight["original"] and edited["versions"][-1]["change_kind"] == "edicion_manual"
    stale = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR,
                 {"base_version": insight["current_version"], "title": "Otro título"})
    assert stale.status_code == 409


def test_causal_hypotheses_are_refused(client, imported):
    insight = _insight(client, imported, 2)
    response = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR,
                    {"base_version": insight["current_version"], "hypotheses": ["El descenso se debe a represalias."]})
    assert response.status_code == 422 and "causa" in response.json()["reasons"][0]


# --- approval and publication -------------------------------------------------------------


def test_only_the_approver_approves_and_publishes(client, imported):
    insight = _insight(client, imported, 3)
    version = insight["current_version"]
    assert call(client, "POST", _path(insight["id"], "approve"), COLLABORATOR, {"version": version}).status_code == 403
    assert call(client, "POST", _path(insight["id"], "approve"), CORPORATE, {"version": version}).status_code == 403
    assert call(client, "POST", _path(insight["id"], "approve"), APPROVER, {"version": version}).status_code == 200
    assert call(client, "POST", _path(insight["id"], "publish"), COLLABORATOR).status_code == 403
    assert call(client, "POST", _path(insight["id"], "publish"), APPROVER).status_code == 200


def test_approval_and_publication_are_separate(client, imported):
    insight = _insight(client, imported, 4)
    assert call(client, "POST", _path(insight["id"], "publish"), APPROVER).status_code == 409  # not approved
    call(client, "POST", _path(insight["id"], "approve"), APPROVER, {"version": insight["current_version"]})
    assert insight["id"] not in {p["insight_id"] for p in _published(client)}  # approved, not yet published
    call(client, "POST", _path(insight["id"], "publish"), APPROVER)
    assert insight["id"] in {p["insight_id"] for p in _published(client)}


def test_company_reads_only_frozen_published_versions(client, imported):
    insight = _insight(client, imported, 5)
    call(client, "POST", _path(insight["id"], "comments"), COLLABORATOR, {"text": "Comentario interno de revisión"})
    call(client, "POST", _path(insight["id"], "approve"), APPROVER, {"version": insight["current_version"]})
    call(client, "POST", _path(insight["id"], "publish"), APPROVER)
    edited = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR,
                  {"base_version": insight["current_version"], "title": "Título revisado tras publicar"}).json()
    assert edited["status"] == "en_revision" and edited["approved_version"] is None
    [snapshot] = [p for p in _published(client) if p["insight_id"] == insight["id"]]
    assert snapshot["version"] == insight["current_version"] and snapshot["title"] == insight["content"]["title"]
    assert snapshot["title_methodological"] is True  # nobody rewrote the engine's title
    text =json.dumps(_published(client), ensure_ascii=False)
    assert "Comentario interno" not in text and "versions" not in text and "original" not in text
    assert all(e["company_id"] in (None, "empresa-1") for p in _published(client) for e in p["evidence"].values() if "company_id" in e)
    call(client, "POST", _path(insight["id"], "approve"), APPROVER, {"version": edited["current_version"]})
    call(client, "POST", _path(insight["id"], "publish"), APPROVER)
    [snapshot] = [p for p in _published(client) if p["insight_id"] == insight["id"]]
    assert snapshot["title"] == "Título revisado tras publicar" and snapshot["title_methodological"] is False


def test_company_cannot_reach_drafts_or_history(client, imported):
    insight_id = imported["created"][0]
    for method, path in (("GET", _path(insight_id)), ("GET", f"{CAMPAIGN}/insights"), ("GET", "/companies/empresa-1/audit"),
                         ("POST", f"{CAMPAIGN}/insights/import")):
        assert call(client, method, path, CORPORATE).status_code == 403
    assert call(client, "GET", "/companies/empresa-1/published-insights", "corporativo-e2").status_code == 404


def test_states_and_discarded_insights(client, imported):
    insight = _insight(client, imported, 6)
    version = insight["current_version"]
    call(client, "POST", _path(insight["id"], "status"), COLLABORATOR, {"status": "requiere_investigacion", "base_version": version})
    assert call(client, "POST", _path(insight["id"], "approve"), APPROVER, {"version": version}).status_code == 409
    assert call(client, "POST", _path(insight["id"], "status"), COLLABORATOR, {"status": "aprobado", "base_version": version}).status_code == 422
    status = _path(insight["id"], "status")
    # Collaborators propose the discard, with a justification; only the approver discards for good.
    assert call(client, "POST", status, COLLABORATOR, {"status": "descartado", "base_version": version}).status_code == 403
    assert call(client, "POST", status, COLLABORATOR, {"status": "descarte_propuesto", "base_version": version}).status_code == 422
    proposed = call(client, "POST", status, COLLABORATOR,
                    {"status": "descarte_propuesto", "base_version": version, "note": "Duplica otro hallazgo"}).json()
    assert proposed["status"] == "descarte_propuesto"
    discarded = call(client, "POST", status, APPROVER, {"status": "descartado", "base_version": version, "note": "Duplicado"}).json()
    assert discarded["status"] == "descartado"
    assert call(client, "POST", status, COLLABORATOR, {"status": "en_revision", "base_version": version}).status_code == 403
    assert call(client, "POST", _path(insight["id"], "publish"), APPROVER).status_code == 409
    assert insight["id"] not in {p["insight_id"] for p in _published(client)}
    log = [a for a in call(client, "GET", "/companies/empresa-1/audit", COLLABORATOR).json() if a["insight_id"] == insight["id"]]
    changes = [a for a in log if a["action"] == "cambiar_estado"]
    assert changes[-2]["user"] == COLLABORATOR and changes[-2]["detail"]["note"] == "Duplica otro hallazgo"
    assert changes[-1]["user"] == APPROVER and changes[-1]["detail"]["status"] == "descartado"
    assert any(a["action"] == "accion_denegada" and a["detail"]["requested"] == "descartar" for a in log)


def test_published_insight_must_be_withdrawn_before_discarding(client, imported):
    insight = _insight(client, imported, 3)  # published in an earlier test
    detail = call(client, "GET", _path(insight["id"]), APPROVER).json()
    assert detail["published_version"] is not None
    assert call(client, "POST", _path(insight["id"], "status"), APPROVER,
                {"status": "descartado", "base_version": detail["current_version"]}).status_code == 409
    assert call(client, "POST", _path(insight["id"], "withdraw"), COLLABORATOR).status_code == 403
    assert call(client, "POST", _path(insight["id"], "withdraw"), APPROVER).status_code == 200
    assert insight["id"] not in {p["insight_id"] for p in _published(client)}


def test_grouping_keeps_each_insight_evidence(client, imported):
    a, b = _insight(client, imported, 7), _insight(client, imported, 8)
    response = call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insight-groups", COLLABORATOR,
                    {"title": "Viabilidad y presión por resultados", "insight_ids": [a["id"], b["id"]]})
    assert response.status_code == 201
    detail = call(client, "GET", _path(a["id"]), COLLABORATOR).json()
    assert detail["group"]["insight_ids"] == sorted([a["id"], b["id"]])
    assert set(a["content"]["evidence"]) | set(b["content"]["evidence"]) == set(detail["group"]["evidence"])
    assert detail["content"]["evidence"] == a["content"]["evidence"]
    call(client, "POST", _path(a["id"], "approve"), APPROVER, {"version": a["current_version"]})
    call(client, "POST", _path(a["id"], "publish"), APPROVER)
    [snapshot] = [p for p in _published(client) if p["insight_id"] == a["id"]]
    assert snapshot["group"] == "Viabilidad y presión por resultados"


def test_audit_log_records_user_date_action_and_version(client, imported):
    log = call(client, "GET", "/companies/empresa-1/audit", APPROVER).json()
    actions = {entry["action"] for entry in log}
    assert {"crear", "editar", "observacion", "cambiar_estado", "aprobar", "publicar", "agrupar", "retirar_publicacion",
            "accion_denegada", "propuesta_rechazada"} <= actions
    denied = [e for e in log if e["action"] == "accion_denegada"]
    assert {e["user"] for e in denied} == {COLLABORATOR} and {e["detail"]["requested"] for e in denied} >= {"aprobar", "publicar"}
    for entry in log:
        assert entry["user"] and entry["at"].endswith("+00:00") and entry["action"]
    approvals = [e for e in log if e["action"] in ("aprobar", "publicar")]
    assert approvals and all(e["user"] == APPROVER and e["version"] for e in approvals)


# --- recommendations naming groups without area backing (#94) -----------------------------

GROUP_RECOMMENDATION = "Revisar con los mandos los recursos y plazos de los equipos con menor valoración."


def _company_level(client, imported):
    """An untouched insight whose evidence is about the whole company only."""
    for index in reversed(range(len(imported["created"]))):
        insight = _insight(client, imported, index)
        populations = [e["population"]["type"] for e in insight["evidence_detail"] if e.get("population")]
        if insight["status"] == "propuesto" and populations and set(populations) == {"empresa"}:
            return insight
    pytest.fail("No company-level insight to test with.")


def test_a_flagged_recommendation_is_published_only_after_the_publisher_confirms_it(client, imported):
    insight = _company_level(client, imported)
    edited = call(client, "POST", _path(insight["id"], "versions"), COLLABORATOR, {
        "base_version": insight["current_version"], "recommendations": [GROUP_RECOMMENDATION, "Formar en el canal de consultas."]}).json()
    call(client, "POST", _path(insight["id"], "approve"), APPROVER, {"version": edited["current_version"]})
    check = call(client, "GET", _path(insight["id"]), APPROVER).json()["publish_check"]
    # Only the recommendation naming a group is flagged, and the check says it is orientative, not a guarantee.
    assert check["flagged_recommendations"] == [GROUP_RECOMMENDATION]
    assert "orientativo" in check["notice"] and "no es una garantía de privacidad" in check["notice"].lower()
    # Without the confirmation (or confirming another text) nothing is published.
    refused = call(client, "POST", _path(insight["id"], "publish"), APPROVER)
    assert refused.status_code == 409 and refused.json()["reasons"] == [GROUP_RECOMMENDATION]
    other = call(client, "POST", _path(insight["id"], "publish"), APPROVER, {"reviewed_recommendations": ["Otro texto"]})
    assert other.status_code == 409
    assert insight["id"] not in {p["insight_id"] for p in _published(client)}
    # Permissions do not change: a collaborator cannot publish, even confirming.
    assert call(client, "POST", _path(insight["id"], "publish"), COLLABORATOR,
                {"reviewed_recommendations": [GROUP_RECOMMENDATION]}).status_code == 403
    # Confirmed: published as approved, with the text untouched, and the confirmation in the audit log.
    done = call(client, "POST", _path(insight["id"], "publish"), APPROVER, {"reviewed_recommendations": [GROUP_RECOMMENDATION]})
    assert done.status_code == 200
    [snapshot] = [p for p in _published(client) if p["insight_id"] == insight["id"]]
    assert snapshot["recommendations"] == [GROUP_RECOMMENDATION, "Formar en el canal de consultas."]
    assert "flagged" not in json.dumps(snapshot) and "orientativo" not in json.dumps(snapshot, ensure_ascii=False)
    log = [a for a in call(client, "GET", "/companies/empresa-1/audit", APPROVER).json() if a["insight_id"] == insight["id"]]
    [confirmed] = [a for a in log if a["action"] == "confirmar_recomendaciones_senaladas"]
    assert confirmed["user"] == APPROVER and confirmed["version"] == edited["current_version"]
    assert confirmed["detail"] == {"recommendations": [GROUP_RECOMMENDATION], "detector": "orientativo"}
    assert log.index(confirmed) < log.index(next(a for a in log if a["action"] == "publicar"))
    call(client, "POST", _path(insight["id"], "withdraw"), APPROVER)


def test_the_group_detector_matches_whole_words_and_trusts_only_published_area_results():
    from cci.findings import Catalog, Evidence, Population
    from cci.group_scope import flagged_recommendations

    def evidence(population_type, kind="indicador_pulse"):
        return Evidence(id="e", kind=kind, measure="porcentaje_favorable",
                        population=Population(type=population_type, id="x", label="x"))

    texts = ["Hablar con los equipos.", "Revisar las Áreas comerciales.", "Mejorar el equipamiento.", "Revisar los objetivos."]
    content = {"evidence": ["e"], "recommendations": [{"text": t} for t in texts]}
    assert flagged_recommendations(content, Catalog({"e": evidence("empresa")}, {})) == texts[:2]
    assert flagged_recommendations(content, Catalog({"e": evidence("area")}, {})) == []
    # External sources never back a statement about the company's own groups.
    assert flagged_recommendations(content, Catalog({"e": evidence("area", "indicador_publico")}, {})) == texts[:2]
