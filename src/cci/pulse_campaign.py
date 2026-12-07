"""Pulse connected to campaigns (``add-consultancy-mvp`` task 6.1).

- A consultant of the company opens a campaign (one at a time) and closes it.
  The new campaign keeps the areas and headcounts of the latest one.
- While a campaign is open, nothing is calculated from it: results, findings,
  evolution and publications only use closed campaigns.
- An employee answers the open campaign of their company. The response is
  stored like the pilot's: company, campaign, area, answers and an optional
  comment. **No user, timestamp, address or token is stored**, and any extra
  field is rejected (``cci.pulse.validate_response``).
- Origin stays ``pulse_simulated``: the MVP works only with synthetic data.
"""

from __future__ import annotations

import re
from typing import Any, Mapping

from sqlalchemy import insert, select, update

from cci import pilot
from cci.pulse import Area, PulseError, Questionnaire, validate_response
from cci.review import ReviewError, ReviewStore
from cci.storage import Origin

OPEN, CLOSED = "abierta", "cerrada"
CAMPAIGN_ID = re.compile(r"^\d{4}-\d{2}$")


class PulseCampaigns:
    def __init__(self, review: ReviewStore, questionnaire: Questionnaire):
        self.review, self.engine, self.questionnaire = review, review.engine, questionnaire

    def open_campaign(self, company_id: str) -> Any:
        with self.engine.connect() as conn:
            return conn.execute(select(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.status == OPEN)).first()

    def open(self, user: str, company_id: str, campaign_id: str, label: str) -> dict[str, Any]:
        if not CAMPAIGN_ID.match(campaign_id):
            raise ReviewError(422, "El identificador de la campaña es el mes en formato AAAA-MM.")
        label = label.strip()
        if not 3 <= len(label) <= 60:
            raise ReviewError(422, "El nombre de la campaña debe tener entre 3 y 60 caracteres.")
        with self.engine.begin() as conn:
            rows = conn.execute(select(pilot.campaigns).where(pilot.campaigns.c.company_id == company_id)
                                .order_by(pilot.campaigns.c.id)).all()
            if any(r.status == OPEN for r in rows):
                raise ReviewError(409, "Ya hay una campaña abierta: ciérrala antes de abrir otra.")
            if rows and campaign_id <= rows[-1].id:
                raise ReviewError(409, "La campaña nueva debe ser posterior a la última.")
            if not rows:
                raise ReviewError(409, "La empresa no tiene una campaña anterior de la que tomar sus áreas.")
            headcounts = conn.execute(select(pilot.campaign_areas).where(
                pilot.campaign_areas.c.company_id == company_id,
                pilot.campaign_areas.c.campaign_id == rows[-1].id)).all()
            conn.execute(insert(pilot.campaigns).values(
                company_id=company_id, id=campaign_id, label=label,
                questionnaire_version=self.questionnaire.version, status=OPEN))
            conn.execute(insert(pilot.campaign_areas), [
                {"company_id": company_id, "campaign_id": campaign_id, "area_id": h.area_id, "headcount": h.headcount}
                for h in headcounts])
            self.review._audit(conn, user, company_id, "abrir_campana", campaign=campaign_id)
        return {"id": campaign_id, "label": label, "status": OPEN}

    def close(self, user: str, company_id: str, campaign_id: str) -> dict[str, Any]:
        with self.engine.begin() as conn:
            row = conn.execute(select(pilot.campaigns).where(
                pilot.campaigns.c.company_id == company_id, pilot.campaigns.c.id == campaign_id)).first()
            if row is None:
                raise ReviewError(404, "Recurso no encontrado.")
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
