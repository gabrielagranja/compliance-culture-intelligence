"""Results published to the corporate portal (``add-consultancy-mvp`` task 5.1).

The portal is read-only and never computes anything for the company: it shows
frozen snapshots that the approver published. Insight and action snapshots come
from ``cci.review`` and ``cci.actions``; this module adds the results:

- The approver selects, for one campaign, which dimensions (with their
  questions) to publish, whether to include areas and whether to include the
  evolution up to that campaign.
- The snapshot is cut from the protected aggregated outputs (``cci.pulse``
  with the central privacy rules): a suppressed area or question keeps only
  its status, and the alert for areas under 10 people travels with the areas.
- A new publication for the same campaign replaces the previous one; internal
  changes never modify what was published. Every publication and withdrawal
  goes to the audit log.
"""

from __future__ import annotations

import json
from typing import Any, Mapping, Sequence

from sqlalchemy import Column, Integer, MetaData, String, Text, Table, insert, select, update

from cci.analytics import campaign_evolution
from cci.review import ReviewError, Reviewer, ReviewStore

SYNTHETIC = "Datos sintéticos de un escenario diseñado; no describen ninguna organización real."

metadata = MetaData()

results_publications = Table(
    "results_publications", metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", String, nullable=False),
    Column("campaign_id", String, nullable=False),
    Column("selection", Text, nullable=False),
    Column("snapshot", Text, nullable=False),
    Column("published_by", String, nullable=False),
    Column("published_at", String, nullable=False),
    Column("withdrawn_by", String, nullable=True),
    Column("withdrawn_at", String, nullable=True),
)

POPULATION_FIELDS = ("status", "responses", "headcount", "participation_percent")


def _population(item: Mapping[str, Any], dimensions: set[str]) -> dict[str, Any]:
    """One population (company or area) restricted to the selected dimensions; protected ones keep their status."""
    base = {k: item[k] for k in ("id", "label") if k in item}
    if item.get("status") != "published":
        return {**base, "status": item.get("status")}
    return {
        **base,
        **{k: item[k] for k in POPULATION_FIELDS if k in item},
        "dimensions": [d for d in item.get("dimensions", []) if d["id"] in dimensions],
        # The portal keeps what the approver chose to publish: the split by option is only for the consultancy's analysis.
        "questions": [{k: v for k, v in q.items() if k != "option_percent"}
                      for q in item.get("questions", []) if q.get("dimension") in dimensions],
    }


def _evolution_population(item: Mapping[str, Any], dimensions: set[str]) -> dict[str, Any]:
    base = {k: item[k] for k in ("id", "label") if k in item}
    if item.get("status") != "published":
        return {**base, "status": item.get("status")}
    return {**base, "status": item["status"], "participation_percent": item.get("participation_percent"),
            "dimensions": {k: v for k, v in item.get("dimensions", {}).items() if k in dimensions}}


def results_snapshot(campaign_id: str, rows: Sequence[Any], outputs: Sequence[Mapping[str, Any]],
                     selection: Mapping[str, Any]) -> dict[str, Any]:
    """The published cut of one campaign's protected results (and their evolution)."""
    ids = [r.id for r in rows]
    if campaign_id not in ids:
        raise ReviewError(404, "Recurso no encontrado.")
    index = ids.index(campaign_id)
    output = outputs[index]
    known = {d["id"]: d["label"] for d in output["dimensions"]}
    unknown = [d for d in selection["dimensions"] if d not in known]
    if unknown or not selection["dimensions"]:
        raise ReviewError(422, "Selecciona dimensiones existentes del cuestionario.", unknown)
    # A dimension left out of the campaign's figures (an official question rewritten or removed) has nothing to publish.
    left_out = sorted({q["dimension"] for q in output.get("excluded_questions", [])} & set(selection["dimensions"]))
    if left_out:
        raise ReviewError(422, "Estas dimensiones no se calculan en esta campaña porque se modificó alguna de sus preguntas.",
                          left_out)
    chosen = set(selection["dimensions"])
    snapshot: dict[str, Any] = {
        "campaign": {"id": rows[index].id, "label": rows[index].label},
        "questionnaire_version": output["questionnaire_version"],
        "privacy": output["privacy"],
        "vocabulary": output.get("vocabulary", {}),
        # How a dimension's share is computed (pooled: favourable answers over the valid answers of its questions).
        "dimension_method": output.get("config", {}).get("dimension_method"),
        "dimensions": [{"id": d, "label": known[d]} for d in known if d in chosen],
        "company": _population(output["company"], chosen),
        "synthetic_notice": SYNTHETIC,
    }
    if selection.get("include_areas"):
        snapshot["areas"] = [_population(a, chosen) for a in output.get("areas", [])]
        snapshot["alerts"] = output.get("alerts", [])
    if selection.get("include_evolution") and index > 0:
        evolution = campaign_evolution([{"id": r.id, "label": r.label} for r in rows[: index + 1]], outputs[: index + 1])
        snapshot["evolution"] = {
            "campaigns": evolution["campaigns"], "status": evolution["status"],
            "company": _evolution_population(evolution["company"], chosen),
        }
        if selection.get("include_areas"):
            snapshot["evolution"]["areas"] = [_evolution_population(a, chosen) for a in evolution.get("areas", [])]
    return snapshot


