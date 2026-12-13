"""Versioned campaign report built from published snapshots (``add-consultancy-mvp`` task 5.2).

- The report of a campaign is assembled **only** from what the corporate portal
  already shows: the results publication of the campaign, its published
  insights and their published action plans. Nothing unpublished can enter it.
- Any consultant generates a **draft** version; only the approver approves it.
  Versions are immutable in content; the PDF and its SHA-256 are stored with it.
- The company lists and downloads approved versions only; a draft responds as
  if it did not exist (404).
- The PDF is drawn with matplotlib (already a dependency): a text document
  with sources, versions and limitations.
"""

from __future__ import annotations

import hashlib
import io
import json
import textwrap
from typing import Any, Mapping

from sqlalchemy import Column, Integer, LargeBinary, MetaData, String, Table, Text, insert, select, update

from cci.review import ReviewError, Reviewer, ReviewStore

DRAFT, APPROVED = "borrador", "aprobado"
SYNTHETIC = "Datos sintéticos de un escenario diseñado; no describen ninguna organización real."

metadata = MetaData()

reports = Table(
    "campaign_reports", metadata,
    Column("id", Integer, primary_key=True),
    Column("company_id", String, nullable=False),
    Column("campaign_id", String, nullable=False),
    Column("version", Integer, nullable=False),
    Column("status", String, nullable=False),
    Column("content", Text, nullable=False),
    Column("pdf", LargeBinary, nullable=False),
    Column("sha256", String, nullable=False),
    Column("created_by", String, nullable=False),
    Column("created_at", String, nullable=False),
    Column("approved_by", String, nullable=True),
    Column("approved_at", String, nullable=True),
)


NOTE_MAX = 600


