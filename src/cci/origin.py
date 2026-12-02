"""Origin tagging and checks (task 3.4 of ``add-survey-ingestion``).

Every record that reaches an aggregation carries a mandatory origin column.
Public indicators refuse any frame whose origin is undeclared or mixed with
simulated Pulse records, instead of filtering silently.
"""

from __future__ import annotations

import pandas as pd

from cci.storage import Origin

ORIGIN_COLUMN = "_origin"


class OriginError(ValueError):
    """Raised when records of an unexpected or undeclared origin reach an aggregation."""


def tag_origin(frame: pd.DataFrame, origin: Origin) -> pd.DataFrame:
    if ORIGIN_COLUMN in frame.columns:
        raise OriginError(f"Frame already declares an origin column '{ORIGIN_COLUMN}'.")
    tagged = frame.copy()
    tagged[ORIGIN_COLUMN] = Origin(origin).value
    return tagged


def require_origin(frame: pd.DataFrame, expected: Origin) -> None:
    """Fail unless every record declares the expected origin."""
    if ORIGIN_COLUMN not in frame.columns:
        raise OriginError(f"Records do not declare their origin (missing '{ORIGIN_COLUMN}').")
    origins = frame[ORIGIN_COLUMN].fillna("").astype(str)
    counts = origins[origins != Origin(expected).value].value_counts()
    if not counts.empty:
        details = ", ".join(f"{name or '<empty>'}={count}" for name, count in counts.items())
        raise OriginError(
            f"Aggregation for origin '{Origin(expected).value}' received other records: {details}."
        )
