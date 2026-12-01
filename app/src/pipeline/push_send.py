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

Sending is web push (pywebpush) behind an injectable sender, the
same discipline as digest.py. It needs VAPID keys, which do not
exist yet (generating a key pair is free and takes a minute; it is
an owner-side step alongside the Brevo account). Without
VAPID_PRIVATE_KEY this runner says so plainly and writes nothing.
Dead subscriptions (404/410 from the push service) are pruned.
"""

from __future__ import annotations

import os
import sys
import urllib.parse
from datetime import datetime, timezone

from . import config
from .accounts_io import SupabaseREST, load_published_events, service_key
from .digest_send import followed_hits


def plan_pushes(rest: SupabaseREST, events: list[dict]) -> list[dict]:
    """The push work list, computed without sending anything."""
    prefs = {
        row["user_id"]: row
        for row in rest.get("user_preferences", "select=*")
        if row.get("push_enabled")
    }
    if not prefs:
        return []
    subs: dict[str, list[dict]] = {}
    for sub in rest.get("push_subscriptions", "select=*"):
        if sub["user_id"] in prefs:
            subs.setdefault(sub["user_id"], []).append(sub)
    arcs = {a["id"]: a for a in rest.get("story_arcs", "select=*")}
    out = []
    for follow in rest.get("arc_follows", "select=*"):
        uid = follow["user_id"]
        if uid not in prefs or follow.get("notified_at"):
            continue
        arc = arcs.get(follow["story_arc_id"])
        if not arc or arc.get("status") != "resolved":
            continue
        for sub in subs.get(uid, []):
            out.append({
                "kind": "arc-resolved",
                "user_id": uid,
                "subscription": sub,
                "title": f"{config.PRODUCT_NAME}: a story you follow resolved",
                "body": arc.get("resolution_summary") or arc.get("title") or "",
                "follow": follow,
            })
    follows_by_user: dict[str, list[dict]] = {}
    for follow in rest.get("topic_follows", "select=*"):
        if follow["user_id"] in prefs:
            follows_by_user.setdefault(follow["user_id"], []).append(follow)
    for uid, follows in follows_by_user.items():
        bar = float(prefs[uid].get("noise_floor") or config.DEFAULT_NOISE_FLOOR)
        for hit in followed_hits(follows, events, bar):
            for sub in subs.get(uid, []):
                out.append({
                    "kind": "topic",
                    "user_id": uid,
                    "subscription": sub,
                    "title": f"{config.PRODUCT_NAME}: {hit['follow']['topic']}",
                    "body": hit["event"]["headline"],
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

    def send(subscription: dict, title: str, body: str):
        import json as _json

        return webpush(
            subscription_info=subscription,
            data=_json.dumps({"title": title, "body": body}),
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
        try:
            sender(push["subscription"]["subscription"], push["title"], push["body"])
        except Exception as exc:  # dead endpoints prune; the rest carry on
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status in (404, 410):
                rest.delete(
                    "push_subscriptions",
                    f"id=eq.{push['subscription']['id']}",
                )
                print(f"{push['user_id']}: subscription gone; pruned.")
            else:
                print(f"{push['user_id']}: push failed ({exc}); left for next run.")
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
    sys.exit(main(sys.argv[1:]))
