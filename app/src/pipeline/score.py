"""Scoring: the rubric, the deterministic pre-score, and the guards.

Three layers, in order:
1. ``deterministic_pre_score`` — pure code, runs on every cluster before any
   LLM call. It ranks and gates the funnel; it never publishes on its own
   (except as the labeled extractive fallback).
2. The LLM scores against RUBRIC_TEXT, which is sent verbatim in the prompt,
   anchors and anti-inflation rules included.
3. ``apply_guards`` — deterministic bounds on whatever the LLM returns:
   half-point snapping, the single-source ceiling, a clamp so a composite
   cannot float far above what the cheap signals support, the high
   band gate, which holds any composite above 8.5 to exceptional
   corroboration, and the intent cap, which holds Permanence to the
   enactment stage the event's own text evidences (rubric rule 5 in
   code), so words alone never publish with the Permanence of deeds —
   on the extractive fallback's scores too, which no model ever judged.
"""

from __future__ import annotations

import math

from . import config
from .cluster import Cluster
from .textutil import keywords, tokenize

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
2. Base-rate discipline: of 100 candidate events, roughly 60 land below 5.0 composite, ~30 between 5.0 and 6.9, ~9 between 7.0 and 8.4, ~1 at 8.5+. Score against that distribution, not against the day's mood. Judge it per week, not per day: across a normal week of world news only a handful of events clear 5.5, most days clear none, and a day where nothing clears the bar is a normal day, not a failure. A 7 means the week will remember it; an 8 means the year will.
3. An event reported by only one outlet cannot exceed 6.0 composite.
4. No credit for outrage: emotional intensity, celebrity involvement, and social-media virality contribute zero to both axes.
5. Intent is not change: score what has actually happened, never what is announced, proposed, pledged, or demanded. Place the event on the enactment ladder using only the steps the reporting itself evidences: (a) words alone — a statement, a plan unveiled, a bill introduced, a pledge, a call that something "must" change: nothing has changed yet, so Permanence stays at or below 3, and Scale counts only the announcement's real reach today, never the promised outcome's reach; (b) a decision made — approved, adopted, awarded, signed: Permanence at or below 5, unless the decision changes things by itself, the way a court ruling or a signed treaty does; (c) funding committed — money appropriated, allocated, or contracted: Permanence at or below 6.5; (d) implementation begun, or the change in force: the full anchors apply. A minister saying a system must be overhauled is step (a), however senior the speaker and however large the promised reform.
6. A score of exactly 10 on either axis requires justifying why the once-a-year anchor fits.
7. When in doubt, the lower score: a score between two anchors is a claim that the event plainly exceeds the lower anchor's examples. If you cannot say how it exceeds them, assign the lower anchor's score. The benefit of the doubt always goes down, never up.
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
    """Cheap 0-10 estimate from corroboration and rubric keyword signals.

    Calibration note (iteration 11): corroboration is evidence that a
    story is real, not evidence that it is significant, so source count
    alone tops out at 5.0. Keyword signals and a tier 1 outlet add a
    little. The cap of 7.0 keeps the apply_guards clamp meaningful for
    well covered stories: before this rebalance a five outlet cluster
    could reach a 7.5 pre score and a 10.5 clamp ceiling, which was no
    ceiling at all.

    Corroboration is counted in independent reports (news lineages),
    not mastheads (2026-12-02 ruling): one wire story syndicated
    across ten sister titles is one act of reporting, and the ladder
    pays for the reporting, never the distribution. The ladder keyed
    on mastheads until this ruling, so the reported Streeting card —
    ten Newsquest titles carrying one wire story, two lineages —
    drew the ten source rung (5.75) and the extractive fallback
    published it at 6.0. The guards already bound by lineage; the
    ladder now agrees with them.
    """
    # Corroboration counts independent news reports only: an analysis
    # piece is not evidence the event happened, and a wire copy is
    # not a second report (2026-12-02 rulings).
    by_lineages = {0: 1.0, 1: 1.5, 2: 3.0, 3: 4.0, 4: 4.6, 5: 5.0}
    lineages = cluster.news_lineage_count
    score = by_lineages.get(lineages, 5.0 + 0.15 * (lineages - 5))
    if cluster.best_tier == 1:
        score += 0.3
    words = keywords(cluster.text())
    score += min(0.9, 0.3 * len(words & _PERMANENCE_SIGNALS))
    score += min(0.5, 0.25 * len(words & _SCALE_SIGNALS))
    return round(min(score, 7.0), 1)


