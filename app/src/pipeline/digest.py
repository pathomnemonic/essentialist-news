"""Digest threshold logic (pure) and the send boundary.

The cadence rule (owner refinement, 2026-12-01): a reader who chose
daily gets a digest daily, and weekly means weekly. The old threshold
rule made every cadence wait until enough stories cleared the bar, so
a high bar reader who chose daily could hear nothing for a month.
Now the cadences divide honestly:

- 'threshold' keeps the original rule: send only when at least
  ``min_stories`` stories have cleared the bar since the last digest.
- 'daily' and 'weekly' are due when the cadence interval has elapsed
  since the last digest, as long as at least one story was scored in
  the period. What they carry is decided in digest_send: cleared
  stories lead, and any shortfall against ``min_stories`` is filled
  by the period's highest scoring below bar stories, clearly labeled
  as below the bar, never presented as cleared. When nothing cleared
  at all, the body is the period's top stories (FALLBACK_STORY_COUNT),
  each labeled below the bar.
- When literally nothing was scored in the period, there is no send
  at all, for any cadence: an email carrying no stories is clutter.
  The reader stays due and the period carries forward, because
  ``last_digest_at`` only advances on a successful send.

``should_send_digest`` remains the threshold rule, pure and tested;
the actual sending sits behind an injectable ``sender`` callable so
nothing in this module can send mail by accident.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta

from . import config


@dataclass
class UserPreferences:
    user_id: str
    noise_floor: float = config.DEFAULT_NOISE_FLOOR
    min_stories: int = config.DEFAULT_MIN_STORIES_PER_DIGEST
    domains: list[str] = field(default_factory=list)  # empty = all domains
    cadence: str = "threshold"  # 'threshold' | 'daily' | 'weekly'
    email_enabled: bool = True
    # Digest styling (iteration 21, gap G9): how the same qualifying
    # stories are laid out, never which ones qualify. Length is
    # 'essentials' (the top few) or 'everything' (all that cleared);
    # format is 'list' or 'grouped' (by subject).
    digest_length: str = "essentials"
    digest_format: str = "list"
    # Watch words (iteration 21): phrases the reader asked to
    # notice; a cleared story containing one surfaces in the
    # digest's updates, the way a followed topic does.
    watch_words: list[str] = field(default_factory=list)
    # Digest background (iteration 21, Pro): the name of the email
    # template's token set the reader chose ('dusk' default). The
    # sender only carries it to render_digest_email, which falls
    # back to Dusk for unknown names.
    digest_background: str = "dusk"
    # Side feed sections (2026-12-01, Pro): whether the digest
    # carries a Local section and an Ideas section at its foot,
    # and the region id the reader's Local lane reads (a stem
    # from the pipeline's region table, e.g. 'tucson-az').
    digest_include_local: bool = False
    digest_include_ideas: bool = False
    local_region: str = ""


# The essentials length of a digest: the top stories only. The
# web side names the same number (personalize.js ESSENTIALS_COUNT).
ESSENTIALS_COUNT = 5

# When a daily or weekly digest carries no cleared stories at all,
# its body is this many of the period's highest scoring stories,
# each labeled below the reader's bar. Five matches the essentials
# length: a real digest, not a token gesture.
FALLBACK_STORY_COUNT = 5


def styled_stories(stories: list, prefs: UserPreferences) -> list:
    """The reader's length choice applied to score sorted stories."""
    if prefs.digest_length == "everything":
        return list(stories)
    return list(stories)[:ESSENTIALS_COUNT]


def watch_word_hits(words: list[str], events: list[dict], bar: float) -> list[dict]:
    """Published stories that cleared the bar and contain one of the
    reader's watch words in the headline or summary. Each hit
    carries the word it surfaced for, in the followed_hits shape."""
    hits = []
    for word in words or []:
        needle = (word or "").strip().lower()
        if not needle:
            continue
        for ev in events:
            if float(ev.get("composite") or 0) < bar:
                continue
            text = (
                (ev.get("headline") or "") + " " +
                (ev.get("consensus_summary") or "")
            ).lower()
            if needle in text:
                hits.append({"follow": {"topic": word, "kind": "watch"},
                             "event": ev})
                break  # the newest one story per word is the surface
    return hits


@dataclass
class DigestEvent:
    id: str
    composite: float
    domains: list[str]
    event_date: datetime
    outlet_count: int = 0


def qualifying_events(
    events: list[DigestEvent],
    prefs: UserPreferences,
    since: datetime | None,
) -> list[DigestEvent]:
    """Events above the user's floor, in their domains, newer than `since`."""
    out = []
    for event in events:
        if event.composite < prefs.noise_floor:
            continue
        if since is not None and event.event_date <= since:
            continue
        if prefs.domains and not (set(event.domains) & set(prefs.domains)):
            continue
        out.append(event)
    return sorted(out, key=lambda e: (-e.composite, -e.outlet_count, e.event_date))


