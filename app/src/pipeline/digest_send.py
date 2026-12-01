"""The digest sender: who is due, what they get, and the send itself.

Run:  python3 -m src.pipeline.digest_send [--dry-run]

Readers and their preferences come from slow_news.user_preferences
(service role, through accounts_io). Events come from the published
static data. A reader is due under the rules in digest.py: their
cadence (threshold, daily, or weekly), their bar, their domains, and
enough qualifying stories since their last digest. A followed topic
also surfaces on its own: a story on a followed subject or subtopic
that clears the reader's bar and has not been surfaced yet rides in
the same digest under its own heading, and can trigger a digest by
itself (that is what following means).

Sending is Brevo, behind digest.send_digest's injected-sender
boundary, under the coded daily cap (config.DIGEST_DAILY_SEND_CAP,
280, the headroom under Brevo's free tier). Without BREVO_API_KEY in
the environment this runner says so plainly and writes nothing:
actual email sending waits on the owner's Brevo account, which does
not exist yet. Without SUPABASE_SERVICE_ROLE_KEY it likewise stops:
the runners only ever run where the owner has placed the keys.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone

from . import config
from .accounts_io import SupabaseREST, load_published_events, parse_dt, service_key
from .digest import DigestEvent, UserPreferences, plan_daily_sends, send_digest, should_send_digest

BREVO_URL = "https://api.brevo.com/v3/smtp/email"


def prefs_from_row(row: dict) -> UserPreferences:
    return UserPreferences(
        user_id=row["user_id"],
        noise_floor=float(row.get("noise_floor") or config.DEFAULT_NOISE_FLOOR),
        min_stories=int(row.get("min_stories_per_digest") or 5),
        domains=list(row.get("domains") or []),
        cadence=row.get("digest_cadence") or "threshold",
        email_enabled=bool(row.get("email_enabled", True)),
    )


def followed_hits(follows: list[dict], events: list[dict], bar: float) -> list[dict]:
    """Published stories on followed topics that cleared the bar and
    have not been surfaced to this reader yet. Each hit carries the
    follow it surfaced for, so the runner can mark exactly that
    follow as notified."""
    hits = []
    for follow in follows:
        topic = follow["topic"]
        for ev in events:
            if ev["composite"] < bar:
                continue
            if follow.get("notified_event_id") == ev["id"]:
                continue
            if follow.get("kind") == "subtopic":
                matched = topic in (ev.get("subtopics") or [])
            else:
                matched = topic in (ev.get("domains") or [])
            if matched:
                hits.append({"follow": follow, "event": ev})
                break  # the newest one story per follow is the surface
    return hits


def digest_events_for(events: list[dict]) -> list[DigestEvent]:
    return [
        DigestEvent(
            id=ev["id"],
            composite=float(ev["composite"]),
            domains=list(ev.get("domains") or []),
            event_date=parse_dt(ev.get("event_date")) or datetime.now(timezone.utc),
        )
        for ev in events
    ]


def render_email(prefs: UserPreferences, stories: list[dict], hits: list[dict]) -> tuple[str, str]:
    name = config.PRODUCT_NAME
    subject = f"{name}: {len(stories) + len(hits)} stories cleared your bar"
    lines = [f"{name} — your digest", ""]
    if hits:
        lines.append("On topics you follow:")
        for hit in hits:
            ev = hit["event"]
            lines.append(f"  {ev['headline']} ({ev['composite']:.1f})")
            lines.append(f"  {ev['consensus_summary']}")
            lines.append("")
    if stories:
        lines.append("The stories that cleared your bar:")
        for ev in stories:
            lines.append(f"  {ev['headline']} ({ev['composite']:.1f})")
            lines.append(f"  {ev['consensus_summary']}")
            lines.append("")
    lines.append("Scores are significance, 0 to 10. Silence is a valid output;")
    lines.append("this digest exists because enough cleared your bar.")
    return subject, "\n".join(lines)


class BrevoSender:
    """The Brevo transactional email API, one digest per call."""

    def __init__(self, api_key: str, sender_email: str, sender_name: str):
        self.api_key = api_key
        self.sender_email = sender_email
        self.sender_name = sender_name

    def __call__(self, address: str, subject: str, text: str) -> str:
        body = {
            "sender": {"email": self.sender_email, "name": self.sender_name},
            "to": [{"email": address}],
            "subject": subject,
            "textContent": text,
        }
        req = urllib.request.Request(
            BREVO_URL, data=json.dumps(body).encode(), method="POST"
        )
        req.add_header("api-key", self.api_key)
        req.add_header("Content-Type", "application/json")
        req.add_header("Accept", "application/json")
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        return str(payload.get("messageId") or "")


def _uuid_or_none(value: str):
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError, TypeError):
        return None


def plan_run(rest: SupabaseREST, events: list[dict], now: datetime) -> list[dict]:
    """The run's work list, computed without sending anything: one
    entry per reader who is due, oldest waiting first, capped."""
    rows = rest.get("user_preferences", "select=*")
    follows_by_user: dict[str, list[dict]] = {}
    for follow in rest.get("topic_follows", "select=*"):
        follows_by_user.setdefault(follow["user_id"], []).append(follow)
    digest_events = digest_events_for(events)
    by_id = {ev["id"]: ev for ev in events}
    waiting = []
    plans = {}
    for row in rows:
        prefs = prefs_from_row(row)
        if not prefs.email_enabled:
            continue
        last = parse_dt(row.get("last_digest_at"))
        hits = followed_hits(
            follows_by_user.get(prefs.user_id, []), events, prefs.noise_floor
        )
        due = should_send_digest(prefs, digest_events, last, now) or bool(hits)
        if not due:
            continue
        from .digest import qualifying_events

        ready = qualifying_events(digest_events, prefs, last)
        stories = [by_id[e.id] for e in ready]
        waiting.append((prefs.user_id, last))
        plans[prefs.user_id] = {
            "prefs": prefs, "stories": stories, "hits": hits, "row": row,
        }
    chosen = plan_daily_sends(waiting, cap=config.DIGEST_DAILY_SEND_CAP)
    return [plans[uid] for uid in chosen if uid in plans]


def main(argv: list[str]) -> int:
    dry_run = "--dry-run" in argv
    key = service_key()
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY is not set; the digest sender "
              "cannot read reader preferences. Nothing was sent.")
        return 0
    brevo_key = os.environ.get("BREVO_API_KEY")
    if not brevo_key and not dry_run:
        print("BREVO_API_KEY is not set: no Brevo account exists yet, so "
              "actual email sending waits on the owner's Brevo account. "
              "Nothing was sent and nothing was written.")
        return 0
    rest = SupabaseREST(key)
    events = load_published_events()
    now = datetime.now(timezone.utc)
    plans = plan_run(rest, events, now)
    emails = {u["id"]: u.get("email") for u in rest.auth_users()}
    sender = None
    if brevo_key:
        sender = BrevoSender(
            brevo_key,
            os.environ.get("BREVO_SENDER_EMAIL", ""),
            config.PRODUCT_NAME,
        )
    for plan in plans:
        prefs = plan["prefs"]
        address = emails.get(prefs.user_id)
        subject, text = render_email(prefs, plan["stories"], plan["hits"])
        if dry_run or sender is None:
            print(f"[dry run] {prefs.user_id}: {subject}")
            continue
        if not address:
            print(f"{prefs.user_id}: no email on the auth account; skipped.")
            continue

        def _send(_prefs, _events, _address=address, _subject=subject, _text=text):
            return {"message_id": sender(_address, _subject, _text)}

        result = send_digest(prefs, digest_events_for(plan["stories"]), sender=_send)
        sent_ids = [i for i in (
            _uuid_or_none(ev["id"])
            for ev in plan["stories"] + [h["event"] for h in plan["hits"]]
        ) if i]
        rest.insert("digest_logs", [{
            "user_id": prefs.user_id,
            "channel": "email",
            "event_ids": sent_ids,
            "story_count": len(plan["stories"]) + len(plan["hits"]),
            "provider_message_id": result.get("message_id"),
            "status": "sent",
        }])
        rest.patch(
            "user_preferences",
            f"user_id=eq.{prefs.user_id}",
            {"last_digest_at": now.isoformat()},
        )
        for hit in plan["hits"]:
            follow = hit["follow"]
            rest.patch(
                "topic_follows",
                "user_id=eq.{}&topic=eq.{}&kind=eq.{}".format(
                    prefs.user_id,
                    urllib.parse.quote(follow["topic"], safe=""),
                    follow.get("kind") or "subject",
                ),
                {"notified_event_id": hit["event"]["id"]},
            )
        print(f"{prefs.user_id}: sent ({result.get('message_id')}).")
    if not plans:
        print("No reader is due a digest. Silence is a valid output.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
