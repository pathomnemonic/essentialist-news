"""Full-text extraction for top candidates only, via trafilatura.

Extraction is the legally and operationally riskiest step in the pipeline,
so it happens only for the handful of clusters that clear triage, and the
extracted text is used to write an original summary — it is never republished.

The network lives behind ``fetcher``; ``extract_from_html`` is pure, so tests
never touch the network.
"""

from __future__ import annotations

import trafilatura

from .ingest import default_fetcher

MAX_EXTRACT_CHARS = 12_000  # cap what we hand the LLM (~3,000 tokens)


def extract_from_html(html: str) -> str | None:
    """Extract the main article text from an HTML page, or None."""
    if not html:
        return None
    text = trafilatura.extract(
        html, include_comments=False, include_tables=False, favor_precision=True
    )
    if not text:
        return None
    return text.strip()[:MAX_EXTRACT_CHARS] or None


def fetch_and_extract(url: str, fetcher=default_fetcher) -> str | None:
    """Fetch a URL and extract its article text. None on any failure."""
    try:
        html = fetcher(url)
    except Exception:
        return None
    return extract_from_html(html)


def first_sentence(text: str) -> str:
    """First sentence of a text, for the extractive fallback summary."""
    text = " ".join(text.split())
    for end in (". ", "! ", "? "):
        idx = text.find(end)
        if 0 < idx < 400:
            return text[: idx + 1]
    return text[:400].strip()


def strip_title_prefix(text: str, title: str) -> str:
    """Extraction often leads with the article headline; drop the repeat."""
    flat = " ".join(text.split())
    if title and flat.lower().startswith(" ".join(title.split()).lower()):
        return flat[len(title):].lstrip(" .:-")
    return flat
