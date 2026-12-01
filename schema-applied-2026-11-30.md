# slow_news schema applied to the live project, 2026-11-30

Project: replaqmcwynrxclunkck, the shared Supabase project. Applied through the Management API with ~/workspace/daybench-tools/sb_driver.py, the same route used for the daybench membership application earlier today. The owner directed this wiring himself on 2026-11-30 after taking the owner only steps off his own plate.

## The file, and the audit before applying

The schema file lives at ~/workspace/slow-news/app/schema.sql (the app folder holds it directly; there is no supabase subfolder in this project). It was read in full before anything ran. What it contains:

1. One new schema, slow_news, and nine tables inside it: articles, events, story_arcs, pending_clusters, profiles, user_preferences, arc_follows, push_subscriptions, digest_logs.
2. Every create, alter, grant, and policy statement names slow_news objects only. Nothing in the file creates, alters, or drops anything in public, language_dash, meddaily, studybible, daybench, or any other schema.
3. The only statements with the word drop are three `drop constraint if exists` lines on slow_news tables (articles, events, story_arcs), each immediately followed by re adding that same foreign key. They are the file's way of fixing forward references once both tables exist, guarded so they are safe, and they touch nothing outside slow_news. There is no drop table, no drop schema, and no truncate anywhere in the file.
4. One reference reaches outside slow_news: slow_news.profiles.id is a foreign key to auth.users(id), with delete cascade. That is the standard Supabase pattern for mirroring sign in accounts. It reads the auth table as a reference target and alters no auth object.
5. Row level security is enabled on all nine tables, with public read policies on published events and on story arcs, owner only policies on the five user tables, and no policies at all on articles and pending_clusters, which makes those two pipeline only, reachable solely by the service role.

The audit passed, so the file was applied as written, exactly once.

## State read before applying

slow_news held zero tables. The other schemas matched the expected counts exactly: public 47, language_dash 46, meddaily 11, studybible 3, daybench 8.

## What was applied

The whole file ran once through the Management API and completed with HTTP 201 and no errors. No project level configuration was touched: no auth config, no API config, nothing outside the slow_news schema.

## Verification, read back from the live project after applying

1. All nine tables exist in slow_news: arc_follows, articles, digest_logs, events, pending_clusters, profiles, push_subscriptions, story_arcs, user_preferences.
2. Row level security is on for all nine tables, confirmed from the catalog for each one.
3. All seven policies are present as the file specifies: events_public_read and arcs_public_read (select, to anon and authenticated), profiles_owner, prefs_owner, follows_owner, and push_owner (all commands, owner only), and digest_logs_owner_read (select, owner only).
4. All nine foreign keys are in place, including the three fixed forward references (articles to events, events to story_arcs, story_arcs back to events) and profiles to auth.users.
5. The other schemas are untouched, with table counts identical to the reads taken before applying: public 47, language_dash 46, meddaily 11, studybible 3, daybench 8.

## What this gives the coming accounts work

Reader accounts: slow_news.profiles is the account table. One row per reader, keyed by the Supabase Auth user id, holding a display name and a personal rss_token created with the row. One honest gap to know before wiring sign up: the file's comment says the profile row is created on first sign in, but the schema defines no trigger and no function that creates it. The accounts work must insert the profiles row itself as part of the sign in flow, or add that trigger as its own small migration.

Preferences: slow_news.user_preferences holds one row per reader with everything the product asks about: noise_floor (the reader's significance bar, default 5.5), domains, min_stories_per_digest (default 5), email_enabled, push_enabled, and digest_cadence, which is either threshold (send when enough new stories clear the bar) or weekly. It also holds last_digest_at, the stamp of the last digest sent.

Digest subscriptions: there is no separate subscription table, by design. Being subscribed is the state of the user_preferences row: email_enabled says whether, digest_cadence says when, and the bar, domains, and minimum story count say what qualifies. slow_news.push_subscriptions holds web push endpoints for readers who turn push on, and slow_news.arc_follows holds which story arcs a reader follows, with a notified_at stamp per follow.

What the digest sender will read and write: for each reader with email_enabled on, it reads their user_preferences row joined to profiles, then reads published rows from slow_news.events at or above that reader's noise_floor within their domains, plus followed arc updates from arc_follows. After sending, it writes one row per send to slow_news.digest_logs (channel, the event ids sent, story count, the provider message id, and a status that includes skipped_cap for the daily cap) and updates last_digest_at on the preferences row. The sender runs on the service role, which bypasses row level security, so it can read across readers; the pipeline tables articles and pending_clusters stay invisible to every client role.

One configuration note for the accounts work, recorded here and not changed by this task: a read of the project's API config through the driver shows db_schemas as null and the extra search path as public, extensions. Before the web client is wired to slow_news, confirm the schema is reachable through the API the same way the other app schemas are reached. This task changed no project level config, per its scope of touching the slow_news schema only.

## One record still to update

The header comment of ~/workspace/slow-news/app/schema.sql still says the schema is to be applied manually when the owner is ready, at a Phase 2 gate. The live project is now ahead of that comment. The file was left untouched here, the same as the membership precedent; the applied note belongs in that header when the next schema record edit lands.
