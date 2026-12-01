"""Story arc matching: code first, the LLM only as a second signal.

For each scored event we compute a deterministic overlap score against every
open arc (panel formula: 0.4 entity + 0.3 keyword + 0.2 geographic + 0.1
temporal). The decision rule (ARCHITECTURE v2, decision 8):

- code score >= 0.65  -> link, on code evidence alone
- 0.45 <= code < 0.65 -> link ONLY if the LLM's arc suggestion names the same
                         arc with confidence >= 0.6; otherwise "candidate"
- code score < 0.45   -> no link; an LLM suggestion alone never links

Arc lifecycle (iteration 1): every arc also carries a status computed in
code from its event timing, plus synthesis fields the LLM supplies on the
same scoring call that links an event (never an extra call):

- developing: a consequential event landed within the last 48 hours. An
  arc in the quiet window between 48 hours and a full week keeps this
  status: it is warm, not yet stalled.
- stalled: no event for 7 days or more, and the arc is not closed.
- resolved: the arc synthesis judged that the newest event plainly closes
  the story. Set by apply_synthesis; timing never overrides it.
- faded: coverage stopped for 21 days or more and no resolution was ever
  judged. The story ended by silence, which the reader deserves to know.

Resolved and faded arcs are closed: match_event no longer links into them.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta

from . import config
from .textutil import entities, jaccard, keywords

# Closed arcs take no new events. "open" is the legacy status written
# before the lifecycle existed; it is treated as matchable.
CLOSED_STATUSES = {"resolved", "faded"}
MATCHABLE_STATUSES = {"open", "developing", "stalled"}


@dataclass
class Arc:
    id: str
    title: str
    summary: str = ""
    entities: set[str] = field(default_factory=set)
    keywords: set[str] = field(default_factory=set)
    title_entities: set[str] = field(default_factory=set)
    last_event_at: datetime | None = None
    created_at: datetime | None = None
    domains: list[str] = field(default_factory=list)
    status: str = "developing"
    # Arc synthesis (from the LLM call that linked the newest event).
    still_unknown: list[str] = field(default_factory=list)
    what_would_resolve: str | None = None
    resolved_at: datetime | None = None
    resolution_summary: str | None = None
    resolution_note: str | None = None
    # The arc's headline event and how its score has moved over time.
    headline_event_id: str | None = None
    headline_scale: float | None = None
    headline_permanence: float | None = None
    score_history: list[dict] = field(default_factory=list)

    @classmethod
    def from_text(cls, arc_id: str, title: str, summary: str,
                  last_event_at: datetime | None) -> "Arc":
        text = f"{title}. {summary}"
        return cls(
            id=arc_id,
            title=title,
            summary=summary,
            entities=entities(text),
            keywords=keywords(text),
            title_entities=entities(title),
            last_event_at=last_event_at,
        )


def compute_arc_status(
    now: datetime,
    last_event_at: datetime | None,
    resolved_at: datetime | None = None,
    previous: str = "developing",
) -> str:
    """The lifecycle status of one arc at ``now``, from its timing alone.

    A judged resolution wins over every timing rule. Otherwise the quiet
    gap since the last event decides: under 48 hours is developing, a
    full week is stalled, three weeks unresolved is faded. The window
    between 48 hours and one week keeps the previous open status (in
    practice developing), because a story is not called stalled until a
    full week has passed in silence.
    """
    if resolved_at is not None:
        return "resolved"
    if last_event_at is None:
        return "developing"
    quiet = now - last_event_at
    if quiet >= timedelta(days=config.ARC_FADED_AFTER_DAYS):
        return "faded"
    if quiet >= timedelta(days=config.ARC_STALLED_AFTER_DAYS):
        return "stalled"
    if quiet <= timedelta(hours=config.ARC_DEVELOPING_WINDOW_HOURS):
        return "developing"
    return previous if previous in ("developing", "stalled") else "developing"


def update_arc_status(arc: Arc, now: datetime) -> str:
    """Recompute and store an arc's status for time ``now``."""
    arc.status = compute_arc_status(
        now, arc.last_event_at, arc.resolved_at, arc.status
    )
    return arc.status


