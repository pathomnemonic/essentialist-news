"""GDELT as a firehose source (owner's scale plan, 2026-11-30).

The GDELT Project's DOC 2.0 API is a free global news index: no key, no
account. One keyword query per domain pulls up to 250 recent articles
from outlets worldwide, most of which publish no feed this pipeline
reads. The items enter the run exactly like feed items (same RawItem
shape) and meet the RSS intake at dedup and clustering, so a story
GDELT and a curated feed both carry becomes one event with both
sources, and only the net new stories widen the funnel.

Queries are restricted to English (sourcelang:english): the scorer
works in English, and the firehose is wide enough that the restriction
costs nothing the subject floors need. GDELT asks API clients to stay
at or below one request every five seconds; the six queries are paced
six seconds apart. A failed query is a soft failure, like a dead feed:
that domain simply gets no firehose items this run.
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from . import config
from .ingest import RawItem, canonicalize_url

_API = "https://api.gdeltproject.org/api/v2/doc/doc"
_MAX_RECORDS = 250
_QUERY_GAP_SECONDS = 6.0

QUERIES: dict[str, str] = {
    "Geopolitics": (
        "(diplomacy OR summit OR treaty OR ceasefire OR sanctions"
        " OR \"foreign policy\") sourcelang:english"
    ),
    "Science & Medicine": (
        "(vaccine OR \"clinical trial\" OR outbreak OR disease OR genome"
        " OR telescope) sourcelang:english"
    ),
    "AI & Technology": (
        "(\"artificial intelligence\" OR semiconductor OR cybersecurity"
        " OR robot OR \"data center\") sourcelang:english"
    ),
    "Macroeconomics": (
        "(inflation OR \"central bank\" OR \"interest rate\" OR recession"
        " OR \"trade deficit\") sourcelang:english"
    ),
    "Climate & Energy": (
        "(climate OR emissions OR \"renewable energy\" OR drought"
        " OR \"oil price\") sourcelang:english"
    ),
    "Policy & Law": (
        "(legislation OR \"supreme court\" OR regulation OR lawsuit"
        " OR parliament) sourcelang:english"
    ),
}


def _slug(domain: str) -> str:
    return domain.lower().replace(" & ", "-").replace(" ", "-")


def feed_id_for(domain: str) -> str:
    """The pseudo feed id GDELT items for one domain carry."""
    return f"gdelt-{_slug(domain)}"


def _default_fetcher(url: str) -> str:
    request = urllib.request.Request(
        url, headers={"User-Agent": "EssentialistNews/1.0 (news reader)"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read().decode("utf-8", errors="replace")


def _parse_seendate(value: str | None) -> str | None:
    """GDELT's 20261201T043000Z into an ISO timestamp, or None."""
    if not value:
        return None
    try:
        parsed = datetime.strptime(value, "%Y%m%dT%H%M%SZ")
    except ValueError:
        return None
    return parsed.replace(tzinfo=timezone.utc).isoformat()


def articles_to_items(articles: list[dict], domain: str, fetched_at: str) -> list[RawItem]:
    """Map one query's articles to RawItems for that domain.

    The outlet's domain (bbc.com) is the source name: honest, and it
    keeps two different outlets from ever sharing a masthead. Repeated
    URLs inside one response are dropped here; cross source dedup is
    the pipeline's own dedup step, downstream.
    """
    items: list[RawItem] = []
    seen: set[str] = set()
    for article in articles:
        url = article.get("url")
        title = (article.get("title") or "").strip()
        if not url or not title:
            continue
        canonical = canonicalize_url(url)
        if canonical in seen:
            continue
        seen.add(canonical)
        items.append(
            RawItem(
                source_name=(article.get("domain") or "gdelt").strip(),
                source_feed=feed_id_for(domain),
                source_tier=3,
                url=canonical,
                guid=canonical,
                title=title,
                summary="",
                published_at=_parse_seendate(article.get("seendate")),
                fetched_at=fetched_at,
                language="en",
            )
        )
    return items


def fetch_gdelt_items(
    fetcher=None, sleeper=time.sleep, errors: list | None = None
) -> tuple[list[RawItem], dict[str, str], int]:
    """Fetch all six domain queries.

    Returns (items, feed_domains, failed_queries): feed_domains maps
    each gdelt-* pseudo feed id to its domain so the run's per domain
    raw counts can include the firehose. When `errors` is a list, the
    failure text of each failed query is appended to it: a soft
    failure should still say why it failed, somewhere a human reads.
    """
    fetcher = fetcher or _default_fetcher
    fetched_at = datetime.now(timezone.utc).isoformat()
    items: list[RawItem] = []
    feed_domains = {feed_id_for(d): d for d in config.DOMAINS}
    failed = 0
    for idx, domain in enumerate(config.DOMAINS):
        if idx:
            sleeper(_QUERY_GAP_SECONDS)
        query = urllib.parse.quote(QUERIES[domain])
        url = (
            f"{_API}?query={query}&mode=ArtList&maxrecords={_MAX_RECORDS}"
            "&format=json&timespan=24h&sort=HybridRel"
        )
        try:
            data = json.loads(fetcher(url))
            articles = data.get("articles") or []
        except Exception as exc:
            # A 429 from GDELT usually means the shared egress address
            # (this machine, or GitHub's runners) is over the per IP
            # rate GDELT asks for, not that the query is wrong: wait
            # once, longer than the pacing gap, and retry a single
            # time before counting the query failed.
            if getattr(exc, "code", None) != 429:
                failed += 1
                if errors is not None:
                    errors.append(f"{domain}: {type(exc).__name__}: {exc}")
                continue
            sleeper(45.0)
            try:
                data = json.loads(fetcher(url))
                articles = data.get("articles") or []
            except Exception as exc2:
                failed += 1
                if errors is not None:
                    errors.append(f"{domain}: {type(exc2).__name__}: {exc2}")
                continue
        items.extend(articles_to_items(articles, domain, fetched_at))
    return items, feed_domains, failed
