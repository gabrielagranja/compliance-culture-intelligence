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
- Blocking, cancelling and reopening a closed action require a note.
- A due date cannot be set in the past; an open action past its due date is
  reported as overdue.
- Actions are consultancy working material: the company does not read them
  until the portal (task 5.1) defines what is shared.
"""

from __future__ import annotations

import json
from datetime import date
from typing import Any, Mapping

from sqlalchemy import Column, ForeignKey, Integer, MetaData, String, Table, Text, insert, select, update

from cci.review import APPROVED, ReviewError, ReviewStore, insights

PRIORITIES = ("alta", "media", "baja")
PENDING, IN_PROGRESS, BLOCKED, DONE, CANCELLED = "pendiente", "en_curso", "bloqueada", "completada", "cancelada"
STATES = (PENDING, IN_PROGRESS, BLOCKED, DONE, CANCELLED)
CLOSED = (DONE, CANCELLED)
NEEDS_NOTE = (BLOCKED, CANCELLED)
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

    def update(self, user: str, company_id: str, action_id: int, base_revision: int, changes: Mapping[str, Any],
               note: str = "") -> int:
        """A new revision with the changed fields (owner, priority, due date, status...)."""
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
                                                  changed=_dump(changed), note=note, author=user, created_at=self.review.clock()))
            self.review._audit(conn, user, company_id, "actualizar_accion", row.insight_id, row.insight_version,
                               action_id=action_id, revision=revision, fields=changed, previous_status=before, status=status,
                               note=note)
        return revision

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
