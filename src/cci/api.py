"""Consultancy API (OpenSpec change ``add-consultancy-mvp``, increment 1; ADR 0005).

Every route that returns company data authorises the request in the server
from the demo identity, never from what the interface shows or hides:

- ``consultor``: the companies of their portfolio, including campaign results
  and the review of insights; approving and publishing also need the
  ``aprobar`` and ``publicar`` permissions (``cci.review``);
- ``corporativo``: their own company, and only what has been expressly
  published (``/published-insights``); never drafts, history or comments;
- ``empleado``: no company data and nothing to do with the identity: the Pulse is
  answered only through the campaign's anonymous link, which carries no identity.

A resource of a company the user cannot access is answered exactly like a
missing one (404), so the API does not reveal whether it exists.

The identity is a **demo identity** sent in the ``X-Demo-User`` header. It is
not production authentication and every response says so.
"""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any, Literal, Mapping

from fastapi import Body, Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import Engine, select

from cci import pilot
from cci.action_catalog import ActionCatalog
from cci.analytics import campaign_evolution
from cci.findings import FINDING_RULES, Resources, build_catalog, findings_report
from cci.review import ReviewError, Reviewer, ReviewStore
from cci import hypotheses
from cci.actions import ActionStore
from cci.portal import PortalStore
from cci.campaign_report import ReportStore
from cci.assistant import Assistant, AssistantError
from cci.copilot import Copilot
from cci.company_logo import CompanyLogos
from cci.pulse_campaign import CLOSED, DRAFT, OPEN, PRIVACY_NOTICE, TEXTS, PulseCampaigns
from cci.privacy import PRIVACY_RULES, PrivacyRules
from cci.segmentation import align_across_campaigns, crossing
from cci.pulse import UNSPECIFIED, aggregate, load_questionnaire
from cci.storage import Origin

API_PREFIX = "/api/v1"
DEMO_HEADER = "X-Demo-User"
DEMO_NOTICE = "Identidad de demostración: selecciona un usuario ficticio; no es autenticación de producción."
NOT_FOUND = "Recurso no encontrado."


@dataclass(frozen=True)
class DemoUser:
    id: str
    label: str
    role: str
    company_id: str | None
    portfolio: frozenset[str]
    permissions: frozenset[str] = frozenset()

    def reviewer(self) -> Reviewer:
        return Reviewer(self.id, self.permissions)

    def companies(self) -> frozenset[str]:
        """Companies whose data this user may read."""
        if self.role == "consultor":
            return self.portfolio
        if self.role == "corporativo" and self.company_id:
            return frozenset({self.company_id})
        return frozenset()


class Me(BaseModel):
    id: str
    label: str
    role: str
    company_id: str | None
    permissions: list[str] = Field(default_factory=list)  # for the interface only; the server checks every action
    identity: str = "demo"
    notice: str = DEMO_NOTICE


class DemoUserOut(BaseModel):
    id: str
    label: str
    role: str
    permissions: list[str] = Field(default_factory=list)  # to describe each profile; the server checks every action


class CompanyOut(BaseModel):
    id: str
    name: str
    origin: str


class AreaOut(BaseModel):
    id: str
    label: str


class CompanyDetail(CompanyOut):
    areas: list[AreaOut]


class CampaignOut(BaseModel):
    id: str
    label: str
    questionnaire_version: str
    status: str


class ManualInsight(BaseModel):
    title: str
    observation: str
    evidence: list[str]
    limitations: list[str]
    hypotheses: list[str] = Field(default_factory=list)
    interventions: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    context: list[dict[str, Any]] = Field(default_factory=list)


class InsightEdit(BaseModel):
    base_version: int
    note: str = ""
    title: str | None = None
    observation: str | None = None
    hypotheses: list[str] | None = None
    limitations: list[str] | None = None
    interventions: list[str] | None = None
    recommendations: list[str] | None = None
    add_evidence: list[str] = Field(default_factory=list)
    add_context: list[dict[str, Any]] = Field(default_factory=list)


class StatusChange(BaseModel):
    status: Literal["propuesto", "en_revision", "requiere_investigacion", "descarte_propuesto", "descartado"]
    base_version: int
    note: str = ""


class AdoptIdea(BaseModel):
    claim: int
    base_version: int


class Approval(BaseModel):
    version: int
    note: str = ""


class CommentIn(BaseModel):
    text: str


class GroupIn(BaseModel):
    title: str
    insight_ids: list[int]


class ActionIn(BaseModel):
    recommendation: int
    title: str
    owner: str
    priority: Literal["alta", "media", "baja"]
    due_date: str
    description: str = ""
    evidence: list[str] = Field(default_factory=list)


class ActionUpdate(BaseModel):
    base_revision: int
    note: str = ""
    title: str | None = None
    description: str | None = None
    owner: str | None = None
    priority: Literal["alta", "media", "baja"] | None = None
    due_date: str | None = None
    status: Literal["pendiente", "en_curso", "bloqueada", "cancelacion_propuesta", "completada", "cancelada"] | None = None


class ActionApproval(BaseModel):
    revision: int
    note: str = ""


class CopilotQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=600)


class LogoIn(BaseModel):
    data_url: str = Field(max_length=500_000)


class CampaignIn(BaseModel):
    id: str
    label: str


