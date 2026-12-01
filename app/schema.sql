-- The product's schema in the shared Supabase project.
-- Internal identifier: the schema name `slow_news` does NOT change with the
-- product name. Apply manually when the owner is ready (Phase 2 gate); the
-- pipeline runs on local files until then.
--
-- Conventions: uuid ids, timestamptz, RLS on every table. Pipeline writes go
-- through a service-role connection from GitHub Actions (never shipped to
-- clients). Clients use anon/authenticated roles only.

create schema if not exists slow_news;
grant usage on schema slow_news to anon, authenticated;

-- One row per source article seen, kept 90 days then pruned.
create table if not exists slow_news.articles (
  id uuid primary key default gen_random_uuid(),
  event_id uuid,  -- FK to events added below, once events exists
  source_name text not null,
  source_feed text not null,
  url text not null unique,
  title text not null,
  guid text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  raw_summary text,
  extracted_text text,
  is_primary_link boolean not null default false
);

-- One row per clustered real-world event. The product's core object.
create table if not exists slow_news.events (
  id uuid primary key default gen_random_uuid(),
  story_arc_id uuid,
  headline text not null,
  consensus_summary text not null,
  sources_differ jsonb,  -- list of {type, text} entries; type in fact/framing/interpretation/forecast
  summary_kind text not null default 'llm' check (summary_kind in ('llm','extractive')),
  scale numeric(3,1) not null check (scale between 0 and 10),
  permanence numeric(3,1) not null check (permanence between 0 and 10),
  composite numeric(3,1) not null check (composite between 0 and 10),
  pre_score numeric(3,1),
  score_flags text[] not null default '{}',
  domains text[] not null default '{}',
  scored_by text not null,
  source_count int not null default 0,
  score_history jsonb not null default '[]',  -- [{at, scale, permanence, composite}], newest last, capped at 12
  status text not null default 'published'
    check (status in ('pending','published','held','rejected')),
  first_seen_at timestamptz not null default now(),
  event_date timestamptz not null
);
create index if not exists events_composite_idx on slow_news.events (composite desc, event_date desc);

-- Persistent threads across weeks/months.
-- status is the arc lifecycle, computed in code from event timing:
-- developing, stalled, resolved (judged by the arc synthesis), faded.
create table if not exists slow_news.story_arcs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null,
  domains text[] not null default '{}',
  status text not null default 'developing'
    check (status in ('developing','stalled','resolved','faded')),
  still_unknown text[] not null default '{}',  -- open questions, from the arc synthesis
  what_would_resolve text,                     -- the observable outcome that closes the story
  resolved_at timestamptz,
  resolution_summary text,              -- filled when a decisive milestone closes the arc
  resolution_note text,                 -- one line on what early coverage got wrong or right
  headline_event_id uuid,               -- FK to events added below; the arc's headline event
  score_history jsonb not null default '[]',  -- the headline event's score history, newest last, capped at 12
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Fix the forward references now that events and story_arcs exist.
alter table slow_news.articles drop constraint if exists articles_event_id_fkey;
alter table slow_news.articles add constraint articles_event_id_fkey
  foreign key (event_id) references slow_news.events(id) on delete set null;
alter table slow_news.events drop constraint if exists events_story_arc_id_fkey;
alter table slow_news.events add constraint events_story_arc_id_fkey
  foreign key (story_arc_id) references slow_news.story_arcs(id) on delete set null;
alter table slow_news.story_arcs drop constraint if exists story_arcs_headline_event_id_fkey;
alter table slow_news.story_arcs add constraint story_arcs_headline_event_id_fkey
  foreign key (headline_event_id) references slow_news.events(id) on delete set null;
create index if not exists events_arc_idx on slow_news.events (story_arc_id);

-- Clusters waiting for LLM capacity (the resumable pending queue, DB side).
create table if not exists slow_news.pending_clusters (
  cluster_id text primary key,
  payload jsonb not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

-- Users mirror Supabase Auth; profile row created on first sign-in.
create table if not exists slow_news.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  rss_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now()
);

create table if not exists slow_news.user_preferences (
  user_id uuid primary key references slow_news.profiles(id) on delete cascade,
  noise_floor numeric(3,1) not null default 5.5 check (noise_floor between 0 and 10),
  min_stories_per_digest int not null default 5 check (min_stories_per_digest >= 1),
  domains text[] not null default '{}',
  email_enabled boolean not null default true,
  push_enabled boolean not null default false,
  digest_cadence text not null default 'threshold'
    check (digest_cadence in ('threshold','weekly')),
  last_digest_at timestamptz
);

create table if not exists slow_news.arc_follows (
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  story_arc_id uuid not null references slow_news.story_arcs(id) on delete cascade,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (user_id, story_arc_id)
);

create table if not exists slow_news.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists slow_news.digest_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  channel text not null check (channel in ('email','push','rss')),
  event_ids uuid[] not null,
  story_count int not null,
  provider_message_id text,
  status text not null default 'sent' check (status in ('queued','sent','failed','skipped_cap')),
  created_at timestamptz not null default now()
);
create index if not exists digest_logs_user_idx on slow_news.digest_logs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row-Level Security. Enabled on every table.
-- ---------------------------------------------------------------------------
alter table slow_news.articles enable row level security;
alter table slow_news.events enable row level security;
alter table slow_news.story_arcs enable row level security;
alter table slow_news.pending_clusters enable row level security;
alter table slow_news.profiles enable row level security;
alter table slow_news.user_preferences enable row level security;
alter table slow_news.arc_follows enable row level security;
alter table slow_news.push_subscriptions enable row level security;
alter table slow_news.digest_logs enable row level security;

-- Public read: published events and all arcs. No client writes.
grant select on slow_news.events, slow_news.story_arcs to anon, authenticated;
create policy events_public_read on slow_news.events
  for select to anon, authenticated using (status = 'published');
create policy arcs_public_read on slow_news.story_arcs
  for select to anon, authenticated using (true);

-- articles and pending_clusters: no policies at all. With RLS on, only the
-- service role (which bypasses RLS) can touch them. Pipeline-only by design.

-- The account-side runners (digest, push, personal RSS) reach every
-- slow_news table through PostgREST as service_role. RLS bypass does
-- not substitute for schema usage and table privileges; the original
-- application of this schema granted service_role nothing and every
-- runner call failed with 42501 until these grants were applied live
-- on 2026-12-01.
grant usage on schema slow_news to service_role;
grant select, insert, update, delete on all tables in schema slow_news to service_role;
grant usage, select on all sequences in schema slow_news to service_role;

-- Owner-only user tables.
grant select, insert, update, delete on
  slow_news.profiles, slow_news.user_preferences, slow_news.arc_follows,
  slow_news.push_subscriptions to authenticated;
grant select on slow_news.digest_logs to authenticated;

create policy profiles_owner on slow_news.profiles
  for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy prefs_owner on slow_news.user_preferences
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy follows_owner on slow_news.arc_follows
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy push_owner on slow_news.push_subscriptions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy digest_logs_owner_read on slow_news.digest_logs
  for select to authenticated using (auth.uid() = user_id);
