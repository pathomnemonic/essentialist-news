"""Opinion and analysis pieces are not news reports (2026-12-02).

The owner's second defect in the Taiwan cluster: the NYT item in
the source list was a first-person think piece on Taiwan's chip
industry, presented as one of the story's corroborating sources.
The pipeline had no opinion handling at all. Now ingest classifies
each item's kind deterministically (classify_kind), and every
corroboration count in the pipeline — the scoring gate, the
pre-score ladder, the guards, ranking, the published trust flags —
counts news reports only. Analysis pieces still publish with the
event and are marked: per link ("kind") and per event
("analysis_sources"). A think piece must not silently corroborate
a news event.
"""

import json
from datetime import datetime, timezone

from conftest import make_item

from pipeline.cluster import cluster_items, coverage_flags
from pipeline.feeds import Feed
from pipeline.ingest import RawItem, classify_kind, parse_feed
from pipeline.llm import PendingQueue, ProviderError, ScoringService, validate_result
from pipeline.run import _ExtractiveFallbackService, run_pipeline

NOW = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)
REF = NOW


# --- Classification -----------------------------------------------------------


def test_classify_kind_structural_signals():
    plain_url = "https://example.com/news/council-vote"
    assert classify_kind("Council approves the harbor plan", plain_url, []) == "news"
    # Title prefixes.
    assert classify_kind("Opinion | The court weighs a dangerous case", plain_url, []) == "analysis"
    assert classify_kind("Analysis: what the vote really means", plain_url, []) == "analysis"
    # URL sections.
    assert (
        classify_kind("The court weighs a dangerous case",
                      "https://example.com/opinion/court-case", [])
        == "analysis"
    )
    assert (
        classify_kind("A modest proposal for the harbor",
                      "https://www.theguardian.com/commentisfree/2026/dec/01/harbor", [])
        == "analysis"
    )
    # RSS categories.
    assert classify_kind("Council approves the harbor plan", plain_url, ["Opinion"]) == "analysis"
    assert classify_kind("Council approves the harbor plan", plain_url, ["Politics"]) == "news"


def test_classify_kind_the_owners_think_piece():
    # The exact item from the owner's screenshot: an NYT first-person
    # essay framed as lessons for America. Its title frame is the
    # only signal the feed carries, and it is enough.
    assert (
        classify_kind(
            "What Taiwan Can Teach America About Building a Chip Industry",
            "https://www.nytimes.com/2026/11/30/business/taiwan-chips-industrial-policy.html",
            [],
        )
        == "analysis"
    )
    assert (
        classify_kind(
            "The case for building the harbor plan now",
            "https://example.com/news/harbor",
            [],
        )
        == "analysis"
    )


_RSS = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Fixture Gazette</title><link>https://gazette.example</link>
<item>
  <title>Council approves the harbor rezoning plan</title>
  <link>https://gazette.example/news/harbor-vote</link>
  <description>The council approved the harbor rezoning plan.</description>
  <pubDate>Mon, 01 Dec 2026 08:00:00 GMT</pubDate>
</item>
<item>
  <title>What the harbor vote means for the city</title>
  <link>https://gazette.example/opinion/harbor-vote</link>
  <description>Our view on the harbor rezoning decision.</description>
  <category>Opinion</category>
  <pubDate>Mon, 01 Dec 2026 09:00:00 GMT</pubDate>
