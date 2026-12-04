# Watch companion: decision record

Written 2026-12-04. Owner ask: a watch app companion for Essentialist News on
Apple Watch and Wear OS. "The fleet" means the other AI agents working this repo.

**The full specification is `watch/SPEC.md`. The fleet's work packages are in
its section 15. Read that, not this file.** This file records only the decision
and what is not in the spec.

## Decision

The watch is a glance at the day's essential handful, never a reader: at most 3
stories with Scale and Permanence shown, a "Nothing today" state when nothing
clears the bar, no notifications of its own, no feed. A news reader on the wrist
is the engagement surface `VISION.md` forbids.

## What was built (all tested, no native code)

- `web/data/glance.json`, emitted by `web/tools/build_site.py` (schema 1).
- `watch/glance.schema.json`, `watch/fixtures/` (7 documents, 19 state vectors),
  `watch/tools/` (validator, fixture builder, reference state machine, mockup
  renderer), `watch/mockups/` (21 screens), `app/tests/test_glance.py`.

## What was deliberately not built

Swift and Kotlin apps. No Xcode, Android SDK or devices were available, so the
code could not be compiled or run, and the $0 rule (`VISION.md`) needs an owner
ruling on developer fees (SPEC G0). Ruling: _none yet_. Record it in SPEC 15.1.

## Tier 0 (zero cost, unverified)

`push_send.py` already sends one web push per reader per edition. As I
understand the platforms, installed PWA push mirrors to paired watches on both
platforms. Unverified on real devices; SPEC WP-B covers it.

## Noticed while here (not watch work)

- Alert senders post JSON (`{"text","content"}`) to `ALERT_WEBHOOK`. Slack and
  Discord accept that; an ntfy.sh topic shows the raw JSON. If Orion's ntfy
  alerts look ugly, send plain text with a `Title` header for ntfy hosts in
  `ops/scheduler/worker.js` and `ops/scheduler/supabase/pg_cron_dispatch.sql`.
- Most live events (15 of 18 on 2026-12-04) carry only extractive summaries,
  which suggests the AI summarizer is not running. That is a product quality
  issue worth investigating on its own.
- The Worker was deployed before the `MAX_RETRIES` change; redeploy with
  `npx wrangler deploy` in `ops/scheduler`.
