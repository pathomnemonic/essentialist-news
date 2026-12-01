"""Scale plan tests (2026-11-30): batch scoring, per domain floors,
GDELT mapping, and the Google News outlet split.

Everything here runs offline: providers are stubbed at the same seams
the rest of the suite uses.
"""

from types import SimpleNamespace

from pipeline import config
from pipeline.feeds import Feed
from pipeline.gdelt import articles_to_items, feed_id_for
from pipeline.ingest import parse_feed
from pipeline.llm import GeminiProvider, ScoringService
from pipeline.run import select_candidates


def _valid_result(**overrides):
    result = {
        "headline": "A headline",
        "consensus_summary": "Established facts.",
        "summary_long": "Established facts, told at length.",
        "sources_differ": None,
        "scale": 5.0,
        "permanence": 4.5,
        "scale_anchor": "anchor",
        "permanence_anchor": "anchor",
        "domains": ["Geopolitics"],
        "arc_match": {"arc_id": None, "confidence": 0.0},
        "arc_synthesis": None,
    }
    result.update(overrides)
    return result


def _payload(idx):
    item = SimpleNamespace(
        source_name="Wire", title=f"Story {idx}", summary="Summary.",
        source_tier=1,
    )
    cluster = SimpleNamespace(
        id=f"cluster-{idx}", items=[item], source_count=2,
    )
    return {"cluster": cluster, "extracted_text": "Body.", "open_arcs": []}


# --- Batch scoring -----------------------------------------------------------


class _BatchGemini(GeminiProvider):
    """Gemini with the network seam replaced by canned responses."""

    def __init__(self, responses):
        super().__init__("test-key")
        self._responses = responses

    def _generate_json(self, prompt):
        return self._responses.pop(0)


def test_gemini_batch_validates_each_result_on_its_own():
    provider = _BatchGemini(
        [{"results": [_valid_result(), {"bogus": True}, _valid_result(scale=7.5)]}]
    )
    out = provider.score_batch([_payload(1), _payload(2), _payload(3)])
    assert out[0]["scale"] == 5.0
    assert out[1] is None  # malformed entry fails alone, not the batch
    assert out[2]["scale"] == 7.5


def test_gemini_batch_missing_entries_come_back_none():
    provider = _BatchGemini([{"results": [_valid_result()]}])
    out = provider.score_batch([_payload(1), _payload(2)])
    assert out[0] is not None
    assert out[1] is None


def test_gemini_batch_without_results_array_is_a_contract_error():
    import pytest

    from pipeline.llm import ContractError

    provider = _BatchGemini([{"nope": []}])
    with pytest.raises(ContractError):
        provider.score_batch([_payload(1)])


class _CountingBatchProvider:
    name = "counter"

    def __init__(self):
        self.batch_calls = 0

    def score_batch(self, payloads):
        self.batch_calls += 1
        return [_valid_result() for _ in payloads]

    def score_and_synthesize(self, payload):  # pragma: no cover
        raise AssertionError("batch path should not score singly")


def test_service_batch_counts_requests_not_events():
    provider = _CountingBatchProvider()
    service = ScoringService([provider], budget=50, sleeper=lambda s: None,
                             min_interval=0)
    payloads = [_payload(i) for i in range(25)]
    results = service.score_batch(payloads)
    assert all(r is not None for r in results)
    # 25 events at BATCH_SIZE 10 = 3 requests against the budget.
    assert provider.batch_calls == 3
    assert service.calls_used == 3
    assert service.last_batch_attempted == set(range(25))


class _HalfBatchProvider:
    """Drops every second event in the batch; singles succeed."""

    name = "half"

    def score_batch(self, payloads):
        return [
            _valid_result() if i % 2 == 0 else None
            for i, _ in enumerate(payloads)
        ]

    def score_and_synthesize(self, payload):
        return _valid_result()


def test_service_batch_falls_back_to_singles_for_dropped_events():
    service = ScoringService([_HalfBatchProvider()], budget=50,
                             sleeper=lambda s: None, min_interval=0)
    results = service.score_batch([_payload(i) for i in range(4)])
    assert all(r is not None for r in results)
    # 1 batch request + 2 single retries.
    assert service.calls_used == 3


