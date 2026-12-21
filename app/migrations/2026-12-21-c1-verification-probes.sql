-- C1 verification probes (READ-ONLY, for the owner route to run at each phase).
-- Expected values are the pack's (collision-c1 fix pack, 2026-12-20).

-- Step 1, BEFORE Phase 1: expect 132 / 132 / 132 and a union of 7.
select
  (select count(*) from auth.users)                  as auth_users,
  (select count(*) from slow_news.profiles)          as profiles,
  (select count(*) from slow_news.user_preferences)  as prefs;

with activity as (
  select user_id from slow_news.digest_logs
  union select user_id from slow_news.saved_stories
  union select user_id from slow_news.topic_follows
  union select user_id from slow_news.arc_follows
  union select user_id from slow_news.push_subscriptions
  union select user_id from slow_news.pro_entitlements
  union select user_id from slow_news.supporter_entitlements
  union select user_id from slow_news.user_bars
  union select user_id from slow_news.user_preferences
    where domains <> '{}' or subtopics <> '{}' or regions <> '{}'
       or hidden_terms <> '{}' or languages <> '{}'
       or last_digest_at is not null or theme is not null
       or color_scheme is not null
)
select count(*) as activity_union from activity;      -- expect 7

-- Step 2, AFTER Phase 1: must equal the union count above (7).
select count(*) as active_profiles from slow_news.profiles where is_active;

-- After Phase 1: the new trigger exists, and the old one is still there until Phase 4.
select tgname, tgrelid::regclass from pg_trigger
where tgname in ('slow_news_on_profile_created', 'slow_news_on_auth_user_created');

-- After Phase 4: expect only slow_news_on_profile_created.
-- Probes 3, 4 and 6 (isolation, end-to-end signup, anonymous) create test users through
-- the Auth Admin API and are run by hand per the pack; delete the test users afterwards.
