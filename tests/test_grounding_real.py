"""REAL provider check of model hypotheses (task 4.3); skipped unless explicitly requested.

Every other LLM test uses simulated models. This one calls a real provider with
synthetic pilot data only, so it never runs in CI:

    CCI_REAL_LLM=ollama[:model] uv run pytest -m real_llm tests/test_grounding_real.py -s
    CCI_REAL_LLM=claude[:model]   (needs an authorised ANTHROPIC_API_KEY)
    CCI_REAL_LLM=openai[:model]   (needs an authorised OPENAI_API_KEY)

It asserts the safety properties (nothing published, every stored hypothesis
verified, metrics logged), not the model's quality: how many claims survive is
reported, because a small model may legitimately abstain or be rejected.
"""

from __future__ import annotations

import argparse
import json
import os

import pytest
from fastapi.testclient import TestClient

from cci import pilot
from cci.api import API_PREFIX, DEMO_HEADER, create_app
from cci.cli import _generator

SETTING = os.environ.get("CCI_REAL_LLM", "")
pytestmark = [
    pytest.mark.real_llm,
    pytest.mark.skipif(not SETTING, reason="prueba REAL de proveedor: define CCI_REAL_LLM=ollama|claude|openai[:modelo]"),
]


def call(client, method, path, user="consultora-e1"):
    return client.request(method, API_PREFIX + path, headers={DEMO_HEADER: user})


def test_real_provider_proposes_only_verified_drafts(tmp_path):
    provider, _, model = SETTING.partition(":")
    generator = _generator(argparse.Namespace(generator=provider, model=model or None))
    database = pilot.generate(tmp_path / "pilot.sqlite").path
    with TestClient(create_app(database, generator=generator)) as client:
        call(client, "POST", "/companies/empresa-1/campaigns/2026-11/insights/import")
        listed = call(client, "GET", "/companies/empresa-1/campaigns/2026-11/insights").json()
        targets = [i for i in listed if i["origin"] == "motor_estadistico" and i["type"] in ("oportunidad", "deterioro")][:3]
        assert targets
        runs = [call(client, "POST", f"/companies/empresa-1/insights/{t['id']}/llm-hypotheses").json() for t in targets]
        for run in runs:
            assert run["mode"] == "llm", run
            assert run["metrics"] and run["metrics"][0]["latency_ms"] > 0
            if run["created_insight_id"]:
                draft = call(client, "GET", f"/companies/empresa-1/insights/{run['created_insight_id']}").json()
                assert draft["status"] == "propuesto" and draft["origin"] == "llm"
                accepted = [c["text"] for c in run["claims"] if c["accepted"]]
                assert [h["text"] for h in draft["content"]["hypotheses"]] == accepted
        assert not call(client, "GET", "/companies/empresa-1/published-insights", "corporativo-e1").json()["insights"]
    report = {
        "provider": provider, "model": runs[0]["metrics"][0].get("model"), "kind": "REAL",
        "runs": [{"insight": t["id"], "abstained": r["abstained"], "created": r["created_insight_id"],
                  "metrics": r["metrics"],
                  "reason": r["reason"],
                  "claims": [{"text": c["text"], "evidence": c["evidence"], "accepted": c["accepted"], "reasons": c["reasons"]}
                             for c in r["claims"]]}
                 for t, r in zip(targets, runs)],
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
