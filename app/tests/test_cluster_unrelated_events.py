"""Same place, different events must not merge (2026-12-02).

The owner found one published "story" grouping four items that share
a place name and little else: an NYT think piece on Taiwan's chip
industry, a Yahoo Finance tariff explainer, an Investing.com daily
market close, and a Malay Mail report of a heroin smuggling case in
Taiwan. The TF-IDF stage welded them because every pairwise cosine
rested on the single shared term "taiwan" (84–100% of each dot
product, measured on the live corpus) plus a digit collision
("15 years" vs "1.15%"), and the coherence floor of 0.20 is easily
cleared by one strong repeated term. The fix is a shared-evidence
guard: below a strong similarity bar, a merge must share at least
CLUSTER_MIN_SHARED_TERMS content terms across the two groups.

The cross-language stage had the same weakness in its anchors: the
digit tokenizer splits "1,15%" into "1" and "15", so a German market
close and a Spanish crime story shared the anchors {taiwan, 15} and
merged. Digit anchors now need at least three digits.
"""

from datetime import datetime, timezone

from conftest import make_item

from pipeline.cluster import cluster_items
from pipeline.ingest import RawItem

REF = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)


def _fillers():
    """Finance-generic market reports: heavy on the shared market
    vocabulary (stocks, close, trade, shares, index), never Taiwan,
    chips, or heroin. This is the live corpus's shape — the four
    target items' ordinary vocabulary was cheap because thousands of
    market items use it, which left the rare place name carrying
    their pairwise cosines. Against this corpus the pre-fix code
    welded the Malay Mail heroin case to the Investing.com market
    close; the fixed code keeps all four apart."""
    texts = [
        ("Stocks close higher as banks rally",
         "Shares rose at the close of trade; the index gained as bank stocks led the market."),
        ("Market falls at close on weak data",
         "Stocks fell at the close; the benchmark index lost ground as shares in energy slid."),
        ("Shares steady at the close",
         "The market closed flat; stocks were little changed and the index ended the trade session steady."),
        ("Index rises as retail shares jump",
         "Stocks climbed; shares in retailers pushed the index higher at the close of trade."),
        ("Stocks lower as oil shares slide",
         "The market fell at the close; energy shares dragged the index lower in late trade."),
        ("Shares mixed in quiet trade",
         "Stocks were mixed; the index barely moved as shares traded in a narrow range to the close."),
        ("Market closes at record high",
         "Shares surged to a record close; the index rose as technology stocks led the market higher."),
        ("Stocks dip as investors await data",
         "The market eased; stocks fell slightly and the index slipped ahead of the close."),
        ("Shares rally on earnings beats",
         "Stocks rose at the close of trade; strong earnings lifted shares and the index gained."),
        ("Index flat as trade thins",
         "The market drifted; shares were flat and the index closed little changed in thin trade."),
        ("Stocks fall as yields climb",
         "Shares fell at the close; the index lost ground as stocks reacted to higher yields."),
        ("Market gains as miners advance",
         "Stocks rose; mining shares pushed the index higher at the close of trade."),
    ]
    return [
        make_item(
            f"FinWire {i}", title, summary,
            f"https://x.example/fin{i}", when="2026-12-01T10:00:00+00:00",
            tier=3,
        )
        for i, (title, summary) in enumerate(texts)
    ]


def _taiwan_items():
    """The four items from the owner's screenshot, modeled on the
    live record. The NYT summary is the item's real RSS summary (it
    survives in the published event's extractive fallback text). The
    Yahoo summary is the Google News description shape (headline plus
    outlet name). The Malay Mail item's real RSS summary could not be
    recovered, so its summary is built only from the words of its own
    headline — the weakest realistic form, and the form under which
    the weld was reproduced against the live corpus."""
    return [
        make_item(
            "NYT Business",
            "What Taiwan Can Teach America About Building a Chip Industry",
            "As Washington pours billions into semiconductor "
            "manufacturing, an earlier experiment in Taiwan offers "
            "lessons in what government can — and cannot — accomplish.",
            "https://www.nytimes.com/2026/11/30/business/taiwan-chips-industrial-policy.html",
            when="2026-12-01T08:00:00+00:00",
        ),
        make_item(
            "Yahoo Finance",
            "The New Tariffs Spare Taiwan's Chips. What It Means for "
            "Taiwan Semiconductor and Apple Stock",
            "The New Tariffs Spare Taiwan's Chips. What It Means for "
            "Taiwan Semiconductor and Apple Stock Yahoo Finance",
            "https://news.google.com/rss/articles/yahoo-taiwan-tariffs",
            when="2026-12-01T14:00:00+00:00", tier=3,
        ),
        make_item(
            "Investing.com",
            "Taiwan stocks lower at close of trade; Taiwan Weighted down 1.15%",
            "",
            "https://www.investing.com/news/stock-market-news/taiwan-stocks-lower-5060388",
            when="2026-12-02T08:00:00+00:00", tier=3,
        ),
        make_item(
            "Malay Mail",
            "Three Malaysians face 15 years' jail in Taiwan over heroin smuggling bid",
            "Three Malaysians face 15 years jail in Taiwan over heroin "
            "smuggling bid, Taiwan court hears heroin smuggling case "
            "against the three Malaysians in Taiwan.",
            "https://www.malaymail.com/news/malaysia/2026/12/02/heroin-smuggling-bid",
            when="2026-12-02T09:00:00+00:00",
        ),
    ]