def report_content(company: Mapping[str, Any], campaign_id: str, portal: Mapping[str, Any],
                   selection: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """The report of one campaign, cut from the portal content (published snapshots only).

    ``selection`` (#95) only narrows what is already published: which published findings go in (``insight_ids``,
    default all), whether results (``include_results``), their evolution (``include_evolution``) and the action plans
    (``include_actions``) do, and an optional cover note by the consultancy. It can never add anything unpublished.
    """
    selection = dict(selection or {})
    results = next((r for r in portal["results"] if r["campaign"]["id"] == campaign_id), None)
    insights = [i for i in portal["insights"] if i["campaign_id"] == campaign_id]
    if results is None and not insights:
        raise ReviewError(409, "No hay resultados ni conclusiones publicados de esta campaña: publícalos antes del informe.")
    available = [i["insight_id"] for i in insights]
    wanted = selection.get("insight_ids")
    if wanted is not None:
        unknown = sorted(set(wanted) - set(available))
        if unknown:
            raise ReviewError(422, "Solo se incluyen conclusiones publicadas de esta campaña.", [str(i) for i in unknown])
        insights = [i for i in insights if i["insight_id"] in set(wanted)]
    if not selection.get("include_results", True):
        results = None
    elif results is not None and not selection.get("include_evolution", True):
        results = {k: v for k, v in results.items() if k != "evolution"}
    note = str(selection.get("note") or "").strip()
    if len(note) > NOTE_MAX:
        raise ReviewError(422, f"La nota del informe admite como máximo {NOTE_MAX} caracteres.")
    if results is None and not insights:
        raise ReviewError(422, "Selecciona al menos los resultados o una conclusión para el informe.")
    ids = {i["insight_id"] for i in insights}
    return {
        "company": {"id": company["id"], "name": company["name"]},
        "campaign_id": campaign_id,
        "campaign_label": (results or {}).get("campaign", {}).get("label", campaign_id),
        "results": results,
        "insights": insights,
        "actions": [a for a in portal["actions"] if a["insight_id"] in ids] if selection.get("include_actions", True) else [],
        # What the consultancy chose for this version; the report still holds only published material.
        "selection": {"insight_ids": sorted(ids), "include_results": results is not None,
                      "include_evolution": bool(results and results.get("evolution")),
                      "include_actions": bool(selection.get("include_actions", True)), "note": note},
        "sources": {
            "results_published_at": (results or {}).get("published_at"),
            "insights": [{"id": i["insight_id"], "version": i["version"], "published_at": i["published_at"],
                          "evidence": len(i["evidence"])} for i in insights],
        },
        "notice": SYNTHETIC,
    }


# --- PDF ------------------------------------------------------------------------------------------------


class _Pages:
    """A4 pages of wrapped text drawn with matplotlib."""

    WIDTH, HEIGHT, TOP, BOTTOM, LINE = 8.27, 11.69, 0.94, 0.06, 0.018

    def __init__(self, pdf, footer: str):
        self.pdf, self.footer, self.figure, self.y, self.number = pdf, footer, None, 0.0, 0

    def _new(self) -> None:
        import matplotlib.pyplot as plt

        self.close()
        self.number += 1
        self.figure = plt.figure(figsize=(self.WIDTH, self.HEIGHT))
        self.figure.text(0.08, 0.03, f"{self.footer} · página {self.number}", fontsize=7, color="#555555")
        self.y = self.TOP

    def write(self, text: str, size: float = 9.5, bold: bool = False, gap: float = 0.0, indent: float = 0.0) -> None:
        width = int(90 * 9.5 / size) - int(indent * 100)
        for line in textwrap.wrap(text, width) or [""]:
            if self.figure is None or self.y < self.BOTTOM + 0.03:
                self._new()
            self.figure.text(0.08 + indent, self.y, line, fontsize=size, fontweight="bold" if bold else "normal", va="top")
            self.y -= self.LINE * size / 9.5
        self.y -= gap

    def close(self) -> None:
        import matplotlib.pyplot as plt

        if self.figure is not None:
            self.pdf.savefig(self.figure)
            plt.close(self.figure)
            self.figure = None


def _pct(value: Any) -> str:
    return "—" if value is None else f"{value:.1f} %".replace(".", ",")


def render_pdf(content: Mapping[str, Any], version: int, approved_at: str | None) -> bytes:
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib.backends.backend_pdf import PdfPages

    buffer = io.BytesIO()
    title = f"Informe de cultura ética · {content['company']['name']} · campaña de {content['campaign_label'].lower()}"
    state = f"versión {version} · " + (f"aprobada el {approved_at[:10]}" if approved_at else "BORRADOR, no válido para la empresa")
    with PdfPages(buffer, metadata={"Title": title, "Creator": "Compliance Culture Intelligence", "CreationDate": None}) as pdf:
        pages = _Pages(pdf, f"{content['company']['name']} · {content['campaign_label']} · {state}")
        pages.write(title, 14, bold=True, gap=0.008)
        pages.write(state[0].upper() + state[1:] + ".", 10, gap=0.004)
        pages.write(content["notice"], 9, gap=0.02)
        if content.get("selection", {}).get("note"):
            pages.write("Nota de Ethical Strategists", 11, bold=True, gap=0.002)
            pages.write(content["selection"]["note"], gap=0.014)
        results = content.get("results")
        if results:
            company = results["company"]
            pages.write("Resultados seleccionados", 12.5, bold=True, gap=0.006)
            if company.get("status") == "published":
                pages.write(f"{company.get('responses')} respuestas; participación {_pct(company.get('participation_percent'))}.",
                            gap=0.006)
                for d in company.get("dimensions", []):
                    value = _pct(d.get("strength_percent")) if d.get("status") == "published" else "protegido"
                    pages.write(f"• {d['label']}: fortaleza {value}", indent=0.02)
            else:
                pages.write("Los resultados de la empresa no se publican por protección del anonimato.")
            evolution = (results.get("evolution") or {}).get("company") or {}
            if evolution.get("status") == "published":
                labels = " → ".join(c["label"] for c in results["evolution"]["campaigns"])
                pages.write(f"Evolución ({labels}):", gap=0.002)
                for d in results["dimensions"]:
                    series = evolution.get("dimensions", {}).get(d["id"])
                    if series:
                        values = " → ".join(_pct(v) for v in series["values"])
                        change = series.get("total_change_points")
                        suffix = "" if change is None else f" ({change:+.1f} p.p.)".replace(".", ",", 1)
                        pages.write(f"• {d['label']}: {values}{suffix}", indent=0.02)
            hidden = [a for a in results.get("areas") or [] if a.get("status") != "published"]
            if hidden:
                pages.write(f"{len(hidden)} áreas no se muestran por protección del anonimato.", 8.5)
            pages.write("", gap=0.012)
        if content["insights"]:
            pages.write("Conclusiones, recomendaciones y planes de acción", 12.5, bold=True, gap=0.006)
        for insight in content["insights"]:
            pages.write(insight["title"], 11, bold=True, gap=0.002)
            pages.write(insight["observation"], gap=0.004)
            if insight["hypotheses"]:
                pages.write("Hipótesis para contrastar (no son conclusiones):", 9, bold=True)
                for h in insight["hypotheses"]:
                    pages.write(f"• {h['text']}", 9, indent=0.02)
            pages.write("Limitaciones:", 9, bold=True)
            for item in insight["limitations"]:
                pages.write(f"• {item}", 9, indent=0.02)
            for recommendation in insight["recommendations"]:
                pages.write(f"Recomendación: {recommendation}", 9.5, bold=True)
                for a in content["actions"]:
                    if a["insight_id"] == insight["insight_id"] and a["recommendation"] == recommendation:
                        pages.write(f"• {a['title']} · responsable: {a['owner']} · prioridad {a['priority']} · "
                                    f"plazo {a['due_date']} · estado {a['status'].replace('_', ' ')}", 9, indent=0.02)
            pages.write(f"Versión {insight['version']} publicada el {insight['published_at'][:10]}; "
                        f"{len(insight['evidence'])} evidencias verificadas.", 8, gap=0.012)
        pages.write("Fuentes y trazabilidad", 12.5, bold=True, gap=0.004)
        sources = content["sources"]
        if sources["results_published_at"]:
            pages.write(f"Resultados publicados el {sources['results_published_at'][:10]}, calculados con las reglas de "
                        "privacidad centrales (mínimo de respuestas válidas y alerta de áreas pequeñas).", 9)
        for s in sources["insights"]:
            pages.write(f"Hallazgo {s['id']}, versión {s['version']}, publicado el {s['published_at'][:10]} "
                        f"({s['evidence']} evidencias).", 9)
        pages.write("Las hipótesis no son conclusiones; las referencias públicas y el modelo de OSH Pulse son contexto "
                    "agregado y no estiman riesgo para la empresa ni para personas.", 9)
        pages.close()
    return buffer.getvalue()


class ReportStore:
    def __init__(self, review: ReviewStore):
        self.review = review
        self.engine = review.engine
        metadata.create_all(self.engine)

    def _row(self, conn, company_id: str, campaign_id: str, version: int):
        row = conn.execute(select(reports).where(reports.c.company_id == company_id, reports.c.campaign_id == campaign_id,
                                                 reports.c.version == version)).first()
        if row is None:
            raise ReviewError(404, "Recurso no encontrado.")
        return row

    def create_draft(self, user: str, company: Mapping[str, Any], campaign_id: str, portal: Mapping[str, Any],
                     selection: Mapping[str, Any] | None = None) -> int:
        content = report_content(company, campaign_id, portal, selection)
        with self.engine.begin() as conn:
            version = (conn.execute(select(reports.c.version).where(
                reports.c.company_id == company["id"], reports.c.campaign_id == campaign_id)
                .order_by(reports.c.version.desc())).scalars().first() or 0) + 1
            pdf = render_pdf(content, version, None)
            conn.execute(insert(reports).values(
                company_id=company["id"], campaign_id=campaign_id, version=version, status=DRAFT,
                content=json.dumps(content, ensure_ascii=False), pdf=pdf, sha256=hashlib.sha256(pdf).hexdigest(),
                created_by=user, created_at=self.review.clock()))
            self.review._audit(conn, user, company["id"], "crear_informe", campaign=campaign_id, report_version=version,
                               selection={**content["selection"], "note": bool(content["selection"]["note"])})
        return version

    def approve(self, user: Reviewer, company_id: str, campaign_id: str, version: int) -> None:
        """Approval re-draws the PDF with its approval date; the content stays the draft's."""
        if not user.can_approve:
            with self.engine.begin() as conn:
                self.review._audit(conn, user.id, company_id, "accion_denegada", requested="aprobar_informe",
                                   campaign=campaign_id, report_version=version)
            raise ReviewError(403, "Solo la persona responsable de aprobar aprueba informes.")
        with self.engine.begin() as conn:
            row = self._row(conn, company_id, campaign_id, version)
            if row.status == APPROVED:
                raise ReviewError(409, "Esta versión del informe ya está aprobada.")
            approved_at = self.review.clock()
            pdf = render_pdf(json.loads(row.content), version, approved_at)
            conn.execute(update(reports).where(reports.c.id == row.id).values(
                status=APPROVED, approved_by=user.id, approved_at=approved_at, pdf=pdf,
                sha256=hashlib.sha256(pdf).hexdigest()))
            self.review._audit(conn, user.id, company_id, "aprobar_informe", campaign=campaign_id, report_version=version)

    def list(self, company_id: str, approved_only: bool) -> list[dict[str, Any]]:
        query = select(reports).where(reports.c.company_id == company_id)
        if approved_only:
            query = query.where(reports.c.status == APPROVED)
        with self.engine.connect() as conn:
            rows = conn.execute(query.order_by(reports.c.campaign_id, reports.c.version)).all()
        return [{"campaign_id": r.campaign_id, "version": r.version, "status": r.status, "sha256": r.sha256,
                 "created_at": r.created_at, "approved_at": r.approved_at,
                 # What this version includes: the company only sees approved ones, so this is never a draft's detail.
                 "selection": json.loads(r.content).get("selection")} for r in rows]

    def pdf(self, company_id: str, campaign_id: str, version: int, approved_only: bool) -> tuple[bytes, str]:
        with self.engine.connect() as conn:
            row = self._row(conn, company_id, campaign_id, version)
        if approved_only and row.status != APPROVED:
            raise ReviewError(404, "Recurso no encontrado.")  # a draft does not exist for the company
        return row.pdf, row.sha256