# --- Per domain floors ---------------------------------------------------------


def _cluster(idx, feed_id):
    return SimpleNamespace(
        id=f"c{idx}", representative=SimpleNamespace(source_feed=feed_id)
    )


def test_select_candidates_reserves_the_domain_floor():
    feed_domain = {"geo-feed": "Geopolitics", "sci-feed": "Science & Medicine"}
    # Ranked order is all geopolitics first: without floors, science
    # would get nothing inside a small limit.
    eligible = [_cluster(i, "geo-feed") for i in range(10)] + [
        _cluster(100 + i, "sci-feed") for i in range(5)
    ]
    picked = select_candidates(eligible, feed_domain, limit=8, floor=3)
    domains = [feed_domain[c.representative.source_feed] for c in picked]
    assert len(picked) == 8
    assert domains.count("Science & Medicine") == 3
    assert domains.count("Geopolitics") == 5
    # Ranked order is preserved in the result.
    assert [c.id for c in picked] == sorted(
        (c.id for c in picked), key=lambda cid: eligible.index(
            next(c for c in eligible if c.id == cid))
    )


def test_select_candidates_without_floor_is_a_plain_slice():
    feed_domain = {"geo-feed": "Geopolitics"}
    eligible = [_cluster(i, "geo-feed") for i in range(10)]
    assert select_candidates(eligible, feed_domain, limit=4, floor=0) == eligible[:4]


# --- GDELT ---------------------------------------------------------------------


def test_gdelt_articles_map_to_items_with_dedup():
    articles = [
        {
            "url": "https://www.bbc.com/news/articles/abc?utm_source=x",
            "title": "Big climate summit opens",
            "domain": "bbc.com",
            "seendate": "20261201T043000Z",
            "language": "English",
        },
        {
            "url": "https://www.bbc.com/news/articles/abc",
            "title": "Big climate summit opens (duplicate)",
            "domain": "bbc.com",
            "seendate": "20261201T050000Z",
        },
        {"url": "", "title": "No link", "domain": "x.com"},
        {"url": "https://x.com/1", "title": "", "domain": "x.com"},
    ]
    items = articles_to_items(articles, "Climate & Energy", "2026-12-01T06:00:00+00:00")
    assert len(items) == 1
    item = items[0]
    assert item.source_feed == feed_id_for("Climate & Energy") == "gdelt-climate-energy"
    assert item.source_name == "bbc.com"
    assert item.source_tier == 3
    assert item.published_at == "2026-12-01T04:30:00+00:00"
    assert item.url == "https://www.bbc.com/news/articles/abc"


# --- Google News outlet split ----------------------------------------------------

_GOOGLENEWS_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Google News</title>
<item><title>Central banks signal a shift - Reuters</title>
<link>https://news.google.com/rss/articles/xyz</link>
<description>Markets moved.</description>
<pubDate>Mon, 01 Dec 2026 04:00:00 GMT</pubDate></item>
<item><title>A headline with no outlet suffix</title>
<link>https://news.google.com/rss/articles/abc</link>
<description>Text.</description>
<pubDate>Mon, 01 Dec 2026 05:00:00 GMT</pubDate></item>
</channel></rss>"""


def test_google_news_items_carry_the_outlet_not_google():
    feed = Feed(
        id="googlenews-macro", name="Google News: Macroeconomics",
        url="https://news.google.com/rss/search?q=x", domain="Macroeconomics",
        tier=3, google_news=True,
    )
    items = parse_feed(_GOOGLENEWS_XML, feed)
    assert items[0].title == "Central banks signal a shift"
    assert items[0].source_name == "Reuters"
    # No suffix: the item keeps the feed's name and the full title.
    assert items[1].title == "A headline with no outlet suffix"
    assert items[1].source_name == "Google News: Macroeconomics"


def test_plain_feeds_never_split_titles():
    feed = Feed(
        id="plain", name="Plain Wire", url="https://example.com/rss",
        domain="Geopolitics", tier=2,
    )
    items = parse_feed(_GOOGLENEWS_XML, feed)
    assert items[0].title == "Central banks signal a shift - Reuters"
    assert items[0].source_name == "Plain Wire"
