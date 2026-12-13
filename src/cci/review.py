"""Professional review, approval and publication of insights (``add-consultancy-mvp`` task 4.2).

Proposals from the statistical engine, manual insights and, later, copilot
proposals share one contract (``cci.findings.Finding``) and one check
(``cci.findings.verify_finding``) before they are stored.

- **Versions are immutable.** Each edit adds a version; version 1 keeps the
  original proposal. The evidence of a stored insight is never removed: an edit
  may add verified evidence, not drop it. Hypotheses and recommendations carry
  their origin, so manual changes are told apart from automatic proposals.
- **States:** propuesto, en_revision, requiere_investigacion,
  descarte_propuesto, aprobado and descartado. Collaborators prepare, edit,
  comment, group and move drafts between review states, and may propose a
  discard with a justification; only users with the ``aprobar`` permission
  discard for good (or reopen a discarded insight), and only users with the
  ``aprobar`` and ``publicar`` permissions approve and publish, as two
  separate actions.
- **Approval fixes a version** and **publication freezes a snapshot** of that
  version with its evidence values. A company only ever reads snapshots. Editing
  an approved insight sends it back to review; what was published stays as it
  was until a new version is approved and published.
- **Audit log:** every action, with user, UTC date, action and version.

These tables live next to the synthetic pilot data, in their own metadata,
so they never change the digest of the generated data.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable, Iterable, Mapping, Sequence

from sqlalchemy import Column, Engine, ForeignKey, Integer, MetaData, String, Table, Text, insert, select, update

from cci.group_scope import NOTICE as GROUP_NOTICE, flagged_recommendations
from cci.findings import Catalog, Finding, Hypothesis, Recommendation, verify_finding

PROPOSED = "propuesto"
IN_REVIEW = "en_revision"
NEEDS_INVESTIGATION = "requiere_investigacion"
APPROVED = "aprobado"
DISCARD_PROPOSED = "descarte_propuesto"
DISCARDED = "descartado"
STATES = (PROPOSED, IN_REVIEW, NEEDS_INVESTIGATION, DISCARD_PROPOSED, APPROVED, DISCARDED)
REVIEW_STATES = (PROPOSED, IN_REVIEW, NEEDS_INVESTIGATION, DISCARD_PROPOSED)  # what a collaborator may set

APPROVE = "aprobar"
PUBLISH = "publicar"

EDITABLE = ("title", "observation", "limitations", "interventions")
COPILOT = "copiloto"

metadata = MetaData()

insights = Table(
    "insights", metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", String, nullable=False),
    Column("campaign_id", String, nullable=False),
    Column("origin", String, nullable=False),
    Column("source_finding_id", String, nullable=True),
    Column("status", String, nullable=False),
    Column("current_version", Integer, nullable=False),
    Column("approved_version", Integer, nullable=True),
    Column("group_id", Integer, ForeignKey("insight_groups.id"), nullable=True),
    Column("created_by", String, nullable=False),
    Column("created_at", String, nullable=False),
)
insight_versions = Table(
    "insight_versions", metadata,
    Column("insight_id", Integer, ForeignKey("insights.id"), primary_key=True),
    Column("version", Integer, primary_key=True),
    Column("content", Text, nullable=False),
    Column("change_kind", String, nullable=False),
    Column("note", Text, nullable=False, default=""),
    Column("author", String, nullable=False),
    Column("created_at", String, nullable=False),
)
comments = Table(
    "insight_comments", metadata,
    Column("id", Integer, primary_key=True),
    Column("insight_id", Integer, ForeignKey("insights.id"), nullable=False),
    Column("version", Integer, nullable=False),
    Column("author", String, nullable=False),
    Column("created_at", String, nullable=False),
    Column("text", Text, nullable=False),
)
groups = Table(
    "insight_groups", metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", String, nullable=False),
    Column("campaign_id", String, nullable=False),
    Column("title", Text, nullable=False),
    Column("created_by", String, nullable=False),
    Column("created_at", String, nullable=False),
)
publications = Table(
    "insight_publications", metadata,
    Column("id", Integer, primary_key=True),
    Column("insight_id", Integer, ForeignKey("insights.id"), nullable=False),
    Column("company_id", String, nullable=False),
    Column("version", Integer, nullable=False),
    Column("snapshot", Text, nullable=False),
    Column("published_by", String, nullable=False),
    Column("published_at", String, nullable=False),
    Column("withdrawn_by", String, nullable=True),
    Column("withdrawn_at", String, nullable=True),
)
llm_runs = Table(
    "llm_runs", metadata,
    Column("id", Integer, primary_key=True),
    Column("at", String, nullable=False),
    Column("user_id", String, nullable=False),
    Column("company_id", String, nullable=False),
    Column("insight_id", Integer, nullable=False),
    Column("version", Integer, nullable=False),
    Column("mode", String, nullable=False),  # "llm" or "determinista" (fallback)
    Column("created_insight_id", Integer, nullable=True),
    Column("detail", Text, nullable=False),  # claims with reasons, metrics (latency, tokens, cost)
)
audit_log = Table(
    "audit_log", metadata,
    Column("id", Integer, primary_key=True),
    Column("at", String, nullable=False),
    Column("user_id", String, nullable=False),
    Column("company_id", String, nullable=False),
    Column("action", String, nullable=False),
    Column("insight_id", Integer, nullable=True),
    Column("version", Integer, nullable=True),
    Column("detail", Text, nullable=False, default="{}"),
)


class ReviewError(Exception):
    """A request the workflow refuses; ``status`` is the HTTP status the API answers with."""

    def __init__(self, status: int, message: str, reasons: Sequence[str] = ()):
        super().__init__(message)
        self.status = status
        self.message = message
        self.reasons = list(reasons)


@dataclass(frozen=True)
class Reviewer:
    id: str
    permissions: frozenset[str]

    @property
    def can_approve(self) -> bool:
        return APPROVE in self.permissions

    @property
    def can_publish(self) -> bool:
        return PUBLISH in self.permissions


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


class ReviewStore:
    """Review workflow over the pilot database. ``catalog_for(company, campaign)`` gives the evidence."""

    def __init__(self, engine: Engine, catalog_for: Callable[[str, str], Catalog], clock: Callable[[], str] = _now):
        self.engine = engine
        self.catalog_for = catalog_for
        self.clock = clock
        metadata.create_all(engine)

    # --- helpers ------------------------------------------------------------------------

    def _audit(self, conn, user: str, company_id: str, action: str, insight_id=None, version=None, **detail) -> None:
        conn.execute(insert(audit_log).values(
            at=self.clock(), user_id=user, company_id=company_id, action=action,
            insight_id=insight_id, version=version, detail=_dump(detail),
        ))

    def _deny(self, user: Reviewer, company_id: str, insight_id: int, action: str, message: str) -> None:
        """Refuse an action reserved to the approver, leaving the attempt in the log."""
        with self.engine.begin() as conn:
            self._audit(conn, user.id, company_id, "accion_denegada", insight_id, requested=action)
        raise ReviewError(403, message)

    def _row(self, conn, company_id: str, insight_id: int):
        row = conn.execute(select(insights).where(insights.c.id == insight_id, insights.c.company_id == company_id)).first()
        if row is None:
            raise ReviewError(404, "Recurso no encontrado.")
        return row

    def _content(self, conn, insight_id: int, version: int) -> dict[str, Any]:
        row = conn.execute(select(insight_versions.c.content).where(
            insight_versions.c.insight_id == insight_id, insight_versions.c.version == version)).first()
        return json.loads(row.content)

    def _verify(self, content: Mapping[str, Any], catalog: Catalog) -> Finding:
        reasons = verify_finding(content, catalog)
        if reasons:
            raise ReviewError(422, "La propuesta no supera la verificación de evidencias.", reasons)
        return Finding.model_validate(content)

    def _check_base(self, row, base_version: int) -> None:
        if base_version != row.current_version:
            raise ReviewError(409, f"La versión vigente es la {row.current_version}; vuelve a leer el hallazgo.")

    # --- proposals ----------------------------------------------------------------------

    def save_proposal(self, user: str, content: Mapping[str, Any], change_kind: str = "propuesta_automatica") -> int:
        """Store a verified proposal as a draft (``propuesto``). Also the entry point for the copilot.

        A proposal that fails the check is not stored; the refusal and its
        reasons go to the audit log.
        """
        company_id, campaign_id = content["company_id"], content["campaign_id"]
        catalog = self.catalog_for(company_id, campaign_id)
        try:
            finding = self._verify(content, catalog)
        except ReviewError as error:
            with self.engine.begin() as conn:  # its own transaction: the refusal stays in the log
                self._audit(conn, user, company_id, "propuesta_rechazada", origin=content.get("origin"),
                            source=content.get("id"), reasons=error.reasons)
            raise
        with self.engine.begin() as conn:
            created = self.clock()
            insight_id = conn.execute(insert(insights).values(
                company_id=company_id, campaign_id=campaign_id, origin=finding.origin, source_finding_id=finding.id,
                status=PROPOSED, current_version=1, created_by=user, created_at=created,
            )).inserted_primary_key[0]
            conn.execute(insert(insight_versions).values(
                insight_id=insight_id, version=1, content=_dump(finding.model_dump(exclude={"status"})),
                change_kind=change_kind, note="", author=user, created_at=created,
            ))
            self._audit(conn, user, company_id, "crear", insight_id, 1, origin=finding.origin, change_kind=change_kind)
        return insight_id

    def import_findings(self, user: str, report: Mapping[str, Any]) -> dict[str, Any]:
        """Store the engine's proposals of one campaign once (idempotent by finding id).

        Repeating the call changes nothing a person reviewed and logs each rejected proposal only once,
        so the workspace can run it every time the findings are opened."""
        with self.engine.connect() as conn:
            known = set(conn.execute(select(insights.c.source_finding_id).where(
                insights.c.company_id == report["company_id"], insights.c.campaign_id == report["campaign"]["id"])).scalars())
            logged = {json.loads(detail).get("source") for detail in conn.execute(select(audit_log.c.detail).where(
                audit_log.c.company_id == report["company_id"], audit_log.c.action == "propuesta_rechazada")).scalars()}
        created, skipped = [], []
        for finding in report["findings"]:
            if finding["id"] in known:
                skipped.append(finding["id"])
                continue
            created.append(self.save_proposal(user, finding))
        with self.engine.begin() as conn:
            for item in report.get("rejected", []):
                if item["id"] in logged:
                    continue
                self._audit(conn, user, report["company_id"], "propuesta_rechazada", source=item["id"], reasons=item["reasons"])
        return {"created": created, "skipped": skipped, "rejected": report.get("rejected", [])}

    def create_manual(self, user: str, company_id: str, campaign_id: str, fields: Mapping[str, Any]) -> int:
        """A manual insight: same contract and the same evidence check as the engine."""
        content = {
            "id": f"manual:{company_id}:{campaign_id}:{self.clock()}:{user}",
            "type": fields.get("type", "otro"),
            "origin": "manual",
            "templates_version": "manual",
            "company_id": company_id,
            "campaign_id": campaign_id,
            "title": fields.get("title", ""),
            "observation": fields.get("observation", ""),
            "evidence": list(fields.get("evidence", [])),
            "hypotheses": [{"text": t, "origin": "manual"} for t in fields.get("hypotheses", [])],
            "context": list(fields.get("context", [])),
            "limitations": list(fields.get("limitations", [])),
            "interventions": list(fields.get("interventions", [])),
            "recommendations": [{"text": t, "origin": "manual"} for t in fields.get("recommendations", [])],
        }
        return self.save_proposal(user, content, change_kind="creacion_manual")

    # --- editing and review -------------------------------------------------------------

    def edit(self, user: str, company_id: str, insight_id: int, base_version: int, changes: Mapping[str, Any], note: str = "") -> int:
        """New version with the changes; original evidence is kept and edits are marked as manual."""
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, insight_id)
            self._check_base(row, base_version)
            if row.status == DISCARDED:
                raise ReviewError(409, "Un hallazgo descartado no se edita; reábrelo antes.")
            current = self._content(conn, insight_id, row.current_version)
            content = dict(current)
            for key in EDITABLE:
                if key in changes:
                    content[key] = changes[key]
            if "hypotheses" in changes:
                previous = {h["text"]: h for h in current["hypotheses"]}
                content["hypotheses"] = [
                    previous[t] if t in previous else Hypothesis(text=t, origin="manual").model_dump() for t in changes["hypotheses"]
                ]
            if "recommendations" in changes:
                previous = {r["text"]: r for r in current.get("recommendations", [])}
                content["recommendations"] = [
                    previous[t] if t in previous else Recommendation(text=t, origin="manual").model_dump()
                    for t in changes["recommendations"]
                ]
            added = [e for e in changes.get("add_evidence", []) if e not in current["evidence"]]
            content["evidence"] = list(current["evidence"]) + added
            if "add_context" in changes:
                content["context"] = list(current.get("context", [])) + list(changes["add_context"])
            if content == current:
                raise ReviewError(422, "La edición no cambia nada.")
            self._verify(content, self.catalog_for(company_id, row.campaign_id))
            version = row.current_version + 1
            conn.execute(insert(insight_versions).values(
                insight_id=insight_id, version=version, content=_dump(content), change_kind="edicion_manual",
                note=note, author=user, created_at=self.clock(),
            ))
            status = IN_REVIEW if row.status in (APPROVED, PROPOSED) else row.status
            conn.execute(update(insights).where(insights.c.id == insight_id).values(
                current_version=version, status=status, approved_version=None))
            self._audit(conn, user, company_id, "editar", insight_id, version, fields=sorted(set(changes) - {"note"}),
                        status=status, note=note)
        return version

    def adopt_hypothesis(self, user: str, company_id: str, insight_id: int, base_version: int, run_id: int, claim: int) -> int:
        """Add one verified model idea to the insight's ideas to contrast, as a new version.

        The text and its evidence come from the stored run, never from the client, so only what passed the
        verification can carry the ``llm`` origin. The same idea is never added twice; nothing is approved
        or published, and an approved insight goes back to review like any other edit."""
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, insight_id)
            self._check_base(row, base_version)
            if row.status == DISCARDED:
                raise ReviewError(409, "Un hallazgo descartado no se edita; reábrelo antes.")
            run = conn.execute(select(llm_runs).where(
                llm_runs.c.id == run_id, llm_runs.c.company_id == company_id, llm_runs.c.insight_id == insight_id)).first()
            claims = json.loads(run.detail).get("claims", []) if run else []
            if not 0 <= claim < len(claims):
                raise ReviewError(404, "No existe esa idea para esta observación.")
            idea = claims[claim]
            if not idea.get("accepted"):
                raise ReviewError(422, "Esa idea no superó la verificación y no puede añadirse.")
            current = self._content(conn, insight_id, row.current_version)
            if any(h["text"] == idea["text"] for h in current["hypotheses"]):
                raise ReviewError(409, "Esta idea ya está entre las ideas por contrastar.")
            catalog = self.catalog_for(company_id, row.campaign_id)
            cited = [e for e in idea.get("evidence", []) if e in catalog.evidence and not catalog.evidence[e].independent
                     and catalog.evidence[e].kind in ("indicador_pulse", "cambio_pulse") and e not in current["evidence"]]
            content = {**current, "hypotheses": list(current["hypotheses"]) + [Hypothesis(text=idea["text"], origin="llm").model_dump()],
                       "evidence": list(current["evidence"]) + cited}
            self._verify(content, catalog)
            version = row.current_version + 1
            conn.execute(insert(insight_versions).values(
                insight_id=insight_id, version=version, content=_dump(content), change_kind="hipotesis_llm",
                note="", author=user, created_at=self.clock(),
            ))
            status = IN_REVIEW if row.status in (APPROVED, PROPOSED) else row.status
            conn.execute(update(insights).where(insights.c.id == insight_id).values(
                current_version=version, status=status, approved_version=None))
            self._audit(conn, user, company_id, "adoptar_hipotesis_llm", insight_id, version, run=run_id, claim=claim, status=status)
        return version

    def set_status(self, user: Reviewer, company_id: str, insight_id: int, status: str, base_version: int, note: str = "") -> None:
        if status == APPROVED:
            raise ReviewError(422, "La aprobación es una acción propia: usa aprobar.")
        if status not in REVIEW_STATES and status != DISCARDED:
            raise ReviewError(422, f"Estado desconocido: {status}.")
        if status == DISCARD_PROPOSED and not note.strip():
            raise ReviewError(422, "Justifica la propuesta de descarte en la nota.")
        if status == DISCARDED and not user.can_approve:
            self._deny(user, company_id, insight_id, "descartar",
                       "Solo la persona responsable de aprobar descarta hallazgos; propón el descarte y justifícalo.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, insight_id)
            self._check_base(row, base_version)
            if row.status == APPROVED and not user.can_approve:
                raise ReviewError(403, "Solo quien aprueba puede devolver a revisión un hallazgo aprobado.")
            if row.status == DISCARDED and not user.can_approve:
                raise ReviewError(403, "Solo quien aprueba puede reabrir un hallazgo descartado.")
            if self._published(conn, insight_id) and status == DISCARDED:
                raise ReviewError(409, "Retira la publicación antes de descartar el hallazgo.")
            conn.execute(update(insights).where(insights.c.id == insight_id).values(status=status, approved_version=None))
            self._audit(conn, user.id, company_id, "cambiar_estado", insight_id, row.current_version,
                        previous=row.status, status=status, note=note)

    def comment(self, user: str, company_id: str, insight_id: int, text: str) -> int:
        if not text.strip():
            raise ReviewError(422, "La observación está vacía.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, insight_id)
            comment_id = conn.execute(insert(comments).values(
                insight_id=insight_id, version=row.current_version, author=user, created_at=self.clock(), text=text,
            )).inserted_primary_key[0]
            self._audit(conn, user, company_id, "observacion", insight_id, row.current_version)
        return comment_id

    def group(self, user: str, company_id: str, campaign_id: str, title: str, insight_ids: Iterable[int]) -> int:
        """Group related insights; each member keeps its own versions and evidence."""
        ids = sorted(set(insight_ids))
        if len(ids) < 2 or not title.strip():
            raise ReviewError(422, "Un grupo necesita un título y al menos dos hallazgos.")
        with self.engine.begin() as conn:
            rows = [self._row(conn, company_id, i) for i in ids]
            if any(r.campaign_id != campaign_id for r in rows):
                raise ReviewError(422, "Solo se agrupan hallazgos de la misma campaña.")
            group_id = conn.execute(insert(groups).values(
                company_id=company_id, campaign_id=campaign_id, title=title, created_by=user, created_at=self.clock(),
            )).inserted_primary_key[0]
            conn.execute(update(insights).where(insights.c.id.in_(ids)).values(group_id=group_id))
            self._audit(conn, user, company_id, "agrupar", detail_group=group_id, insights=ids, title=title)
        return group_id

    # --- approval and publication -------------------------------------------------------

    def approve(self, user: Reviewer, company_id: str, insight_id: int, version: int, note: str = "") -> None:
        if not user.can_approve:
            self._deny(user, company_id, insight_id, "aprobar", "Solo la persona responsable de aprobar puede aprobar hallazgos.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, insight_id)
            self._check_base(row, version)
            if row.status not in (PROPOSED, IN_REVIEW, DISCARD_PROPOSED):
                raise ReviewError(409, f"No se aprueba un hallazgo en estado «{row.status}».")
            self._verify(self._content(conn, insight_id, version), self.catalog_for(company_id, row.campaign_id))
            conn.execute(update(insights).where(insights.c.id == insight_id).values(status=APPROVED, approved_version=version))
            self._audit(conn, user.id, company_id, "aprobar", insight_id, version, note=note)

    def publish_check(self, company_id: str, insight_id: int) -> dict[str, Any]:
        """What the publisher must confirm before publishing the version that would be published (the approved one,
        or the current one while none is approved): recommendations naming groups without published area backing."""
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, insight_id)
            version = row.approved_version or row.current_version
            content = self._content(conn, insight_id, version)
        flagged = flagged_recommendations(content, self.catalog_for(company_id, row.campaign_id))
        return {"version": version, "flagged_recommendations": flagged, "notice": GROUP_NOTICE}

    def publish(self, user: Reviewer, company_id: str, insight_id: int, reviewed: Sequence[str] = ()) -> int:
        """Publish the approved version: a frozen snapshot with the values of its evidence.

        A recommendation that names teams or areas without a published area result is published only when the
        publisher confirms, text by text, that they reviewed it; the confirmation is audited. Nothing is edited."""
        if not user.can_publish:
            self._deny(user, company_id, insight_id, "publicar", "Solo la persona responsable de publicar puede publicar hallazgos.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, insight_id)
            if row.status != APPROVED or row.approved_version is None:
                raise ReviewError(409, "Solo se publica un hallazgo aprobado.")
            content = self._content(conn, insight_id, row.approved_version)
            catalog = self.catalog_for(company_id, row.campaign_id)
            self._verify(content, catalog)
            flagged = flagged_recommendations(content, catalog)
            pending = [text for text in flagged if text not in set(reviewed)]
            if pending:
                raise ReviewError(409, "Confirma que has revisado las recomendaciones señaladas antes de publicar: mencionan "
                                       "equipos o áreas y ningún resultado por área publicado las respalda.", pending)
            # A title nobody rewrote is the engine's methodological one: the portal may show it in plain words.
            methodological = row.origin == "motor_estadistico" and content["title"] == self._content(conn, insight_id, 1)["title"]
            snapshot = _public_snapshot(insight_id, row, content, catalog, self._group_title(conn, row.group_id), methodological)
            current = self._published(conn, insight_id)
            if current is not None:
                if current.version == row.approved_version:
                    raise ReviewError(409, "Esta versión ya está publicada.")
                conn.execute(update(publications).where(publications.c.id == current.id).values(
                    withdrawn_by=user.id, withdrawn_at=self.clock()))
            publication_id = conn.execute(insert(publications).values(
                insight_id=insight_id, company_id=company_id, version=row.approved_version, snapshot=_dump(snapshot),
                published_by=user.id, published_at=self.clock(),
            )).inserted_primary_key[0]
            if flagged:
                self._audit(conn, user.id, company_id, "confirmar_recomendaciones_senaladas", insight_id, row.approved_version,
                            recommendations=flagged, detector="orientativo")
            self._audit(conn, user.id, company_id, "publicar", insight_id, row.approved_version,
                        replaces=None if current is None else current.version)
        return publication_id

    def withdraw(self, user: Reviewer, company_id: str, insight_id: int, note: str = "") -> None:
        if not user.can_publish:
            self._deny(user, company_id, insight_id, "retirar_publicacion",
                       "Solo la persona responsable de publicar puede retirar una publicación.")
        with self.engine.begin() as conn:
            self._row(conn, company_id, insight_id)
            current = self._published(conn, insight_id)
            if current is None:
                raise ReviewError(409, "El hallazgo no está publicado.")
            conn.execute(update(publications).where(publications.c.id == current.id).values(
                withdrawn_by=user.id, withdrawn_at=self.clock()))
            self._audit(conn, user.id, company_id, "retirar_publicacion", insight_id, current.version, note=note)

    def record_llm_run(self, user: str, company_id: str, detail: Mapping[str, Any], mode: str, reason: str = "",
                       created_insight_id: int | None = None, **extra) -> dict[str, Any]:
        """Log a model run (or its deterministic fallback) with its claims, reasons and metrics."""
        record = {"mode": mode, "reason": reason, "created_insight_id": created_insight_id, **extra}
        with self.engine.begin() as conn:
            run_id = conn.execute(insert(llm_runs).values(
                at=self.clock(), user_id=user, company_id=company_id, insight_id=detail["id"],
                version=detail["current_version"], mode=mode, created_insight_id=created_insight_id, detail=_dump(record),
            )).inserted_primary_key[0]
            self._audit(conn, user, company_id, "hipotesis_llm", detail["id"], detail["current_version"], run=run_id, mode=mode,
                        created=created_insight_id)
        return {"run_id": run_id, **record}

    def llm_runs(self, company_id: str) -> list[dict[str, Any]]:
        with self.engine.connect() as conn:
            rows = conn.execute(select(llm_runs).where(llm_runs.c.company_id == company_id).order_by(llm_runs.c.id)).all()
        return [{"run_id": r.id, "at": r.at, "user": r.user_id, "insight_id": r.insight_id, "version": r.version,
                 **json.loads(r.detail)} for r in rows]

    def _published(self, conn, insight_id: int):
        return conn.execute(select(publications).where(
            publications.c.insight_id == insight_id, publications.c.withdrawn_at.is_(None))).first()

    def _group_title(self, conn, group_id: int | None) -> str | None:
        if group_id is None:
            return None
        return conn.execute(select(groups.c.title).where(groups.c.id == group_id)).scalar()

    # --- reading ------------------------------------------------------------------------

    def list(self, company_id: str, campaign_id: str) -> list[dict[str, Any]]:
        with self.engine.connect() as conn:
            rows = conn.execute(select(insights).where(
                insights.c.company_id == company_id, insights.c.campaign_id == campaign_id).order_by(insights.c.id)).all()
            result = []
            for row in rows:
                content = self._content(conn, row.id, row.current_version)
                published = self._published(conn, row.id)
                result.append({
                    "id": row.id, "status": row.status, "origin": row.origin, "type": content["type"],
                    "title": content["title"], "current_version": row.current_version,
                    "approved_version": row.approved_version, "published_version": published.version if published else None,
                    "group_id": row.group_id,
                    # Read-only context for the list: what the insight measures and for whom (an area only
                    # appears when the insight is about a published one), and whether a person rewrote the
                    # title, so the interface never replaces a human title with a generated one.
                    "indicator": content.get("indicator"), "population": content.get("population"),
                    "title_edited": row.current_version > 1 and self._content(conn, row.id, 1)["title"] != content["title"],
                })
        return result

    def detail(self, company_id: str, insight_id: int) -> dict[str, Any]:
        """Everything about one insight, for the consultancy only: versions, original, comments."""
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, insight_id)
            versions = conn.execute(select(insight_versions).where(
                insight_versions.c.insight_id == insight_id).order_by(insight_versions.c.version)).all()
            notes = conn.execute(select(comments).where(comments.c.insight_id == insight_id).order_by(comments.c.id)).all()
            published = self._published(conn, insight_id)
            group = None
            if row.group_id is not None:
                members = conn.execute(select(insights).where(insights.c.group_id == row.group_id).order_by(insights.c.id)).all()
                evidence = []
                for member in members:
                    for e in self._content(conn, member.id, member.current_version)["evidence"]:
                        if e not in evidence:
                            evidence.append(e)
                group = {"id": row.group_id, "title": self._group_title(conn, row.group_id),
                         "insight_ids": [m.id for m in members], "evidence": evidence}
        return {
            "id": row.id, "company_id": row.company_id, "campaign_id": row.campaign_id, "origin": row.origin,
            "status": row.status, "current_version": row.current_version, "approved_version": row.approved_version,
            "published_version": published.version if published else None,
            "content": json.loads(versions[-1].content),
            "original": json.loads(versions[0].content),
            "versions": [{"version": v.version, "change_kind": v.change_kind, "author": v.author, "created_at": v.created_at,
                          "note": v.note, "content": json.loads(v.content)} for v in versions],
            "comments": [{"id": c.id, "version": c.version, "author": c.author, "created_at": c.created_at, "text": c.text}
                         for c in notes],
            "group": group,
        }

    def audit(self, company_id: str) -> list[dict[str, Any]]:
        with self.engine.connect() as conn:
            rows = conn.execute(select(audit_log).where(audit_log.c.company_id == company_id).order_by(audit_log.c.id)).all()
        return [{"at": r.at, "user": r.user_id, "action": r.action, "insight_id": r.insight_id, "version": r.version,
                 "detail": json.loads(r.detail)} for r in rows]

    def published_for_company(self, company_id: str) -> list[dict[str, Any]]:
        """What the company may read: only current publication snapshots."""
        with self.engine.connect() as conn:
            rows = conn.execute(select(publications).where(
                publications.c.company_id == company_id, publications.c.withdrawn_at.is_(None)).order_by(publications.c.id)).all()
        return [{**json.loads(r.snapshot), "published_at": r.published_at} for r in rows]


def _public_snapshot(insight_id: int, row, content: Mapping[str, Any], catalog: Catalog, group_title: str | None,
                     methodological_title: bool = False) -> dict[str, Any]:
    """Published content only: no comments, no history, no original proposal, no internal ids of reviewers."""
    cited = list(content["evidence"]) + [e for c in content.get("context", []) for e in c["evidence"]]
    return {
        "insight_id": insight_id,
        "campaign_id": row.campaign_id,
        "version": row.approved_version,
        "group": group_title,
        "type": content["type"],
        "title": content["title"],
        "title_methodological": methodological_title,
        "observation": content["observation"],
        "hypotheses": [{"text": h["text"], "kind": "hipotesis"} for h in content["hypotheses"]],
        "limitations": content["limitations"],
        "interventions": content.get("interventions", []),
        "recommendations": [r["text"] for r in content.get("recommendations", [])],
        "context": [{"kind": c["kind"], "statement": c["statement"], "evidence": c["evidence"]} for c in content.get("context", [])],
        "evidence": {e: catalog.evidence[e].model_dump(exclude_none=True) for e in dict.fromkeys(cited)},
    }
