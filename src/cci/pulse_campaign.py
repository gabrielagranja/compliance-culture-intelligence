"""Pulse connected to campaigns (``add-consultancy-mvp`` task 6.1).

- A consultant of the company prepares a campaign as a draft (one at a time),
  edits every text that does not change the methodology (name, welcome,
  introduction, the open question's wording, the closing message and the
  planned closing date), previews it and opens it; then closes it. The twelve
  questions, their scale and the anonymity and ethics-channel notices are fixed.
  The new campaign keeps the areas and headcounts of the latest one. The
  questionnaire is the official version, the same for every campaign, so
  campaigns stay comparable.
- Opening a campaign creates its anonymous link: one random code per
  campaign, never per person. Anyone with the link answers that campaign
  without signing in; the code is not stored with the response.
- While a campaign is a draft or open, nothing is calculated from it: results,
  findings, evolution and publications only use closed campaigns.
- An employee answers the open campaign of their company. The response is
  stored like the pilot's: company, campaign, area, answers and an optional
  comment. **No user, timestamp, address or token is stored**, and any extra
  field is rejected (``cci.pulse.validate_response``).
- Origin stays ``pulse_simulated``: the MVP works only with synthetic data.
"""

from __future__ import annotations

import re
import secrets
from datetime import date
from typing import Any, Mapping

from sqlalchemy import Column, MetaData, String, Table, Text, delete, inspect, insert, select, text, update

from cci import pilot
from cci.pulse import Area, PulseError, Questionnaire, validate_response
from cci.review import ReviewError, ReviewStore
from cci.storage import Origin

DRAFT, OPEN, CLOSED = "borrador", "abierta", "cerrada"
CAMPAIGN_ID = re.compile(r"^\d{4}-\d{2}$")
WELCOME_MAX = 600
# Texts the consultant may rewrite; ``None`` keeps the official one. Maximum lengths per text.
TEXTS = {"introduction": 600, "open_question": 200, "thanks": 300}

# Kept apart from the pilot schema: created on start, so an existing database gains it without
# any change to its tables.
metadata = MetaData()
campaign_settings = Table(
    "campaign_settings", metadata,
    Column("company_id", String, primary_key=True),
    Column("campaign_id", String, primary_key=True),
    Column("welcome", Text, nullable=False, default=""),
    Column("closes_on", String, nullable=True),
    # One code per campaign for its anonymous link; it identifies the campaign, never a person.
    Column("link_code", String, nullable=True, unique=True),
    # Rewritten texts; NULL means the official text of the questionnaire.
    *(Column(name, Text, nullable=True) for name in TEXTS),
)


def _add_missing_columns(engine) -> None:
    """A database created before the editable texts existed gains their columns; nothing is removed."""
    present = {c["name"] for c in inspect(engine).get_columns("campaign_settings")}
    with engine.begin() as conn:
        for name in TEXTS:
            if name not in present:
                conn.execute(text(f"ALTER TABLE campaign_settings ADD COLUMN {name} TEXT"))


