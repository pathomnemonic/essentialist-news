"""Merge duplicate cards for one story.

The same event is often clustered more than once (one cluster per run, or a
cluster that split), so it appeared as several cards, and each copy was
judged on its own: on the archive, one Supreme Court hearing was scored
anywhere from 3.8 to 7.5. This module merges the copies into one card and
takes the median of the independent model judgments, which is both the
honest "one event, one card" of VISION.md and a steadier score.

Measured on 318 above-5.0 archive events (2026-11-11 to 12-04): threshold
0.45 within 48 hours merges 39 groups and removes 51 duplicate cards, with
the one remaining doubtful merge in a hand check of the groups.
"""

from __future__ import annotations

from datetime import datetime
from statistics import median

from .arcs import EventText, jaccard

SAME_STORY_THRESHOLD = 0.45
WINDOW_HOURS = 48


def same_story_score(a: dict, b: dict) -> float:
    ta = EventText(a["headline"], a.get("consensus_summary", ""))
    tb = EventText(b["headline"], b.get("consensus_summary", ""))
    ent = jaccard(ta.entities, tb.entities)
    kw = jaccard(ta.keywords, tb.keywords)
    shared_title = bool(
        (ta.title_entities & tb.entities) or (tb.title_entities & ta.entities)
    )
    if not shared_title:
        # Two headlines that name nothing in common are never one story,
        # however alike their summaries read.
        return 0.0
    return 0.45 * ent + 0.35 * kw + 0.2


def _when(e: dict) -> datetime:
    return datetime.fromisoformat(e["event_date"])


def _snap(v: float) -> float:
    return round(v * 2) / 2


def _canonical(group: list[dict]) -> dict:
    return max(
        group,
        key=lambda e: (
            e.get("summary_kind") == "llm",
            e.get("source_count", 0),
            e.get("composite", 0),
        ),
    )


def _merge(group: list[dict]) -> dict:
    base = dict(_canonical(group))
    judged = [e for e in group if e.get("summary_kind") == "llm"]
    if len(judged) >= 2:
        scale = _snap(median(e["scale"] for e in judged))
        perm = _snap(median(e["permanence"] for e in judged))
        base["scale"], base["permanence"] = scale, perm
        base["composite"] = round(0.5 * scale + 0.5 * perm, 1)
        base["score_flags"] = list(base.get("score_flags", [])) + [
            f"median_of_{len(judged)}_judgments"
        ]
    sources = sorted({s for e in group for s in e.get("sources", [])})
    if sources:
        base["sources"] = sources
        base["source_count"] = max(base.get("source_count", 0), len(sources))
        base["outlet_count"] = max(base.get("outlet_count", 0), len(sources))
    seen, links = set(), []
    for e in group:
        for link in e.get("links", []):
            if link.get("url") not in seen:
                seen.add(link.get("url"))
                links.append(link)
    if links:
        base["links"] = sorted(links, key=lambda l: l.get("tier", 9))
    base["item_count"] = sum(e.get("item_count", 0) for e in group)
    base["merged_event_ids"] = sorted(e["id"] for e in group if e["id"] != base["id"])
    return base


def merge_same_story(events: list[dict]) -> list[dict]:
    """Return the events with same-story duplicates merged into one card each."""
    ordered = sorted(events, key=_when)
    groups: list[list[dict]] = []
    for e in ordered:
        for g in groups:
            seed = g[0]
            if abs((_when(e) - _when(seed)).total_seconds()) > WINDOW_HOURS * 3600:
                continue
            if same_story_score(seed, e) >= SAME_STORY_THRESHOLD:
                g.append(e)
                break
        else:
            groups.append([e])
    return [_merge(g) if len(g) > 1 else g[0] for g in groups]
