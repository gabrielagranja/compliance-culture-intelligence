"""Aggregated comparison between campaigns (OpenSpec change ``add-consultancy-mvp``, task 2.2).

Works only on the aggregated, already protected output of each campaign
(``cci.pulse.aggregate``): it never reads responses and never follows a person
between campaigns. Rules:

- campaigns are compared only when they share the questionnaire version;
- a value is shown only where it is published in that campaign;
- a group protected in any compared campaign is protected in the whole
  comparison, so the series never shows it for some campaigns and not others;
- a dimension left out of the indicators of any compared campaign (an official
  question rewritten or removed, REQ-27) is left out of the whole comparison:
  only what was asked as written in every campaign is compared.
"""

from __future__ import annotations

from typing import Any, Mapping, Sequence

NOT_COMPARABLE = "not_comparable"
EXCLUDED = "excluded"
PROTECTED_IN_SOME_CAMPAIGN = "protegido_en_alguna_campana"


def _dimension_values(group: Mapping[str, Any]) -> dict[str, float | None]:
    return {
        d["id"]: d.get("strength_percent") if d.get("status") == "published" else None
        for d in group.get("dimensions", [])
    }


def _series(values: Sequence[float | None]) -> dict[str, Any]:
    first, last = values[0], values[-1]
    steps = [
        None if a is None or b is None else b - a for a, b in zip(values, values[1:])
    ]
    return {
        "values": list(values),
        "change_points": steps,
        "total_change_points": None if first is None or last is None else last - first,
    }


def campaign_evolution(campaigns: Sequence[Mapping[str, Any]], outputs: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Evolution of every dimension for the company and each area, in campaign order."""
    if len(campaigns) != len(outputs) or not outputs:
        raise ValueError("One aggregated output per campaign is required.")
    versions = {o["questionnaire_version"] for o in outputs}
    header = {"campaigns": [{"id": c["id"], "label": c["label"]} for c in campaigns]}
    if len(versions) > 1:
        return {
            **header,
            "status": NOT_COMPARABLE,
            "reason": "Las campañas usan versiones distintas del cuestionario: "
            + ", ".join(sorted(versions))
            + ". Sus resultados no se comparan.",
        }
    dimensions = outputs[0]["dimensions"]
    excluded = {q["dimension"] for o in outputs for q in o.get("excluded_questions", [])}

    def series_of(dimension_id: str, per_campaign: Sequence[Mapping[str, float | None]]) -> dict[str, Any]:
        if dimension_id in excluded:
            return {"status": EXCLUDED, **_series([None] * len(per_campaign))}
        return _series([values.get(dimension_id) for values in per_campaign])

    def group_series(groups: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
        if any(g.get("status") != "published" for g in groups):
            return {"status": "protected", "reason": PROTECTED_IN_SOME_CAMPAIGN}
        per_campaign = [_dimension_values(g) for g in groups]
        return {
            "status": "published",
            "participation_percent": [g["participation_percent"] for g in groups],
            "dimensions": {d["id"]: series_of(d["id"], per_campaign) for d in dimensions},
        }

    area_ids = [a["id"] for a in outputs[0]["areas"]]
    areas = []
    for area_id in area_ids:
        groups = [next((a for a in o["areas"] if a["id"] == area_id), {"status": "protected"}) for o in outputs]
        areas.append({"id": area_id, "label": outputs[0]["areas"][area_ids.index(area_id)]["label"], **group_series(groups)})
    return {
        **header,
        "status": "comparable",
        "questionnaire_version": versions.pop(),
        "privacy": outputs[-1]["privacy"],
        "dimensions": dimensions,
        "excluded_dimensions": [d["id"] for d in dimensions if d["id"] in excluded],
        "company": group_series([o["company"] for o in outputs]),
        "areas": areas,
    }
