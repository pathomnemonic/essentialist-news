"""The plateau pass: spread, guards, ceiling, call cap."""
from pipeline import config, rerank
from pipeline.llm import FakeProvider
from pipeline.score import composite


def ev(i, scale, perm, outlets, kind="llm", pre=5.0, headline="Something happens in a place"):
    return {"id": i, "headline": headline, "consensus_summary": "It happened.", "scale": scale,
            "permanence": perm, "composite": composite(scale, perm), "summary_kind": kind,
            "outlet_count": outlets, "source_count": max(outlets, 1), "pre_score": pre,
            "score_flags": [], "score_history": []}


def plateau(n=30):
    return [ev(f"e{i}", 5.0, 5.0, 3 + i) for i in range(n)]


def test_the_plateau_is_spread_and_one_batch_is_one_call():
    events = plateau(20)
    out, rep = rerank.rerank_band(events, [FakeProvider()], max_calls=8, min_interval=0)
    assert rep["calls"] == 1 and rep["reranked"] == 20
    assert len({e["composite"] for e in out}) > 1
    assert rep["plateau_after"] < rep["plateau_before"]
    assert all("plateau_reranked" in e["score_flags"] for e in out)


def test_batches_follow_size_and_the_hard_cap_holds():
    events = plateau(60)
    out, rep = rerank.rerank_band(events, [FakeProvider()], max_calls=2, min_interval=0)
    assert rep["calls"] == 2 and rep["reranked"] == 50  # two batches of 25; the rest keep their score
    assert sum(1 for e in out if "plateau_reranked" not in e["score_flags"]) == 10


def test_zero_cap_changes_nothing():
    events = plateau(5)
    out, rep = rerank.rerank_band(events, [FakeProvider()], max_calls=0, min_interval=0)
    assert out == events and rep["calls"] == 0


def test_extractive_stories_stay_under_their_ceiling():
    events = [ev(f"x{i}", 5.0, 5.0, 20, kind="extractive") for i in range(5)]
    out, _ = rerank.rerank_band(events, [FakeProvider()], max_calls=8, min_interval=0)
    assert all(e["composite"] <= config.EXTRACTIVE_SCORE_CEILING for e in out)


def test_scores_pass_the_guards_and_the_shift_limit():
    class Wild:
        def rerank(self, batch):
            return {"results": [{"id": e["id"], "scale": 10, "permanence": 10} for e in batch]}
    events = [ev("a", 5.0, 5.0, 2, pre=4.5)]  # one source: single source ceiling applies
    events[0]["source_count"] = 1
    out, _ = rerank.rerank_band(events, [Wild()], max_calls=8, min_interval=0)
    assert out[0]["composite"] <= config.SINGLE_SOURCE_CEILING
    assert out[0]["scale"] <= 6.5 and out[0]["permanence"] <= 6.5


def test_a_failing_provider_keeps_scores_and_still_counts_the_call():
    class Boom:
        def rerank(self, batch):
            raise RuntimeError("down")
    events = plateau(3)
    out, rep = rerank.rerank_band(events, [Boom()], max_calls=8, min_interval=0)
    assert out == events and rep["calls"] == 1 and rep["reranked"] == 0


def test_only_the_band_is_touched():
    events = plateau(3) + [ev("hi", 8.0, 8.0, 40), ev("lo", 2.0, 2.0, 2)]
    out, _ = rerank.rerank_band(events, [FakeProvider()], max_calls=8, min_interval=0)
    by = {e["id"]: e for e in out}
    assert by["hi"]["composite"] == 8.0 and by["lo"]["composite"] == 2.0


def test_ties_break_by_outlet_count_in_the_digest():
    from datetime import datetime, timezone
    from pipeline.digest import DigestEvent, UserPreferences, qualifying_events
    t = datetime(2026, 12, 1, tzinfo=timezone.utc)
    a = DigestEvent("a", 5.0, [], t, outlet_count=4)
    b = DigestEvent("b", 5.0, [], t, outlet_count=90)
    prefs = UserPreferences(user_id="u", noise_floor=4.0, domains=[])
    assert [e.id for e in qualifying_events([a, b], prefs, None)] == ["b", "a"]


def _publish(tmp_path, rerank_fn):
    import json
    from test_cluster_cross_language import (
        NOW, _FEED_DOMAINS, _EnglishStubProvider, _english_item, _german_item, _spanish_items,
    )
    from pipeline.llm import PendingQueue, ScoringService
    from pipeline.run import _ExtractiveFallbackService, run_pipeline
    service = ScoringService([_EnglishStubProvider()], budget=40, queue=PendingQueue(tmp_path / "pending"),
                             sleeper=lambda _s: None, min_interval=0)
    report = run_pipeline(
        feeds=[], fetcher=lambda u: "", html_fetcher=lambda u: None,
        service=_ExtractiveFallbackService(service), out_dir=tmp_path / "out",
        extra_items=_spanish_items() + [_german_item(), _english_item()],
        extra_feed_domains=_FEED_DOMAINS, now=NOW, rerank=rerank_fn,
    )
    feed = json.loads((tmp_path / "out" / "feed.json").read_text(encoding="utf-8"))
    return report, feed


def test_a_crashing_pass_never_blocks_the_publish(tmp_path):
    def boom(events):
        raise RuntimeError("model gone")
    report, feed = _publish(tmp_path, boom)
    assert feed["events"], "the run still published"
    assert "RuntimeError" in report["plateau_pass"]["error"] and report["plateau_pass"]["calls"] == 0


def test_the_pass_report_rides_in_the_run_report(tmp_path):
    seen = {}
    def spy(events):
        seen["n"] = len(events)
        return rerank.rerank_band(events, [FakeProvider()], max_calls=8, min_interval=0)
    report, feed = _publish(tmp_path, spy)
    assert seen["n"] == len(feed["events"])
    assert set(report["plateau_pass"]) >= {"band", "calls", "reranked", "plateau_before", "plateau_after"}