def period_events(
    events: list[DigestEvent],
    prefs: UserPreferences,
    since: datetime | None,
) -> list[DigestEvent]:
    """Every story scored in the period, whatever its score: in the
    reader's domains and newer than `since`. The honest denominator
    for the cadence rule: a period with none of these sends nothing."""
    out = []
    for event in events:
        if since is not None and event.event_date <= since:
            continue
        if prefs.domains and not (set(event.domains) & set(prefs.domains)):
            continue
        out.append(event)
    return out


def closest_events(
    events: list[DigestEvent],
    prefs: UserPreferences,
    since: datetime | None,
    limit: int,
) -> list[DigestEvent]:
    """The period's highest scoring stories that fell short of the
    bar, best first. These are the "Closest to your bar" fill: shown
    with their scores and labeled below the bar, never as cleared."""
    if limit <= 0:
        return []
    below = [
        event for event in period_events(events, prefs, since)
        if event.composite < prefs.noise_floor
    ]
    below.sort(key=lambda e: (-e.composite, -e.outlet_count, e.event_date))
    return below[:limit]


def closest_limit(prefs: UserPreferences, cleared_count: int) -> int:
    """How many below bar stories a daily or weekly digest carries.

    The threshold is the reader's own ``min_stories`` (default 5):
    when fewer than that cleared, the closest fill tops the digest
    up to that many stories in total. When nothing cleared at all,
    the body is FALLBACK_STORY_COUNT of the period's best, so the
    email is a real digest and not a near empty note.
    """
    if cleared_count <= 0:
        return FALLBACK_STORY_COUNT
    return max(0, prefs.min_stories - cleared_count)


def cadence_elapsed(
    prefs: UserPreferences,
    last_digest_at: datetime | None,
    now: datetime,
) -> bool:
    """Whether a daily or weekly reader's chosen interval has run
    since their last digest. A reader never sent to is due."""
    if prefs.cadence == "daily":
        return last_digest_at is None or now - last_digest_at >= timedelta(days=1)
    if prefs.cadence == "weekly":
        return last_digest_at is None or now - last_digest_at >= timedelta(days=7)
    return False


def should_send_digest(
    prefs: UserPreferences,
    events: list[DigestEvent],
    last_digest_at: datetime | None,
    now: datetime,
) -> bool:
    """The threshold rule, for the 'threshold' cadence only: enough
    qualifying stories, or no send. Daily and weekly readers are
    governed by cadence_due instead (2026-12-01 refinement)."""
    if not prefs.email_enabled:
        return False
    ready = qualifying_events(events, prefs, last_digest_at)
    if len(ready) < prefs.min_stories:
        return False
    if prefs.cadence == "weekly":
        if last_digest_at is not None and now - last_digest_at < timedelta(days=7):
            return False
    if prefs.cadence == "daily":
        # Daily still obeys the threshold rule (enough stories or no
        # send, ever); it only promises the check resolves to at most
        # one digest a day.
        if last_digest_at is not None and now - last_digest_at < timedelta(days=1):
            return False
    return True


def cadence_due(
    prefs: UserPreferences,
    events: list[DigestEvent],
    last_digest_at: datetime | None,
    now: datetime,
) -> bool:
    """Whether a daily or weekly reader is due a digest.

    Due when the chosen interval has elapsed and at least one story
    was scored in the period. When nothing was scored there is no
    send at all: the reader stays due and the period carries
    forward into the next one. The 'threshold' cadence never comes
    through here; it follows should_send_digest.
    """
    if not prefs.email_enabled:
        return False
    if prefs.cadence not in ("daily", "weekly"):
        return False
    if not cadence_elapsed(prefs, last_digest_at, now):
        return False
    return len(period_events(events, prefs, last_digest_at)) > 0


def plan_daily_sends(
    waiting: list[tuple[str, datetime | None]],
    cap: int = config.DIGEST_DAILY_SEND_CAP,
) -> list[str]:
    """Pick who gets email today under the global send cap.

    `waiting` is (user_id, last_digest_at) for users whose threshold has
    crossed. Oldest-waiting first; never-sent users count as oldest.
    The cap is config.DIGEST_DAILY_SEND_CAP: 280, the headroom under
    Brevo free's 300 sends a day.
    """
    epoch = datetime.min.replace(tzinfo=None)
    ordered = sorted(
        waiting,
        key=lambda w: (w[1].replace(tzinfo=None) if w[1] else epoch, w[0]),
    )
    return [user_id for user_id, _ in ordered[:cap]]


def send_digest(prefs: UserPreferences, events: list[DigestEvent], sender=None) -> dict:
    """Send boundary. Without an injected sender this refuses, loudly."""
    if sender is None:
        raise RuntimeError(
            "no digest sender configured; inject a sender (the Supabase "
            "digest mailer) at the call site"
        )
    return sender(prefs, events)
