"""Ingestion: fetch RSS feeds, normalize items, dedup, pre-filter, JSONL store.

Network access is behind a single ``fetcher`` callable so tests and the demo
run entirely offline against fixtures.
"""

from __future__ import annotations

import json
import re
import time
import urllib.request
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import feedparser

from .feeds import Feed

_TRACKING_PARAMS = {"fbclid", "gclid", "mc_cid", "mc_eid", "ref", "spm"}
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


@dataclass
class RawItem:
    source_name: str
    source_feed: str
    source_tier: int
    url: str  # canonical
    guid: str | None
    title: str
    summary: str
    published_at: str | None  # ISO 8601 UTC
    fetched_at: str  # ISO 8601 UTC
    # The publishing feed's language (ISO 639-1), stamped at parse
    # time from the Feed record. Defaults to English so items built
    # by hand (tests, older JSONL) stay valid.
    language: str = "en"

    def published_dt(self) -> datetime | None:
        if not self.published_at:
            return None
        return datetime.fromisoformat(self.published_at)

    def effective_dt(self, fallback: datetime) -> datetime:
        return self.published_dt() or fallback


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def canonicalize_url(url: str) -> str:
    parts = urlsplit(url.strip())
    scheme = (parts.scheme or "https").lower()
    host = (parts.hostname or "").lower()
    port = f":{parts.port}" if parts.port else ""
    path = parts.path or "/"
    if path != "/" and path.endswith("/"):
        path = path.rstrip("/")
    query = urlencode(
        [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_PARAMS
        ]
    )
    return urlunsplit((scheme, f"{host}{port}", path, query, ""))


def _clean_text(text: str | None) -> str:
    if not text:
        return ""
    return _WS_RE.sub(" ", _HTML_TAG_RE.sub(" ", text)).strip()


def _entry_datetime(entry) -> str | None:
    for attr in ("published_parsed", "updated_parsed"):
        parsed = getattr(entry, attr, None)
        if parsed:
            return datetime.fromtimestamp(
                time.mktime(parsed), tz=timezone.utc
            ).isoformat()
    return None


def parse_feed(xml_text: str, feed: Feed, fetched_at: str | None = None) -> list[RawItem]:
    """Parse one feed's XML/Atom text into normalized items."""
    fetched_at = fetched_at or _now_iso()
    parsed = feedparser.parse(xml_text)
    items: list[RawItem] = []
    for entry in parsed.entries:
        link = getattr(entry, "link", None)
        title = _clean_text(getattr(entry, "title", ""))
        if not link or not title:
            continue
        summary = _clean_text(
            getattr(entry, "summary", "") or getattr(entry, "description", "")
        )
        source_name = feed.name
        if feed.google_news and " - " in title:
            # Google News headlines arrive as "Headline - Outlet": the
            # outlet is the real source, so the item carries its name
            # and the bare headline.
            headline, _, outlet = title.rpartition(" - ")
            if headline.strip() and outlet.strip():
                title = headline.strip()
                source_name = outlet.strip()
        items.append(
            RawItem(
                source_name=source_name,
                source_feed=feed.id,
                source_tier=feed.tier,
                url=canonicalize_url(link),
                guid=(getattr(entry, "id", None) or getattr(entry, "guid", None)),
                title=title,
                summary=summary,
                published_at=_entry_datetime(entry),
                fetched_at=fetched_at,
                language=feed.language,
            )
        )
    return items


def default_fetcher(url: str) -> str:
    request = urllib.request.Request(
        url, headers={"User-Agent": "news-pipeline/0.1 (+rss reader)"}
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read().decode("utf-8", errors="replace")


def fetch_feed(feed: Feed, fetcher=default_fetcher) -> list[RawItem]:
    """Fetch and parse one feed. Raises whatever the fetcher raises."""
    return parse_feed(fetcher(feed.url), feed)


def dedup_items(items: list[RawItem]) -> tuple[list[RawItem], int]:
    """Drop repeats by canonical URL, then by (feed, guid). Keeps first seen."""
    seen_urls: set[str] = set()
    seen_guids: set[tuple[str, str]] = set()
    kept: list[RawItem] = []
    dropped = 0
    for item in items:
        if item.url in seen_urls:
            dropped += 1
            continue
        if item.guid and (item.source_feed, item.guid) in seen_guids:
            dropped += 1
            continue
        seen_urls.add(item.url)
        if item.guid:
            seen_guids.add((item.source_feed, item.guid))
        kept.append(item)
    return kept, dropped


# Cheap local noise rules, applied before clustering. Deliberately modest:
# the significance filter downstream does the heavy lifting.
_PREFILTER_PATTERNS = [
    re.compile(r"\bhoroscope\b", re.I),
    re.compile(r"\bcelebrity\b.*\b(spotted|wearing|dating)\b", re.I),
    re.compile(r"\b(box office|red carpet)\b", re.I),
    re.compile(r"\b\d+\s*(best|top)\s+\d+\b.*\b(deals|gifts|products)\b", re.I),
    re.compile(r"\b(match|game)\s+recap\b", re.I),
    re.compile(r"\bpowerball|mega millions\b.*\bnumbers\b", re.I),
]


def prefilter(items: list[RawItem]) -> tuple[list[RawItem], int]:
    kept: list[RawItem] = []
    dropped = 0
    for item in items:
        text = f"{item.title} {item.summary}"
        if any(p.search(text) for p in _PREFILTER_PATTERNS):
            dropped += 1
        else:
            kept.append(item)
    return kept, dropped


def write_jsonl(items: list[RawItem], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for item in items:
            fh.write(json.dumps(asdict(item), ensure_ascii=False) + "\n")


def read_jsonl(path: Path) -> list[RawItem]:
    items: list[RawItem] = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                items.append(RawItem(**json.loads(line)))
    return items
