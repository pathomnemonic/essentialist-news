"""Web push alerts: arc resolutions and followed topic surfaces.

Run:  python3 -m src.pipeline.push_send [--dry-run]

Two alert kinds, both opt-in per reader (push_enabled, and a stored
push subscription):

  * A story arc the reader follows (slow_news.arc_follows) reaches
    status 'resolved' and the follow has not been notified: one push,
    "what resolved this", then notified_at is stamped.
  * A story on a followed topic (slow_news.topic_follows) clears the
    reader's bar and has not been surfaced: one push, then the
    follow's notified_event_id is stamped. (The digest runner
    surfaces the same hits by email for email readers; the stamps
    are per channel table, so a reader with both on can hear about
    a story twice, once per channel they chose. That is their
    choice, recorded in their preferences.)

Frequency discipline (owner ask, Dec 2, 2026): at most ONE alert
per reader per run, however much is due. A run is one edition
landing, so one push per edition is the ceiling, and silence when
nothing cleared the reader's bar is the ordinary outcome. When
several alerts are due, an arc resolution goes first (it is the
rarest and the most personal); otherwise the highest scoring
followed story goes, and the rest stay unstamped for a later run.

The payload is { title, body, url }: for a story, the headline
whole and its sources; for an arc, the arc's title and what
resolved it. The url is the story's deep link (the feed opens on
that story), so a tap lands on the story itself.

Sending is web push (pywebpush) behind an injectable sender, the
same discipline as digest.py. The VAPID key pair was generated on
2026-12-02: the public half lives in web/js/config.js
(VAPID_PUBLIC_KEY, public by design) and the private half is the
VAPID_PRIVATE_KEY repository secret, read here from the
environment. Without it this runner says so plainly and writes
nothing. Dead subscriptions (404/410 from the push service) are
pruned.
"""

from __future__ import annotations

import os
import sys
import urllib.parse
from datetime import datetime, timezone

from . import config
from .accounts_io import SupabaseREST, active_user_ids, guarded_main, load_published_events, service_key
from .digest_send import followed_hits
from .email_template import SITE_BASE


def story_url(event_id: str) -> str:
    """The story's deep link: the feed page, opening on the story."""
    return SITE_BASE + "index.html#story=" + urllib.parse.quote(
        str(event_id), safe=""
    )


def sources_line(event: dict) -> str:
    """The story's sources, the push body's second line."""
    names = [str(s) for s in (event.get("sources") or []) if s]
    return " · ".join(names)


def plan_pushes(rest: SupabaseREST, events: list[dict]) -> list[dict]:
    """The push work list, computed without sending anything.

    One alert per reader at most (see the module docstring): each
    entry carries every subscription the reader holds, the payload
    fields, and the follow or hit to stamp once it lands.
    """
    active = active_user_ids(rest)
    prefs = {
        row["user_id"]: row
        for row in rest.get("user_preferences", "select=*")
        if row.get("push_enabled") and row["user_id"] in active
    }
    if not prefs:
        return []
    subs: dict[str, list[dict]] = {}
    for sub in rest.get("push_subscriptions", "select=*"):
        if sub["user_id"] in prefs:
            subs.setdefault(sub["user_id"], []).append(sub)
    arcs = {a["id"]: a for a in rest.get("story_arcs", "select=*")}
    events_by_arc: dict[str, list[dict]] = {}
    for ev in events:
        if ev.get("story_arc_id"):
            events_by_arc.setdefault(ev["story_arc_id"], []).append(ev)
    arc_alerts: dict[str, dict] = {}
    for follow in rest.get("arc_follows", "select=*"):
        uid = follow["user_id"]
        if uid not in prefs or follow.get("notified_at") or uid in arc_alerts:
            continue
        if not subs.get(uid):
            continue
        arc = arcs.get(follow["story_arc_id"])
        if not arc or arc.get("status") != "resolved":
            continue
        arc_events = sorted(
            events_by_arc.get(arc["id"], []),
            key=lambda e: e.get("event_date") or "",
            reverse=True,
        )
        arc_alerts[uid] = {
            "kind": "arc-resolved",
            "user_id": uid,
            "subscriptions": subs[uid],
            "title": arc.get("title") or "A story you follow resolved",
            "body": arc.get("resolution_summary") or arc.get("title") or "",
            "url": story_url(arc_events[0]["id"]) if arc_events else SITE_BASE,
            "follow": follow,
        }
    follows_by_user: dict[str, list[dict]] = {}
    for follow in rest.get("topic_follows", "select=*"):
        if follow["user_id"] in prefs:
            follows_by_user.setdefault(follow["user_id"], []).append(follow)
    out = []
    for uid in prefs:
        if not subs.get(uid):
            continue
        if uid in arc_alerts:
            out.append(arc_alerts[uid])
            continue
        bar = float(prefs[uid].get("noise_floor") or config.DEFAULT_NOISE_FLOOR)
        hits = followed_hits(follows_by_user.get(uid, []), events, bar)
        if not hits:
            continue
        hits.sort(
            key=lambda h: (
                float(h["event"].get("composite") or 0),
                int(h["event"].get("outlet_count") or 0),
                h["event"].get("event_date") or "",
            ),
            reverse=True,
        )
        hit = hits[0]
        event = hit["event"]
        out.append({
            "kind": "topic",
            "user_id": uid,
            "subscriptions": subs[uid],
            "title": event.get("headline") or "",
            "body": sources_line(event) or hit["follow"]["topic"],
            "url": story_url(event["id"]),
            "hit": hit,
        })
    return out


