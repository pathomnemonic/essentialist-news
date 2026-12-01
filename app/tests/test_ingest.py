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