def apply_synthesis(
    arc: Arc,
    synthesis: dict | None,
    event_at: datetime,
    resolution_summary: str | None = None,
) -> None:
    """Fold one arc synthesis (from the linking event's LLM call) into the arc.

    The unknowns and the resolution condition are refreshed by each new
    development. A resolution judgment closes the arc: it records when,
    the retrospective note on early coverage, and (when the caller passes
    it) the resolving event's consensus summary as the outcome summary.
    """
    if not synthesis:
        return
    arc.still_unknown = list(synthesis.get("still_unknown") or [])
    if synthesis.get("what_would_resolve"):
        arc.what_would_resolve = synthesis["what_would_resolve"]
    if synthesis.get("resolved"):
        arc.resolved_at = event_at
        arc.resolution_note = synthesis.get("resolution_note")
        if resolution_summary:
            arc.resolution_summary = resolution_summary
        arc.status = "resolved"


def arc_output(arc: Arc) -> dict:
    """Serialize an arc for the static feed (the shape the web app reads)."""
    return {
        "id": arc.id,
        "title": arc.title,
        "summary": arc.summary,
        "domains": list(arc.domains),
        "status": arc.status,
        "still_unknown": list(arc.still_unknown),
        "what_would_resolve": arc.what_would_resolve,
        "resolved_at": arc.resolved_at.isoformat() if arc.resolved_at else None,
        "resolution_summary": arc.resolution_summary,
        "resolution_note": arc.resolution_note,
        "headline_event_id": arc.headline_event_id,
        "score_history": [dict(entry) for entry in arc.score_history],
        "created_at": arc.created_at.isoformat() if arc.created_at else None,
        "updated_at": arc.last_event_at.isoformat() if arc.last_event_at else None,
    }


@dataclass
class EventText:
    """The text view of a scored event used for arc matching."""

    title: str
    summary: str

    @property
    def entities(self) -> set[str]:
        return entities(f"{self.title}. {self.summary}")

    @property
    def keywords(self) -> set[str]:
        return keywords(f"{self.title}. {self.summary}")

    @property
    def title_entities(self) -> set[str]:
        return entities(self.title)


def code_arc_score(event: EventText, arc: Arc, event_at: datetime) -> float:
    """Weighted deterministic overlap between an event and an arc, 0..1."""
    entity_score = jaccard(event.entities, arc.entities)
    keyword_score = jaccard(event.keywords, arc.keywords)
    # Geographic/entity presence: a shared entity in the event's headline is
    # the strongest continuity signal; in the body it counts for half.
    shared = event.entities & arc.entities
    if shared & event.title_entities:
        geo_score = 1.0
    elif shared:
        geo_score = 0.5
    else:
        geo_score = 0.0
    if arc.last_event_at is None:
        temporal_score = 0.0
    else:
        gap_days = abs((event_at - arc.last_event_at).days)
        if gap_days <= 30:
            temporal_score = 1.0
        elif gap_days <= 90:
            temporal_score = 0.5
        else:
            temporal_score = 0.0
    return round(
        0.4 * entity_score
        + 0.3 * keyword_score
        + 0.2 * geo_score
        + 0.1 * temporal_score,
        4,
    )


def decide(
    code_score: float,
    arc_id: str,
    llm_arc_id: str | None,
    llm_confidence: float,
) -> str:
    """Return 'link', 'candidate', or 'none' for one (event, arc) pair."""
    if code_score >= config.ARC_LINK_THRESHOLD:
        return "link"
    if code_score >= config.ARC_CANDIDATE_THRESHOLD:
        if llm_arc_id == arc_id and llm_confidence >= config.ARC_LLM_MIN_CONFIDENCE:
            return "link"
        return "candidate"
    return "none"


def match_event(
    event: EventText,
    event_at: datetime,
    arcs: list[Arc],
    llm_arc_id: str | None = None,
    llm_confidence: float = 0.0,
) -> dict:
    """Match one event against all open arcs.

    Returns {"arc_id": linked arc or None, "code_score": best score,
    "decision": 'link' | 'candidate' | 'none', "candidate_arc_id": ...}.
    Closed arcs (resolved, faded) are skipped: their stories are over.
    """
    best_id: str | None = None
    best_score = 0.0
    for arc in arcs:
        if arc.status in CLOSED_STATUSES:
            continue
        score = code_arc_score(event, arc, event_at)
        if score > best_score:
            best_score, best_id = score, arc.id
    if best_id is None:
        return {"arc_id": None, "code_score": 0.0, "decision": "none",
                "candidate_arc_id": None}
    decision = decide(best_score, best_id, llm_arc_id, llm_confidence)
    return {
        "arc_id": best_id if decision == "link" else None,
        "code_score": best_score,
        "decision": decision,
        "candidate_arc_id": best_id if decision == "candidate" else None,
    }