def snap_half(value: float) -> float:
    return round(value * 2) / 2


def composite(scale: float, permanence: float) -> float:
    """Equal weights by design (ARCHITECTURE v2, decision 10)."""
    return round(0.5 * scale + 0.5 * permanence, 1)


def _coverage_lines(cluster: Cluster) -> str:
    """The prompt's source list. Analysis pieces are marked inline:
    the model must see them as commentary, not as reports."""
    lines = []
    for item in sorted(cluster.items, key=lambda i: i.source_tier):
        mark = (
            " (opinion/analysis — not a report of the event)"
            if getattr(item, "kind", "news") == "analysis"
            else ""
        )
        lines.append(f"- [{item.source_name}]{mark} {item.title} :: {item.summary[:300]}")
    return "\n".join(lines)


def _corroboration_note(cluster: Cluster) -> str:
    """One line stating what corroborates the event, for prompts."""
    # getattr fallbacks: batch tests drive the prompt builder with
    # partial cluster doubles that predate the news/analysis split.
    news_count = getattr(cluster, "news_source_count", cluster.source_count)
    lineages = getattr(cluster, "news_lineage_count", None)
    analysis = getattr(cluster, "analysis_sources", [])
    if lineages is None:
        note = f"{news_count} independent reporting outlet(s)"
    else:
        # Independent reports corroborate; mastheads merely carry.
        # Ten sister titles running one wire story are one report,
        # and the prompt must not tell the model otherwise.
        note = (
            f"{lineages} independent report(s), "
            f"carried by {news_count} reporting outlet(s)"
        )
    if analysis:
        note += (
            "; opinion/analysis from "
            + ", ".join(analysis)
            + " is marked below and does not count as reporting"
        )
    return note


def build_scoring_prompt(
    cluster: Cluster, extracted_text: str | None, open_arcs: list[dict]
) -> str:
    """The full scoring + synthesis prompt for one cluster."""
    coverage = _coverage_lines(cluster)
    body = (extracted_text or "")[:8000]
    arcs = "\n".join(
        f"- arc_id={a['id']}: {a['title']}" for a in open_arcs
    ) or "(none)"
    return f"""You are the scoring and synthesis engine for a slow news service.
Its promise: surface only events that will still matter in a year.

Write the headline and both summaries in English. When the source
material is in another language, translate it into English in your own
words: the reader must never be shown foreign-language text as if it
were an English summary.

{RUBRIC_TEXT}

EVENT CLUSTER — {_corroboration_note(cluster)}:
{coverage}

FULL TEXT OF THE BEST SOURCE (may be empty):
{body}

OPEN STORY ARCS (suggest a match only if this event is a development in one):
{arcs}

Return ONLY a JSON object with exactly these keys:
{{
  "headline": "neutral headline for the event, in your own words",
  "consensus_summary": "one paragraph of established facts, in your own words, no copied sentences",
  "summary_long": "the extended telling of the same event, several sentences, in your own words: the consensus facts first and in full, then the background a reader needs to understand why it happened and what it changes, noting briefly where sources differ when it matters. No copied sentences. This is the version for a reader who wants the story without opening the article.",
  "simple_summary": "the same established facts in plain language a ten year old could follow: short sentences, common words, no jargon and no unexplained terms, two or three sentences, in your own words, no copied sentences",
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


def build_batch_scoring_prompt(payloads: list[dict]) -> str:
    """The batch form of the scoring prompt: several events, one response.

    V2 design (2026-12-01), rebuilt after the v1 batches of 10 and 5
    failed their fidelity A/B (mean composite drift 0.80 and 1.11
    against single calls). The failure mode was cross event anchoring:
    events in one long prompt were scored against each other instead
    of against the rubric. So each event below is a self contained
    block carrying the FULL rubric text again, its own evidence, and
    an explicit instruction to judge it against the rubric anchors
    alone, never against its neighbours. Batches are small
    (config.BATCH_SIZE) so no block sits far from its rubric. The per
    event result contract is identical to build_scoring_prompt; the
    model returns {"results": [...]} with one result object per
    event, in order, and every object is validated by the same
    validate_result as a single call, so a malformed entry fails that
    event alone, never the batch.
    """
    open_arcs = payloads[0].get("open_arcs", []) if payloads else []
    arcs = "\n".join(
        f"- arc_id={a['id']}: {a['title']}" for a in open_arcs
    ) or "(none)"
    blocks = []
    for idx, payload in enumerate(payloads, start=1):
        cluster = payload["cluster"]
        coverage = _coverage_lines(cluster)
        body = (payload.get("extracted_text") or "")[:8000]
        blocks.append(
            f"===== EVENT {idx} OF {len(payloads)} — score this event "
            f"by the rubric printed in this block, on this block's "
            f"evidence alone =====\n\n"
            f"{RUBRIC_TEXT}\n"
            f"EVENT {idx} CLUSTER — {_corroboration_note(cluster)}:\n{coverage}\n\n"
            f"FULL TEXT OF THE BEST SOURCE FOR EVENT {idx} (may be "
            f"empty):\n{body}\n\n"
            f"For EVENT {idx}: name the closest rubric anchor above "
            f"and below for each axis before assigning its numbers, "
            f"exactly as the rubric's anchor-first rule requires. Do "
            f"not compare EVENT {idx} with any other event in this "
            f"request, and do not let any other event's importance "
            f"raise or lower EVENT {idx}'s scores. The rubric's base "
            f"rates apply to EVENT {idx} on its own."
        )
    events = "\n\n".join(blocks)
    return f"""You are the scoring and synthesis engine for a slow news service.
