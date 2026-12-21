"""The digest sender: who is due, what they get, and the send itself.

Run:  python3 -m src.pipeline.digest_send [--dry-run]

Readers and their preferences come from slow_news.user_preferences
(service role, through accounts_io). Events come from the published
static data. A reader is due under the cadence rules in digest.py
(owner refinement, 2026-12-01): the threshold cadence sends when
enough stories clear the bar; daily and weekly send when their
interval has elapsed and at least one story was scored in the
period. A digest always carries real stories: cleared stories lead,
counted plainly, and any shortfall against the reader's
min_stories is filled by the period's highest scoring below bar
stories under a "Closest to your bar" heading, each labeled below
the bar with its score, never presented as cleared. When nothing
was scored in the period there is no send at all: the reader stays
due and the period carries forward. A followed topic also surfaces
on its own: a story on a followed subject or subtopic that clears
the reader's bar and has not been surfaced yet rides in the same
digest under its own heading, and can trigger a digest by itself
(that is what following means).

Sending (owner ruling, 2026-12-01, final form) is Brevo, called
from the Supabase side. The mail transport is one small interface,
``MailTransport``; the implementation configured here invokes the
digest-mailer Edge Function on the shared project, and the function
sends through Brevo. Its API key is the function's BREVO_API_KEY
secret, set when the owner's Brevo signup completes. (Brevo was
confirmed after a comparison: Resend free caps at 100 sends a day
and wants a verified domain, SES starts sandboxed, SendGrid has no
real free plan.) A different provider later is a new implementation
behind the same interface, on the function side, not a rebuild.

The coded ceiling stands at config.DIGEST_DAILY_SEND_CAP, 280 a
day, the headroom under Brevo free's 300. The runner counts the
day's sends from digest_logs and refuses loudly at the ceiling,
leaving the remaining readers due; it never silently drops anyone.
A provider failure is logged as a failed digest_logs row and
printed; the reader stays due for the next run.

Fallback note, documented only: Supabase's built in mailer sends
Auth mail only, at a documented 2 emails per hour project wide, to
organization team addresses. It cannot carry digest mail and is
not a sending path here.

Configuration: SUPABASE_SERVICE_ROLE_KEY in this runner's
environment (reads readers, invokes the function), and the
function's own secrets for sending. Before a run the runner probes
the function; while sending is not configured there (no Brevo key
yet), the run is a plain spoken no op: due readers stay due, and
nothing is sent or written. The workflow supplies the service key
from repository secrets.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone

from . import config
from .accounts_io import PROJECT_URL, active_user_ids, WEB_DATA, SupabaseREST, guarded_main, load_published_events, parse_dt, service_key
from .digest import DigestEvent, UserPreferences, cadence_due, closest_events, closest_limit, plan_daily_sends, qualifying_events, send_digest, should_send_digest, styled_stories, watch_word_hits
from .email_template import primary_link, render_digest_email

FUNCTION_URL = PROJECT_URL + "/functions/v1/digest-mailer"


class NotConfiguredError(RuntimeError):
    """The digest-mailer function reports sending is not set up."""


class MailTransport:
    """The one small interface every digest mail sender implements.

    send(address, subject, html, text) -> the provider's message id.
    Implementations raise on failure; the runner logs and reports.
    """

    def send(self, address: str, subject: str, html: str, text: str) -> str:
        raise NotImplementedError


class SupabaseMailerTransport(MailTransport):
    """Invokes the digest-mailer Edge Function on the shared project.

    The function sends through Brevo (owner ruling, 2026-12-01) and
    refuses loudly itself when sending is not configured there, so a
    project without its BREVO_API_KEY secret can never look like a
    quiet success here.
    """

    def __init__(self, service_role_key: str, function_url: str = FUNCTION_URL):
        self.key = service_role_key
        self.url = function_url

    def _post(self, body: dict) -> tuple[int, dict]:
        req = urllib.request.Request(
            self.url, data=json.dumps(body).encode(), method="POST"
        )
        req.add_header("apikey", self.key)
        req.add_header("Authorization", "Bearer " + self.key)
        req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            detail = err.read().decode("utf-8", "replace")
            try:
                payload = json.loads(detail or "{}")
            except json.JSONDecodeError:
                payload = {"error": detail[:300]}
            return err.code, payload

    def probe(self) -> str:
        """The name of the transport the function has configured.

        Raises NotConfiguredError with the function's own reason when
        sending is not set up there yet.
        """
        status, payload = self._post({"probe": True})
        if status == 200 and payload.get("configured"):
            return str(payload.get("transport") or "")
        if status == 503:
            raise NotConfiguredError(
                str(payload.get("error") or "sending is not configured"))
        raise RuntimeError(
            f"digest-mailer probe failed (HTTP {status}): {payload}")

    def send(self, address: str, subject: str, html: str, text: str) -> str:
        status, payload = self._post(
            {"to": address, "subject": subject, "html": html, "text": text})
        if status == 200:
            return str(payload.get("id") or "")
        if status == 503:
            raise NotConfiguredError(
                str(payload.get("error") or "sending is not configured"))
        raise RuntimeError(
            f"digest-mailer refused the send (HTTP {status}): "
            f"{payload.get('error', payload)}")


def build_transport() -> MailTransport | None:
    """The runner's transport, or None without a service role key.

    Sending configuration itself (the Brevo API key) lives in the
    digest-mailer function's secrets; main() probes the function
    before a run to learn whether it is configured there.
    """
    key = service_key()
    if not key:
        return None
    return SupabaseMailerTransport(key)


def prefs_from_row(row: dict) -> UserPreferences:
    return UserPreferences(
        user_id=row["user_id"],
        noise_floor=float(row.get("noise_floor") or config.DEFAULT_NOISE_FLOOR),
        min_stories=int(row.get("min_stories_per_digest") or 5),
        domains=list(row.get("domains") or []),
        cadence=row.get("digest_cadence") or "threshold",
        email_enabled=bool(row.get("email_enabled", True)),
        digest_length=row.get("digest_length") or "essentials",
        digest_format=row.get("digest_format") or "list",
        watch_words=list(row.get("watch_words") or []),
        digest_background=row.get("digest_background") or "dusk",
        digest_include_local=bool(row.get("digest_include_local")),
        digest_include_ideas=bool(row.get("digest_include_ideas")),
        local_region=row.get("local_region") or "",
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
            outlet_count=int(ev.get("outlet_count") or 0),
        )
        for ev in events
    ]


def updates_for_hits(hits: list[dict]) -> list[dict]:
    """Followed topic hits in the email template's update shape: the
    same block arc movements ride in, when arcs reach the digest."""
    updates = []
    for hit in hits:
        ev = hit["event"]
        link = primary_link(ev)
        updates.append({
            "title": hit["follow"]["topic"],
            "status": "New story",
            "headline": ev.get("headline"),
            "summary": ev.get("consensus_summary"),
            "url": (link or {}).get("url"),
        })
    return updates


def period_label(prefs: UserPreferences, now: datetime) -> str:
    day = f"{now.strftime('%A, %B')} {now.day}, {now.year}"
    if prefs.cadence == "daily":
        return day
    if prefs.cadence == "weekly":
        return f"the week of {day}"
    return f"since your last digest · {day}"


SIDE_SECTION_SIZE = 5
_REGION_STEM = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def _load_side_items(path, limit: int = SIDE_SECTION_SIZE) -> list[dict]:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = doc.get("items") if isinstance(doc, dict) else None
    return list(items)[:limit] if isinstance(items, list) else []


def side_sections_for(prefs: UserPreferences) -> list[dict]:
    """The side feed sections this reader asked the digest to carry
    (2026-12-01, Pro): the Local lane's live stories for their
    region and the Ideas lane's live essays, read from the same
    published files the site serves. A section with nothing in it
    is omitted rather than padded. The region id is a file stem
    from the pipeline's own table; anything else is refused, so a
    stored value can never wander the filesystem."""
    base = WEB_DATA / "side"
    sections = []
    if prefs.digest_include_local and _REGION_STEM.match(prefs.local_region or ""):
        items = _load_side_items(base / "local" / f"{prefs.local_region}.live.json")
        if items:
            sections.append({"lane": "local", "title": "Local", "items": items})
    if prefs.digest_include_ideas:
        items = _load_side_items(base / "ideas-live.json")
        if items:
            sections.append({"lane": "ideas", "title": "Ideas", "items": items})
    return sections


def render_email(
    prefs: UserPreferences, stories: list[dict], hits: list[dict],
    now: datetime | None = None, closest: list[dict] | None = None,
) -> tuple[str, str, str]:
    """(subject, html, text) from the one newsletter renderer."""
    return render_digest_email(
        product=config.PRODUCT_NAME,
        bar=prefs.noise_floor,
        period_label=period_label(prefs, now or datetime.now(timezone.utc)),
        stories=stories,
        updates=updates_for_hits(hits),
        grouped=prefs.digest_format == "grouped",
        closest=closest or [],
        background=prefs.digest_background,
        side_sections=side_sections_for(prefs),
    )


def sent_today(rest: SupabaseREST, now: datetime) -> int:
    """Digest emails already sent today (UTC), all readers.

    The number the daily ceiling below is enforced against, so the
    coded cap holds across every run of the day, not just one.
    """
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    rows = rest.get(
        "digest_logs",
        "select=id,created_at&channel=eq.email&status=eq.sent"
        f"&created_at=gte.{urllib.parse.quote(start.isoformat(), safe='')}",
    )
    return len(rows)


def plan_run(rest: SupabaseREST, events: list[dict], now: datetime) -> list[dict]:
    """The run's work list, computed without sending anything: one
    entry per reader who is due, oldest waiting first, capped."""
    active = active_user_ids(rest)
    rows = [
        r for r in rest.get("user_preferences", "select=*")
        if r["user_id"] in active
    ]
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
        # Watch words (iteration 21): a cleared story containing a
        # word the reader named surfaces beside the followed topics.
        hits = hits + watch_word_hits(
            prefs.watch_words, events, prefs.noise_floor
        )
        if prefs.cadence in ("daily", "weekly"):
            due = cadence_due(prefs, digest_events, last, now) or bool(hits)
        else:
            due = should_send_digest(prefs, digest_events, last, now) or bool(hits)
        if not due:
            continue
        ready = qualifying_events(digest_events, prefs, last)
        stories = styled_stories([by_id[e.id] for e in ready], prefs)
        # The closest fill (2026-12-01): daily and weekly digests
        # top up any shortfall against the reader's min_stories
        # with the period's best below bar stories, labeled as
        # such. Threshold digests send only at or past min_stories
        # cleared, so their limit computes to zero.
        fill = closest_events(
            digest_events, prefs, last,
            closest_limit(prefs, len(ready)),
        )
        closest = [by_id[e.id] for e in fill]
        waiting.append((prefs.user_id, last))
        plans[prefs.user_id] = {
            "prefs": prefs, "stories": stories, "hits": hits,
            "closest": closest, "row": row,
        }
    chosen = plan_daily_sends(waiting, cap=config.DIGEST_DAILY_SEND_CAP)
    return [plans[uid] for uid in chosen if uid in plans]


def _uuid_or_none(value: str):
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError, TypeError):
        return None


def main(argv: list[str]) -> int:
    dry_run = "--dry-run" in argv
    key = service_key()
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY is not set; the digest sender "
              "cannot read reader preferences. Nothing was sent.")
        return 0
    rest = SupabaseREST(key)
    events = load_published_events()
    now = datetime.now(timezone.utc)
    plans = plan_run(rest, events, now)
    if not plans:
        print("No reader is due a digest. Silence is a valid output.")
        return 0
    transport = build_transport()
    if transport is not None and not dry_run:
        try:
            transport.probe()
        except NotConfiguredError as err:
            print("Digest sending is not configured yet: the "
                  f"digest-mailer function reports: {err} "
                  f"{len(plans)} reader(s) are due and remain due. "
                  "Nothing was sent and nothing was written.")
            return 0
    emails = {u["id"]: u.get("email") for u in rest.auth_users()}
    # The coded ceiling: 280 sends a day under Brevo free's 300,
    # counted across the whole day, not just this run.
    allowance = config.DIGEST_DAILY_SEND_CAP - sent_today(rest, now)
    sent_now = 0
    for plan in plans:
        prefs = plan["prefs"]
        address = emails.get(prefs.user_id)
        subject, html_body, text_body = render_email(
            prefs, plan["stories"], plan["hits"], now,
            closest=plan.get("closest") or [],
        )
        if dry_run:
            print(f"[dry run] {prefs.user_id}: {subject}")
            continue
        if sent_now >= allowance:
            print(f"REFUSED: the daily send ceiling is reached "
                  f"({config.DIGEST_DAILY_SEND_CAP} sends today "
                  "under Brevo free's 300). "
                  f"{prefs.user_id} and any readers after them stay "
                  "due for the next run; nobody was silently dropped.")
            break
        if not address:
            print(f"{prefs.user_id}: no email on the auth account; skipped.")
            continue

        def _send(_prefs, _events, _address=address, _subject=subject,
                  _html=html_body, _text=text_body):
            return {"message_id": transport.send(_address, _subject, _html, _text)}

        sent_ids = [i for i in (
            _uuid_or_none(ev["id"])
            for ev in plan["stories"] + (plan.get("closest") or [])
            + [h["event"] for h in plan["hits"]]
        ) if i]
        carried = (
            len(plan["stories"]) + len(plan.get("closest") or [])
            + len(plan["hits"])
        )
        try:
            result = send_digest(prefs, digest_events_for(plan["stories"]), sender=_send)
        except Exception as err:  # loud, logged, reader stays due
            rest.insert("digest_logs", [{
                "user_id": prefs.user_id,
                "channel": "email",
                "event_ids": sent_ids,
                "story_count": carried,
                "provider_message_id": None,
                "status": "failed",
            }])
            print(f"{prefs.user_id}: SEND FAILED: {err}. "
                  "Logged as failed; the reader stays due.")
            continue
        sent_now += 1
        rest.insert("digest_logs", [{
            "user_id": prefs.user_id,
            "channel": "email",
            "event_ids": sent_ids,
            "story_count": carried,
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
    return 0


if __name__ == "__main__":
    sys.exit(guarded_main("Digest sending", main, sys.argv[1:]))
