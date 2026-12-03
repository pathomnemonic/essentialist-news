from pipeline.ingest import canonicalize_url, dedup_items, parse_feed, prefilter

from conftest import FIXTURES, GAZETTE, WIRE, make_item


def test_parse_fixture_feed():
    xml = (FIXTURES / "wire.xml").read_text(encoding="utf-8")
    items = parse_feed(xml, WIRE)
    assert len(items) == 4
    assert items[0].source_name == "Fixture Wire"
    assert items[0].published_at is not None
    assert "central bank" in items[0].title.lower()


def test_canonicalize_strips_tracking():
    url = "HTTPS://Example.COM/story/?utm_source=x&fbclid=abc&id=7#frag"
    assert canonicalize_url(url) == "https://example.com/story?id=7"


def test_dedup_by_canonical_url():
    xml = (FIXTURES / "wire.xml").read_text(encoding="utf-8")
    items = parse_feed(xml, WIRE)
    kept, dropped = dedup_items(items)
    # The third item is the first with utm_* parameters: same canonical URL.
    assert dropped == 1
    assert len(kept) == 3


def test_dedup_by_guid():
    a = make_item("Wire", "Story one", "s", "https://x.example/1")
    b = make_item("Wire", "Story one updated", "s", "https://x.example/2")
    a.guid = b.guid = "same-guid"
    a.source_feed = b.source_feed = "wire"
    kept, dropped = dedup_items([a, b])
    assert (len(kept), dropped) == (1, 1)


def test_prefilter_drops_celebrity_noise():
    xml = (FIXTURES / "gazette.xml").read_text(encoding="utf-8")
    items = parse_feed(xml, GAZETTE)
    kept, dropped = prefilter(items)
    assert dropped == 1
    assert all("Celebrity" not in i.title for i in kept)


def test_parse_feed_stamps_the_feeds_language():
    from pipeline.feeds import Feed

    xml = (FIXTURES / "wire.xml").read_text(encoding="utf-8")
    spanish = Feed(
        "fixture-es", "Fixture ES", "fixture://es",
        "Macroeconomics", 1, language="es",
    )
    items = parse_feed(xml, spanish)
    assert items and all(i.language == "es" for i in items)
    # A feed that declares no language is English, and so are its items.
    assert all(i.language == "en" for i in parse_feed(xml, WIRE))


def test_jsonl_round_trip_keeps_language(tmp_path):
    from pipeline.ingest import read_jsonl, write_jsonl

    item = make_item(
        "Fixture Wire", "A title", "A summary.", "https://x.example/1"
    )
    item.language = "fr"
    path = tmp_path / "items.jsonl"
    write_jsonl([item], path)
    (back,) = read_jsonl(path)
    assert back.language == "fr"
    # Items written before the field existed still read back, as English.
    legacy = (
        '{"source_name": "Fixture Wire", "source_feed": "fixture-wire",'
        ' "source_tier": 1, "url": "https://x.example/2", "guid": null,'
        ' "title": "Old", "summary": "", "published_at": null,'
        ' "fetched_at": "2026-11-30T12:00:00+00:00"}\n'
    )
    path.write_text(legacy, encoding="utf-8")
    (back,) = read_jsonl(path)
    assert back.language == "en"


# --- Entity decoding (2026-12-02) ----------------------------------------------
# Google News descriptions are CDATA HTML: a headline link, then
# "&nbsp;&nbsp;", then the outlet name in a font tag. No XML parser
# decodes CDATA entities, and _clean_text used to strip the tags but
# leave the entity text, so summaries carried a literal "&nbsp;&nbsp;"
# that the extractive fallback published onto card faces (the live
# feed carried cards whose whole summary was "&nbsp;&nbsp; Penn
# Medicine"). _clean_text now unescapes after stripping tags.

_GN_RSS = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Google News</title><link>https://news.google.com</link>
<item>
  <title>Harbor plan approved in a late vote - Fixture Gazette</title>
  <link>https://news.google.com/rss/articles/harbor</link>
  <description><![CDATA[<a href="https://news.google.com/rss/articles/harbor" target="_blank">Harbor plan approved in a late vote</a>&nbsp;&nbsp;<font color="#6f6f6f">Fixture Gazette</font>]]></description>
  <pubDate>Tue, 02 Dec 2026 08:00:00 GMT</pubDate>
</item>
<item>
  <title>Fish &amp; Chips shop wins a national award - Fixture Gazette</title>
  <link>https://news.google.com/rss/articles/fish</link>
  <description><![CDATA[<a href="https://news.google.com/rss/articles/fish" target="_blank">Fish &amp; Chips shop wins a national award</a>&nbsp;&nbsp;<font color="#6f6f6f">Fixture Gazette</font>]]></description>
  <pubDate>Tue, 02 Dec 2026 09:00:00 GMT</pubDate>
</item>
</channel></rss>
"""


def test_parse_feed_decodes_entities_in_google_news_descriptions():
    from pipeline.feeds import Feed

    feed = Feed(
        "gn-fixture", "Google News: Fixture", "https://news.google.com/rss",
        "Policy & Law", 3, google_news=True,
    )
    items = parse_feed(_GN_RSS, feed, fetched_at="2026-12-02T12:00:00+00:00")
    assert len(items) == 2
    for item in items:
        assert "&nbsp;" not in item.summary
        assert "&amp;" not in item.summary
        assert "&nbsp;" not in item.title
    assert items[0].summary == "Harbor plan approved in a late vote Fixture Gazette"
    assert items[1].summary == "Fish & Chips shop wins a national award Fixture Gazette"
    assert items[1].title == "Fish & Chips shop wins a national award"
