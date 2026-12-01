"""Deterministic text helpers: tokens, keywords, entities, SimHash.

Everything here is pure and reproducible: the same input always yields the
same output, which is what makes the pre-LLM funnel testable.

Language note (iteration 9): these helpers were written for English and
still assume it. The token pattern is ASCII, so accented letters are
dropped or split at word edges; the stopword set is English; entity
extraction leans on English capitalization habits. Since iteration 9
the feed list carries many other languages, and items in those
languages flow through here unchanged in behavior: nothing in this
module branches on the item's language tag yet. The practical effect
is that non English text yields poorer tokens, keywords, and SimHash
fingerprints than English text does, so cross language matching is
weaker than same language matching. That is a known limitation to
fix deliberately in a later round, not something to paper over here;
the English fixture corpus behaves exactly as before.
"""

from __future__ import annotations

import re

STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "of", "at", "by", "for",
    "with", "to", "from", "in", "on", "as", "is", "are", "was", "were",
    "be", "been", "it", "its", "this", "that", "these", "those", "after",
    "before", "over", "under", "into", "about", "than", "then", "so",
    "says", "said", "say", "new", "will", "would", "could", "has", "have",
    "had", "not", "no", "yes", "more", "most", "other", "some", "any",
    "per", "via", "amid", "ahead", "back", "now", "just", "also", "how",
    "why", "what", "when", "who", "his", "her", "their", "our", "your",
    "one", "two", "first", "second", "day", "days", "week", "year", "years",
}

_TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9'\-]*")
# Capitalized phrases ("European Central Bank", "Ukraine") and acronyms ("WHO").
_ENTITY_RE = re.compile(r"\b(?:[A-Z][a-z]+|[A-Z]{2,})(?:\s+(?:[A-Z][a-z]+|[A-Z]{2,}))*\b")
_SENTENCE_START_RE = re.compile(r"(?:^|[.!?]\s+)([A-Z][a-z]+)\b")

# Words that commonly start a sentence but are not entities.
_SENTENCE_STARTERS = {
    "The", "A", "An", "It", "He", "She", "They", "We", "But", "And",
    "After", "Before", "In", "On", "At", "As", "For", "With", "When",
    "While", "If", "This", "That", "There", "Here", "Now", "Then",
}


def tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


def keywords(text: str) -> set[str]:
    """Content tokens: length >= 3, not stopwords, not pure numbers."""
    return {
        tok
        for tok in tokenize(text)
        if len(tok) >= 3 and tok not in STOPWORDS and not tok.isdigit()
    }


def entities(text: str) -> set[str]:
    """Capitalized phrases and acronyms, minus common sentence starters."""
    found: set[str] = set()
    sentence_starts = {m.group(1) for m in _SENTENCE_START_RE.finditer(text)}
    for match in _ENTITY_RE.finditer(text):
        phrase = match.group(0).strip()
        # "The Geneva talks" yields "The Geneva": drop leading determiners.
        while phrase.split(" ", 1)[0] in ("The", "A", "An") and " " in phrase:
            phrase = phrase.split(" ", 1)[1]
        if not phrase:
            continue
        # A lone word that only appears as a sentence starter is not an entity.
        if " " not in phrase and phrase in _SENTENCE_STARTERS:
            continue
        if " " not in phrase and phrase in sentence_starts:
            # Keep it only if it also appears mid-sentence somewhere.
            if text.count(phrase) <= len(
                [m for m in _SENTENCE_START_RE.finditer(text) if m.group(1) == phrase]
            ):
                continue
        found.add(phrase)
    return found


def simhash64(text: str) -> int:
    """64-bit SimHash over keyword tokens. Stable across runs and platforms."""
    weights = [0] * 64
    for tok in keywords(text):
        # FNV-1a 64-bit, deterministic (unlike builtin hash()).
        h = 0xCBF29CE484222325
        for ch in tok:
            h ^= ord(ch)
            h = (h * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
        for bit in range(64):
            weights[bit] += 1 if (h >> bit) & 1 else -1
    out = 0
    for bit in range(64):
        if weights[bit] > 0:
            out |= 1 << bit
    return out


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def jaccard(a: set, b: set) -> float:
    if not a and not b:
        return 0.0
    union = a | b
    if not union:
        return 0.0
    return len(a & b) / len(union)
