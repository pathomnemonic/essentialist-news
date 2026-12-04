# Watch companion: decision, what exists, what the fleet builds

Written 2026-12-04. Owner ask: a watch companion for Essentialist News on both
iOS (Apple Watch) and Android (Wear OS). The fleet means the other AI agents
working this repo; section 5 is their brief.

## 1. Decision: a glance, never a reader

The watch is a glance at the day's essential handful, and nothing else.

- It shows at most 3 stories that clear the default bar, strongest first, each
  with its headline and the Scale and Permanence scores (the scoring is always
  shown). Tapping hands off to the phone, where the story's card lives.
- When nothing clears the bar it says so ("Nothing today") and shows nothing
  else. Silence is a valid output (VISION.md).
- No feed, no scrolling list, no unread counts, no badges, no streaks, no
  notifications of its own. A news reader on the wrist would be exactly the
  engagement surface VISION.md forbids; "would this make sense in a
  conventional news app whose goal is more reading" is the test, and it fails.

## 2. What already works at zero cost (verify, do not rebuild)

The product is a PWA, and `push_send.py` already sends at most one web push per
reader per edition, with the headline as the title and the sources as the body,
and a deep link on tap. As I understand the platforms, an installed PWA's push
notifications reach a paired watch like any phone notification: iPhone web push
(home screen apps, iOS 16.4 and later) mirrors to Apple Watch, and Android
notifications bridge to Wear OS. That gives both watches the one calm alert per
edition with no new code and no fees. **I could not verify this here** (no
devices); work package 1 below does.

## 3. What was built now

`web/data/glance.json`, emitted by `web/tools/build_site.py` on every site
build and published with the rest of `web/data`. It is the data contract a
native tile or complication reads, so the Swift and Kotlin code stay thin and
neither re-implements the bar. Tested in `app/tests/test_glance.py` (7 tests;
the full suite passes, 264).

```json
{
 "schema": 1,
 "generated_at": "2026-12-04T06:52:28.466869+00:00",
 "bar": 5.5,
 "quiet": false,
 "stories": [
  {"id": "f14d013cccd06562", "headline": "…", "scale": 6.0,
   "permanence": 5.5, "composite": 5.8,
   "event_date": "2026-12-01T17:45:00+00:00"}
 ],
 "story_url": "https://pathomnemonic.github.io/essentialist-news/index.html#story={id}"
}
```

| Field | Meaning |
|---|---|
| `schema` | Integer. Changes are additive within a schema; a breaking change bumps it. Consumers ignore unknown fields. |
| `generated_at` | When the pipeline produced the feed. Use it to dim or label a stale glance. |
| `bar` | The default bar (`DEFAULT_NOISE_FLOOR`) used. Generic, not a reader's own. |
| `quiet` | True exactly when `stories` is empty. Render the quiet state. |
| `stories` | 0 to 3 entries, sorted by `composite` then `event_date`, newest first on ties. |
| `story_url` | Template; replace `{id}` with a story's `id`. Opens the feed on that story. |
| `fixture` | Present and true only on demo data. Never show it to readers. |

Served from `https://pathomnemonic.github.io/essentialist-news/data/glance.json`
once the next pipeline run publishes it (the pipeline already stages
`web/data`). The file is under 1.5 KB by test.

## 4. What I deliberately did not build, and why

Native watchOS and Wear OS apps. Three reasons, in order of weight:

1. **The $0 rule.** VISION.md: zero dollars per month, forever, free tiers only.
   As I recall, shipping to Apple Watch means an iOS host app through the Apple
   Developer Program (about $99 a year), and Google Play charges a one time
   registration fee (about $25). Both figures are from memory and must be
   rechecked. This needs an owner ruling; I will not assume it.
2. **No iOS or Android app exists.** There is only the PWA. A watchOS app needs
   a containing iOS app, so "the watch app" really means two new apps.
3. **I cannot build or test it here.** No Xcode, no Android SDK, no devices.
   Swift and Kotlin I cannot compile are a liability, not a deliverable.

## 5. Fleet brief: what to build instead

Work in this order. Packages 0 to 2 need no spend and no native toolchain.

**WP0, owner gate (a human decision, record it in this file).** Choose one:
(A) stay PWA only, which is section 2 alone and costs nothing; (B) Wear OS first,
distributed as a sideloaded APK (no fee, real friction); (C) both native apps and
accept the fees. Do not start WP3 or WP4 until a ruling is written below.
Ruling: _none yet_.

**WP1, verify the zero cost path on real devices.** Install the PWA on an iPhone
(iOS 16.4+) paired with an Apple Watch and on an Android phone paired with a
Wear OS watch. Subscribe to push, trigger `push_send.py --dry-run` then a real
send, and record: does it reach each watch, how it truncates the headline, what
the tap does. Write the findings in this file. If wrist truncation is bad,
propose (do not make) a change to the push text: `push_send.py` documents
"the headline whole" as a deliberate choice.

**WP2, health of the glance.** Add a check that `glance.json` exists on the live
site and its `generated_at` is under 7 hours old, alongside the pipeline's other
freshness alerts. Nothing else in the repo watches the published output, only
the triggers.

**WP3, Wear OS app (gated on WP0 B or C).** Kotlin, Compose for Wear OS.
A Tile and a complication, plus one screen. Read `glance.json` by plain HTTP GET
with ETag, refresh on the Tile's freshness interval (no more than hourly).
Needs no account, no analytics, no push of its own. Tapping a story opens
`story_url` on the phone (RemoteActivityHelper).

**WP4, Apple Watch app (gated on WP0 C).** SwiftUI and WidgetKit accessory
families (complication, Smart Stack), same data and refresh rules, Handoff or a
universal link to the iPhone. Includes the minimal containing iOS app Apple
requires; it should do nothing else.

**Acceptance for WP3 and WP4 (the calm rules):**
- Shows only what the contract provides: at most 3 stories, with Scale and
  Permanence, or the quiet state. No other screens, no lists beyond that.
- No haptics, sounds, badges, counts, streaks or "new" markers of its own.
- Stale data is shown plainly (for example "Updated yesterday"), never alarming.
- Zero spend: no paid services, no analytics SDKs, one GET to one public file.
- Looks like the rest of the product: soft muted color, generous space, nothing
  that shouts (VISION.md, Look and feel).
- Per reader bars are out of scope: the watch uses the generic `glance.json`.
  A signed in glance would need an auth flow on the watch and is a separate
  owner decision.

**Noticed while here (not watch work).** The scheduler's and Supabase's alert
senders post JSON (`{"text","content"}`) to `ALERT_WEBHOOK`. Slack and Discord
accept that; an ntfy.sh topic will show the raw JSON as the message. If Orion's
ntfy alerts look ugly, send plain text with a `Title` header when the host is
ntfy.sh, in `ops/scheduler/worker.js` and `ops/scheduler/supabase/pg_cron_dispatch.sql`.