</item>
</channel></rss>
"""


def test_parse_feed_stamps_kind():
    feed = Feed("gazette", "Fixture Gazette", "https://gazette.example/rss", "Policy & Law", 2)
    items = parse_feed(_RSS, feed, fetched_at="2026-12-01T12:00:00+00:00")
    by_title = {i.title: i for i in items}
    assert by_title["Council approves the harbor rezoning plan"].kind == "news"
    assert by_title["What the harbor vote means for the city"].kind == "analysis"


# --- Corroboration counts -------------------------------------------------------


def _item(source, title, summary, url, kind="news", when="2026-12-02T08:00:00+00:00"):
    return RawItem(
        source_name=source,
        source_feed=source.lower().replace(" ", "-"),
        source_tier=2,
        url=url,
        guid=None,
        title=title,
        summary=summary,
        published_at=when,
        fetched_at="2026-12-02T11:00:00+00:00",
        kind=kind,
    )


def _harbor_items():
    news_a = _item(
        "Wire", "Council approves harbor rezoning plan in late vote",
        "The city council approved the harbor rezoning plan late on "
        "Monday, voting seven to two to rezone the harbor district "
        "for housing and a public market.",
        "https://wire.example/harbor-vote",
    )
    news_b = _item(
        "Herald", "Harbor rezoning plan passes council seven to two",
        "The council voted seven to two on Monday to approve the "
        "harbor rezoning plan, clearing the district for housing "
        "and a public market by the harbor.",
        "https://herald.example/harbor-vote",
        when="2026-12-02T09:00:00+00:00",
    )
    analysis = _item(
        "Gazette", "What the harbor rezoning vote really means for the city",
        "The council's harbor rezoning vote is less about housing "
        "than about who the city is for; the seven to two decision "
        "will echo for a generation.",
        "https://gazette.example/opinion/harbor",
        kind="analysis",
        when="2026-12-02T10:00:00+00:00",
    )
    return news_a, news_b, analysis


def test_analysis_does_not_corroborate_at_cluster_level():
    news_a, _news_b, analysis = _harbor_items()
    clusters = cluster_items([news_a, analysis], reference=REF)
    assert len(clusters) == 1
    cluster = clusters[0]
    # Both pieces are listed on the event, but only one outlet
    # REPORTED it.
    assert cluster.source_count == 2
    assert cluster.news_source_count == 1
    assert cluster.news_lineage_count == 1
    assert cluster.single_source is True
    assert cluster.analysis_sources == ["Gazette"]
    flags = coverage_flags(cluster, composite=5.0, now=NOW)
    assert flags["single_source"] is True


def test_analysis_alongside_two_reports_changes_nothing():
    news_a, news_b, analysis = _harbor_items()
    clusters = cluster_items([news_a, news_b, analysis], reference=REF)
    assert len(clusters) == 1
    cluster = clusters[0]
    assert cluster.news_source_count == 2
    assert cluster.single_source is False
    assert cluster.analysis_sources == ["Gazette"]


# --- Run level: the gate and the published record --------------------------------


class _StubProvider:
    name = "stub"

    def score_and_synthesize(self, payload):
        return validate_result(
            {
                "headline": "Council approves harbor rezoning plan",
                "consensus_summary": (
                    "The city council approved the harbor rezoning "
                    "plan, voting seven to two to rezone the harbor "
                    "district for housing and a public market."
                ),
                "summary_long": (
                    "The city council approved the harbor rezoning "
                    "plan on Monday, voting seven to two. The plan "
                    "rezones the harbor district for housing and a "
                    "public market."
                ),
                "sources_differ": None,
                "scale": 5.0,
                "permanence": 5.0,
                "scale_anchor": "stub: a city government decision",
                "permanence_anchor": "stub: effects last years",
                "domains": ["Policy & Law"],
                "arc_match": {"arc_id": None, "confidence": 0.0},
                "arc_synthesis": None,
            }
        )


_FEED_DOMAINS = {
    "wire": "Policy & Law",
    "herald": "Policy & Law",
    "gazette": "Policy & Law",
}


def _run(tmp_path, items):
    queue = PendingQueue(tmp_path / "pending")
    service = ScoringService(
        [_StubProvider()], budget=40, queue=queue,
        sleeper=lambda _s: None, min_interval=0,
    )
    report = run_pipeline(
        feeds=[],
        fetcher=lambda url: "",
        html_fetcher=lambda url: None,
        service=_ExtractiveFallbackService(service),
        out_dir=tmp_path / "out",
        extra_items=items,
        extra_feed_domains=_FEED_DOMAINS,
        now=NOW,
    )
    feed = json.loads((tmp_path / "out" / "feed.json").read_text(encoding="utf-8"))
    return report, feed


def test_one_report_plus_one_think_piece_is_not_corroborated(tmp_path):
    news_a, _news_b, analysis = _harbor_items()
    report, feed = _run(tmp_path, [news_a, analysis])
    # Before the fix this pair counted as two sources and passed the
    # scoring gate. One report plus one think piece is one source.
    assert report["candidates_eligible"] == 0
    assert report["events_published"] == 0
    assert feed["events"] == []


def test_published_record_marks_analysis(tmp_path):
    news_a, news_b, analysis = _harbor_items()
    report, feed = _run(tmp_path, [news_a, news_b, analysis])
    assert report["events_published"] == 1
    (event,) = feed["events"]
    assert event["news_source_count"] == 2
    assert event["analysis_sources"] == ["Gazette"]
    kinds = {link["source"]: link["kind"] for link in event["links"]}
    assert kinds == {"Wire": "news", "Herald": "news", "Gazette": "analysis"}
    assert event["single_source"] is False