def _cluster_of(clusters, url):
    for c in clusters:
        if any(i.url == url for i in c.items):
            return c
    raise AssertionError(f"no cluster contains {url}")


def test_same_place_different_events_do_not_merge():
    items = _taiwan_items() + _fillers()
    clusters = cluster_items(items, reference=REF)
    targets = [i.url for i in _taiwan_items()]
    for url in targets:
        cluster = _cluster_of(clusters, url)
        others = {i.url for i in cluster.items} & set(targets)
        assert others == {url}, (
            f"{url} clustered with {others - {url}}: sharing a place "
            "name is not sharing an event"
        )


def test_two_shared_terms_are_not_an_event():
    """The guard's exact shape, minimal: two items whose whole
    overlap is a place name plus one theme word (taiwan,
    semiconductor) reached cosine 0.325 and merged before the fix.
    Two shared content terms are a topic, not an event."""
    a = make_item(
        "Wire", "Taiwan semiconductor exports climb",
        "Taiwan reported higher semiconductor exports.",
        "https://x.example/exports-climb", when="2026-12-02T08:00:00+00:00",
    )
    b = make_item(
        "Gazette", "Taiwan tariffs spare semiconductor makers",
        "Taiwan welcomed the tariff decision on semiconductors.",
        "https://x.example/tariffs-spare", when="2026-12-02T09:00:00+00:00",
    )
    clusters = cluster_items([a, b], reference=REF)
    assert len(clusters) == 2


def _item(source, feed, title, summary, url, language, tier=2):
    return RawItem(
        source_name=source,
        source_feed=feed,
        source_tier=tier,
        url=url,
        guid=None,
        title=title,
        summary=summary,
        published_at="2026-12-02T08:00:00+00:00",
        fetched_at="2026-12-02T11:00:00+00:00",
        language=language,
    )


def test_cross_language_same_place_different_event_do_not_merge():
    """A Spanish heroin case and a German market close, both in
    Taiwan: before the anchor fix they shared {taiwan, 15} — the
    "15" split out of "1,15%" — and merged into one story."""
    spanish = _item(
        "Agencia", "agencia-es",
        "Tres malasios enfrentan 15 años de cárcel en Taiwán por contrabando de heroína",
        "Un tribunal de Taiwán juzga a tres malasios acusados de "
        "contrabando de heroína; enfrentan 15 años de prisión en Taiwán.",
        "https://agencia.example/heroin-taiwan", "es",
    )
    german = _item(
        "Börsenblatt", "boersenblatt-de",
        "Taiwan Aktien schließen schwächer; Taiwan Weighted verliert 1,15%",
        "Aktien in Taiwan schlossen schwächer; der Taiwan Weighted "
        "fiel um 1,15 Prozent.",
        "https://boersenblatt.example/taiwan-aktien", "de",
    )
    clusters = cluster_items([spanish, german], reference=REF)
    assert len(clusters) == 2


def test_cross_language_same_event_with_real_figure_still_merges():
    """The digit rule must not break genuine cross-language merges:
    a shared name plus a three-digit figure (a vote count) still
    anchors the same event across languages."""
    spanish = _item(
        "Agencia", "agencia-es",
        "El parlamento aprueba el plan de la ministra Aitana Ferrer con 249 votos en Madrid",
        "La ministra Aitana Ferrer defendió el plan ante el "
        "parlamento; obtuvo 249 votos.",
        "https://agencia.example/ferrer-votos", "es",
    )
    german = _item(
        "Börsenblatt", "boersenblatt-de",
        "Ministerin Aitana Ferrer setzt sich mit 249 Stimmen im Parlament durch",
        "Das Parlament stimmte dem Plan von Ministerin Aitana Ferrer "
        "mit 249 Stimmen zu.",
        "https://boersenblatt.example/ferrer-stimmen", "de",
    )
    clusters = cluster_items([spanish, german], reference=REF)
    assert len(clusters) == 1
    assert len(clusters[0].items) == 2
