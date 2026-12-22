# C1: active-profile gate, built from the settled pack (nothing applied)

Source: `collision-c1-essentialist-trigger-fix-pack.md` (Orion's workspace, 2026-12-20). All six steps of the settled design are in this branch; the two SQL phases are files, not applied.

## What changed
| Pack step | Where |
|---|---|
| 1-3 flag, 7-user backfill, schema-local prefs trigger | `app/migrations/2026-12-21-c1-active-profiles.sql` (Phase 1) |
| 4 client claim | `ProLogic.claimProfile` in `web/js/pro.js`; `ensureProfile()` in `account.js` now calls it |
| 5 pipeline gate | `active_user_ids(rest)` in `accounts_io.py` (the one shared helper the pack asks for), used by `digest_send.plan_run` and `push_send.plan_pushes`; `rss_gen` queries `profiles?...&is_active=eq.true` |
| 6 drop the global trigger | `app/migrations/2026-12-21-c1-drop-auth-trigger.sql` (Phase 4). `handle_new_user()` is left in place |

## Behaviour
- The claim inserts an active profile, or flips an existing inactive one to active and refreshes the display name from the user's metadata. An already-active row gets no write.
- If the `is_active` column does not exist yet (web shipped before Phase 1), the client falls back to reading the row and claims nothing, so sign-in cannot break from shipping order.
- The pipeline fails closed: if the active-profile lookup raises, the run stops and nothing is sent. An inactive profile is never a digest or push candidate; RSS is written only for active profiles (stale feeds for the rest are removed by the existing sweep).
- Essentialist never signs in anonymously, so the claim cannot activate an anonymous session.

## Order to apply
1. Phase 1 SQL (owner route), then pack verification steps 1-2 (expect 7 active).
2. Land the web client and pipeline from this branch (the pipeline needs the column, so it must follow Phase 1).
3. Pack steps 4-6 verification (end-to-end signup, plan_run before and after).
4. Phase 4 SQL, then the isolation and anonymous probes (pack steps 3 and 6).

## Differences from the pack's SQL, deliberately small
`add column if not exists` and `drop trigger if exists slow_news_on_profile_created` before the create, so a re-run is harmless. Nothing else is changed.

## Checks I did
- Every table that references `slow_news.profiles` is in the pack's activity union (digest_logs, saved_stories, topic_follows, arc_follows, push_subscriptions, pro_entitlements, supporter_entitlements, user_bars, user_preferences), so the backfill misses no activity table. All columns the union names exist in the repo's migrations.
- The `profiles_owner` RLS policy (`for all`, own row) already lets the client insert or update its own row, so the claim needs no policy change.
- Both SQL files parse (5 and 1 statements, pglast). They were NOT run: there is no Postgres here, and the 7-row backfill count is the pack's live figure, not something I could verify.
- Tests: Python 350 pass (new: inactive profile is never a digest or push candidate, failed lookup sends nothing, RSS queries only active profiles); web 230 pass with the one known red test (built feed lineage, which turns green after the next run with the lineage fix). Six new claim tests in `pro.test.mjs`, one of which caught a synchronous-throw bug that is fixed.

## Not covered by me
The pack's live verification probes (signup through Essentialist, anonymous and other-app isolation, plan_run dry runs) need the live project and are the owner route's. The digest mailer (L2) and the BREVO secrets (L3) are untouched.

## Outcome (recorded 2026-12-22): C1 closed
Applied live by Orion, phase by phase, each checked against the pack before the next:
- Phase 1: before probes 132 / 132 / 132 and a union of 7; after, 7 active (equal to the union), totals unchanged, new profile trigger present, old auth trigger untouched.
- Landing: patches on main as 51522746 (pipeline gate, SQL files, probes, tests) and f64eab78 (client claim, shell v53). Served site confirmed on shell v53 with claimProfile. A pipeline run containing the gate ran green through RSS, digests and push.
- plan_run live dry run: candidate set exactly the 7 active profiles; widened pool would plan exactly the 125 inactive ones.
- Phase 4: `slow_news_on_auth_user_created` dropped. Post-drop probes: a fresh email signup and an anonymous signup create no slow_news rows; a claimed profile lands active with its default preferences row. Counts still 132 / 132 / 7 active; probe rows cleaned up.

Left on purpose: `slow_news.handle_new_user()` stays as the rollback path for one release (rollback is the one-line create trigger in `2026-12-21-c1-drop-auth-trigger.sql`); drop it in a later cleanup. The ~125 inactive rows are kept and heal through the claim if their owners open Essentialist. Any new script that reads profiles or user_preferences must use `active_user_ids`.
