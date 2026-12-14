"""The company's logo on its survey (REQ-29): one per company, shown on the welcome banner of every campaign.

Decisions of the implementation (14-12-2026, pending ratification):

- **Where.** One logo per company, kept apart from the pilot schema in ``company_logos``; every campaign of
  the company shows it, including a campaign already open.
- **Who.** The consultant whose portfolio holds the company. Each change is audited.
- **What.** PNG, JPEG or WebP up to ``MAX_BYTES``, checked by its first bytes and not only by what the
  client says. No SVG: it can carry scripts.
- **Review.** The editor's preview shows it before the link is shared.
"""

from __future__ import annotations

import base64
import binascii
import re

from sqlalchemy import Column, MetaData, String, Table, Text, delete, insert, select

from cci.review import ReviewError, ReviewStore

MAX_BYTES = 300 * 1024
# The first bytes of each accepted format, so a renamed file of another kind is refused.
SIGNATURES = {
    "image/png": lambda b: b.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/jpeg": lambda b: b.startswith(b"\xff\xd8\xff"),
    "image/webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
}
DATA_URL = re.compile(r"^data:(image/[a-z]+);base64,([A-Za-z0-9+/=\s]+)$")

metadata = MetaData()
company_logos = Table(
    "company_logos", metadata,
    Column("company_id", String, primary_key=True),
    Column("media_type", String, nullable=False),
    # Base64 of the image bytes, as received once checked.
    Column("data", Text, nullable=False),
)


def parse(data_url: str) -> tuple[str, str]:
    """``(media_type, base64)`` of an accepted image, or a 422 that says why it is refused."""
    match = DATA_URL.match(data_url or "")
    if not match or match.group(1) not in SIGNATURES:
        raise ReviewError(422, "El logo debe ser una imagen PNG, JPEG o WebP.")
    media_type, encoded = match.group(1), re.sub(r"\s", "", match.group(2))
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise ReviewError(422, "El archivo del logo no se puede leer.") from None
    if len(raw) > MAX_BYTES:
        raise ReviewError(422, f"El logo ocupa más de {MAX_BYTES // 1024} KB.")
    if not SIGNATURES[media_type](raw):
        raise ReviewError(422, "El contenido del archivo no es una imagen PNG, JPEG o WebP.")
    return media_type, base64.b64encode(raw).decode("ascii")


class CompanyLogos:
    def __init__(self, review: ReviewStore):
        self.review, self.engine = review, review.engine
        metadata.create_all(self.engine)

    def get(self, company_id: str) -> str | None:
        """The logo as a data URL, or ``None`` when the company has none."""
        with self.engine.connect() as conn:
            row = conn.execute(select(company_logos).where(company_logos.c.company_id == company_id)).first()
        return None if row is None else f"data:{row.media_type};base64,{row.data}"

    def set(self, user: str, company_id: str, data_url: str) -> str:
        media_type, data = parse(data_url)
        with self.engine.begin() as conn:
            conn.execute(delete(company_logos).where(company_logos.c.company_id == company_id))
            conn.execute(insert(company_logos).values(company_id=company_id, media_type=media_type, data=data))
            self.review._audit(conn, user, company_id, "cambiar_logo_empresa", formato=media_type)
        return f"data:{media_type};base64,{data}"

    def remove(self, user: str, company_id: str) -> None:
        with self.engine.begin() as conn:
            if conn.execute(delete(company_logos).where(company_logos.c.company_id == company_id)).rowcount:
                self.review._audit(conn, user, company_id, "quitar_logo_empresa")