class PulseCampaigns:
    def __init__(self, review: ReviewStore, questionnaire: Questionnaire):
        self.review, self.engine, self.questionnaire = review, review.engine, questionnaire
        metadata.create_all(self.engine)
        _add_missing_columns(self.engine)

    def open_campaign(self, company_id: str) -> Any:
        with self.engine.connect() as conn:
            return conn.execute(select(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.status == OPEN)).first()

    def _campaign(self, conn, company_id: str, campaign_id: str) -> Any:
        row = conn.execute(select(pilot.campaigns).where(
            pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id)).first()
        if row is None:
            raise ReviewError(404, "Recurso no encontrado.")
        return row

    def _draft(self, conn, company_id: str, campaign_id: str) -> Any:
        row = self._campaign(conn, company_id, campaign_id)
        if row.status != DRAFT:
            raise ReviewError(409, "La campaña ya está en marcha: solo se modifica mientras es un borrador.")
        return row

    @staticmethod
    def _label(label: str) -> str:
        label = label.strip()
        if not 3 <= len(label) <= 60:
            raise ReviewError(422, "El nombre de la campaña debe tener entre 3 y 60 caracteres.")
        return label

    def create(self, user: str, company_id: str, campaign_id: str, label: str) -> dict[str, Any]:
        """A draft: nobody can answer it until the consultant opens it."""
        if not CAMPAIGN_ID.match(campaign_id):
            raise ReviewError(422, "El identificador de la campaña es el mes en formato AAAA-MM.")
        label = self._label(label)
        with self.engine.begin() as conn:
            rows = conn.execute(select(pilot.campaigns).where(pilot.campaigns.c.company_id == company_id)
                                .order_by(pilot.campaigns.c.id)).all()
            if any(r.status == OPEN for r in rows):
                raise ReviewError(409, "Ya hay una campaña abierta: ciérrala antes de preparar otra.")
            if any(r.status == DRAFT for r in rows):
                raise ReviewError(409, "Ya hay una campaña en borrador: termínala o descártala antes de preparar otra.")
            if rows and campaign_id <= rows[-1].id:
                raise ReviewError(409, "La campaña nueva debe ser posterior a la última.")
            if not rows:
                raise ReviewError(409, "La empresa no tiene una campaña anterior de la que tomar sus áreas.")
            headcounts = conn.execute(select(pilot.campaign_areas).where(
                pilot.campaign_areas.c.company_id == company_id,
                pilot.campaign_areas.c.campaign_id == rows[-1].id)).all()
            conn.execute(insert(pilot.campaigns).values(
                company_id=company_id, id=campaign_id, label=label,
                questionnaire_version=self.questionnaire.version, status=DRAFT))
            conn.execute(insert(pilot.campaign_areas), [
                {"company_id": company_id, "campaign_id": campaign_id, "area_id": h.area_id, "headcount": h.headcount}
                for h in headcounts])
            conn.execute(insert(campaign_settings).values(company_id=company_id, campaign_id=campaign_id, welcome=""))
            self.review._audit(conn, user, company_id, "preparar_campana", campaign=campaign_id)
        return {"id": campaign_id, "label": label, "status": DRAFT}

    def settings(self, company_id: str, campaign_id: str) -> dict[str, Any]:
        with self.engine.connect() as conn:
            row = self._campaign(conn, company_id, campaign_id)
            extra = conn.execute(select(campaign_settings).where(
                campaign_settings.c.company_id == company_id, campaign_settings.c.campaign_id == campaign_id)).first()
        return {
            "id": row.id, "label": row.label, "status": row.status, "questionnaire_version": row.questionnaire_version,
            "welcome": extra.welcome if extra else "", "closes_on": extra.closes_on if extra else None,
            "link_code": extra.link_code if extra and row.status == OPEN else None,
            **{name: getattr(extra, name) if extra else None for name in TEXTS},
        }

    def personalise(self, user: str, company_id: str, campaign_id: str, label: str | None,
                    welcome: str | None, closes_on: str | None, texts: Mapping[str, str | None] | None = None) -> dict[str, Any]:
        values: dict[str, Any] = {}
        for name, value in (texts or {}).items():
            if name not in TEXTS or value is None:
                continue
            value = value.strip()
            if len(value) > TEXTS[name]:
                raise ReviewError(422, f"El texto «{name}» admite como máximo {TEXTS[name]} caracteres.")
            values[name] = value or None  # empty: back to the official text
        if welcome is not None:
            welcome = welcome.strip()
            if len(welcome) > WELCOME_MAX:
                raise ReviewError(422, f"El mensaje de bienvenida admite como máximo {WELCOME_MAX} caracteres.")
            values["welcome"] = welcome
        if closes_on is not None:
            if closes_on == "":
                values["closes_on"] = None
            else:
                try:
                    planned = date.fromisoformat(closes_on)
                except ValueError as error:
                    raise ReviewError(422, "La fecha prevista de cierre tiene el formato AAAA-MM-DD.") from error
                if planned.isoformat() < self.review.clock()[:10]:
                    raise ReviewError(422, "La fecha prevista de cierre no puede ser anterior a hoy.")
                values["closes_on"] = planned.isoformat()
        with self.engine.begin() as conn:
            self._draft(conn, company_id, campaign_id)
            if label is not None:
                conn.execute(update(pilot.campaigns).where(
                    pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id
                ).values(label=self._label(label)))
            if values:
                key = (campaign_settings.c.company_id == company_id) & (campaign_settings.c.campaign_id == campaign_id)
                if conn.execute(select(campaign_settings.c.campaign_id).where(key)).first() is None:
                    conn.execute(insert(campaign_settings).values(company_id=company_id, campaign_id=campaign_id,
                                                                  welcome=values.pop("welcome", ""), **values))
                else:
                    conn.execute(update(campaign_settings).where(key).values(**values))
            self.review._audit(conn, user, company_id, "personalizar_campana", campaign=campaign_id)
        return self.settings(company_id, campaign_id)

    def discard(self, user: str, company_id: str, campaign_id: str) -> None:
        """A draft that was never opened has no responses: it can be removed."""
        with self.engine.begin() as conn:
            self._draft(conn, company_id, campaign_id)
            conn.execute(delete(campaign_settings).where(
                campaign_settings.c.company_id == company_id, campaign_settings.c.campaign_id == campaign_id))
            conn.execute(delete(pilot.campaign_areas).where(
                pilot.campaign_areas.c.company_id == company_id, pilot.campaign_areas.c.campaign_id == campaign_id))
            conn.execute(delete(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id))
            self.review._audit(conn, user, company_id, "descartar_campana", campaign=campaign_id)

    def open(self, user: str, company_id: str, campaign_id: str) -> dict[str, Any]:
        """The draft starts: from now on it is answered through its anonymous link and can no longer change."""
        code = secrets.token_urlsafe(16)
        with self.engine.begin() as conn:
            self._draft(conn, company_id, campaign_id)
            if conn.execute(select(pilot.campaigns.c.id).where(
                    pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.status == OPEN)).first() is not None:
                raise ReviewError(409, "Ya hay una campaña abierta: ciérrala antes de abrir otra.")
            conn.execute(update(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id).values(status=OPEN))
            key = (campaign_settings.c.company_id == company_id) & (campaign_settings.c.campaign_id == campaign_id)
            if conn.execute(select(campaign_settings.c.campaign_id).where(key)).first() is None:
                conn.execute(insert(campaign_settings).values(company_id=company_id, campaign_id=campaign_id,
                                                              welcome="", link_code=code))
            else:
                conn.execute(update(campaign_settings).where(key).values(link_code=code))
            self.review._audit(conn, user, company_id, "abrir_campana", campaign=campaign_id)
        return self.settings(company_id, campaign_id)

    def link(self, user: str, company_id: str, campaign_id: str) -> dict[str, Any]:
        """The anonymous link of an open campaign, created on request if it was opened before links existed.

        Asking again returns the same link: one code per campaign, never one per person.
        """
        with self.engine.begin() as conn:
            row = self._campaign(conn, company_id, campaign_id)
            if row.status != OPEN:
                raise ReviewError(409, "Solo una campaña abierta tiene enlace para la plantilla.")
            key = (campaign_settings.c.company_id == company_id) & (campaign_settings.c.campaign_id == campaign_id)
            extra = conn.execute(select(campaign_settings).where(key)).first()
            if extra is None or not extra.link_code:
                code = secrets.token_urlsafe(16)
                if extra is None:
                    conn.execute(insert(campaign_settings).values(company_id=company_id, campaign_id=campaign_id,
                                                                  welcome="", link_code=code))
                else:
                    conn.execute(update(campaign_settings).where(key).values(link_code=code))
                self.review._audit(conn, user, company_id, "generar_enlace_campana", campaign=campaign_id)
        return self.settings(company_id, campaign_id)

    def by_link(self, code: str) -> Any:
        """The open campaign behind an anonymous link, or ``None``: a closed one no longer answers."""
        if not code or len(code) > 64:
            return None
        with self.engine.connect() as conn:
            return conn.execute(
                select(pilot.campaigns, campaign_settings.c.welcome, campaign_settings.c.closes_on,
                       *(campaign_settings.c[name] for name in TEXTS))
                .join(campaign_settings, (campaign_settings.c.company_id == pilot.campaigns.c.company_id)
                      & (campaign_settings.c.campaign_id == pilot.campaigns.c.id))
                .where(campaign_settings.c.link_code == code, pilot.campaigns.c.status == OPEN)).first()

    def close(self, user: str, company_id: str, campaign_id: str) -> dict[str, Any]:
        with self.engine.begin() as conn:
            row = conn.execute(select(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id)).first()
            if row is None:
                raise ReviewError(404, "Recurso no encontrado.")
            if row.status == DRAFT:
                raise ReviewError(409, "La campaña es un borrador: ábrela o descártala.")
            if row.status != OPEN:
                raise ReviewError(409, "La campaña ya está cerrada.")
            conn.execute(update(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id).values(status=CLOSED))
            received = len(conn.execute(select(pilot.responses.c.id).where(
                pilot.responses.c.company_id == company_id, pilot.responses.c.campaign_id == campaign_id)).all())
            self.review._audit(conn, user, company_id, "cerrar_campana", campaign=campaign_id, responses=received)
        return {"id": campaign_id, "status": CLOSED, "responses": received}

    def areas(self, company_id: str, campaign_id: str) -> list[Area]:
        with self.engine.connect() as conn:
            rows = conn.execute(
                select(pilot.areas.c.id, pilot.areas.c.label, pilot.campaign_areas.c.headcount)
                .join(pilot.campaign_areas, (pilot.campaign_areas.c.company_id == pilot.areas.c.company_id)
                      & (pilot.campaign_areas.c.area_id == pilot.areas.c.id))
                .where(pilot.areas.c.company_id == company_id, pilot.campaign_areas.c.campaign_id == campaign_id)
                .order_by(pilot.areas.c.position)).all()
        return [Area(r.id, r.label, r.headcount) for r in rows]

    def submit(self, company_id: str, body: Mapping[str, Any]) -> None:
        """Store one anonymous response to the open campaign; nothing links it to a person."""
        response = dict(body)
        campaign_id = str(response.pop("campaign", "") or "")
        campaign = self.open_campaign(company_id)
        if campaign is None or campaign.id != campaign_id:
            raise ReviewError(409, "Esta campaña no está abierta.")
        try:
            clean = validate_response(response, self.questionnaire, self.areas(company_id, campaign_id))
        except PulseError as error:
            raise ReviewError(422, str(error)) from error
        with self.engine.begin() as conn:
            result = conn.execute(insert(pilot.responses).values(
                company_id=company_id, campaign_id=campaign_id, area_id=clean["area"],
                origin=Origin.PULSE_SIMULATED.value, comment=clean["comment"]))
            conn.execute(insert(pilot.answers), [
                {"response_id": result.inserted_primary_key[0], "question_id": q, "value": clean[q]}
                for q in self.questionnaire.question_ids])
