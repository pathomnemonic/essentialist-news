# Accounts and Pro: build report, 2026-11-30

Built in ~/workspace/slow-news, in the same tree as the iteration 13
web leg. Nothing was pushed from this task; the files are staged in
git so the iteration legs' push driver (which builds from the git
index) carries them on its next push.

## API reachability: found and fixed

The schema record's open check was real. slow_news was NOT reachable
through the Supabase API: a REST read with the anon key and an
Accept-Profile of slow_news returned 406 PGRST106, "Only the
following schemas are exposed: public, graphql_public, studybible,
meddaily, language_dash, daybench".

Fix, through the Management API (the sb_driver.py route): PATCH
/v1/projects/replaqmcwynrxclunkck/postgrest. The first attempt used
the field name db_schemas and returned HTTP 200 while changing
nothing; the field that governs exposure is db_schema (singular), a
comma joined string. The second PATCH set it to "public,
graphql_public, studybible, meddaily, language_dash, daybench,
slow_news" and the response confirms slow_news is in. Verified after:
anon GET events with the slow_news profile returns 200; anon GET
profiles returns 401 permission denied, which is correct (the schema
grants profiles to authenticated only).

The web client uses the project's public anon key (retrieved through
the Management API api-keys endpoint), now in web/js/config.js as
SUPABASE_ANON_KEY. The service role key was never recorded or
shipped anywhere.

## Profile creation: trigger, verified end to end

Migration app/migrations/2026-11-30-accounts-pro.sql, applied once
through sb_driver.py and verified by read back (13 slow_news tables,
16 user_preferences columns, the cadence check reading
threshold/daily/weekly, 1 trigger, 3 new functions, 10 policies,
get_my_pro answering over REST, anon denied on saved_stories).

The migration adds slow_news.handle_new_user() with a trigger on
auth.users: every new account gets its profiles row (with its
rss_token) and a default user_preferences row. A backfill did the
same for the project's existing auth users (127 profiles stand
today, the whole fleet's shared auth pool). The client also ensures
the profile on sign in (account.js ensureProfile) as a second route.
Verified end to end with a real throwaway signup: the profile row,
the preferences row, and a non null rss_token all appeared; the
test account was then deleted and confirmed gone (0 left).

One correction the verification caught: profiles has no email
column (id, display_name, rss_token, created_at). The email lives
on the auth user; the digest sender reads addresses through the
Auth Admin API. ensureProfile was fixed to match the real columns
before this report was written.

The same migration adds: user_preferences columns (timeframe,
sort_mode, theme, regions, subtopics, hidden_terms, languages,
min_lineages); the digest_cadence check widened to include "daily";
pro_entitlements with pro_grant() and get_my_pro() on the fleet's
Language Dash pattern (entitlements table with all client grants
revoked, grant callable only by the service role, get_my_pro() the
only client question); saved_stories, user_bars, and topic_follows
tables with owner policies; and regions/subtopics columns on
events for when the pipeline writes rows there.

## Sign in methods on the Account page

web/account.html, reached from the hamburger menu on every page,
wired by web/js/account-page.js over web/js/account.js and
web/js/supabase.js (the fleet's pattern: supabase-js ES module,
db schema slow_news, storage key essentialist-auth):

