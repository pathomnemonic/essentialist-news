"""Scoring: the rubric, the deterministic pre-score, and the guards.

Three layers, in order:
1. ``deterministic_pre_score`` — pure code, runs on every cluster before any
   LLM call. It ranks and gates the funnel; it never publishes on its own
   (except as the labeled extractive fallback).
2. The LLM scores against RUBRIC_TEXT, which is sent verbatim in the prompt,
   anchors and anti-inflation rules included.
3. ``apply_guards`` — deterministic bounds on whatever the LLM returns:
   half-point snapping, the single-source ceiling, and a clamp so a composite
   cannot float far above what the cheap signals support.
"""

from __future__ import annotations

import math

from . import config
from .cluster import Cluster
from .textutil import keywords

RUBRIC_TEXT = """\
Score the event on two axes, 0.0 to 10.0, in half-point steps only.

SCALE — breadth of impact (people, economies, ecosystems affected, and how directly):
- 2: A city-level event: a local plant closure (~500 jobs), a regional storm with no casualties, a mid-size company's product recall. Affects thousands, indirectly.
- 5: National significance in a mid-size country, or sector-wide: a national rail strike, a country changing its interest-rate regime, a drug approval for a condition affecting ~1M people. Affects millions.
- 8: Multi-country or global-sector impact: a major trade agreement signed, a pandemic-grade pathogen declared an international emergency, a foundational model release that changes an industry's economics. Affects tens to hundreds of millions.
- 10: Civilization-scale: outbreak of war between major powers, a treaty or discovery that restructures global order, practical fusion or a universal cancer therapy. Affects billions. Reserved: expect a true 10 perhaps once a year.

PERMANENCE — structural shift vs transient disruption:
- 2: Gone in a week: a market dip on a rumor, a celebrity or political gaffe, a storm that disrupts a weekend. Nothing is different a month later.
- 5: Effects last months to a few years: a CEO change at a major firm, a sanctions round that may be lifted, a drought season. The structure survives; effects fade or can be reversed.
- 8: Lasting structural change, hard to reverse: a constitutional court ruling that redefines rights, a major merger that permanently concentrates an industry, a species declared extinct, a country adopting a new currency regime. Still clearly true in a decade.
- 10: Irreversible: a peace treaty ending a long war, a species extinction event, a scientific result that cannot be un-known, a border permanently redrawn and recognized. True in a century.

ANTI-INFLATION RULES (non-negotiable):
1. Anchor-first: name the closest anchor above and below for each axis before assigning a number.
2. Base-rate discipline: of 100 candidate events, roughly 60 land below 5.0 composite, ~30 between 5.0 and 6.9, ~9 between 7.0 and 8.4, ~1 at 8.5+. Score against that distribution, not against the day's mood.
3. An event reported by only one outlet cannot exceed 6.0 composite.
4. No credit for outrage: emotional intensity, celebrity involvement, and social-media virality contribute zero to both axes.
5. Permanence skepticism: announced intentions (a bill introduced, a merger proposed, a plan unveiled) score Permanence on the announcement's durability, not the hoped-for outcome's.
6. A score of exactly 10 on either axis requires justifying why the once-a-year anchor fits.
"""

# Keyword signals for the deterministic pre-score. Deliberately small and
# legible: this is a ranking heuristic, not an editorial judgment.
_PERMANENCE_SIGNALS = {
    "treaty", "constitution", "constitutional", "extinct", "extinction",
    "merger", "acquires", "acquisition", "ruling", "overturns", "bans",
    "adopts", "ratifies", "ceasefire", "independence", "annexes",
    "nationalizes", "default", "collapse", "eradicates", "breakthrough",
}
_SCALE_SIGNALS = {
    "global", "worldwide", "international", "billion", "billions",
    "million", "millions", "countries", "summit", "pandemic", "emergency",
    "crisis", "war",
}


def deterministic_pre_score(cluster: Cluster) -> float:
    """Cheap 0-10 estimate from corroboration and rubric keyword signals."""
    by_sources = {1: 2.0, 2: 4.0, 3: 5.0, 4: 5.8, 5: 6.4}
    score = by_sources.get(cluster.source_count, 6.4 + 0.2 * (cluster.source_count - 5))
    if cluster.best_tier == 1:
        score += 0.4
    words = keywords(cluster.text())
    score += min(1.2, 0.4 * len(words & _PERMANENCE_SIGNALS))
    score += min(0.6, 0.3 * len(words & _SCALE_SIGNALS))
    return round(min(score, 7.5), 1)


def snap_half(value: float) -> float:
    return round(value * 2) / 2


def composite(scale: float, permanence: float) -> float:
    """Equal weights by design (ARCHITECTURE v2, decision 10)."""
    return round(0.5 * scale + 0.5 * permanence, 1)


