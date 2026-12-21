-- C1 fix, Phase 1 (PROPOSED, NOT APPLIED). Source: the C1 fix pack
-- (collision-c1-essentialist-trigger-fix-pack.md, 2026-12-20), settled design.
--
-- Why: the global trigger slow_news_on_auth_user_created writes a profile and
-- a preferences row for every signup in the shared auth pool (132 rows, 7
-- genuine Essentialist users). A row's existence is not a reader. This phase
-- adds the activation flag, backfills exactly the users with recorded
-- Essentialist activity, and moves preference-row creation inside the schema.
-- Safe with today's client and trigger still live. Run the pack's
-- verification steps 1 and 2 around it (expect 7 active).

alter table slow_news.profiles
  add column if not exists is_active boolean not null default false;

update slow_news.profiles p set is_active = true
where p.id in (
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
);

create or replace function slow_news.ensure_preferences_for_profile()
returns trigger
language plpgsql
security definer
set search_path to 'slow_news', 'public'
as $fn$
begin
  insert into slow_news.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$fn$;

drop trigger if exists slow_news_on_profile_created on slow_news.profiles;
create trigger slow_news_on_profile_created
  after insert on slow_news.profiles
  for each row execute function slow_news.ensure_preferences_for_profile();
