import json
from datetime import datetime, timezone

from pipeline import config
from pipeline.arcs import Arc
from pipeline.llm import FakeProvider, PendingQueue, ScoringService
from pipeline.run import _ExtractiveFallbackService, _demo_setup, run_demo, run_pipeline
from pipeline.score import rescore_on_development

from conftest import utc


def test_demo_run_end_to_end(tmp_path):
    report = run_demo(tmp_path)
    # Funnel: 9 raw items across the two fixture feeds.
    assert report["raw_items"] == 9
    # One duplicate (utm-tagged copy) removed by canonical URL dedup.
    assert report["dropped_dedup"] == 1
    # The celebrity item is dropped by the rule pre-filter.
    assert report["dropped_prefilter"] == 1
    # Rates, treaty, floods, and the single-source bakery cluster.
    assert report["clusters"] == 4
    # Single source is counted by lineage: the bakery (one outlet) and the
    # floods story (two outlets running the same wire copy).
    assert report["single_source_clusters"] == 2
    # The three corroborated clusters clear the gate; the bakery does not.
    assert report["candidates"] == 3
    assert report["events_published"] == 3
    # One call per event: batch scoring is off (it failed its A/B,
    # 2026-11-30), so the demo's three events cost three calls.
    assert report["llm_calls"] == 3

    feed = json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))
    assert len(feed["events"]) == 3
    for event in feed["events"]:
        assert event["source_count"] == 2
        assert event["summary_kind"] == "llm"
        assert (tmp_path / "events" / f"{event['id']}.json").exists()
        # Every published event carries the trust fields.
        assert event["outlet_count"] == event["source_count"]
        assert event["lineage_count"] >= 1
        assert event["single_source"] is (event["lineage_count"] == 1)
        assert isinstance(event["early_developing"], bool)
    headlines = " ".join(e["headline"] for e in feed["events"]).lower()
    assert "bakery" not in headlines
    assert "interest rates" in headlines
    assert "coal" in headlines


def test_demo_run_links_carry_the_feed_tier(tmp_path):
    run_demo(tmp_path)
    feed = json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))
    tiers = set()
    for event in feed["events"]:
        assert event["links"], "every event links its sources"
        for link in event["links"]:
            # The tier the curated list assigns the link's feed,
            # emitted per link so source labels rest on data.
            assert link["tier"] in (1, 2, 3)
            tiers.add(link["tier"])
        # Links are emitted best tier first, as before.
        emitted = [link["tier"] for link in event["links"]]
        assert emitted == sorted(emitted)
    # The demo feeds include a tier 1 primary source (the central bank).
    assert 1 in tiers


def test_demo_run_emits_stats_with_shape_and_counts(tmp_path):
    run_demo(tmp_path)
    stats = json.loads((tmp_path / "stats.json").read_text(encoding="utf-8"))
    feed = json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))

    # Shape: one entry per domain, in the config order, plus the totals
    # and the active feed list for the run.
    assert stats["default_bar"] == config.DEFAULT_NOISE_FLOOR
    assert [d["domain"] for d in stats["domains"]] == config.DOMAINS
    for entry in stats["domains"]:
        assert set(entry) == {
            "domain", "raw_items", "events_published", "above_bar",
        }
    assert stats["feeds"] == [
        {"name": "Fixture Wire", "domain": "Macroeconomics", "language": "en"},
        {"name": "Fixture Gazette", "domain": "Macroeconomics", "language": "en"},
    ]

    # Counts against the demo run itself: both fixture feeds are
    # Macroeconomics and carry 9 raw items between them, and the run
    # published 3 events, all filed under Macroeconomics.
    by_domain = {d["domain"]: d for d in stats["domains"]}
    macro = by_domain["Macroeconomics"]
    assert macro["raw_items"] == 9
    assert macro["events_published"] == len(feed["events"]) == 3
    expected_above = sum(
        1
        for e in feed["events"]
        if e["composite"] >= config.DEFAULT_NOISE_FLOOR
    )
    # The count itself is whatever the run produced; since iteration
    # 11's calibration the demo's fake provider, which derives its
    # scores from the tightened pre score, puts none of the three demo
    # events over the bar. What this test pins is that the stats agree
    # with the feed, not a particular count.
    assert macro["above_bar"] == expected_above
    for domain, entry in by_domain.items():
        if domain != "Macroeconomics":
            assert entry == {
                "domain": domain,
                "raw_items": 0,
                "events_published": 0,
                "above_bar": 0,
            }

    # The totals count each item and each event once, and agree with
    # the per domain sums here because every event carries one domain.
    assert stats["totals"] == {
        "raw_items": sum(d["raw_items"] for d in stats["domains"]),
        "events_published": len(feed["events"]),
        "above_bar": expected_above,
    }


# --- Arc lifecycle in a full run ----------------------------------------------

class _ArcStubProvider(FakeProvider):
    """FakeProvider plus an arc judgment for the treaty cluster."""

    name = "fake"

    def score_and_synthesize(self, payload):
        result = super().score_and_synthesize(payload)
        if "coal" in result["headline"].lower():
            result["arc_match"] = {"arc_id": "arc-geneva", "confidence": 0.9}
            result["arc_synthesis"] = {
                "still_unknown": [
                    "Whether the enforcement protocol will have penalties."
                ],
                "what_would_resolve": (
                    "The protocol is adopted and the first ratifications "
                    "are deposited."
                ),
                "resolved": False,
                "resolution_note": None,
            }
        return result


class _ResolvingStubProvider(_ArcStubProvider):
    """The treaty event plainly closes the story."""

    def score_and_synthesize(self, payload):
        result = super().score_and_synthesize(payload)
        if result.get("arc_synthesis"):
            result["arc_synthesis"] = {
                **result["arc_synthesis"],
                "resolved": True,
                "resolution_note": (
                    "Early coverage treated the draft fund size as final."
                ),
            }
        return result