class CustomQuestionIn(BaseModel):
    """A question of the company's own; it never enters the indicators."""

    model_config = {"extra": "forbid"}
    text: str
    kind: Literal["escala", "abierta"]


class CampaignSettingsIn(BaseModel):
    """The campaign's texts and questions. Changing an official question takes it out of the figures (REQ-27)."""

    model_config = {"extra": "forbid"}
    label: str | None = None
    welcome: str | None = None
    closes_on: str | None = None
    # Rewritten texts; an empty string goes back to the official one.
    introduction: str | None = None
    open_question: str | None = None
    thanks: str | None = None
    # The company's own questions, replaced as a whole; an empty list removes them.
    custom_questions: list[CustomQuestionIn] | None = None
    # Official questions changed in this campaign, replaced as a whole: a text rewrites one, null removes it.
    base_changes: dict[str, str | None] | None = None
    # Open campaign: the version being edited; a change publishes the next one (#93).
    expected_version: int | None = None


class ReportSelectionIn(BaseModel):
    """What a report version includes, among what is already published (#95); never adds unpublished material."""

    model_config = {"extra": "forbid"}
    insight_ids: list[int] | None = None
    include_results: bool = True
    include_evolution: bool = True
    include_actions: bool = True
    note: str = ""


PORTAL_NOTICE = "Contenido revisado y publicado por Ethical Strategists."
SIMULATED_NOTICE = "Datos simulados: no corresponden a ninguna empresa real."


class PublishBody(BaseModel):
    """The flagged recommendations the publisher confirms having reviewed, as their exact texts."""

    reviewed_recommendations: list[str] = Field(default_factory=list, max_length=50)


class ResultsSelection(BaseModel):
    dimensions: list[str] = Field(min_length=1)
    include_areas: bool = False
    include_evolution: bool = True
    note: str = ""


