"""Action plans for approved recommendations (``add-consultancy-mvp`` task 4.4).

A recommendation belongs to an insight and is versioned and approved with it
(``cci.review``). Its action plan has a different life: owner, priority, due
date and status change while the work is carried out, and those changes must
not create insight versions nor send an approved insight back to review. So
actions live in their own tables, each one linked to:

- the insight, the **approved version** it was created from and the index and
  text of the recommendation in that version;
- the evidence of that version (all of it, or a subset), so the action keeps
  pointing at the facts that justified it even if the insight changes later.

Rules:

- An action is created only from a recommendation of an **approved** insight.
- Every change is a new **revision** (``base_revision`` guards concurrent
  edits, 409) with author, date and note, and goes to the audit log.
- Blocking, proposing a cancellation, cancelling and reopening a closed action
  require a note. Collaborators prepare and update plans and may propose a
  cancellation; only users with the ``aprobar`` permission cancel for good or
  reopen a cancelled action (decision of 2026-12-07); denied attempts are logged.
- A due date cannot be set in the past; an open action past its due date is
  reported as overdue.
- **Publication (task 5.1).** The company reads an action only after the
  approver approves one revision and publishes it: a frozen snapshot, shown
  while the insight it comes from is published and the recommendation is part
  of that publication. Later revisions do not change what was published until a
  new revision is approved and published.
"""

from __future__ import annotations

import json
from datetime import date
from typing import Any, Mapping

from sqlalchemy import Column, ForeignKey, Integer, MetaData, String, Table, Text, insert, select, update

from cci.review import APPROVED, ReviewError, Reviewer, ReviewStore, insights

PRIORITIES = ("alta", "media", "baja")
PENDING, IN_PROGRESS, BLOCKED, DONE, CANCELLED = "pendiente", "en_curso", "bloqueada", "completada", "cancelada"
CANCEL_PROPOSED = "cancelacion_propuesta"
STATES = (PENDING, IN_PROGRESS, BLOCKED, CANCEL_PROPOSED, DONE, CANCELLED)
CLOSED = (DONE, CANCELLED)
NEEDS_NOTE = (BLOCKED, CANCEL_PROPOSED, CANCELLED)
EDITABLE = ("title", "description", "owner", "priority", "due_date", "status")

metadata = MetaData()

actions = Table(
    "action_plans", metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", String, nullable=False),
    Column("insight_id", Integer, ForeignKey(insights.c.id), nullable=False),
    Column("insight_version", Integer, nullable=False),
    Column("recommendation_index", Integer, nullable=False),
    Column("revision", Integer, nullable=False),
    Column("state", Text, nullable=False),  # current fields, JSON
    Column("created_by", String, nullable=False),
    Column("created_at", String, nullable=False),
)
revisions = Table(
    "action_plan_revisions", metadata,
    Column("action_id", Integer, ForeignKey("action_plans.id"), primary_key=True),
    Column("revision", Integer, primary_key=True),
    Column("state", Text, nullable=False),
    Column("changed", Text, nullable=False),  # field names, JSON
    Column("note", Text, nullable=False),
    Column("author", String, nullable=False),
    Column("created_at", String, nullable=False),
)
approvals = Table(
    "action_plan_approvals", metadata,
    Column("id", Integer, primary_key=True),
    Column("action_id", Integer, ForeignKey("action_plans.id"), nullable=False),
    Column("revision", Integer, nullable=False),
    Column("approved_by", String, nullable=False),
    Column("approved_at", String, nullable=False),
)
publications = Table(
    "action_plan_publications", metadata,
    Column("id", Integer, primary_key=True),
    Column("action_id", Integer, ForeignKey("action_plans.id"), nullable=False),
    Column("company_id", String, nullable=False),
    Column("insight_id", Integer, nullable=False),
    Column("revision", Integer, nullable=False),
    Column("snapshot", Text, nullable=False),
    Column("published_by", String, nullable=False),
    Column("published_at", String, nullable=False),
    Column("withdrawn_by", String, nullable=True),
    Column("withdrawn_at", String, nullable=True),
)


def _dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


