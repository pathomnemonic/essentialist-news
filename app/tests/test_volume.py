"""Volume design tests (2026-12-01): the daily budget ledger math,
the two phase scoring split, and overflow model probing.

Everything runs offline: providers are stubbed at the same seams the
rest of the suite uses.
"""

import json
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from pipeline import config
from pipeline.llm import FakeProvider, GeminiProvider, PendingQueue, ScoringService
from pipeline.run import (
    _daily_allowance,
    _demo_setup,
    _record_spend,
    run_pipeline,
)

NOW = datetime(2026, 12, 1, 18, 0, tzinfo=timezone.utc)
TODAY_PT = NOW.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat()


def _ledger_file(tmp_path, monkeypatch, ledger=None):
    path = tmp_path / "llm-budget.json"
    if ledger is not None:
        path.write_text(json.dumps(ledger), encoding="utf-8")
    monkeypatch.setattr("pipeline.run.BUDGET_STATE_FILE", path)
    return path


def test_allowance_fresh_day_splits_the_cap_evenly(tmp_path, monkeypatch):
    _ledger_file(tmp_path, monkeypatch)
    allowance, ledger = _daily_allowance(NOW)
    assert ledger == {"date": TODAY_PT, "calls": 0, "runs": 0, "reranked": False}
    assert allowance == min(
        config.LLM_CALLS_PER_RUN_BUDGET,
        -(-config.LLM_CALLS_PER_DAY_BUDGET // 4),
    )


def test_allowance_shrinks_as_the_day_spends(tmp_path, monkeypatch):
    _ledger_file(
        tmp_path, monkeypatch,
        {"date": TODAY_PT, "calls": config.LLM_CALLS_PER_DAY_BUDGET - 10, "runs": 3},
    )
    allowance, _ = _daily_allowance(NOW)
    # The last run of the day holds back the plateau pass's calls.
    from pipeline import rerank
    assert allowance == max(0, 10 - rerank.MAX_CALLS_PER_DAY)


def test_allowance_is_zero_when_the_cap_is_spent(tmp_path, monkeypatch):
    _ledger_file(
        tmp_path, monkeypatch,
        {"date": TODAY_PT, "calls": config.LLM_CALLS_PER_DAY_BUDGET, "runs": 3},
    )
    allowance, _ = _daily_allowance(NOW)
    assert allowance == 0


def test_allowance_ignores_yesterdays_ledger(tmp_path, monkeypatch):
    _ledger_file(
        tmp_path, monkeypatch,
        {"date": "2026-11-30", "calls": config.LLM_CALLS_PER_DAY_BUDGET, "runs": 4},
    )
    allowance, ledger = _daily_allowance(NOW)
    assert ledger["calls"] == 0
    assert allowance > 0


def test_record_spend_accumulates(tmp_path, monkeypatch):
    path = _ledger_file(tmp_path, monkeypatch)
    _record_spend({"date": TODAY_PT, "calls": 5, "runs": 1}, 40)
    saved = json.loads(path.read_text(encoding="utf-8"))
    assert saved == {"date": TODAY_PT, "calls": 45, "runs": 2, "reranked": False}


def test_overflow_service_takes_the_tail(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "PHASE_A_EVENTS", 1)
    feeds, xml_by_url, html_by_url = _demo_setup()
    primary = ScoringService(
        [FakeProvider()], budget=40, queue=None,
        sleeper=lambda _s: None, min_interval=0,
    )
    overflow = ScoringService(
        [FakeProvider()], budget=40, queue=None,
        sleeper=lambda _s: None, min_interval=0,
    )
    report = run_pipeline(
        feeds=feeds,
        fetcher=lambda url: xml_by_url[url],
        html_fetcher=lambda url: html_by_url[url],
        service=primary,
        overflow_service=overflow,
        out_dir=tmp_path,
        now=datetime(2026, 11, 30, 12, 0, tzinfo=timezone.utc),
    )
    assert primary.calls_used == 1
    assert overflow.calls_used == report["candidates"] - 1
    assert report["llm_calls_overflow"] == overflow.calls_used
    assert report["events_published"] == report["candidates"]


class _ProbeGemini(GeminiProvider):
    def __init__(self, ok):
        super().__init__("test-key")
        self._ok = ok

    def _generate_json(self, prompt):
        if not self._ok:
            raise RuntimeError("model not found")
        return {}


def test_probe_keeps_only_models_that_answer():
    assert _ProbeGemini(True).probe() is True
    assert _ProbeGemini(False).probe() is False
