-- Saved list sharing (Dec 2, 2026, owner ask): a read only link
-- to a reader's saved stories. Two additive pieces, nothing else
-- touched:
--
--   1. slow_news.profiles gains saved_share_token, an unguessable
--      uuid minted per profile. It is deliberately NOT the
--      rss_token: personal RSS files live at rss/{token}.xml in a
--      public repository, so that token is public in practice and
--      must never guard anything else.
--   2. slow_news.shared_saved_list(token) answers a token with
--      that reader's saved story snapshots, newest first, and
--      nothing else: no display name, no email, no counts. It is
--      security definer because saved_stories is owner only under
--      RLS; the token is the whole credential, the same shape as
--      the personal RSS link. An unknown token returns an empty
--      list, never an error that confirms a guess.

alter table slow_news.profiles
  add column if not exists saved_share_token uuid not null
    default gen_random_uuid();

create unique index if not exists profiles_saved_share_token_idx
  on slow_news.profiles (saved_share_token);

create or replace function slow_news.shared_saved_list(token uuid)
returns jsonb
language sql
security definer
set search_path = slow_news
as $$
  select coalesce(
    jsonb_agg(s.snapshot order by s.saved_at desc),
    '[]'::jsonb
  )
  from slow_news.saved_stories s
  join slow_news.profiles p on p.id = s.user_id
  where p.saved_share_token = token;
$$;

revoke all on function slow_news.shared_saved_list(uuid) from public;
grant execute on function slow_news.shared_saved_list(uuid)
  to anon, authenticated;
