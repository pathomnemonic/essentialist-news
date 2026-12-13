"""Damped re-scoring: a story picked up again is blended with its stored score."""
import json
from pipeline import config
from pipeline.run import _damp_with_prior, _extend_history, load_prior_events
from pipeline.score import blend_rescore, composite


def test_blend_is_symmetric_and_snaps_to_half_points():
    assert blend_rescore(5.0, 5.0, 2.5, 5.0, 0.7)[:2] == (4.0, 5.0)   # 4.25 snaps to 4.0
    up = blend_rescore(5.0, 5.0, 7.5, 5.0, 0.7)[0]
    down = blend_rescore(5.0, 5.0, 2.5, 5.0, 0.7)[0]
    assert abs((up - 5.0) + (down - 5.0)) <= 0.5          # no downward bias
    s, p, c = blend_rescore(6.0, 4.0, 6.0, 4.0, 0.7)
    assert (s, p) == (6.0, 4.0) and c == composite(6.0, 4.0)


def test_weight_is_clamped():
    assert blend_rescore(4.0, 4.0, 8.0, 8.0, 5)[:2] == (4.0, 4.0)
    assert blend_rescore(4.0, 4.0, 8.0, 8.0, -1)[:2] == (8.0, 8.0)


class _Item:
    def __init__(self, url): self.url = url


class _Cluster:
    def __init__(self, urls, lineages):
        self.items = [_Item(u) for u in urls]
        self.news_lineage_count = lineages


def prior(i="p1", scale=5.0, perm=5.0, lineages=2, history=None):
    return {"id": i, "scale": scale, "permanence": perm, "composite": composite(scale, perm),
            "news_lineage_count": lineages, "event_date": "2026-12-01T12:00:00+00:00",
            "score_history": history if history is not None else []}


class _Now:
    def isoformat(self): return "2026-12-05T12:00:00+00:00"


def test_no_shared_link_leaves_the_result_alone():
    r = {"scale": 2.5, "permanence": 5.0, "composite": 3.8}
    out, hist = _damp_with_prior(r, _Cluster(["https://x/new"], 2), {"https://x/old": prior()}, _Now())
    assert out is r and hist is None


def test_shared_link_blends_flags_and_keeps_history():
    r = {"scale": 2.5, "permanence": 5.0, "composite": 3.8, "score_flags": []}
    out, hist = _damp_with_prior(r, _Cluster(["https://x/a"], 2), {"https://x/a": prior()}, _Now())
    assert out["scale"] == 4.0 and out["permanence"] == 5.0          # not the 2.5 re-roll
    assert "rescore_blended" in out["score_flags"]
    assert len(hist) == 1                                            # seeded from the stored score
    full = _extend_history(hist, _Now(), out)
    assert [h["scale"] for h in full] == [5.0, 4.0]


def test_real_growth_in_reporting_lets_the_new_score_weigh_more():
    r = {"scale": 8.0, "permanence": 5.0, "composite": 6.5, "score_flags": []}
    quiet, _ = _damp_with_prior(r, _Cluster(["https://x/a"], 2), {"https://x/a": prior(lineages=2)}, _Now())
    grown, _ = _damp_with_prior(r, _Cluster(["https://x/a"], 4), {"https://x/a": prior(lineages=2)}, _Now())
    assert grown["scale"] > quiet["scale"]


def test_the_prior_sharing_most_links_wins():
    p1, p2 = prior("p1", scale=4.0), prior("p2", scale=7.0)
    idx = {"https://x/a": p1, "https://x/b": p2, "https://x/c": p2}
    out, _ = _damp_with_prior({"scale": 7.0, "permanence": 5.0, "composite": 6.0, "score_flags": []},
                              _Cluster(["https://x/a", "https://x/b", "https://x/c"], 2), idx, _Now())
    assert out["scale"] == 7.0


def test_load_prior_events_indexes_every_link_and_skips_old_or_extractive(tmp_path):
    from datetime import datetime, timezone
    now = datetime(2026, 12, 5, 12, tzinfo=timezone.utc)
    good = {"id": "g", "summary_kind": "llm", "event_date": "2026-12-03T00:00:00+00:00",
            "primary_link": "https://x/p", "links": [{"url": "https://x/p"}, {"url": "https://x/q"}]}
    old = dict(good, id="o", event_date="2026-11-01T00:00:00+00:00", primary_link="https://x/old", links=[])
    ext = dict(good, id="e", summary_kind="extractive", primary_link="https://x/ext", links=[])
    (tmp_path / "2026-12-03.json").write_text(json.dumps({"events": [good, old, ext]}))
    idx = load_prior_events(now, tmp_path)
    assert set(idx) == {"https://x/p", "https://x/q"} and idx["https://x/q"]["id"] == "g"


def test_the_switch_ships_off():
    assert config.RESCORE_DAMPING_ENABLED is False


def test_end_to_end_the_published_event_is_blended_when_on(tmp_path, monkeypatch):
    from test_rerank import _publish  # noqa: F401  (reuses the stub run)
    import test_rerank
    from test_cluster_cross_language import (
        NOW, _FEED_DOMAINS, _EnglishStubProvider, _english_item, _german_item, _spanish_items)
    from pipeline.llm import PendingQueue, ScoringService
    from pipeline.run import _ExtractiveFallbackService, run_pipeline
    monkeypatch.setattr(config, "RESCORE_DAMPING_ENABLED", True)
    urls = {"https://wire.example/eisenkot": prior("old", scale=4.0, perm=5.0, lineages=1)}
    service = ScoringService([_EnglishStubProvider()], budget=40, queue=PendingQueue(tmp_path / "pending"),
                             sleeper=lambda _s: None, min_interval=0)
    report = run_pipeline(
        feeds=[], fetcher=lambda u: "", html_fetcher=lambda u: None,
        service=_ExtractiveFallbackService(service), out_dir=tmp_path / "out",
        extra_items=_spanish_items() + [_german_item(), _english_item()],
        extra_feed_domains=_FEED_DOMAINS, now=NOW, prior_events=urls)
    feed = json.loads((tmp_path / "out" / "feed.json").read_text(encoding="utf-8"))
    (event,) = feed["events"]
    assert report["rescore_damped"] == 1
    assert "rescore_blended" in event["score_flags"]
    assert event["scale"] < 6.0          # the stub says 6.0; the stored 4.0 pulls it down
    assert len(event["score_history"]) == 2
