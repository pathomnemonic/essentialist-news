from collections import Counter

from pipeline import config
from pipeline.feeds import FEEDS, feeds_by_domain


def test_feed_ids_are_unique():
    ids = [f.id for f in FEEDS]
    assert len(ids) == len(set(ids))


def test_feed_urls_are_unique():
    urls = [f.url for f in FEEDS]
    assert len(urls) == len(set(urls))


def test_every_feed_domain_is_a_config_domain():
    for feed in FEEDS:
        assert feed.domain in config.DOMAINS, feed.id
        assert feed.tier in (1, 2, 3), feed.id


def test_every_domain_keeps_a_real_bench():
    for domain in config.DOMAINS:
        assert len(feeds_by_domain(domain)) >= 10, domain


def test_the_list_grew_substantially_in_iteration_9():
    # 60 curated English feeds became 214 with the parity expansion.
    assert len(FEEDS) >= 200


def test_every_feed_carries_a_language_tag():
    for feed in FEEDS:
        assert len(feed.language) == 2 and feed.language.islower(), feed.id


def test_the_parity_languages_are_covered():
    counts = Counter(f.language for f in FEEDS)
    # The languages the News Minimalist comparison turned on, each
    # with more than a token presence.
    for language in ("es", "fr", "de", "pt", "it", "ar", "hi"):
        assert counts[language] >= 3, (language, counts[language])
    # And the spread beyond them is real, not one feed per flag.
    assert len(counts) >= 25