def _geneva_arc():
    return Arc.from_text(
        "arc-geneva",
        "Geneva coal phase-out treaty",
        "Countries negotiate a treaty in Geneva to phase out coal power. "
        "The Geneva talks involve energy ministers from forty countries "
        "debating the coal treaty text.",
        utc(2026, 11, 10),
    )


def _run_with_arcs(tmp_path, arcs, provider=None):
    feeds, xml_by_url, html_by_url = _demo_setup()
    service = ScoringService(
        [provider or _ArcStubProvider()],
        budget=40, queue=PendingQueue(tmp_path / "pending"),
        sleeper=lambda _s: None, min_interval=0,
    )
    run_pipeline(
        feeds=feeds,
        fetcher=lambda url: xml_by_url[url],
        html_fetcher=lambda url: html_by_url[url],
        service=_ExtractiveFallbackService(service),
        out_dir=tmp_path,
        arcs=arcs,
        now=datetime(2026, 11, 30, 12, 0, tzinfo=timezone.utc),
    )
    return json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))


def _arc_out(feed, arc_id):
    return {a["id"]: a for a in feed["story_arcs"]}[arc_id]


def test_run_links_event_and_emits_arc_lifecycle(tmp_path):
    feed = _run_with_arcs(tmp_path, [_geneva_arc()])
    geneva = _arc_out(feed, "arc-geneva")
    treaty = [e for e in feed["events"] if e["story_arc_id"] == "arc-geneva"]
    assert len(treaty) == 1
    # The synthesis from the linking call is on the emitted arc.
    assert geneva["still_unknown"] == [
        "Whether the enforcement protocol will have penalties."
    ]
    assert geneva["what_would_resolve"].startswith("The protocol is adopted")
    # A fresh event within 48 hours: the arc is developing, and the event
    # became its headline with a one entry score history.
    assert geneva["status"] == "developing"
    assert geneva["headline_event_id"] == treaty[0]["id"]
    assert geneva["score_history"] == treaty[0]["score_history"]
    assert len(geneva["score_history"]) == 1
    entry = geneva["score_history"][0]
    assert entry["composite"] == treaty[0]["composite"]


def test_run_rescores_the_headline_when_the_arc_gains_an_event(tmp_path):
    arc = _geneva_arc()
    arc.headline_event_id = "an-earlier-event"
    arc.headline_scale = 6.0
    arc.headline_permanence = 4.0
    arc.score_history = [
        {"at": "2026-11-10T00:00:00+00:00", "scale": 6.0,
         "permanence": 4.0, "composite": 5.0}
    ]
    feed = _run_with_arcs(tmp_path, [arc])
    geneva = _arc_out(feed, "arc-geneva")
    treaty = [e for e in feed["events"] if e["story_arc_id"] == "arc-geneva"][0]
    # The headline stays the earlier event; its history gains the rescore
    # of (6, 4) against the new event's scores.
    assert geneva["headline_event_id"] == "an-earlier-event"
    assert len(geneva["score_history"]) == 2
    scale, permanence, comp = rescore_on_development(
        6.0, 4.0, treaty["scale"], treaty["permanence"]
    )
    assert geneva["score_history"][-1] == {
        "at": treaty["event_date"],
        "scale": scale,
        "permanence": permanence,
        "composite": comp,
    }


def test_run_resolution_judgment_closes_the_arc(tmp_path):
    feed = _run_with_arcs(tmp_path, [_geneva_arc()], _ResolvingStubProvider())
    geneva = _arc_out(feed, "arc-geneva")
    treaty = [e for e in feed["events"] if e["story_arc_id"] == "arc-geneva"][0]
    assert geneva["status"] == "resolved"
    assert geneva["resolved_at"] == treaty["event_date"]
    assert geneva["resolution_note"].startswith("Early coverage")
    assert geneva["resolution_summary"] == treaty["consensus_summary"]


def test_run_untouched_arcs_go_stalled_then_faded(tmp_path):
    quiet = Arc.from_text(
        "arc-quiet", "Highland ferry dispute",
        "A dispute over ferry fares in the highlands.", utc(2026, 11, 20),
    )
    gone = Arc.from_text(
        "arc-gone", "Forgotten rail strike talks",
        "Talks over a rail strike in a distant region.", utc(2026, 11, 1),
    )
    feed = _run_with_arcs(tmp_path, [quiet, gone])
    assert _arc_out(feed, "arc-quiet")["status"] == "stalled"
    assert _arc_out(feed, "arc-gone")["status"] == "faded"

    # The floods story ran in two outlets but is one wire report: it
    # publishes flagged single source, with lineage counted honestly.
    floods = next(e for e in feed["events"] if "floods" in e["headline"].lower())
    assert floods["outlet_count"] == 2
    assert floods["lineage_count"] == 1
    assert floods["single_source"] is True
    assert floods["sources_differ"] is None

    # The treaty story: two independent reports that cite different
    # signatory counts and lead on different words, so the differ note
    # carries a fact entry and a framing entry.
    treaty = next(e for e in feed["events"] if "treaty" in e["headline"].lower())
    assert treaty["lineage_count"] == 2
    assert treaty["single_source"] is False
    differ_types = [d["type"] for d in treaty["sources_differ"]]
    assert "fact" in differ_types
    assert "framing" in differ_types


def test_demo_run_events_carry_languages(tmp_path):
    run_demo(tmp_path)
    feed = json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))
    assert feed["events"]
    for event in feed["events"]:
        assert event["languages"] == ["en"]