def build_scoring_prompt(
    cluster: Cluster, extracted_text: str | None, open_arcs: list[dict]
) -> str:
    """The full scoring + synthesis prompt for one cluster."""
    coverage = "\n".join(
        f"- [{item.source_name}] {item.title} :: {item.summary[:300]}"
        for item in sorted(cluster.items, key=lambda i: i.source_tier)
    )
    body = (extracted_text or "")[:8000]
    arcs = "\n".join(
        f"- arc_id={a['id']}: {a['title']}" for a in open_arcs
    ) or "(none)"
    return f"""You are the scoring and synthesis engine for a slow news service.
Its promise: surface only events that will still matter in a year.

{RUBRIC_TEXT}

EVENT CLUSTER — {cluster.source_count} independent outlet(s):
{coverage}

FULL TEXT OF THE BEST SOURCE (may be empty):
{body}

OPEN STORY ARCS (suggest a match only if this event is a development in one):
{arcs}

Return ONLY a JSON object with exactly these keys:
{{
  "headline": "neutral headline for the event, in your own words",
  "consensus_summary": "one paragraph of established facts, in your own words, no copied sentences",
  "sources_differ": [{{"type": <one of: {', '.join(config.DIFFER_TYPES)}>, "text": "one short sentence"}}] or null if the outlets agree. Type each difference: fact = the outlets report different facts or figures; framing = same facts, different emphasis or lead; interpretation = different explanations of cause or meaning; forecast = different predictions of what happens next. At most one entry per type.
  "scale": <number, half-point steps>,
  "permanence": <number, half-point steps>,
  "scale_anchor": "the rubric anchors you compared against for Scale",
  "permanence_anchor": "the rubric anchors you compared against for Permanence",
  "domains": ["1 or 2 of: {', '.join(config.DOMAINS)}"],
  "arc_match": {{"arc_id": <arc id string or null>, "confidence": <0.0 to 1.0>}},
  "arc_synthesis": <null when arc_match.arc_id is null. When this event develops an open arc, an object judging that arc's state:
    {{
      "still_unknown": ["the open questions in this story, short plain sentences, at most 6"],
      "what_would_resolve": "one or two sentences naming the observable outcome that would close this story",
      "resolved": <true only when this event plainly closes the story, otherwise false>,
      "resolution_note": <when resolved is true, one line on what early coverage of this story got wrong or right; otherwise null>
    }}>
}}
"""


def _reduce_to_composite(scale: float, permanence: float, cap: float) -> tuple[float, float]:
    """Lower the larger axis in half steps until the composite fits the cap."""
    scale, permanence = snap_half(scale), snap_half(permanence)
    while composite(scale, permanence) > cap and (scale > 0 or permanence > 0):
        if scale >= permanence and scale > 0:
            scale -= 0.5
        elif permanence > 0:
            permanence -= 0.5
    return scale, permanence


def apply_guards(
    result: dict, source_count: int, pre_score: float
) -> tuple[dict, list[str]]:
    """Bound an LLM scoring result deterministically. Returns (result, flags)."""
    out = dict(result)
    flags: list[str] = []
    scale = snap_half(float(out["scale"]))
    permanence = snap_half(float(out["permanence"]))

    if source_count < config.MIN_SOURCES_TO_SCORE:
        cap = config.SINGLE_SOURCE_CEILING
        if composite(scale, permanence) > cap:
            scale, permanence = _reduce_to_composite(scale, permanence, cap)
            flags.append("single_source_ceiling")

    ceiling = round(pre_score + config.PRESCORE_CLAMP_MARGIN, 1)
    if composite(scale, permanence) > ceiling:
        scale, permanence = _reduce_to_composite(scale, permanence, ceiling)
        flags.append("clamped_to_prescore")

    out["scale"] = scale
    out["permanence"] = permanence
    out["composite"] = composite(scale, permanence)
    out["pre_score"] = pre_score
    out["score_flags"] = flags
    return out, flags


def record_score(
    history: list[dict],
    at: str,
    scale: float,
    permanence: float,
    composite_value: float | None = None,
) -> list[dict]:
    """Append one entry to a score history, newest last.

    Only the most recent SCORE_HISTORY_LIMIT entries are kept: the
    history exists so a reader can see how a judgment moved, not as an
    archive. Entries are {"at", "scale", "permanence", "composite"}.
    """
    entry = {
        "at": at,
        "scale": scale,
        "permanence": permanence,
        "composite": (
            composite_value
            if composite_value is not None
            else composite(scale, permanence)
        ),
    }
    return (list(history) + [entry])[-config.SCORE_HISTORY_LIMIT:]


def rescore_on_development(
    scale: float, permanence: float, dev_scale: float, dev_permanence: float
) -> tuple[float, float, float]:
    """Re-judge a headline event's scores when its arc gains a new event.

    Permanence is not fixed at first sight: a story that keeps developing
    is evidence about its own staying power, and a development can also
    shrink a story that once looked large. Each axis therefore moves
    halfway toward the new event's score on that axis, snapped to half
    points, so the original judgment and the fresh evidence count
    equally. Returns (scale, permanence, composite).
    """
    new_scale = snap_half((scale + dev_scale) / 2)
    new_permanence = snap_half((permanence + dev_permanence) / 2)
    return new_scale, new_permanence, composite(new_scale, new_permanence)


def extractive_result(cluster: Cluster, extracted_text: str | None) -> dict:
    """Fallback card when every LLM provider fails. Labeled, never disguised."""
    from .extract import first_sentence

    rep = cluster.representative
    source_text = extracted_text or rep.summary or rep.title
    from .extract import strip_title_prefix

    source_text = strip_title_prefix(source_text, rep.title)
    pre = deterministic_pre_score(cluster)
    snapped = snap_half(pre)
    return {
        "headline": rep.title,
        "consensus_summary": first_sentence(source_text),
        "sources_differ": None,
        "scale": snapped,
        "permanence": snapped,
        "scale_anchor": "extractive fallback: deterministic pre-score",
        "permanence_anchor": "extractive fallback: deterministic pre-score",
        "domains": [],
        "arc_match": {"arc_id": None, "confidence": 0.0},
        "arc_synthesis": None,
        "composite": composite(snapped, snapped),
        "pre_score": pre,
        "score_flags": ["extractive_fallback"],
        "summary_kind": "extractive",
    }
