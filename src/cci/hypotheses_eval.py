"""Bounded evaluation of model hypotheses on synthetic data (task 4.3, prepared in 5.1).

Runs the same path as the product (``cci.hypotheses.propose`` through the API,
with the same grounding checks: nothing is relaxed for the evaluation) over a
fresh synthetic pilot database, so no real data can reach the provider.

The report separates what a machine can measure from what a person must judge:

- **Measured:** acceptance, abstentions, rejection reasons, latency, tokens and
  cost of every call; whether the run was REAL or SIMULATED.
- **Quality sheet:** every accepted hypothesis with its cited evidence and
  empty fields for a consultant to rate pertinence (1-5), support (si/parcial/no)
  and usefulness for the client conversation.

A cost guard estimates the worst case before any call and refuses to run above
``max_cost_usd``. Intended first use (when authorised credentials exist)::

    uv run cci hypotheses-eval --generator claude --model claude-sonnet-5-5 --limit 6 --max-cost-usd 0.5
"""

from __future__ import annotations

import json
import statistics
import tempfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from cci.grounding import PRICES

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = REPOSITORY_ROOT / "data" / "hypotheses_eval"
COMPANY, CAMPAIGN, USER = "empresa-1", "2026-11", "consultora-e1"
# Worst case per call, measured with qwen2.5:3b on the pilot (about 1,300 input tokens) plus margin.
INPUT_TOKENS, OUTPUT_TOKENS = 2500, 1200
TYPE_ORDER = ("deterioro", "oportunidad", "divergencia", "mejora", "fortaleza", "estabilidad")


def estimate_cost(model: str | None, calls: int) -> float | None:
    """Upper bound in USD for ``calls`` model calls; ``None`` when the price is unknown, 0 for local models."""
    if model is None:
        return 0.0
    price = PRICES.get(model)
    if price is None:
        return None
    return calls * (INPUT_TOKENS * price[0] + OUTPUT_TOKENS * price[1]) / 1_000_000


def _select(listed: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    """A spread of insight types, round robin over ``TYPE_ORDER``, so the sample is not all one kind."""
    pools = {t: [i for i in listed if i["type"] == t and i["origin"] == "motor_estadistico"] for t in TYPE_ORDER}
    chosen: list[dict[str, Any]] = []
    while len(chosen) < limit and any(pools.values()):
        for kind in TYPE_ORDER:
            if pools[kind] and len(chosen) < limit:
                chosen.append(pools[kind].pop(0))
    return chosen


def run_evaluation(generator, limit: int = 6, judge=None, kind: str = "REAL", database: Path | None = None) -> dict[str, Any]:
    """Run the product path on ``limit`` synthetic insights and return the report (not written)."""
    from fastapi.testclient import TestClient

    from cci import pilot
    from cci.api import API_PREFIX, DEMO_HEADER, create_app

    with tempfile.TemporaryDirectory() as folder:
        path = database or pilot.generate(Path(folder) / "pilot.sqlite").path
        app = create_app(path, generator=generator, judge=judge)
        try:
            with TestClient(app) as client:
                def call(method: str, route: str) -> Any:
                    response = client.request(method, API_PREFIX + route, headers={DEMO_HEADER: USER})
                    response.raise_for_status()
                    return response.json()

                call("POST", f"/companies/{COMPANY}/campaigns/{CAMPAIGN}/insights/import")
                targets = _select(call("GET", f"/companies/{COMPANY}/campaigns/{CAMPAIGN}/insights"), limit)
                runs = []
                for target in targets:
                    detail = call("GET", f"/companies/{COMPANY}/insights/{target['id']}")
                    run = call("POST", f"/companies/{COMPANY}/insights/{target['id']}/llm-hypotheses")
                    runs.append({"insight": {"id": target["id"], "type": target["type"], "title": target["title"],
                                             "observation": detail["content"]["observation"]}, **run})
        finally:
            app.state.engine.dispose()
    return _report(generator, judge, kind, runs)


def _report(generator, judge, kind: str, runs: list[dict[str, Any]]) -> dict[str, Any]:
    claims = [c for r in runs for c in r.get("claims", [])]
    accepted = [c for c in claims if c["accepted"]]
    metrics = [m for r in runs for m in r.get("metrics", [])]
    latencies = [m["latency_ms"] for m in metrics if m.get("latency_ms") is not None]
    costs = [m["cost_usd"] for m in metrics]
    reasons = Counter(reason.split(":")[0] for c in claims for reason in c["reasons"])
    return {
        "kind": kind,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "provider": None if generator is None else generator.name,
        "judge": None if judge is None else judge.name,
        "data": "Datos sintéticos del piloto (escenario diseñado); ninguna organización real.",
        "checks": "Los mismos controles de fundamentación del producto, sin relajar.",
        "summary": {
            "insights": len(runs),
            "deterministic_fallbacks": sum(r["mode"] == "determinista" for r in runs),
            "abstentions": sum(bool(r.get("abstained")) for r in runs),
            "claims": len(claims),
            "accepted": len(accepted),
            "acceptance_rate": round(len(accepted) / len(claims), 3) if claims else None,
            "drafts_created": sum(r.get("created_insight_id") is not None for r in runs),
            "rejection_reasons": dict(reasons.most_common()),
            "latency_ms": {"median": round(statistics.median(latencies), 1), "max": round(max(latencies), 1)} if latencies else None,
            "input_tokens": sum(m.get("input_tokens") or 0 for m in metrics),
            "output_tokens": sum(m.get("output_tokens") or 0 for m in metrics),
            "cost_usd": None if any(c is None for c in costs) else round(sum(costs), 6),
        },
        "quality_sheet": [
            {"insight_id": r["insight"]["id"], "insight": r["insight"]["title"], "hypothesis": c["text"],
             "evidence": c["evidence"], "pertinence_1_5": None, "supported_si_parcial_no": None,
             "useful_for_client": None, "reviewer_comment": ""}
            for r in runs for c in r.get("claims", []) if c["accepted"]
        ],
        "runs": runs,
    }


def write_report(report: dict[str, Any], out: Path = DEFAULT_OUT) -> Path:
    """Write the report and a Markdown summary under ``out`` (outside Git by default)."""
    stamp = report["generated_at"].replace(":", "").replace("-", "")
    folder = out / f"{stamp}-{(report['provider'] or 'none').replace(':', '_')}"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    s = report["summary"]
    lines = [
        f"# Evaluación de hipótesis ({report['kind']})", "",
        f"- Proveedor: {report['provider']} · juez: {report['judge']}",
        f"- {report['data']}", f"- {report['checks']}", "",
        f"| Hallazgos | Afirmaciones | Aceptadas | Borradores | Abstenciones | Latencia mediana (ms) | Tokens entrada/salida | Coste (USD) |",
        "|---|---|---|---|---|---|---|---|",
        f"| {s['insights']} | {s['claims']} | {s['accepted']} | {s['drafts_created']} | {s['abstentions']} | "
        f"{(s['latency_ms'] or {}).get('median')} | {s['input_tokens']}/{s['output_tokens']} | {s['cost_usd']} |", "",
        "## Motivos de rechazo", "",
        *[f"- {reason}: {count}" for reason, count in s["rejection_reasons"].items()], "",
        "## Hoja de calidad (a completar por la consultora)", "",
        "| Hallazgo | Hipótesis | Pertinencia (1-5) | Respaldo (si/parcial/no) | Útil para el cliente |",
        "|---|---|---|---|---|",
        *[f"| {q['insight']} | {q['hypothesis']} |  |  |  |" for q in report["quality_sheet"]],
    ]
    (folder / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return folder