def create_app(database: Path, rules: PrivacyRules = PRIVACY_RULES, generator: Any = None, judge: Any = None,
               copilot_generator: Any = None) -> FastAPI:
    """``generator`` (and optionally ``judge``) is a checked adapter of ``cci.llm`` for model
    hypotheses (task 4.3); without it the deterministic hypotheses of the engine are kept."""
    if not Path(database).is_file():
        raise pilot.PilotError(f"Pilot database not found: {database}. Generate it with: uv run cci pilot")
    engine: Engine = pilot.connect(database)
    questionnaire = load_questionnaire()
    resources = Resources.load()
    app = FastAPI(title="Compliance Culture Intelligence API (demo)", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def _headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Demo-Identity"] = "true"
        return response

    @app.exception_handler(HTTPException)
    async def _errors(_request: Request, exc: HTTPException):
        return JSONResponse({"error": exc.detail}, status_code=exc.status_code)

    @app.exception_handler(ReviewError)
    async def _review_errors(_request: Request, exc: ReviewError):
        body: dict[str, Any] = {"error": exc.message}
        if exc.reasons:
            body["reasons"] = exc.reasons
        return JSONResponse(body, status_code=exc.status)

    # --- identity -------------------------------------------------------------------------

    def current_user(x_demo_user: Annotated[str | None, Header(alias=DEMO_HEADER)] = None) -> DemoUser:
        if not x_demo_user:
            raise HTTPException(401, f"Falta la identidad de demostración ({DEMO_HEADER}).")
        with engine.connect() as conn:
            row = conn.execute(select(pilot.users).where(pilot.users.c.id == x_demo_user)).first()
            if row is None:
                raise HTTPException(401, "Identidad de demostración desconocida.")
            owned = conn.execute(select(pilot.portfolio.c.company_id).where(pilot.portfolio.c.user_id == row.id)).scalars()
            permissions = frozenset(p for p in (row.permissions or "").split(",") if p)
            return DemoUser(row.id, row.label, row.role, row.company_id, frozenset(owned), permissions)

    User = Annotated[DemoUser, Depends(current_user)]

    def company_for(company_id: str, user: DemoUser) -> Any:
        """The company row if the user may read it; otherwise the same 404 as a missing one."""
        if company_id not in user.companies():
            raise HTTPException(404, NOT_FOUND)
        with engine.connect() as conn:
            row = conn.execute(select(pilot.companies).where(pilot.companies.c.id == company_id)).first()
        if row is None:
            raise HTTPException(404, NOT_FOUND)
        return row

    def campaign_for(company_id: str, campaign_id: str, user: DemoUser) -> Any:
        company_for(company_id, user)
        with engine.connect() as conn:
            row = conn.execute(
                select(pilot.campaigns).where(
                    pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id
                )
            ).first()
        if row is None:
            raise HTTPException(404, NOT_FOUND)
        if row.status == DRAFT:
            raise HTTPException(409, "La campaña es un borrador: aún no recoge respuestas.")
        if row.status != CLOSED:
            raise HTTPException(409, "La campaña sigue abierta: sus resultados se calculan al cerrarla.")
        return row

    # --- routes ---------------------------------------------------------------------------

    @app.get(f"{API_PREFIX}/health")
    def health() -> dict[str, Any]:
        with engine.connect() as conn:
            meta = pilot.generation_metadata(conn)
        return {"status": "ok", "scenario_version": meta.get("scenario_version"), "identity": "demo"}

    @app.get(f"{API_PREFIX}/demo-users", response_model=list[DemoUserOut])
    def demo_users() -> list[DemoUserOut]:
        """Fictitious identities for the demo selector. Not a login."""
        with engine.connect() as conn:
            rows = conn.execute(select(pilot.users).order_by(pilot.users.c.id)).all()
        return [DemoUserOut(id=r.id, label=r.label, role=r.role,
                            permissions=sorted(p for p in (r.permissions or "").split(",") if p)) for r in rows]

    @app.get(f"{API_PREFIX}/me", response_model=Me)
    def me(user: User) -> Me:
        return Me(id=user.id, label=user.label, role=user.role, company_id=user.company_id,
                  permissions=sorted(user.permissions))

    @app.get(f"{API_PREFIX}/companies", response_model=list[CompanyOut])
    def list_companies(user: User) -> list[CompanyOut]:
        allowed = sorted(user.companies())
        with engine.connect() as conn:
            rows = conn.execute(select(pilot.companies).where(pilot.companies.c.id.in_(allowed)).order_by(pilot.companies.c.id)).all()
        return [CompanyOut(id=r.id, name=r.name, origin=r.origin) for r in rows]

    @app.get(f"{API_PREFIX}/companies/{{company_id}}", response_model=CompanyDetail)
    def get_company(company_id: str, user: User) -> CompanyDetail:
        row = company_for(company_id, user)
        with engine.connect() as conn:
            area_rows = conn.execute(
                select(pilot.areas).where(pilot.areas.c.company_id == company_id, pilot.areas.c.id != UNSPECIFIED)
                .order_by(pilot.areas.c.position)
            ).all()
        return CompanyDetail(id=row.id, name=row.name, origin=row.origin, areas=[AreaOut(id=a.id, label=a.label) for a in area_rows])

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/campaigns", response_model=list[CampaignOut])
    def list_campaigns(company_id: str, user: User) -> list[CampaignOut]:
        company_for(company_id, user)
        with engine.connect() as conn:
            rows = conn.execute(
                select(pilot.campaigns).where(pilot.campaigns.c.company_id == company_id).order_by(pilot.campaigns.c.id)
            ).all()
        # A draft is the consultancy's work in progress: the company does not see it.
        if user.role != "consultor":
            rows = [r for r in rows if r.status != DRAFT]
        return [CampaignOut(id=r.id, label=r.label, questionnaire_version=r.questionnaire_version, status=r.status) for r in rows]

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/results")
    def campaign_results(company_id: str, campaign_id: str, user: User) -> dict[str, Any]:
        """Aggregated, protected results: the Pulse calculation with the central privacy rules."""
        campaign = campaign_for(company_id, campaign_id, user)
        if user.role != "consultor":
            raise HTTPException(403, "Los resultados de la campaña aún no están publicados para la empresa.")
        with engine.connect() as conn:
            frame, campaign_areas = pilot.campaign_frame(conn, company_id, campaign_id, questionnaire)
        output = aggregate(frame, questionnaire, campaign_areas, rules=rules,
                           excluded=pulse_campaigns.excluded(company_id, campaign_id))
        output["campaign"] = {"company_id": company_id, "id": campaign.id, "label": campaign.label}
        output["synthetic_notice"] = "Datos sintéticos de un escenario diseñado; no describen ninguna organización real."
        return output

    def campaign_outputs(conn, company_id: str) -> tuple[list[Any], list[dict[str, Any]]]:
        """Every campaign of the company, in order, with its protected aggregated output."""
        rows = conn.execute(
            select(pilot.campaigns).where(pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.status == CLOSED)
            .order_by(pilot.campaigns.c.id)
        ).all()
        outputs = []
        for row in rows:
            frame, campaign_areas = pilot.campaign_frame(conn, company_id, row.id, questionnaire)
            outputs.append(aggregate(frame, questionnaire, campaign_areas, rules=rules,
                                     excluded=pulse_campaigns.excluded(company_id, row.id)))
        return rows, outputs

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/evolution")
    def evolution(company_id: str, user: User) -> dict[str, Any]:
        """Aggregated comparison of the company's campaigns, from their protected outputs."""
        company_for(company_id, user)
        if user.role != "consultor":
            raise HTTPException(403, "La evolución entre campañas aún no está publicada para la empresa.")
        with engine.connect() as conn:
            rows, outputs = campaign_outputs(conn, company_id)
            meta = pilot.generation_metadata(conn)
        if not rows:
            raise HTTPException(404, NOT_FOUND)
        result = campaign_evolution([{"id": r.id, "label": r.label} for r in rows], outputs)
        result["scenario"] = {
            "designed": True,
            "declared_trends": json.loads(meta.get("dimension_trends", "{}")),
            "notice": "Datos sintéticos y tendencia diseñada en el escenario del piloto: no son hallazgos reales.",
        }
        return result

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/findings")
    def campaign_findings(company_id: str, campaign_id: str, user: User) -> dict[str, Any]:
        """Proposed findings and priorities, verified against published evidence; consultancy only."""
        campaign_for(company_id, campaign_id, user)
        if user.role != "consultor":
            raise HTTPException(403, "Los hallazgos propuestos solo los ve la consultora hasta su revisión y publicación.")
        with engine.connect() as conn:
            rows, outputs = campaign_outputs(conn, company_id)
        campaigns = [{"id": r.id, "label": r.label} for r in rows]
        report = findings_report(company_id, campaigns, outputs, campaign_id, questionnaire, resources)
        report["synthetic_notice"] = "Datos sintéticos de un escenario diseñado; no describen ninguna organización real."
        return report

    # --- review, approval and publication (task 4.2) --------------------------------------

    def catalog_for(company_id: str, _campaign_id: str):
        with engine.connect() as conn:
            rows, outputs = campaign_outputs(conn, company_id)
        return build_catalog(company_id, [{"id": r.id, "label": r.label} for r in rows], outputs, questionnaire, resources)

    store = ReviewStore(engine, catalog_for)
    plans = ActionStore(store)
    portal = PortalStore(store)
    reports = ReportStore(store)

    def readable_company(company_id: str, user: User) -> DemoUser:
        """Runs before the body is read: another company's resource is a 404, like a missing one."""
        company_for(company_id, user)
        return user

    def consultancy(company_id: str, user: User) -> DemoUser:
        readable_company(company_id, user)
        if user.role != "consultor":
            raise HTTPException(403, "La revisión de hallazgos es exclusiva de la consultora.")
        return user

    Consultant = Annotated[DemoUser, Depends(consultancy)]
    Reader = Annotated[DemoUser, Depends(readable_company)]
    insights_path = f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/insights"
    insight_path = f"{API_PREFIX}/companies/{{company_id}}/insights/{{insight_id}}"

    @app.post(f"{insights_path}/import")
    def import_insights(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        """Store the engine's proposals of the campaign as drafts (once)."""
        campaign_for(company_id, campaign_id, user)
        with engine.connect() as conn:
            rows, outputs = campaign_outputs(conn, company_id)
        campaigns = [{"id": r.id, "label": r.label} for r in rows]
        report = findings_report(company_id, campaigns, outputs, campaign_id, questionnaire, resources)
        return store.import_findings(user.id, report)

    @app.get(insights_path)
    def list_insights(company_id: str, campaign_id: str, user: Consultant) -> list[dict[str, Any]]:
        campaign_for(company_id, campaign_id, user)
        return store.list(company_id, campaign_id)

    @app.post(insights_path, status_code=201)
    def create_insight(company_id: str, campaign_id: str, body: ManualInsight, user: Consultant) -> dict[str, Any]:
        campaign_for(company_id, campaign_id, user)
        insight_id = store.create_manual(user.id, company_id, campaign_id, body.model_dump())
        return store.detail(company_id, insight_id)

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/insight-groups", status_code=201)
    def group_insights(company_id: str, campaign_id: str, body: GroupIn, user: Consultant) -> dict[str, Any]:
        campaign_for(company_id, campaign_id, user)
        return {"id": store.group(user.id, company_id, campaign_id, body.title, body.insight_ids)}

    def survey_wording(company_id: str, campaign_id: str, indicator: Mapping[str, Any] | None) -> dict[str, Any] | None:
        """What the staff read for the insight's question or block, in its campaign's questionnaire version.

        The twelve official questions are never personalised (only the welcome, introduction, open question,
        closing text and the company's own questions are, and those never feed findings), so the campaign's
        questionnaire version decides the wording. Only the version loaded here is known: for any other the
        text is left out rather than guessed."""
        if not indicator or indicator.get("type") not in ("pregunta", "bloque"):
            return None
        with engine.connect() as conn:
            row = conn.execute(select(pilot.campaigns.c.questionnaire_version).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id)).first()
        version = row.questionnaire_version if row else None
        if indicator["type"] == "pregunta":
            asked = [q for q in questionnaire.questions if q.id == indicator["id"]]
        else:
            asked = list(questionnaire.questions_of(str(indicator["id"])))
        dimension = asked[0].dimension if asked else (indicator["id"] if indicator["type"] == "bloque" else None)
        certain = bool(version) and version == questionnaire.version and bool(asked)
        return {
            "questionnaire_version": version,
            "available_version": questionnaire.version,
            "certain": certain,
            "dimension": {"id": dimension, "label": questionnaire.dimensions.get(dimension, "")} if dimension else None,
            "questions": [{"id": q.id, "text": q.text, "options": list(q.options)} for q in asked] if certain else [],
        }

    @app.get(insight_path)
    def get_insight(company_id: str, insight_id: int, user: Consultant) -> dict[str, Any]:
        detail = store.detail(company_id, insight_id)
        return {**detail, "actions": plans.list(company_id, insight_id)["actions"],
                "publish_check": store.publish_check(company_id, insight_id),
                "survey": survey_wording(company_id, detail["campaign_id"], detail["content"].get("indicator")),
                **backing(company_id, detail)}

    def backing(company_id: str, detail: Mapping[str, Any]) -> dict[str, Any]:
        """What stands behind an insight, for the reviewer: each cited value as the verification catalog holds it
        (published values only, so nothing below the privacy minimum), the engine's thresholds with their
        ratification status, and where the campaign's answers come from."""
        catalog = catalog_for(company_id, detail["campaign_id"])
        cited = [e for e in detail["content"].get("evidence", []) if e in catalog]
        with engine.connect() as conn:
            origins = sorted(conn.execute(select(pilot.responses.c.origin).distinct().where(
                pilot.responses.c.company_id == company_id,
                pilot.responses.c.campaign_id == detail["campaign_id"])).scalars())
        # External context: where each item comes from and whether the map linking it is still pending validation.
        map_status = str(resources.client_questions.get("status") or "")
        context_detail = [{
            "sources": [catalog.evidence[e].source for e in item.get("evidence", []) if e in catalog and catalog.evidence[e].source],
            "map_version": resources.client_questions.get("version") if item.get("kind") in ("publico", "modelo") else None,
            "map_status": map_status if item.get("kind") in ("publico", "modelo") else None,
        } for item in detail["content"].get("context", [])]
        return {
            "evidence_detail": [catalog.evidence[e].model_dump(mode="json") for e in cited],
            "context_detail": context_detail,
            "rules": FINDING_RULES.to_dict(),
            "data_origins": origins,
        }

    @app.post(f"{insight_path}/versions", status_code=201)
    def edit_insight(company_id: str, insight_id: int, body: InsightEdit, user: Consultant) -> dict[str, Any]:
        changes = body.model_dump(exclude={"base_version", "note"}, exclude_none=True)
        changes = {k: v for k, v in changes.items() if not (k in ("add_evidence", "add_context") and not v)}
        store.edit(user.id, company_id, insight_id, body.base_version, changes, body.note)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/status")
    def change_status(company_id: str, insight_id: int, body: StatusChange, user: Consultant) -> dict[str, Any]:
        store.set_status(user.reviewer(), company_id, insight_id, body.status, body.base_version, body.note)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/comments", status_code=201)
    def comment_insight(company_id: str, insight_id: int, body: CommentIn, user: Consultant) -> dict[str, Any]:
        store.comment(user.id, company_id, insight_id, body.text)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/approve")
    def approve_insight(company_id: str, insight_id: int, body: Approval, user: Consultant) -> dict[str, Any]:
        store.approve(user.reviewer(), company_id, insight_id, body.version, body.note)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/publish")
    def publish_insight(company_id: str, insight_id: int, user: Consultant,
                        body: Annotated[PublishBody | None, Body()] = None) -> dict[str, Any]:
        store.publish(user.reviewer(), company_id, insight_id, (body or PublishBody()).reviewed_recommendations)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/withdraw")
    def withdraw_insight(company_id: str, insight_id: int, user: Consultant) -> dict[str, Any]:
        store.withdraw(user.reviewer(), company_id, insight_id)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/llm-hypotheses")
    def llm_hypotheses(company_id: str, insight_id: int, user: Consultant) -> dict[str, Any]:
        """Model ideas for one insight, verified and recorded; the insight changes only when a person adds one."""
        detail = store.detail(company_id, insight_id)
        catalog = catalog_for(company_id, detail["campaign_id"])
        return hypotheses.propose(store, user.id, company_id, insight_id, catalog, questionnaire, generator, judge)

    @app.post(f"{insight_path}/llm-hypotheses/{{run_id}}/adopt", status_code=201)
    def adopt_llm_hypothesis(company_id: str, insight_id: int, run_id: int, body: AdoptIdea, user: Consultant) -> dict[str, Any]:
        """Add one verified idea of a recorded run to the insight's ideas to contrast (a new version)."""
        store.adopt_hypothesis(user.id, company_id, insight_id, body.base_version, run_id, body.claim)
        return store.detail(company_id, insight_id)

    @app.post(f"{insight_path}/actions", status_code=201)
    def create_action(company_id: str, insight_id: int, body: ActionIn, user: Consultant) -> dict[str, Any]:
        """Action plan for a recommendation of the approved version (task 4.4)."""
        fields = body.model_dump(exclude={"recommendation"})
        return plans.detail(company_id, plans.create(user.id, company_id, insight_id, body.recommendation, fields))

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/actions")
    def list_actions(company_id: str, user: Consultant, status: str | None = None,
                     insight_id: int | None = None) -> dict[str, Any]:
        return plans.list(company_id, insight_id, status)

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/actions/{{action_id}}")
    def get_action(company_id: str, action_id: int, user: Consultant) -> dict[str, Any]:
        return plans.detail(company_id, action_id)

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/actions/{{action_id}}/revisions", status_code=201)
    def update_action(company_id: str, action_id: int, body: ActionUpdate, user: Consultant) -> dict[str, Any]:
        changes = body.model_dump(exclude={"base_revision", "note"}, exclude_none=True)
        plans.update(user.reviewer(), company_id, action_id, body.base_revision, changes, body.note)
        return plans.detail(company_id, action_id)

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/actions/{{action_id}}/approve")
    def approve_action(company_id: str, action_id: int, body: ActionApproval, user: Consultant) -> dict[str, Any]:
        plans.approve(user.reviewer(), company_id, action_id, body.revision, body.note)
        return plans.detail(company_id, action_id)

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/actions/{{action_id}}/publish")
    def publish_action(company_id: str, action_id: int, user: Consultant) -> dict[str, Any]:
        plans.publish(user.reviewer(), company_id, action_id)
        return plans.detail(company_id, action_id)

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/actions/{{action_id}}/withdraw")
    def withdraw_action(company_id: str, action_id: int, user: Consultant) -> dict[str, Any]:
        plans.withdraw(user.reviewer(), company_id, action_id)
        return plans.detail(company_id, action_id)

    # --- corporate portal (task 5.1): read-only, built only from published snapshots ------

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/results-publications", status_code=201)
    def publish_results(company_id: str, campaign_id: str, body: ResultsSelection, user: Consultant) -> dict[str, Any]:
        """Publish a selection of the campaign's protected results (and their evolution) as a snapshot."""
        campaign_for(company_id, campaign_id, user)
        with engine.connect() as conn:
            rows, outputs = campaign_outputs(conn, company_id)
        return portal.publish_results(user.reviewer(), company_id, campaign_id, rows, outputs, body.model_dump())

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/results-publications/withdraw")
    def withdraw_results(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        campaign_for(company_id, campaign_id, user)
        portal.withdraw_results(user.reviewer(), company_id, campaign_id)
        return {"company_id": company_id, "campaign_id": campaign_id, "published": False}

    copilot = Copilot(Assistant.default(generator=copilot_generator))
    action_catalog = ActionCatalog.load()

    def analysis_for(company_id: str) -> dict[str, Any]:
        """What the consultancy has under review: the findings of the latest campaign that has some, and the plans."""
        with engine.connect() as conn:
            campaigns = conn.execute(select(pilot.campaigns).where(pilot.campaigns.c.company_id == company_id)
                                     .order_by(pilot.campaigns.c.id.desc())).all()
        campaign, items = None, []
        for row in campaigns:
            items = store.list(company_id, row.id)
            if items:
                campaign = {"id": row.id, "label": row.label}
                break
        for item in items:
            item["statistics"] = store.detail(company_id, item["id"])["content"].get("statistics") or {}
        return {"campaign": campaign, "insights": items, "actions": plans.list(company_id)}

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/copilot")
    def ask_copilot(company_id: str, body: CopilotQuestion, user: Reader) -> dict[str, Any]:
        """Copilot in the company context (7.3): policies plus the company's published results, nothing else.
        Questions and answers are not stored or logged."""
        try:
            # Suggested actions are for the consultancy only: the company never receives them.
            consultancy_view = user.role == "consultor"
            return copilot.ask(body.question, portal.published_results(company_id),
                               action_catalog if consultancy_view else None,
                               analysis_for(company_id) if consultancy_view else None)
        except AssistantError as error:
            raise HTTPException(422, str(error)) from error

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/portal")
    def corporate_portal(company_id: str, user: Reader) -> dict[str, Any]:
        """The corporate portal: read-only, only what the approver published, never live data."""
        return {**portal_content(company_for(company_id, user)), "reports": reports.list(company_id, approved_only=True)}

    def evaluation_origins(company, campaign_ids: set[str]) -> dict[str, dict[str, str | None]]:
        """Where each published evaluation's answers come from: an evaluation is simulated when any of its answers is.
        Without stored answers, the company's own origin decides."""
        with engine.connect() as conn:
            rows = conn.execute(select(pilot.responses.c.campaign_id, pilot.responses.c.origin).distinct().where(
                pilot.responses.c.company_id == company.id, pilot.responses.c.campaign_id.in_(campaign_ids))).all()
        stored: dict[str, set[str]] = {}
        for campaign_id, origin in rows:
            stored.setdefault(campaign_id, set()).add(origin)
        origins = {}
        for campaign_id in sorted(campaign_ids):
            simulated = Origin.PULSE_SIMULATED.value in stored.get(campaign_id, {company.origin})
            origins[campaign_id] = {"data_origin": "simulado" if simulated else "real",
                                    "origin_notice": SIMULATED_NOTICE if simulated else None}
        return origins

    def portal_content(company) -> dict[str, Any]:
        simulated = company.origin == Origin.PULSE_SIMULATED.value
        results = portal.published_results(company.id)
        insights = store.published_for_company(company.id)
        published = {r["campaign"]["id"] for r in results} | {i["campaign_id"] for i in insights if i.get("campaign_id")}
        published |= {r["campaign_id"] for r in reports.list(company.id, approved_only=True)}
        return {
            "company": {"id": company.id, "name": company.name},
            "results": results,
            "insights": insights,
            "actions": plans.published_for_company(company.id),
            "read_only": True,
            "notice": PORTAL_NOTICE,
            # The company's origin, kept for older clients; the portal states the origin of each evaluation.
            "data_origin": "simulado" if simulated else company.origin,
            "origin_notice": SIMULATED_NOTICE if simulated else None,
            "evaluation_origins": evaluation_origins(company, published),
            # External context rests on the client-questions map; its status says whether those relations are validated.
            "context_map": {"version": resources.client_questions.get("version"),
                            "status": resources.client_questions.get("status")},
        }

    # --- versioned report (task 5.2): built only from the portal snapshots ------------------

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/reports", status_code=201)
    def create_report(company_id: str, campaign_id: str, user: Consultant,
                      body: ReportSelectionIn | None = None) -> dict[str, Any]:
        campaign_for(company_id, campaign_id, user)
        company = company_for(company_id, user)
        version = reports.create_draft(user.id, {"id": company.id, "name": company.name}, campaign_id,
                                       portal_content(company), body.model_dump() if body else None)
        return {"campaign_id": campaign_id, "version": version, "status": "borrador"}

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/reports/{{version}}/approve")
    def approve_report(company_id: str, campaign_id: str, version: int, user: Consultant) -> dict[str, Any]:
        reports.approve(user.reviewer(), company_id, campaign_id, version)
        return {"campaign_id": campaign_id, "version": version, "status": "aprobado"}

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/reports")
    def list_reports(company_id: str, user: Reader) -> list[dict[str, Any]]:
        """The company sees approved versions only; the consultancy also sees drafts."""
        return reports.list(company_id, approved_only=user.role != "consultor")

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/reports/{{version}}/pdf")
    def report_pdf(company_id: str, campaign_id: str, version: int, user: Reader) -> Response:
        pdf, sha256 = reports.pdf(company_id, campaign_id, version, approved_only=user.role != "consultor")
        name = f"informe-{company_id}-{campaign_id}-v{version}.pdf"
        return Response(pdf, media_type="application/pdf", headers={
            "Content-Disposition": f'attachment; filename="{name}"', "X-Content-SHA256": sha256})

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/llm-runs")
    def llm_runs(company_id: str, user: Consultant) -> dict[str, Any]:
        return {"generator": None if generator is None else generator.name,
                "judge": None if judge is None else judge.name, "runs": store.llm_runs(company_id)}

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/audit")
    def audit(company_id: str, user: Consultant) -> list[dict[str, Any]]:
        return store.audit(company_id)

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/published-insights")
    def published_insights(company_id: str, user: Reader) -> dict[str, Any]:
        """The only insight content a company reads: frozen snapshots of published versions."""
        simulated = company_for(company_id, user).origin == Origin.PULSE_SIMULATED.value
        return {"company_id": company_id, "insights": store.published_for_company(company_id),
                "notice": PORTAL_NOTICE, "origin_notice": SIMULATED_NOTICE if simulated else None}

    def enabled(variable_id: str, status: str) -> bool:
        """A demographic crossing is served only if it is allowed and the variable is ratified."""
        return ("area", variable_id) in rules.allowed_crossings and status == "ratificada"

    def variable_for(variable_id: str, user: User) -> dict[str, Any]:
        if user.role != "consultor":
            raise HTTPException(403, "Los cruces demográficos solo están disponibles para la consultora.")
        with engine.connect() as conn:
            row = conn.execute(
                select(pilot.segmentation_variables).where(pilot.segmentation_variables.c.id == variable_id)
            ).first()
        if row is None:
            raise HTTPException(404, NOT_FOUND)
        if not enabled(row.id, row.status):
            raise HTTPException(403, "Cruce no habilitado: la variable no está ratificada o el cruce no está permitido.")
        return {"id": row.id, "label": row.label, "status": row.status, "categories": json.loads(row.categories)}

    def protected_crossing(conn, company_id: str, campaign_id: str, variable: dict[str, Any]) -> dict[str, Any]:
        frame, campaign_areas = pilot.campaign_frame(conn, company_id, campaign_id, questionnaire, [variable["id"]])
        main = aggregate(frame, questionnaire, campaign_areas, rules=rules,
                         excluded=pulse_campaigns.excluded(company_id, campaign_id))
        return crossing(frame, questionnaire, main, variable, rules)

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/segments/{{variable_id}}")
    def campaign_segments(company_id: str, campaign_id: str, variable_id: str, user: User) -> dict[str, Any]:
        """Protected area × variable crossing of one campaign."""
        campaign_for(company_id, campaign_id, user)
        variable = variable_for(variable_id, user)
        with engine.connect() as conn:
            return protected_crossing(conn, company_id, campaign_id, variable)

    @app.get(f"{API_PREFIX}/companies/{{company_id}}/segments/{{variable_id}}/evolution")
    def segments_evolution(company_id: str, variable_id: str, user: User) -> dict[str, Any]:
        """Crossings of every campaign; a value protected in any campaign is protected in all."""
        company_for(company_id, user)
        variable = variable_for(variable_id, user)
        with engine.connect() as conn:
            rows = conn.execute(
                select(pilot.campaigns).where(pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.status == CLOSED)
                .order_by(pilot.campaigns.c.id)
            ).all()
            versions = {r.questionnaire_version for r in rows}
            if len(versions) > 1:
                return {"status": "not_comparable", "reason": "Las campañas usan versiones distintas del cuestionario."}
            crossings = [protected_crossing(conn, company_id, r.id, variable) for r in rows]
        aligned = align_across_campaigns(crossings)
        return {
            "status": "comparable",
            "campaigns": [{"id": r.id, "label": r.label, **x} for r, x in zip(rows, aligned)],
        }

    @app.get(f"{API_PREFIX}/segmentation-variables")
    def segmentation(user: User) -> dict[str, Any]:
        """Catalogue of variables and whether each crossing is enabled."""
        if user.role != "consultor":
            raise HTTPException(403, "Solo la consultora puede consultar el catálogo.")
        with engine.connect() as conn:
            rows = conn.execute(select(pilot.segmentation_variables).order_by(pilot.segmentation_variables.c.id)).all()
        variables = [
            {"id": r.id, "label": r.label, "status": r.status, "categories": json.loads(r.categories),
             "crossing_enabled": enabled(r.id, r.status)}
            for r in rows
        ]
        any_enabled = any(v["crossing_enabled"] for v in variables)
        return {
            "variables": variables,
            "filters_enabled": any_enabled,
            "allowed_crossings": rules.to_dict()["allowed_crossings"],
            "notice": "Los cruces se habilitan solo con variables ratificadas por Ethical Strategists y permitidas en la configuración de privacidad."
            if any_enabled else "Variables propuestas y pendientes de ratificación. Los filtros y cruces no están habilitados.",
        }

    # --- Pulse connected to campaigns (6.1) -------------------------------------------------
    pulse_campaigns = PulseCampaigns(store, questionnaire)

    campaign_path = f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}"

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns", status_code=201)
    def create_campaign(company_id: str, body: CampaignIn, user: Consultant) -> dict[str, Any]:
        """A draft: nobody answers it until it is opened."""
        return pulse_campaigns.create(user.id, company_id, body.id, body.label)

    @app.get(f"{campaign_path}/settings")
    def campaign_settings(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        return pulse_campaigns.settings(company_id, campaign_id)

    @app.put(f"{campaign_path}/settings")
    def personalise_campaign(company_id: str, campaign_id: str, body: CampaignSettingsIn, user: Consultant) -> dict[str, Any]:
        return pulse_campaigns.personalise(user.id, company_id, campaign_id, body.label, body.welcome, body.closes_on,
                                           {name: getattr(body, name) for name in TEXTS},
                                           None if body.custom_questions is None
                                           else [q.model_dump() for q in body.custom_questions],
                                           body.base_changes, body.expected_version)

    @app.delete(campaign_path, status_code=204)
    def discard_campaign(company_id: str, campaign_id: str, user: Consultant) -> Response:
        pulse_campaigns.discard(user.id, company_id, campaign_id)
        return Response(status_code=204)

    @app.post(f"{campaign_path}/open")
    def open_campaign(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        return pulse_campaigns.open(user.id, company_id, campaign_id)

    @app.get(f"{campaign_path}/custom-results")
    def custom_results(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        """The company's own questions of a closed campaign, for the consultancy only and protected."""
        campaign_for(company_id, campaign_id, user)
        return {"minimum": rules.minimum_publication,
                "questions": pulse_campaigns.custom_results(company_id, campaign_id, rules.minimum_publication)}

    # --- the company's logo on its survey (REQ-29): the consultant of its portfolio changes it. ---
    logos = CompanyLogos(store)
    logo_path = f"{API_PREFIX}/companies/{{company_id}}/logo"

    @app.get(logo_path)
    def company_logo(company_id: str, user: Consultant) -> dict[str, Any]:
        return {"logo": logos.get(company_id)}

    @app.put(logo_path)
    def change_company_logo(company_id: str, body: LogoIn, user: Consultant) -> dict[str, Any]:
        return {"logo": logos.set(user.id, company_id, body.data_url)}

    @app.delete(logo_path, status_code=204)
    def remove_company_logo(company_id: str, user: Consultant) -> Response:
        logos.remove(user.id, company_id)
        return Response(status_code=204)

    @app.post(f"{campaign_path}/link")
    def campaign_link(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        """For a campaign opened before links existed; idempotent once it has one."""
        return pulse_campaigns.link(user.id, company_id, campaign_id)

    @app.post(f"{API_PREFIX}/companies/{{company_id}}/campaigns/{{campaign_id}}/close")
    def close_campaign(company_id: str, campaign_id: str, user: Consultant) -> dict[str, Any]:
        return pulse_campaigns.close(user.id, company_id, campaign_id)

    # --- anonymous link: the only way to answer a campaign. No identity at all; the code only says
    # which campaign is answered. There is no route that answers with a demo identity. ---

    def linked(code: str) -> Any:
        campaign = pulse_campaigns.by_link(code)
        if campaign is None:
            raise HTTPException(404, "Este enlace no corresponde a ninguna campaña abierta.")
        return campaign

    @app.get(f"{API_PREFIX}/pulse/link/{{code}}")
    def pulse_by_link(code: str) -> dict[str, Any]:
        campaign = linked(code)
        with engine.connect() as conn:
            company = conn.execute(select(pilot.companies).where(pilot.companies.c.id == campaign.company_id)).one()
        return {
            "company": {"name": company.name, "logo": logos.get(campaign.company_id)},
            "campaign": {"id": campaign.id, "label": campaign.label},
            "welcome": campaign.welcome,
            "closes_on": campaign.closes_on,
            **{name: getattr(campaign, name) for name in TEXTS},
            "custom_questions": pulse_campaigns.custom_questions(campaign.company_id, campaign.id),
            "base_changes": json.loads(campaign.base_changes) if campaign.base_changes else {},
            # The version shown; the response carries it back, so a newer one published meanwhile changes nothing.
            "version": (pulse_campaigns.versions(campaign.company_id, campaign.id) or [{"version": None}])[-1]["version"],
            "questionnaire_version": campaign.questionnaire_version,
            "areas": [{"id": a.id, "label": a.label} for a in pulse_campaigns.areas(campaign.company_id, campaign.id)],
            "notice": PRIVACY_NOTICE,
        }

    @app.post(f"{API_PREFIX}/pulse/link/{{code}}/responses", status_code=201)
    def pulse_response_by_link(code: str, body: Annotated[dict[str, Any], Body()]) -> dict[str, str]:
        campaign = linked(code)
        pulse_campaigns.submit(campaign.company_id, {**body, "campaign": campaign.id})
        return {"status": "recibida"}

    app.state.engine = engine
    app.state.review = store
    return app