Its promise: surface only events that will still matter in a year.

Write every headline and summary in English. When an event's source
material is in another language, translate it into English in your own
words: the reader must never be shown foreign-language text as if it
were an English summary.

You are scoring {len(payloads)} separate events in this one response. Each event is presented as its own self contained block with the full rubric repeated inside it. Score every event strictly on the evidence and rubric inside its own block, as if it were the only event in the request.

OPEN STORY ARCS (for each event, suggest a match only if that event is a development in one):
{arcs}

{events}

Return ONLY a JSON object {{"results": [...]}} whose results array holds exactly {len(payloads)} result objects, one per event, in the same order as the events above. Each result object has exactly these keys:
{{
  "headline": "neutral headline for the event, in your own words",
  "consensus_summary": "one paragraph of established facts, in your own words, no copied sentences",
  "summary_long": "the extended telling of the same event, several sentences, in your own words: the consensus facts first and in full, then the background a reader needs to understand why it happened and what it changes, noting briefly where sources differ when it matters. No copied sentences. This is the version for a reader who wants the story without opening the article.",
  "simple_summary": "the same established facts in plain language a ten year old could follow: short sentences, common words, no jargon and no unexplained terms, two or three sentences, in your own words, no copied sentences",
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


# The enactment ladder (rubric rule 5) as deterministic markers, so
# the rule binds in code and not only in the prompt: a scoring result
# whose own headline and summary evidence words but no enactment
# cannot publish with the Permanence of deeds, and neither can the
# extractive fallback, whose scores no model ever judged. Deliberately
# small and legible, like the pre-score signals: single words match
# as tokens, phrases as substrings of the lowered text.
_INTENT_TOKENS = {
    "must", "should", "pledge", "pledges", "pledged", "proposes",
    "proposed", "proposal", "proposals", "urges", "urged", "demands",
    "vows", "promises",
}
_INTENT_PHRASES = {
    "calls for", "call for", "plans to", "plan to", "seeks to",
    "aims to", "wants to", "bill introduced", "introduced a bill",
}
_DECIDED_TOKENS = {
    "approves", "approved", "adopts", "adopted", "awards", "awarded",
    "authorizes", "authorised", "ratifies", "ratified", "enacts",
    "enacted", "agrees", "agreed",
}
_DECIDED_PHRASES = {
    "signed into law", "signs into law", "deal reached",
    "agreement reached", "votes to approve", "voted to approve",
}
_FUNDED_TOKENS = {
    "funding", "funded", "appropriation", "appropriations",
    "allocates", "allocated", "earmarked",
}
_FUNDED_PHRASES = {"spending package", "funding package", "budget for"}
# Steps that change things by themselves when they land: a ruling, a
# treaty signed, an order in force, an event that physically happened.
_IN_FORCE_TOKENS = {
    "verdict", "resigns", "resigned", "dies", "died", "erupts",
    "erupted", "collapses", "collapsed", "opens", "opened",
    "launches", "launched", "begins", "began", "inaugurated",
}
_IN_FORCE_PHRASES = {
    "takes effect", "took effect", "comes into force",
    "came into force", "enters into force", "entered into force",
    "in force", "peace treaty", "executive order", "court rules",
    "court ruled", "court orders", "supreme court rules",
    "sworn in", "takes office", "took office", "signs treaty",
    "signed treaty", "sign treaty",
}

_STAGE_CAPS = {
    "words": config.WORDS_ONLY_PERMANENCE_CAP,
    "decided": config.DECIDED_PERMANENCE_CAP,
    "funded": config.FUNDED_PERMANENCE_CAP,
}


def enactment_stage(text: str) -> str | None:
    """The highest enactment step a text evidences, or None.

    The ladder (rubric rule 5): "in_force" > "funded" > "decided" >
    "words". Higher steps are checked first, so a court ruling that
    a minister "must" act reads as the ruling it is, not as words.
    None means the text carries neither intent nor enactment markers:
    the ordinary case for events that simply happened, which no cap
    touches.
    """
    lowered = text.lower()
    tokens = set(tokenize(lowered))

    def hits(words: set[str], phrases: set[str]) -> bool:
        return bool(tokens & words) or any(p in lowered for p in phrases)

    if hits(_IN_FORCE_TOKENS, _IN_FORCE_PHRASES):
        return "in_force"
    if hits(_FUNDED_TOKENS, _FUNDED_PHRASES):
        return "funded"
    if hits(_DECIDED_TOKENS, _DECIDED_PHRASES):
        return "decided"
    if hits(_INTENT_TOKENS, _INTENT_PHRASES):
        return "words"
    return None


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
    """Bound a scoring result deterministically. Returns (result, flags).

    Applies to LLM results and to the extractive fallback alike:
    run.py passes every result it publishes through here.
    """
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

    # The intent cap (rubric rule 5, deterministic form): Permanence
    # cannot exceed what the event's own enactment stage supports.
    # The stage is read from the result's own headline and summary,
    # so the extractive fallback is bound by the same ladder as a
    # model score. A change in force, and text with no markers at
    # all, are uncapped.
    stage = enactment_stage(
        f"{out.get('headline', '')} {out.get('consensus_summary', '')}"
    )
    stage_cap = _STAGE_CAPS.get(stage) if stage else None
    if stage_cap is not None and permanence > stage_cap:
        permanence = stage_cap
        flags.append("intent_cap")

    # The high band is exceptional by definition (rubric rule 2: about 1
    # candidate in 100 at 8.5+). A composite above the threshold must be
    # backed by exceptional corroboration: at least
    # HIGH_BAND_MIN_LINEAGES independent reports and a pre score that
    # itself reached HIGH_BAND_MIN_PRESCORE. Anything else is reduced
    # to the threshold and flagged, however dramatic the claim.
    if composite(scale, permanence) > config.HIGH_BAND_THRESHOLD and (
        source_count < config.HIGH_BAND_MIN_LINEAGES
        or pre_score < config.HIGH_BAND_MIN_PRESCORE
    ):
        scale, permanence = _reduce_to_composite(
            scale, permanence, config.HIGH_BAND_THRESHOLD
        )
        flags.append("high_band_gate")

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


def _move_toward(old: float, new: float) -> float:
    """One rescore step: a third of the way up, halfway down.

    Asymmetric by design (iteration 11): a development that makes a
    story look smaller is strong evidence about its staying power,
    while a development that makes it look bigger is one more claim in
    a scoring regime that runs hot. The old symmetric halfway rule let
    a run of moderately scored developments ratchet a headline event
    upward step by step.
    """
    if new > old:
        return snap_half(old + (new - old) / 3)
    return snap_half((old + new) / 2)


def blend_rescore(
    prior_scale: float,
    prior_permanence: float,
    new_scale: float,
    new_permanence: float,
    weight_prior: float,
) -> tuple[float, float, float]:
    """Blend a fresh judgment with the stored score of the same story.

    Symmetric on purpose: re-scoring noise runs up and down about
    equally (46 up, 49 down in 95 big moves over 13 run pairs), so an
    asymmetric step would only bias noise downward. Each axis becomes
    weight_prior of the stored value plus the rest of the new one,
    snapped to half points. Returns (scale, permanence, composite).
    """
    w = min(max(float(weight_prior), 0.0), 1.0)
    scale = snap_half(w * prior_scale + (1 - w) * new_scale)
    permanence = snap_half(w * prior_permanence + (1 - w) * new_permanence)
    return scale, permanence, composite(scale, permanence)


def rescore_on_development(
    scale: float, permanence: float, dev_scale: float, dev_permanence: float
) -> tuple[float, float, float]:
    """Re-judge a headline event's scores when its arc gains a new event.

    Permanence is not fixed at first sight: a story that keeps developing
    is evidence about its own staying power, and a development can also
    shrink a story that once looked large. Each axis moves toward the
    new event's score on that axis, a third of the way when the move is
    up and halfway when it is down (see _move_toward), snapped to half
    points. Returns (scale, permanence, composite).
    """
    new_scale = _move_toward(scale, dev_scale)
    new_permanence = _move_toward(permanence, dev_permanence)
    return new_scale, new_permanence, composite(new_scale, new_permanence)


def distribution_note(composites: list[float]) -> str | None:
    """The run log flag ARCHITECTURE §3 rule 2 promises.

    Returns a warning string when a run's scored distribution is wildly
    hotter than the rubric base rate, else None. The scored set is the
    funnel's gated candidates, so it runs hotter than raw intake by
    design; the flag fires only past generous bounds: more than half
    the run at or above the default bar, or more than a tenth of it in
    the high band.
    """
    if not composites:
        return None
    n = len(composites)
    above_bar = sum(1 for c in composites if c >= config.DEFAULT_NOISE_FLOOR)
    high_band = sum(1 for c in composites if c > config.HIGH_BAND_THRESHOLD)
    if above_bar / n > 0.5 or high_band / n > 0.1:
        return (
            f"score distribution hotter than the rubric base rate: "
            f"{above_bar} of {n} scored events at or above "
            f"{config.DEFAULT_NOISE_FLOOR}, {high_band} above "
            f"{config.HIGH_BAND_THRESHOLD}"
        )
    return None


def translation_source_language(cluster: Cluster) -> str | None:
    """The language a no-English event must be translated from, or None.

    None is the ordinary case: at least one of the event's items arrived
    in English (or no language is recorded), so the model writes its
    summary from English reporting and nothing is marked. When no item
    is English, the event may only be published with a model written
    English summary (the scoring prompt demands one), and the published
    record names the language it was translated from: the cluster's
    dominant recorded language, the most common item language, with
    ties broken by language code so the answer is deterministic.
    """
    langs = [item.language for item in cluster.items if item.language]
    if not langs or "en" in langs:
        return None
    counts: dict[str, int] = {}
    for lang in langs:
        counts[lang] = counts.get(lang, 0) + 1
    return sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]


def extractive_result(cluster: Cluster, extracted_text: str | None) -> dict:
    """Fallback card when every LLM provider fails. Labeled, never disguised.

    The fallback copies the representative source's own words, so it is
    only ever valid for a cluster with English reporting. Callers (the
    fallback service and the run loop in run.py) hold a cluster whose
    translation_source_language is not None instead of falling back:
    its sources' words are not an English summary, and publishing them
    as one is the defect the owner's 2026-12-01 language ruling bans.
    """
    from .extract import first_sentence, opening_sentences

    rep = cluster.representative
    source_text = extracted_text or rep.summary or rep.title
    from .extract import strip_title_prefix

    source_text = strip_title_prefix(source_text, rep.title)
    pre = deterministic_pre_score(cluster)
    snapped = min(snap_half(pre), config.EXTRACTIVE_SCORE_CEILING)
    return {
        "headline": rep.title,
        "consensus_summary": first_sentence(source_text),
        "summary_long": opening_sentences(source_text),
        "simple_summary": first_sentence(source_text),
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
