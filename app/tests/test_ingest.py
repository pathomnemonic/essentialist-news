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
