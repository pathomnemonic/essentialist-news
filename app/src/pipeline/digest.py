"""Digest threshold logic (pure) and the send boundary.

The product rule: no forced fluff. A digest goes out only when enough
stories have cleared the user's personal noise floor since their last
digest. ``should_send_digest`` is a pure function and fully tested; the
actual sending sits behind an injectable ``sender`` callable so nothing in
this module can send mail by accident.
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


@dataclass
class DigestEvent:
    id: str
    composite: float
    domains: list[str]
    event_date: datetime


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
    return sorted(out, key=lambda e: (-e.composite, e.event_date))


def should_send_digest(
    prefs: UserPreferences,
    events: list[DigestEvent],
    last_digest_at: datetime | None,
    now: datetime,
) -> bool:
    """The threshold rule: enough qualifying stories, or no send. Ever."""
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
