"""Pulse connected to campaigns (``add-consultancy-mvp`` task 6.1).

- A consultant of the company prepares a campaign as a draft (one at a time),
  edits every text that does not change the methodology (name, welcome,
  introduction, the open question's wording, the closing message and the
  planned closing date), previews it and opens it; then closes it. The scale
  and the anonymity and ethics-channel notices are fixed.
- While a draft, the consultant may also rewrite or remove official questions
  (REQ-27). Such a question measures something else: it and its dimension stay
  out of every official figure of the campaign (``excluded``), and each of the
  three parts of the questionnaire keeps at least one official question.
- An open campaign can still be edited (#93): each saved change publishes a new
  version, kept in ``campaign_versions``, and the link serves the latest one. A
  response is stored with the version its person saw (``response_versions``),
  also when a newer one was published while answering. The calculation rule is
  the same for the whole campaign: an official question changed in any version
  stays out with its dimension in every version, and a company question changed
  in place shows no result. Nothing is ever counted or published per version,
  so a version never splits the responses into smaller groups.
- Up to five questions of the company's own may follow the official twelve: an
  agreement scale (1-4 or "No lo sé") or an open answer. They never enter the
  indicators, the evolution or the findings: their answers live in their own
  table, and the consultant sees them only for the whole company, with the same
  publication minimum (an open question shows only how many answered).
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

import json
import re
import secrets
from datetime import date
from typing import Any, Mapping

from sqlalchemy import Column, Integer, MetaData, String, Table, Text, delete, func, inspect, insert, select, text, update

from cci import pilot
from dataclasses import replace as replace_fields

from cci.pulse import DONT_KNOW, MODIFIED, REMOVED, UNSPECIFIED, VALID_VALUES, Area, PulseError, Questionnaire, validate_response
from cci.review import ReviewError, ReviewStore
from cci.storage import Origin

DRAFT, OPEN, CLOSED = "borrador", "abierta", "cerrada"
CAMPAIGN_ID = re.compile(r"^\d{4}-\d{2}$")
WELCOME_MAX = 600
# Texts the consultant may rewrite; ``None`` keeps the official one. Maximum lengths per text.
TEXTS = {"introduction": 600, "open_question": 200, "thanks": 300}
# The company's own questions: never part of the indicators, the evolution or the findings.
CUSTOM_MAX, CUSTOM_TEXT, CUSTOM_OPEN_MAX = 5, (3, 200), 600
CUSTOM_KINDS = ("escala", "abierta")
# A rewritten official question: same limits as the questionnaire's wording. The twelve are shown in
# three parts of four; each part keeps at least one official question.
BASE_TEXT, PART_SIZE = (3, 300), 4
# The privacy notice the staff reads before answering. Fixed: the consultant sees it, never edits it.
# What is stored is the company, campaign, area, answers and comment: never who or when.
PRIVACY_NOTICE = ("No pedimos tu nombre y no guardamos quién responde ni cuándo. Junto a tus respuestas solo se guarda "
                  "el área que elijas, para comparar resultados. Los resultados se muestran agregados y protegidos.")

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
    # JSON list of the company's own questions: [{"id": "E1", "text": ..., "kind": "escala" | "abierta"}].
    Column("custom_questions", Text, nullable=True),
    # JSON object of the official questions changed in this campaign: {"P06": "new wording", "P11": null}.
    # A text rewrites the question; null removes it. Absent: asked as written.
    Column("base_changes", Text, nullable=True),
)
# Answers to the company's own questions, apart from the official ones so no indicator can read them.
# Like every response: no user, time, address or code.
custom_answers = Table(
    "custom_answers", metadata,
    Column("response_id", Integer, primary_key=True),
    Column("question_id", String, primary_key=True),
    Column("value", Text, nullable=False),
)


# Versions of an open campaign: what the staff saw from ``published_at`` on. Never used to split results.
campaign_versions = Table(
    "campaign_versions", metadata,
    Column("company_id", String, primary_key=True),
    Column("campaign_id", String, primary_key=True),
    Column("version", Integer, primary_key=True),
    Column("content", Text, nullable=False),
    Column("published_at", String, nullable=False),
)
# The version each response answered. Kept apart from the response and never shown or counted per version.
response_versions = Table(
    "response_versions", metadata,
    Column("response_id", Integer, primary_key=True),
    Column("version", Integer, nullable=False),
)
# What the staff sees and a new version may change.
CONTENT = ("welcome", "closes_on", *TEXTS, "custom_questions", "base_changes")


def _add_missing_columns(engine) -> None:
    """A database created before the editable texts existed gains their columns; nothing is removed."""
    present = {c["name"] for c in inspect(engine).get_columns("campaign_settings")}
    with engine.begin() as conn:
        for name in (*TEXTS, "custom_questions", "base_changes"):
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
            "custom_questions": json.loads(extra.custom_questions) if extra and extra.custom_questions else [],
            "base_changes": json.loads(extra.base_changes) if extra and extra.base_changes else {},
            "privacy_notice": PRIVACY_NOTICE,
            # Versions published while open: their number and date only, never how many answered each one.
            "versions": [{"version": v["version"], "published_at": v["published_at"]} for v in self.versions(company_id, campaign_id)],
        }

    @staticmethod
    def _content(extra: Any) -> dict[str, Any]:
        if extra is None:
            return {name: None for name in CONTENT}
        return {name: getattr(extra, name) for name in CONTENT}

    def versions(self, company_id: str, campaign_id: str) -> list[dict[str, Any]]:
        with self.engine.connect() as conn:
            rows = conn.execute(select(campaign_versions).where(
                campaign_versions.c.company_id == company_id, campaign_versions.c.campaign_id == campaign_id)
                .order_by(campaign_versions.c.version)).all()
        return [{"version": r.version, "published_at": r.published_at, "content": json.loads(r.content)} for r in rows]

    def _publish_version(self, conn, user: str, company_id: str, campaign_id: str) -> int:
        """Store what the staff sees now as the next version of the open campaign."""
        key = (campaign_settings.c.company_id == company_id) & (campaign_settings.c.campaign_id == campaign_id)
        extra = conn.execute(select(campaign_settings).where(key)).first()
        last = conn.execute(select(func.max(campaign_versions.c.version)).where(
            campaign_versions.c.company_id == company_id, campaign_versions.c.campaign_id == campaign_id)).scalar() or 0
        conn.execute(insert(campaign_versions).values(company_id=company_id, campaign_id=campaign_id, version=last + 1,
                                                      content=json.dumps(self._content(extra), ensure_ascii=False),
                                                      published_at=self.review.clock()))
        if last:
            self.review._audit(conn, user, company_id, "publicar_version_encuesta", campaign=campaign_id, version=last + 1)
        return last + 1

    @staticmethod
    def _custom(questions: list[Mapping[str, Any]]) -> str | None:
        """Validated questions of the company's own, numbered E1, E2...; ``None`` when there are none."""
        if len(questions) > CUSTOM_MAX:
            raise ReviewError(422, f"Como máximo {CUSTOM_MAX} preguntas propias.")
        clean = []
        for number, question in enumerate(questions, start=1):
            wording = str(question.get("text") or "").strip()
            if not CUSTOM_TEXT[0] <= len(wording) <= CUSTOM_TEXT[1]:
                raise ReviewError(422, f"Cada pregunta propia debe tener entre {CUSTOM_TEXT[0]} y {CUSTOM_TEXT[1]} caracteres.")
            if question.get("kind") not in CUSTOM_KINDS:
                raise ReviewError(422, "El tipo de una pregunta propia es «escala» o «abierta».")
            clean.append({"id": f"E{number}", "text": wording, "kind": question["kind"]})
        return json.dumps(clean, ensure_ascii=False) if clean else None

    def _base_changes(self, changes: Mapping[str, Any]) -> str | None:
        """Validated changes to the official questions; a text equal to the official one is no change."""
        official = {q.id: q.text for q in self.questionnaire.questions}
        clean: dict[str, str | None] = {}
        for question_id, value in changes.items():
            if question_id not in official:
                raise ReviewError(422, f"La pregunta {question_id!r} no es una pregunta oficial del cuestionario.")
            if value is None:
                clean[question_id] = None
                continue
            wording = str(value).strip()
            if wording == official[question_id].strip():
                continue
            if not BASE_TEXT[0] <= len(wording) <= BASE_TEXT[1]:
                raise ReviewError(422, f"Cada pregunta base debe tener entre {BASE_TEXT[0]} y {BASE_TEXT[1]} caracteres.")
            clean[question_id] = wording
        ids = self.questionnaire.question_ids
        for start in range(0, len(ids), PART_SIZE):
            part = ids[start:start + PART_SIZE]
            if all(clean.get(q, "") is None for q in part):
                raise ReviewError(422, f"La parte {start // PART_SIZE + 1} del cuestionario debe conservar al menos una pregunta.")
        ordered = {q: clean[q] for q in ids if q in clean}
        return json.dumps(ordered, ensure_ascii=False) if ordered else None

    def excluded(self, company_id: str, campaign_id: str) -> dict[str, str]:
        """Official questions out of this campaign's figures, in any of its versions: id to «modificada» or «quitada».

        A question rewritten in one version and removed in another counts as rewritten: it was asked differently.
        """
        with self.engine.connect() as conn:
            stored = conn.execute(select(campaign_settings.c.base_changes).where(
                campaign_settings.c.company_id == company_id, campaign_settings.c.campaign_id == campaign_id)).scalar()
        all_changes = [json.loads(stored) if stored else {}]
        all_changes += [json.loads(v["content"]["base_changes"] or "{}") for v in self.versions(company_id, campaign_id)]
        result: dict[str, str] = {}
        for changes in all_changes:
            for question, value in changes.items():
                if value is not None or result.get(question) != MODIFIED:
                    result[question] = MODIFIED if value is not None else REMOVED
        return {q: result[q] for q in self.questionnaire.question_ids if q in result}

    def asked(self, company_id: str, campaign_id: str, version: int | None = None) -> Questionnaire:
        """The questionnaire a version of this campaign asks (the current one by default): without its removed questions."""
        if version is None:
            changes = self.settings(company_id, campaign_id)["base_changes"]
        else:
            changes = json.loads(self._version(company_id, campaign_id, version)["base_changes"] or "{}")
        removed = {q for q, value in changes.items() if value is None}
        if not removed:
            return self.questionnaire
        return replace_fields(self.questionnaire, questions=tuple(q for q in self.questionnaire.questions if q.id not in removed))

    def _version(self, company_id: str, campaign_id: str, version: int) -> dict[str, Any]:
        match = next((v["content"] for v in self.versions(company_id, campaign_id) if v["version"] == version), None)
        if match is None:
            raise ReviewError(422, f"La versión {version} no existe en esta encuesta.")
        return match

    def custom_questions(self, company_id: str, campaign_id: str, version: int | None = None) -> list[dict[str, str]]:
        if version is not None:
            stored = self._version(company_id, campaign_id, version)["custom_questions"]
            return json.loads(stored) if stored else []
        return self.settings(company_id, campaign_id)["custom_questions"]

    def personalise(self, user: str, company_id: str, campaign_id: str, label: str | None,
                    welcome: str | None, closes_on: str | None, texts: Mapping[str, str | None] | None = None,
                    custom: list[Mapping[str, Any]] | None = None,
                    base_changes: Mapping[str, Any] | None = None,
                    expected_version: int | None = None) -> dict[str, Any]:
        """Change a draft, or publish a new version of an open campaign.

        On an open campaign ``expected_version`` must be the version the consultant edited: if another one was
        published meanwhile the change is refused, so nobody overwrites a version they have not seen.
        """
        values: dict[str, Any] = {}
        if custom is not None:
            values["custom_questions"] = self._custom(custom)
        if base_changes is not None:
            values["base_changes"] = self._base_changes(base_changes)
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
            row = self._campaign(conn, company_id, campaign_id)
            if row.status not in (DRAFT, OPEN):
                raise ReviewError(409, "La campaña está cerrada: ya no se modifica.")
            before = None
            if row.status == OPEN:
                current = conn.execute(select(func.max(campaign_versions.c.version)).where(
                    campaign_versions.c.company_id == company_id, campaign_versions.c.campaign_id == campaign_id)).scalar()
                if current is None:  # opened before versions existed: what it showed is version 1
                    current = self._publish_version(conn, user, company_id, campaign_id)
                if expected_version != current:
                    raise ReviewError(409, f"Se ha publicado otra versión de la encuesta (versión {current}) mientras la "
                                           "editabas. Recarga para ver los cambios antes de publicar los tuyos.")
                before = self._content(conn.execute(select(campaign_settings).where(
                    campaign_settings.c.company_id == company_id, campaign_settings.c.campaign_id == campaign_id)).first())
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
            if "base_changes" in values:
                changed = json.loads(values["base_changes"]) if values["base_changes"] else {}
                self.review._audit(conn, user, company_id, "modificar_preguntas_base", campaign=campaign_id,
                                   modified=[q for q, v in changed.items() if v is not None],
                                   removed=[q for q, v in changed.items() if v is None])
            self.review._audit(conn, user, company_id, "personalizar_campana", campaign=campaign_id)
            if before is not None:
                after = self._content(conn.execute(select(campaign_settings).where(
                    campaign_settings.c.company_id == company_id, campaign_settings.c.campaign_id == campaign_id)).first())
                if after != before:
                    self._publish_version(conn, user, company_id, campaign_id)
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
            self._publish_version(conn, user, company_id, campaign_id)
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
                       *(campaign_settings.c[name] for name in TEXTS), campaign_settings.c.custom_questions,
                       campaign_settings.c.base_changes)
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
        seen = response.pop("version", None)
        campaign = self.open_campaign(company_id)
        if campaign is None or campaign.id != campaign_id:
            raise ReviewError(409, "Esta campaña no está abierta.")
        # The version the person saw: a response started before a newer version is accepted as it was asked.
        versions = [v["version"] for v in self.versions(company_id, campaign_id)]
        if seen is None:
            version = versions[-1] if versions else None
        elif not isinstance(seen, int) or isinstance(seen, bool) or seen not in versions:
            raise ReviewError(422, "Field 'version': not a version of this campaign.")
        else:
            version = seen
        own: dict[str, str] = {}
        for question in self.custom_questions(company_id, campaign_id, version):
            value = str(response.pop(question["id"], "") or "")
            if question["kind"] == "escala":
                value = value.strip()
                if value not in VALID_VALUES and value != DONT_KNOW:
                    raise ReviewError(422, f"Field '{question['id']}': value {value!r} is not 1-4 or '{DONT_KNOW}'.")
                own[question["id"]] = value
            elif len(value) > CUSTOM_OPEN_MAX:
                raise ReviewError(422, f"Field '{question['id']}': longer than {CUSTOM_OPEN_MAX} characters.")
            elif value.strip():
                own[question["id"]] = value
        asked = self.asked(company_id, campaign_id, version)
        try:
            clean = validate_response(response, asked, self.areas(company_id, campaign_id))
        except PulseError as error:
            raise ReviewError(422, str(error)) from error
        with self.engine.begin() as conn:
            if clean["area"] == UNSPECIFIED and conn.execute(select(pilot.areas.c.id).where(
                    pilot.areas.c.company_id == company_id, pilot.areas.c.id == UNSPECIFIED)).first() is None:
                # Not an area of the company: a marker so the response keeps no area. It has no headcount and is
                # never listed, calculated or published as a group.
                conn.execute(insert(pilot.areas).values(company_id=company_id, id=UNSPECIFIED, label="Sin indicar", position=9999))
            result = conn.execute(insert(pilot.responses).values(
                company_id=company_id, campaign_id=campaign_id, area_id=clean["area"],
                origin=Origin.PULSE_SIMULATED.value, comment=clean["comment"]))
            conn.execute(insert(pilot.answers), [
                {"response_id": result.inserted_primary_key[0], "question_id": q, "value": clean[q]}
                for q in asked.question_ids])
            if version is not None:
                conn.execute(insert(response_versions).values(response_id=result.inserted_primary_key[0], version=version))
            if own:
                conn.execute(insert(custom_answers), [
                    {"response_id": result.inserted_primary_key[0], "question_id": q, "value": v} for q, v in own.items()])

    def custom_results(self, company_id: str, campaign_id: str, minimum: int) -> list[dict[str, Any]]:
        """The company's own questions for the whole company, protected like any result.

        A scale question shows its strength (options in ``strength_values`` over valid answers) and
        «No lo sé» (over received) only with ``minimum`` valid answers; an open question shows only how
        many answered, and only from ``minimum``. Never the texts, never by area.
        """
        questions = self.custom_questions(company_id, campaign_id)
        with self.engine.connect() as conn:
            rows = conn.execute(
                select(custom_answers.c.question_id, custom_answers.c.value)
                .join(pilot.responses, pilot.responses.c.id == custom_answers.c.response_id)
                .where(pilot.responses.c.company_id == company_id, pilot.responses.c.campaign_id == campaign_id)).all()
            received = conn.execute(select(func.count()).select_from(pilot.responses).where(
                pilot.responses.c.company_id == company_id, pilot.responses.c.campaign_id == campaign_id)).scalar_one()
        asked_as = {}
        for version in self.versions(company_id, campaign_id):
            for q in json.loads(version["content"]["custom_questions"] or "[]"):
                asked_as.setdefault(q["id"], set()).add((q["text"], q["kind"]))
        out = []
        for question in questions:
            values = [r.value for r in rows if r.question_id == question["id"]]
            item: dict[str, Any] = {**question, "protected": True}
            if len(asked_as.get(question["id"], set()) | {(question["text"], question["kind"])}) > 1:
                # Changed while open: its answers mix different questions, so it shows no result.
                item["changed"] = True
                out.append(item)
                continue
            if question["kind"] == "escala":
                valid = [v for v in values if v in VALID_VALUES]
                if len(valid) >= minimum:
                    strong = sum(v in self.questionnaire.strength_values for v in valid)
                    item.update(protected=False, valid=len(valid), strength=round(100 * strong / len(valid)),
                                dont_know=round(100 * values.count(DONT_KNOW) / len(values)))
            elif len(values) >= minimum:
                item.update(protected=False, answered=len(values), received=received)
            out.append(item)
        return out