- Email and password sign up and sign in.
- Email magic link (signInWithOtp).
- Google OAuth (signInWithOAuth provider google).
- Apple OAuth (signInWithOAuth provider apple; the project's Apple
  provider already carries the fleet's client ids).

The page also shows the signed in reader's plan (from get_my_pro)
and their real personal RSS link (profiles.rss_token).

Preference sync ships for every signed in reader: on sign in the
account's user_preferences row is applied over the device stores
(bar, domains, timeframe, sort, theme, digest preferences,
subfilters); device changes flow back up debounced (the feed's
saveSeenState and the Digest page's save both call
noteViewChanged). Signed out behavior is unchanged: everything on
device.

## Gates, and where each one sits

Presentation rule held throughout: a small lock mark on the gated
control only; no banners, no modals, no nagging; free readers see
the control and the lock. account.js decorates every
[data-pro-gate] host with the lock exactly while the reader is not
Pro, and the handlers enforce:

- Domain filtering (Pro): the Domains fieldset in the feed Filters
  (data-pro-gate="domains" in index.html); chip clicks are a no-op
  for free readers.
- Time range selection (Pro): the Timeframe fieldset
  (data-pro-gate="timeframe"); choosing a range without Pro reverts
  the radio to the reader's own window, which for free readers is
  the default week. The "everything so far" choice is one of these
  radios, so it is Pro with the rest.
- Digest topic selection (Pro): the "Domains in my digest" fieldset
  on the Digest page (data-pro-gate="digest-domains"); the chips
  render disabled for free readers.
- Deep archive (Pro): archive day buttons older than the free
  stretch carry the lock and are disabled; the Archive page's note
  states the rule and carries the lock too.
- Full archive search (Pro): the archive search box carries the
  lock and stays disabled until Pro.
- Multiple bars and export (Pro): their Settings sections carry
  the lock (data-pro-gate="bars" / "export") and their controls
  stay disabled; the per story Export button in the Saved view
  carries the lock and stays disabled.

Pro state comes only from get_my_pro(). There is no payment wiring
anywhere: no Stripe, no store products, no checkout. The owner
grants Pro with slow_news.pro_grant(user_id, days, source) from the
service role (null days grants open ended), the same shape as the
fleet's meddaily grant.

## Pro features: state of each

- Digest delivery scheduling: BUILT. Cadences threshold, daily,
  and weekly all live (digest.py's rules plus the new daily rule:
  at most one a day, still only when enough clears the bar). The
  sender app/src/pipeline/digest_send.py reads user_preferences
  joined to auth accounts, plans under the coded 280 per day cap,
  sends through Brevo behind digest.py's injected sender boundary,
  writes digest_logs, stamps last_digest_at, and marks followed
  topic notifications. PLAINLY: actual email sending waits on the
  owner's Brevo account, which does not exist yet. Without
  BREVO_API_KEY the runner says so and writes nothing; that is the
  owner's step.
- Arc resolution push alerts: BUILT AND READY, blocked on keys.
  app/src/pipeline/push_send.py plans pushes for resolved followed
  arcs and followed topic surfaces, sends via pywebpush behind an
  injectable sender, stamps notified_at / notified_event_id, and
  prunes dead subscriptions. The web side is ready: the service
  worker has push and notificationclick handlers, and account.js
  subscribePush() stores the subscription in push_subscriptions.
  No VAPID key pair exists yet, so VAPID_PUBLIC_KEY in config.js is
  empty and the Digest page says plainly that push is not switched
  on. Generating the pair is free and is an owner side step.
- Personal RSS feed: BUILT. app/src/pipeline/rss_gen.py writes
  web/rss/{rss_token}.xml per reader from their preferences and
  the published events; the Account and Digest pages show the
  signed in reader their real link. It runs where
  SUPABASE_SERVICE_ROLE_KEY is placed; without it, it says so and
  writes nothing.
- Deep archive and full archive search: BUILT (above). The free
  stretch is defined plainly as the archive's most recent 30 days
  (ProLogic.FREE_ARCHIVE_DAYS).
- Saved stories synced: BUILT. app.js and saved.js call
  syncSavedStories on every change; account.js upserts snapshots
  to slow_news.saved_stories and deletes rows the device dropped;
  on sign in, remote saves merge into the device store. Pro only,
  per the feature list.
- Follow a topic: BUILT. The subfilter panel's Follow a topic
  chips write slow_news.topic_follows (subjects and subtopics);
  the digest sender and the push runner both surface a followed
  topic the day a story on it clears the reader's bar, once, with
  the notified marks preventing repeats. Arc follows (already in
  the app) now sync to slow_news.arc_follows the same way.
- Export: BUILT. A week (Settings, the stories that cleared the
  reader's bar in the last 7 days) or a single story (Saved view),
  as plain text carrying the score, its parts, the sources differ
  note, and every source link. Pro gated as above.
- Multiple bars: BUILT. slow_news.user_bars with the Settings UI
  to add, apply (sets the feed's bar and domains), and remove.
- Pro subfilters: BUILT, including the pipeline tagging. Regions,
  subtopics within a domain, a hide list, well sourced only
  (minimum independent lineage count), and language selection all
  filter the feed from the panel account.js builds into the
  Filters pop up (#pro-subfilters in index.html). The tagging
  landed safely: app/src/pipeline/tags.py computes regions
  (a place gazetteer over headline and summary, plus agreeing
  national feed homes) and subtopics (per domain keyword rules)
  deterministically, run.py's _event_record now emits both fields,
  and the fixture generator applies the same module, so the served
  data carries the fields (67 of 150 fixture events carry at least
  one tag; an event with no region tag honestly does not match a
  region choice). The taxonomy is mirrored in web/js/config.js
  (REGIONS, SUBTOPICS), marked as a mirror of tags.py.

## Settings structure ruling

Honored. The Digest is its own page (digest.html, now loading
digest.js; the digest form, its cadence including the new daily
option, its channels, and the RSS link live there). Settings
(settings.html, now loading the new settings.js) is separate:
account status, your bars, export, saved stories, appearance, the
introduction, and a pointer to the Digest page. Nothing anywhere
is labeled "Digest settings" as a page or section title.

## Shared files touched (coordination list)

Iteration 13's surfaces, edited minimally:

- web/js/app.js: five small hooks and guards (the account sync
  call inside saveSeenState, saveFollows, and storeSavedStories;
  the domain chip Pro guard; the timeframe Pro guard with radio
  revert; the subfilter pass inside render; one state changed
  listener that re-renders). One edit briefly clipped the markSeen
  signature; it was restored immediately and node --check plus the
  full test suites verify the file.
- web/index.html: account.css and the pro/supabase/account script
  tags; the Account menu link; data-pro-gate on the Domains and
  Timeframe fieldsets; the #pro-subfilters container inside the
  Filters pop up.
- web/settings.html: account scripts and css, the Account menu
  link, the live account status line, and the bars, export, and
  saved sections.
- web/digest.html: account scripts and css, the Account menu link,
  the daily cadence radio, the gated domains fieldset with its
  error line, the push note element, digest.js in place of
  settings.js, and the accounts wording corrected (accounts are
  live now).
- web/js/settings.js: rewritten for the Settings page (the digest
  form's logic moved to the new web/js/digest.js, which uses
  Filters' own initialDigestDomains and digestDomainsError).
- web/archive.html and web/js/archive.js: account scripts, the
  Account link, the deep archive note and search box; the day gate
  and Pro search in the script.
- web/saved.html and web/js/saved.js: account scripts, the Account
  link, the sync hook, and the per story export button.
- web/about.html: the Account menu link only.
- web/js/config.js: REGIONS and SUBTOPICS mirrors, SUPABASE_URL,
  SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY.
- web/sw.js: shell v16 (account.html, css/account.css, and the new
  scripts added) plus the push handlers.
- web/tools/smoke_test.py: markers moved and added for the split
  and the new surfaces; the sw.js marker follows the version bump.
- web/tools/make_fixture.py: fixture events gain regions and
  subtopics from the pipeline's tags module; web/data regenerated
  (fixture feed, feed, archive, stats) with the fields.
- app/src/pipeline/run.py and digest.py: the tag fields on the
  event record; the daily cadence rule.

New files: app/migrations/2026-11-30-accounts-pro.sql,
app/src/pipeline/tags.py, accounts_io.py, digest_send.py,
push_send.py, rss_gen.py, app/tests/test_tags.py,
app/tests/test_accounts_pipeline.py, web/account.html,
web/css/account.css, web/js/pro.js, web/js/supabase.js,
web/js/account.js, web/js/account-page.js, web/js/digest.js,
web/tests/pro.test.mjs, and this report.

## Tests

- Pipeline pytest: 119 passed (three consecutive clean runs; one
  earlier run showed a single failure that did not recur and did
  not come from the new tests).
- Web node tests: 80 passed (68 filters + 12 new pro tests:
  gates, subfilter matching, archive recency, the prefs mapping
  round trip, export, week selection).
- Smoke test: all checks passed, including the new account,
  digest, pro, and archive markers.
- The three runners (digest_send, push_send, rss_gen) were run
  with no keys present: each stops plainly, sends nothing, and
  writes nothing.
- Database read backs: the migration's objects, the PostgREST
  exposure, get_my_pro over REST, and the signup trigger test
  described above.

## Addendum, 2026-11-30 (10:49 PM ruling): depth gates removed, Supporter added

The owner rejected depth based monetization the evening this
shipped: the archive is not detailed enough to charge for, and
competitor scale depth would take compute we do not have; the same
goes for search and arcs as depth. Monetization rides on
personalization and delivery over the centrally scored events.

Removed:
- The deep archive gate. ProLogic.FREE_ARCHIVE_DAYS and
  archiveDayFree are gone from web/js/pro.js; archive.js no longer
  locks older day buttons (every day opens, no lock span);
  account.js's archiveDayLocked is removed; archive.html's note
  now reads "The whole archive is open to everyone, for as far
  back as it goes." and neither it nor the search box carries a
  data-pro-gate.
- The full archive search gate. The search input is never
  disabled; it works signed out, free, Pro, or Supporter.

Everything else stands as built above: the domains, timeframe,
and digest topic gates; digest scheduling; arc alerts and follow
a topic over centrally scored events; personal RSS; saved sync;
export; multiple bars; the subfilters.

Added: Supporter, the patron account state beside Pro.
app/migrations/2026-11-30-supporter.sql mirrors the Pro pattern:
slow_news.supporter_entitlements (RLS on, all client grants
revoked), supporter_grant(uuid, int, text) callable only by the
service role (it also performs pro_grant for the same span,
because Supporter includes Pro), and get_my_supporter() as the
only client question. Applied once through sb_driver.py and
verified by read back: the table exists with RLS on, both
functions exist, get_my_supporter is granted to anon and
authenticated, supporter_grant has no client grants, and an anon
REST call to get_my_supporter answers {active: false,
signed_in: false}. The web side reads it in account.js
(state.supporter, fetched beside get_my_pro); ProLogic.accountPlan
names the plan (supporter wins the label, then pro, then free);
the Account page shows "Supporter — Pro included. Thank you for
keeping the feed free for everyone." and the Settings account line
shows "Plan: Supporter (Pro included)." No payment wiring, exactly
like Pro.

Gates after this addendum: web node tests 81 passed (the archive
recency test was replaced by a not gated assertion, and an
account plan test was added); smoke test all checks passed
(markers updated: pro.js now pins accountPlan, account.js pins
get_my_supporter). All files staged in git; nothing pushed.
