"""Plateau pass: one batched, relative re-judgment of the crowded middle band.

Why: the per-story scoring prompt anchors at 2, 5, 8 and 10 and the model
snaps to the nearest, so on the archive 50 of 334 stories sat at exactly 5.0
and a bar moved from 5.5 to 5.0 took the daily count from 2 to 18. A story
scored alone cannot be placed against the others; a listwise call can.

Cost control (agreed with Orion, 2026-12-04): the band holds about 45
stories a run (26 judged, 19 extractive on Dec 3), BATCH_SIZE stories go in
each call, and the whole pass has a hard cap of MAX_CALLS_PER_DAY calls,
counted in the day's ledger like any other call. A story the pass cannot
reach simply keeps its score.

Safety: every score the pass returns goes back through apply_guards, may move
at most MAX_SHIFT per axis, and an extractive story is held at its ceiling
afterwards exactly as its first score was.
"""

from __future__ import annotations

import json
import time

from . import config
from .score import _reduce_to_composite, apply_guards, composite, record_score, snap_half

BAND_LOW = 4.5
BAND_HIGH = 6.0
BATCH_SIZE = 25
MAX_CALLS_PER_DAY = 8
MAX_SHIFT = 1.5
SUMMARY_CHARS = 220

RUBRIC = """You are placing news stories relative to one another. Each story already has a rough score; \
many share the same score because they were judged one at a time. Your job is to spread them.

Scale: how many people the event touches (2 a few thousand, 5 a country or an industry, 8 hundreds of millions). \
Permanence: how long its effects last (2 a week, 5 months to a few years, 8 structural, a decade). \
Use the whole 3 to 8 range in half steps. Decide the order first: the story that will matter most a month from now \
goes first. Then give scores that follow that order, so that stories you rank clearly apart do not share a score. \
Do not give credit for outrage, celebrity or virality. An announcement or proposal is below an enacted change. \
When two stories are equal, give them equal scores; do not invent differences. Return only JSON."""


def in_band(event: dict) -> bool:
    return BAND_LOW <= float(event.get("composite", 0)) <= BAND_HIGH


def select_band(events: list[dict]) -> list[dict]:
    return [e for e in events if in_band(e) and not e.get("lane")]


def build_rerank_prompt(batch: list[dict]) -> str:
    rows = [
        {
            "id": e["id"],
            "headline": e["headline"],
            "summary": (e.get("consensus_summary") or "")[:SUMMARY_CHARS],
            "outlets": int(e.get("outlet_count") or 0),
            "scale": e["scale"],
            "permanence": e["permanence"],
        }
        for e in batch
    ]
    return (
        RUBRIC
        + '\n\nReturn {"results": [{"id": "...", "scale": 0.0, "permanence": 0.0}, ...]} with one entry per story, '
        "using the ids given.\n\nSTORIES:\n"
        + json.dumps(rows, ensure_ascii=False)
    )


def parse_rerank(obj, ids: set[str]) -> dict[str, tuple[float, float]]:
    """Validated {id: (scale, permanence)}; anything malformed is dropped."""
    out: dict[str, tuple[float, float]] = {}
    results = obj.get("results") if isinstance(obj, dict) else None
    if not isinstance(results, list):
        return out
    for row in results:
        try:
            rid = row["id"]
            scale, perm = float(row["scale"]), float(row["permanence"])
        except (TypeError, KeyError, ValueError):
            continue
        if rid in ids and 0 <= scale <= 10 and 0 <= perm <= 10:
            out[rid] = (scale, perm)
    return out


def _bounded(old: float, new: float) -> float:
    return snap_half(min(old + MAX_SHIFT, max(old - MAX_SHIFT, new)))


def apply_rerank(event: dict, scale: float, perm: float, at: str) -> dict:
    """The event with its re-judged scores, run back through every guard."""
    scale, perm = _bounded(event["scale"], scale), _bounded(event["permanence"], perm)
    guarded, _ = apply_guards(
        {
            "scale": scale,
            "permanence": perm,
            "headline": event.get("headline", ""),
            "consensus_summary": event.get("consensus_summary", ""),
        },
        int(event.get("source_count") or 0),
        float(event.get("pre_score") or 0.0),
    )
    scale, perm = guarded["scale"], guarded["permanence"]
    if event.get("summary_kind") != "llm":
        # Extractive stories stay under their ceiling, as their first score did.
        scale, perm = _reduce_to_composite(scale, perm, config.EXTRACTIVE_SCORE_CEILING)
    out = dict(event)
    out["scale"], out["permanence"] = scale, perm
    out["composite"] = composite(scale, perm)
    out["score_flags"] = list(event.get("score_flags", [])) + ["plateau_reranked"]
    out["score_history"] = record_score(event.get("score_history", []), at, scale, perm, out["composite"])
    return out


def rerank_band(
    events: list[dict],
    providers: list,
    max_calls: int = MAX_CALLS_PER_DAY,
    sleeper=time.sleep,
    min_interval: float = config.LLM_MIN_INTERVAL_SECONDS,
    at: str = "",
) -> tuple[list[dict], dict]:
    """Run the pass. Returns (events with re-judged band scores, report)."""
    band = select_band(events)
    report = {"band": len(band), "calls": 0, "reranked": 0, "plateau_before": 0, "plateau_after": 0}
    if not band or max_calls <= 0:
        return events, report
    report["plateau_before"] = sum(1 for e in band if e["composite"] == 5.0)
    # Corroboration order, so a batch cut by the call cap loses the thinnest stories.
    band.sort(key=lambda e: -int(e.get("outlet_count") or 0))
    by_id: dict[str, dict] = {}
    for start in range(0, len(band), BATCH_SIZE):
        batch = band[start : start + BATCH_SIZE]
        got: dict[str, tuple[float, float]] = {}
        for provider in providers:
            fn = getattr(provider, "rerank", None)
            if fn is None or report["calls"] >= max_calls:
                continue
            if report["calls"] and min_interval > 0:
                sleeper(min_interval)
            report["calls"] += 1
            try:
                got = parse_rerank(fn(batch), {e["id"] for e in batch})
            except Exception:  # a failed call keeps the scores; the cap still counts it
                got = {}
            if got:
                break
        for e in batch:
            if e["id"] in got:
                by_id[e["id"]] = apply_rerank(e, *got[e["id"]], at)
    out = [by_id.get(e["id"], e) for e in events]
    report["reranked"] = len(by_id)
    report["plateau_after"] = sum(1 for e in by_id.values() if e["composite"] == 5.0)
    return out, report