class ActionStore:
    """Action plans over the review store: same database, same audit log."""

    def __init__(self, review: ReviewStore):
        self.review = review
        self.engine = review.engine
        metadata.create_all(self.engine)

    def _today(self) -> date:
        return date.fromisoformat(self.review.clock()[:10])

    def _check_fields(self, fields: Mapping[str, Any], previous: Mapping[str, Any] | None = None) -> dict[str, Any]:
        state = dict(previous or {})
        for key in EDITABLE:
            if key in fields and fields[key] is not None:
                state[key] = fields[key].strip() if isinstance(fields[key], str) else fields[key]
        errors = []
        if not 3 <= len(state.get("title", "")) <= 200:
            errors.append("el título de la acción debe tener entre 3 y 200 caracteres")
        if len(state.get("description", "")) > 2000:
            errors.append("la descripción supera los 2000 caracteres")
        if not 2 <= len(state.get("owner", "")) <= 120:
            errors.append("indica la persona o el rol responsable (entre 2 y 120 caracteres)")
        if state.get("priority") not in PRIORITIES:
            errors.append(f"prioridad no válida; usa {', '.join(PRIORITIES)}")
        if state.get("status") not in STATES:
            errors.append(f"estado no válido; usa {', '.join(STATES)}")
        try:
            due = date.fromisoformat(str(state.get("due_date", "")))
        except ValueError:
            errors.append("el plazo debe ser una fecha AAAA-MM-DD")
        else:
            changed_due = previous is None or previous.get("due_date") != state["due_date"]
            if changed_due and due < self._today():
                errors.append("el plazo no puede ser una fecha pasada")
        if errors:
            raise ReviewError(422, "La acción no es válida.", errors)
        state.setdefault("description", "")
        return state

    # --- creation -----------------------------------------------------------------------

    def create(self, user: str, company_id: str, insight_id: int, recommendation: int, fields: Mapping[str, Any]) -> int:
        """An action from a recommendation of the approved version of an insight."""
        with self.engine.begin() as conn:
            row = self.review._row(conn, company_id, insight_id)
            if row.status != APPROVED or row.approved_version is None:
                raise ReviewError(409, "Solo se planifican acciones de recomendaciones de un hallazgo aprobado.")
            content = self.review._content(conn, insight_id, row.approved_version)
            recommendations = content.get("recommendations", [])
            if not 0 <= recommendation < len(recommendations):
                raise ReviewError(422, "La recomendación no existe en la versión aprobada.")
            evidence = list(fields.get("evidence") or content["evidence"])
            foreign = [e for e in evidence if e not in content["evidence"]]
            if foreign or not evidence:
                raise ReviewError(422, "La acción solo puede citar evidencias del hallazgo aprobado.", foreign)
            state = self._check_fields({**fields, "status": PENDING})
            state.update(recommendation=recommendations[recommendation]["text"], evidence=list(dict.fromkeys(evidence)))
            now = self.review.clock()
            action_id = conn.execute(insert(actions).values(
                company_id=company_id, insight_id=insight_id, insight_version=row.approved_version,
                recommendation_index=recommendation, revision=1, state=_dump(state), created_by=user, created_at=now,
            )).inserted_primary_key[0]
            conn.execute(insert(revisions).values(action_id=action_id, revision=1, state=_dump(state),
                                                  changed=_dump(sorted(EDITABLE)), note="", author=user, created_at=now))
            self.review._audit(conn, user, company_id, "crear_accion", insight_id, row.approved_version, action_id=action_id,
                               recommendation=recommendation, priority=state["priority"], due_date=state["due_date"])
        return action_id

    # --- updates ------------------------------------------------------------------------

    def _row(self, conn, company_id: str, action_id: int):
        row = conn.execute(select(actions).where(actions.c.id == action_id, actions.c.company_id == company_id)).first()
        if row is None:
            raise ReviewError(404, "Recurso no encontrado.")
        return row

    def _deny(self, user: Reviewer, company_id: str, row, action: str, message: str) -> None:
        with self.engine.begin() as conn:
            self.review._audit(conn, user.id, company_id, "accion_denegada", row.insight_id, row.insight_version,
                               requested=action, action_id=row.id)
        raise ReviewError(403, message)

    def update(self, user: Reviewer, company_id: str, action_id: int, base_revision: int, changes: Mapping[str, Any],
               note: str = "") -> int:
        """A new revision with the changed fields (owner, priority, due date, status...)."""
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, action_id)
        previous = json.loads(row.state)
        wanted = changes.get("status") or previous["status"]
        if not user.can_approve and wanted != previous["status"] and CANCELLED in (wanted, previous["status"]):
            self._deny(user, company_id, row, "cancelar_accion" if wanted == CANCELLED else "reabrir_accion",
                       "Solo la persona responsable de aprobar cancela o reabre acciones; propón la cancelación y justifícala.")
        if previous["status"] == CANCELLED and not user.can_approve:
            self._deny(user, company_id, row, "editar_accion_cancelada", "Una acción cancelada solo la reabre quien aprueba.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, action_id)
            if base_revision != row.revision:
                raise ReviewError(409, f"La revisión vigente es la {row.revision}; vuelve a leer la acción.")
            previous = json.loads(row.state)
            state = self._check_fields(changes, previous)
            changed = sorted(k for k in EDITABLE if state.get(k) != previous.get(k))
            if not changed:
                raise ReviewError(422, "La actualización no cambia nada.")
            status, before = state["status"], previous["status"]
            if status != before and (status in NEEDS_NOTE or before in CLOSED) and not note.strip():
                raise ReviewError(422, "Justifica en la nota el bloqueo, la cancelación o la reapertura de la acción.")
            revision = row.revision + 1
            conn.execute(update(actions).where(actions.c.id == action_id).values(revision=revision, state=_dump(state)))
            conn.execute(insert(revisions).values(action_id=action_id, revision=revision, state=_dump(state),
                                                  changed=_dump(changed), note=note, author=user.id, created_at=self.review.clock()))
            self.review._audit(conn, user.id, company_id, "actualizar_accion", row.insight_id, row.insight_version,
                               action_id=action_id, revision=revision, fields=changed, previous_status=before, status=status,
                               note=note)
        return revision

    # --- approval and publication (task 5.1) ---------------------------------------------

    def _approved_revision(self, conn, action_id: int) -> int | None:
        return conn.execute(select(approvals.c.revision).where(approvals.c.action_id == action_id)
                            .order_by(approvals.c.id.desc())).scalars().first()

    def _published(self, conn, action_id: int):
        return conn.execute(select(publications).where(
            publications.c.action_id == action_id, publications.c.withdrawn_at.is_(None))).first()

    def approve(self, user: Reviewer, company_id: str, action_id: int, revision: int, note: str = "") -> None:
        """Approve one revision of the plan; any later revision needs a new approval."""
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, action_id)
        if not user.can_approve:
            self._deny(user, company_id, row, "aprobar_accion", "Solo la persona responsable de aprobar aprueba planes de acción.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, action_id)
            if revision != row.revision:
                raise ReviewError(409, f"La revisión vigente es la {row.revision}; vuelve a leer la acción.")
            if json.loads(row.state)["status"] == CANCEL_PROPOSED:
                raise ReviewError(409, "Resuelve antes la propuesta de cancelación.")
            if self._approved_revision(conn, action_id) == revision:
                raise ReviewError(409, "Esta revisión ya está aprobada.")
            conn.execute(insert(approvals).values(action_id=action_id, revision=revision, approved_by=user.id,
                                                  approved_at=self.review.clock()))
            self.review._audit(conn, user.id, company_id, "aprobar_accion", row.insight_id, row.insight_version,
                               action_id=action_id, revision=revision, note=note)

    def publish(self, user: Reviewer, company_id: str, action_id: int) -> int:
        """Freeze the approved revision for the company, next to its published insight."""
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, action_id)
        if not user.can_publish:
            self._deny(user, company_id, row, "publicar_accion", "Solo la persona responsable de publicar publica planes de acción.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, action_id)
            approved = self._approved_revision(conn, action_id)
            if approved is None or approved != row.revision:
                raise ReviewError(409, "Solo se publica la revisión vigente y aprobada de una acción.")
            insight = self.review._published(conn, row.insight_id)
            if insight is None:
                raise ReviewError(409, "Publica antes el hallazgo del que procede la acción.")
            state = json.loads(row.state)
            if state["recommendation"] not in json.loads(insight.snapshot)["recommendations"]:
                raise ReviewError(409, "La recomendación de la acción no forma parte del hallazgo publicado.")
            current = self._published(conn, action_id)
            if current is not None:
                if current.revision == row.revision:
                    raise ReviewError(409, "Esta revisión ya está publicada.")
                conn.execute(update(publications).where(publications.c.id == current.id).values(
                    withdrawn_by=user.id, withdrawn_at=self.review.clock()))
            snapshot = {
                "action_id": action_id, "insight_id": row.insight_id, "revision": row.revision,
                **{k: state[k] for k in ("title", "description", "owner", "priority", "due_date", "status",
                                         "recommendation", "evidence")},
            }
            publication_id = conn.execute(insert(publications).values(
                action_id=action_id, company_id=company_id, insight_id=row.insight_id, revision=row.revision,
                snapshot=_dump(snapshot), published_by=user.id, published_at=self.review.clock(),
            )).inserted_primary_key[0]
            self.review._audit(conn, user.id, company_id, "publicar_accion", row.insight_id, row.insight_version,
                               action_id=action_id, revision=row.revision,
                               replaces=None if current is None else current.revision)
        return publication_id

    def withdraw(self, user: Reviewer, company_id: str, action_id: int, note: str = "") -> None:
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, action_id)
        if not user.can_publish:
            self._deny(user, company_id, row, "retirar_accion", "Solo la persona responsable de publicar retira publicaciones.")
        with self.engine.begin() as conn:
            current = self._published(conn, action_id)
            if current is None:
                raise ReviewError(409, "La acción no está publicada.")
            conn.execute(update(publications).where(publications.c.id == current.id).values(
                withdrawn_by=user.id, withdrawn_at=self.review.clock()))
            self.review._audit(conn, user.id, company_id, "retirar_accion", row.insight_id, row.insight_version,
                               action_id=action_id, revision=current.revision, note=note)

    def published_for_company(self, company_id: str) -> list[dict[str, Any]]:
        """Published action snapshots whose insight is published too: what the company may read."""
        with self.engine.connect() as conn:
            rows = conn.execute(select(publications).where(
                publications.c.company_id == company_id, publications.c.withdrawn_at.is_(None)).order_by(publications.c.id)).all()
            visible = []
            for row in rows:
                insight = self.review._published(conn, row.insight_id)
                snapshot = json.loads(row.snapshot)
                if insight is not None and snapshot["recommendation"] in json.loads(insight.snapshot)["recommendations"]:
                    visible.append({**snapshot, "published_at": row.published_at})
        return visible

    # --- reading ------------------------------------------------------------------------

    def _summary(self, conn, row) -> dict[str, Any]:
        state = json.loads(row.state)
        insight = conn.execute(select(insights).where(insights.c.id == row.insight_id)).first()
        current = self.review._content(conn, row.insight_id, insight.current_version)
        return {
            "id": row.id, "insight_id": row.insight_id, "insight_version": row.insight_version,
            "recommendation_index": row.recommendation_index, "revision": row.revision,
            **state,
            "overdue": state["status"] not in CLOSED and date.fromisoformat(state["due_date"]) < self._today(),
            "insight_status": insight.status,
            # The insight may have been edited after approval: is the recommendation still there?
            "recommendation_current": any(r["text"] == state["recommendation"] for r in current.get("recommendations", [])),
            "created_by": row.created_by, "created_at": row.created_at,
            "approved_revision": self._approved_revision(conn, row.id),
            "published_revision": (lambda p: None if p is None else p.revision)(self._published(conn, row.id)),
        }

    def list(self, company_id: str, insight_id: int | None = None, status: str | None = None) -> dict[str, Any]:
        """Open work first: by priority, then due date."""
        query = select(actions).where(actions.c.company_id == company_id)
        if insight_id is not None:
            query = query.where(actions.c.insight_id == insight_id)
        with self.engine.connect() as conn:
            items = [self._summary(conn, row) for row in conn.execute(query.order_by(actions.c.id)).all()]
        if status is not None:
            items = [i for i in items if i["status"] == status]
        items.sort(key=lambda i: (i["status"] in CLOSED, PRIORITIES.index(i["priority"]), i["due_date"], i["id"]))
        counts = {s: sum(i["status"] == s for i in items) for s in STATES}
        return {"actions": items, "counts": counts, "overdue": sum(i["overdue"] for i in items)}

    def detail(self, company_id: str, action_id: int) -> dict[str, Any]:
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, action_id)
            history = conn.execute(select(revisions).where(revisions.c.action_id == action_id)
                                   .order_by(revisions.c.revision)).all()
            summary = self._summary(conn, row)
        return {**summary, "history": [
            {"revision": h.revision, "author": h.author, "created_at": h.created_at, "note": h.note,
             "changed": json.loads(h.changed), "state": json.loads(h.state)} for h in history]}
