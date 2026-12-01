-- Accounts and Pro migration for slow_news (2026-11-30).
--
-- Applied once through the Management API (sb_driver.py), the same
-- route as app/schema.sql. Everything here names slow_news objects
-- only, plus one trigger on auth.users (the standard Supabase pattern
-- the schema's profiles foreign key already anticipates).
--
-- What this adds:
--   1. The profile row the base schema's comment promised: a trigger
--      on auth.users creates slow_news.profiles and a default
--      slow_news.user_preferences row at sign up, so "created on
--      first sign in" is true even if a client never inserts.
--   2. The preference columns the account sync carries beyond the
--      digest shape: timeframe, sort, theme, and the Pro subfilters
--      (regions, subtopics, hide list, languages, lineage floor).
--   3. Digest cadence 'daily' alongside 'threshold' and 'weekly'
--      (owner's scheduling list, 2026-11-30): daily means a digest
--      a day, still only when enough clears the reader's bar.
--   4. Pro, on the fleet's pattern (Language Dash's pro.sql):
--      pro_entitlements holds who has Pro and until when; the owner
--      grants with pro_grant (service role only); the client can
--      only ask about itself through get_my_pro(). No payment
--      wiring: nothing here takes money, by design.
--   5. saved_stories (the account side of saved sync), user_bars
--      (multiple bars: named bar + domains pairs), topic_follows
--      (follow a subject; surfaced by the digest and push runners
--      the day a story on it clears the reader's bar).
--   6. events.regions / events.subtopics, the pipeline tagging
--      columns the Pro subfilters consume.

-- 1. Profile creation on sign up -------------------------------------------

create or replace function slow_news.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = slow_news, public
as $$
begin
  insert into slow_news.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    )
  )
  on conflict (id) do nothing;
  insert into slow_news.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists slow_news_on_auth_user_created on auth.users;
create trigger slow_news_on_auth_user_created
  after insert on auth.users
  for each row execute function slow_news.handle_new_user();

-- Backfill: any auth user who already exists gets their rows too.
insert into slow_news.profiles (id)
select id from auth.users
on conflict (id) do nothing;
insert into slow_news.user_preferences (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- 2. Preference columns -----------------------------------------------------

alter table slow_news.user_preferences
  add column if not exists timeframe text not null default '7d',
  add column if not exists sort_mode text not null default 'significance-desc',
  add column if not exists theme text,
  add column if not exists regions text[] not null default '{}',
  add column if not exists subtopics text[] not null default '{}',
  add column if not exists hidden_terms text[] not null default '{}',
  add column if not exists languages text[] not null default '{}',
  add column if not exists min_lineages int not null default 0
    check (min_lineages >= 0);

-- 3. Cadence: daily joins threshold and weekly ------------------------------

alter table slow_news.user_preferences
  drop constraint if exists user_preferences_digest_cadence_check;
alter table slow_news.user_preferences
  add constraint user_preferences_digest_cadence_check
  check (digest_cadence in ('threshold', 'daily', 'weekly'));

-- 4. Pro --------------------------------------------------------------------

create table if not exists slow_news.pro_entitlements (
  user_id uuid primary key references slow_news.profiles(id) on delete cascade,
  plan text not null default 'pro',
  source text not null default 'manual',
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table slow_news.pro_entitlements enable row level security;
revoke all on slow_news.pro_entitlements from public, anon, authenticated;

-- Grant Pro by hand (SQL editor or any service role caller):
--   select slow_news.pro_grant('<user uuid>', 365, 'manual');
-- A null or non-positive day count grants permanently (until 2100),
-- which is how the owner's own account is set.
create or replace function slow_news.pro_grant(
  p_user_id uuid, p_days int default null, p_source text default 'manual'
)
returns timestamptz
language plpgsql
security definer
set search_path = slow_news, public
as $$
declare
  new_until timestamptz;
begin
  new_until := case
    when p_days is null or p_days <= 0 then timestamptz '2100-01-01 00:00:00+00'
    else greatest(
      coalesce(
        (select until from slow_news.pro_entitlements where user_id = p_user_id),
        now()
      ),
      now()
    ) + make_interval(days => p_days)
  end;
  insert into slow_news.pro_entitlements (user_id, source, until, updated_at)
  values (p_user_id, coalesce(p_source, 'manual'), new_until, now())
  on conflict (user_id) do update
    set source = excluded.source, until = excluded.until,
        updated_at = excluded.updated_at;
  return new_until;
end;
$$;
revoke all on function slow_news.pro_grant(uuid, int, text)
  from public, anon, authenticated;

-- The only question a client may ask: do I have Pro right now?
create or replace function slow_news.get_my_pro()
returns jsonb
language plpgsql
stable
security definer
set search_path = slow_news, public
as $$
declare
  me uuid := auth.uid();
  r slow_news.pro_entitlements%rowtype;
begin
  if me is null then
    return jsonb_build_object('active', false, 'signed_in', false);
  end if;
  select * into r from slow_news.pro_entitlements where user_id = me;
  if not found or r.until <= now() then
    return jsonb_build_object('active', false, 'signed_in', true);
  end if;
  return jsonb_build_object(
    'active', true, 'signed_in', true,
    'until', r.until, 'plan', r.plan, 'source', r.source
  );
end;
$$;
grant execute on function slow_news.get_my_pro() to anon, authenticated;

-- 5. Saved stories, bars, topic follows -------------------------------------

create table if not exists slow_news.saved_stories (
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  event_id text not null,
  snapshot jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table slow_news.saved_stories enable row level security;
grant select, insert, update, delete on slow_news.saved_stories to authenticated;
create policy saved_owner on slow_news.saved_stories
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists slow_news.user_bars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  name text not null,
  noise_floor numeric(3,1) not null default 5.5
    check (noise_floor between 0 and 10),
  domains text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table slow_news.user_bars enable row level security;
grant select, insert, update, delete on slow_news.user_bars to authenticated;
create policy bars_owner on slow_news.user_bars
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists slow_news.topic_follows (
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  topic text not null,
  kind text not null default 'subject'
    check (kind in ('subject', 'subtopic')),
  created_at timestamptz not null default now(),
  -- The last event this follow surfaced for, so the digest and
  -- push runners tell the reader once per story, not every run.
  notified_event_id text,
  primary key (user_id, topic, kind)
);
alter table slow_news.topic_follows enable row level security;
grant select, insert, update, delete on slow_news.topic_follows to authenticated;
create policy topic_follows_owner on slow_news.topic_follows
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 6. Event tagging columns ----------------------------------------------------

alter table slow_news.events
  add column if not exists regions text[] not null default '{}',
  add column if not exists subtopics text[] not null default '{}';
