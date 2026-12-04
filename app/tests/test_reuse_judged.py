"""A story a model already judged is carried over, not judged again."""

import json
from datetime import datetime, timezone

from test_cluster_cross_language import (
    NOW, _FEED_DOMAINS, _EnglishStubProvider, _english_item,
    _german_item, _spanish_items,
)
from pipeline.llm import PendingQueue, ScoringService
from pipeline.run import _ExtractiveFallbackService, load_known_judged, run_pipeline


def _go(tmp_path, known):
    service = ScoringService(
        [_EnglishStubProvider()], budget=40,
        queue=PendingQueue(tmp_path / "pending"),
        sleeper=lambda _s: None, min_interval=0,
    )
    wrapper = _ExtractiveFallbackService(service)
    report = run_pipeline(
        feeds=[], fetcher=lambda u: "", html_fetcher=lambda u: None,
        service=wrapper, out_dir=tmp_path / "out",
        extra_items=_spanish_items() + [_german_item(), _english_item()],
        extra_feed_domains=_FEED_DOMAINS, now=NOW, known_judged=known,
    )
    feed = json.loads((tmp_path / "out" / "feed.json").read_text(encoding="utf-8"))
    return report, feed, service


def test_judged_story_is_reused_without_a_model_call(tmp_path):
    report, feed, service = _go(tmp_path / "a", None)
    assert service.calls_used == 1
    (event,) = feed["events"]
    known = {event["primary_link"]: event}

    report2, feed2, service2 = _go(tmp_path / "b", known)
    assert service2.calls_used == 0
    assert report2["reused_judged"] == 1
    assert [e["id"] for e in feed2["events"]] == [event["id"]]
    assert feed2["events"][0]["summary_kind"] == "llm"


def test_loader_keeps_only_recent_judged_events(tmp_path):
    now = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)
    def ev(i, hours, kind="llm"):
        d = now.timestamp() - hours * 3600
        return {"id": f"e{i}", "primary_link": f"https://x/{i}", "summary_kind": kind,
                "event_date": datetime.fromtimestamp(d, timezone.utc).isoformat()}
    day = {"events": [ev(1, 3), ev(2, 30), ev(3, 3, "extractive")]}
    (tmp_path / "2026-12-04.json").write_text(json.dumps(day))
    got = load_known_judged(now, tmp_path)
    assert list(got) == ["https://x/1"]