class PortalStore:
    def __init__(self, review: ReviewStore):
        self.review = review
        self.engine = review.engine
        metadata.create_all(self.engine)

    def _current(self, conn, company_id: str, campaign_id: str):
        return conn.execute(select(results_publications).where(
            results_publications.c.company_id == company_id, results_publications.c.campaign_id == campaign_id,
            results_publications.c.withdrawn_at.is_(None))).first()

    def _deny(self, user: Reviewer, company_id: str, action: str) -> None:
        with self.engine.begin() as conn:
            self.review._audit(conn, user.id, company_id, "accion_denegada", requested=action)
        raise ReviewError(403, "Solo la persona responsable de publicar publica o retira resultados.")

    def publish_results(self, user: Reviewer, company_id: str, campaign_id: str, rows: Sequence[Any],
                        outputs: Sequence[Mapping[str, Any]], selection: Mapping[str, Any]) -> dict[str, Any]:
        if not user.can_publish:
            self._deny(user, company_id, "publicar_resultados")
        snapshot = results_snapshot(campaign_id, rows, outputs, selection)
        chosen = {k: selection.get(k) for k in ("dimensions", "include_areas", "include_evolution")}
        with self.engine.begin() as conn:
            current = self._current(conn, company_id, campaign_id)
            if current is not None:
                conn.execute(update(results_publications).where(results_publications.c.id == current.id).values(
                    withdrawn_by=user.id, withdrawn_at=self.review.clock()))
            published_at = self.review.clock()
            publication_id = conn.execute(insert(results_publications).values(
                company_id=company_id, campaign_id=campaign_id, selection=json.dumps(chosen, ensure_ascii=False),
                snapshot=json.dumps(snapshot, ensure_ascii=False), published_by=user.id, published_at=published_at,
            )).inserted_primary_key[0]
            self.review._audit(conn, user.id, company_id, "publicar_resultados", campaign=campaign_id, selection=chosen,
                               note=selection.get("note", ""), replaces=None if current is None else current.id)
        return {"publication_id": publication_id, "published_at": published_at, **snapshot}

    def withdraw_results(self, user: Reviewer, company_id: str, campaign_id: str) -> None:
        if not user.can_publish:
            self._deny(user, company_id, "retirar_resultados")
        with self.engine.begin() as conn:
            current = self._current(conn, company_id, campaign_id)
            if current is None:
                raise ReviewError(409, "Los resultados de esta campaña no están publicados.")
            conn.execute(update(results_publications).where(results_publications.c.id == current.id).values(
                withdrawn_by=user.id, withdrawn_at=self.review.clock()))
            self.review._audit(conn, user.id, company_id, "retirar_resultados", campaign=campaign_id)

    def published_results(self, company_id: str) -> list[dict[str, Any]]:
        with self.engine.connect() as conn:
            rows = conn.execute(select(results_publications).where(
                results_publications.c.company_id == company_id, results_publications.c.withdrawn_at.is_(None))
                .order_by(results_publications.c.campaign_id)).all()
        return [{**json.loads(r.snapshot), "published_at": r.published_at} for r in rows]