def make_sender():
    """The pywebpush sender, or None when VAPID is not configured."""
    private_key = os.environ.get("VAPID_PRIVATE_KEY")
    if not private_key:
        return None
    try:
        from pywebpush import webpush
    except ImportError:
        return None
    claims = {"sub": os.environ.get("VAPID_SUBJECT", "mailto:owner@example.com")}

    def send(subscription: dict, title: str, body: str, url: str):
        import json as _json

        return webpush(
            subscription_info=subscription,
            data=_json.dumps({"title": title, "body": body, "url": url}),
            vapid_private_key=private_key,
            vapid_claims=claims,
        )

    return send


def main(argv: list[str]) -> int:
    dry_run = "--dry-run" in argv
    key = service_key()
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY is not set; the push runner "
              "cannot read subscriptions. Nothing was sent.")
        return 0
    sender = make_sender()
    if sender is None and not dry_run:
        print("VAPID_PRIVATE_KEY is not set (or pywebpush is missing): "
              "no VAPID key pair exists yet, so web push cannot send. "
              "Nothing was sent and nothing was written.")
        return 0
    rest = SupabaseREST(key)
    events = load_published_events()
    pushes = plan_pushes(rest, events)
    now = datetime.now(timezone.utc)
    for push in pushes:
        if dry_run:
            print(f"[dry run] {push['user_id']}: {push['title']} — {push['body']}")
            continue
        # One alert, sent to each of the reader's devices. The
        # follow is stamped when at least one device took it, or
        # when every subscription turned out dead and was pruned
        # (nothing remains that could ever take it); a transient
        # failure leaves the stamp unset for the next run.
        delivered = 0
        pruned = 0
        for sub in push["subscriptions"]:
            try:
                sender(sub["subscription"], push["title"], push["body"], push["url"])
                delivered += 1
            except Exception as exc:  # dead endpoints prune; the rest carry on
                status = getattr(getattr(exc, "response", None), "status_code", None)
                if status in (404, 410):
                    rest.delete(
                        "push_subscriptions",
                        f"id=eq.{sub['id']}",
                    )
                    pruned += 1
                    print(f"{push['user_id']}: subscription gone; pruned.")
                else:
                    print(f"{push['user_id']}: push failed ({exc}); left for next run.")
        if not delivered and pruned < len(push["subscriptions"]):
            continue
        if push["kind"] == "arc-resolved":
            follow = push["follow"]
            rest.patch(
                "arc_follows",
                "user_id=eq.{}&story_arc_id=eq.{}".format(
                    push["user_id"], follow["story_arc_id"]
                ),
                {"notified_at": now.isoformat()},
            )
        else:
            follow = push["hit"]["follow"]
            rest.patch(
                "topic_follows",
                "user_id=eq.{}&topic=eq.{}&kind=eq.{}".format(
                    push["user_id"],
                    urllib.parse.quote(follow["topic"], safe=""),
                    follow.get("kind") or "subject",
                ),
                {"notified_event_id": push["hit"]["event"]["id"]},
            )
        print(f"{push['user_id']}: pushed ({push['kind']}).")
    if not pushes:
        print("No push is due. Silence is a valid output.")
    return 0


if __name__ == "__main__":
    sys.exit(guarded_main("Push alerts", main, sys.argv[1:]))
