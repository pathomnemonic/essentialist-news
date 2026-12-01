-- Personalization columns (iteration 21, gap G9).
--
-- NOT YET APPLIED to the shared project. Until it is applied, the
-- personalization settings live on the reader's device only (the
-- web app stores them in localStorage and says so in Settings),
-- and the digest sender reads every column below defensively
-- (row.get with the settled defaults), so a run against the
-- unmigrated table behaves exactly as before this iteration.
--
-- Applying it is one owner-visible step: run this file against
-- the shared Supabase project (schema slow_news), then the
-- account sync mapping in web/js/pro.js can be extended to carry
-- the personalization object beside the other preferences.

alter table slow_news.user_preferences
  add column if not exists digest_background text not null default 'dusk',
  add column if not exists digest_length text not null default 'essentials',
  add column if not exists digest_format text not null default 'list',
  add column if not exists watch_words text[] not null default '{}',
  add column if not exists muted_outlets text[] not null default '{}',
  add column if not exists boosted_outlets text[] not null default '{}',
  add column if not exists subject_bars jsonb not null default '{}',
  add column if not exists pinned_subjects text[] not null default '{}',
  add column if not exists density text not null default 'standard',
  add column if not exists reading_font text not null default 'sans',
  add column if not exists front_page boolean not null default false;
