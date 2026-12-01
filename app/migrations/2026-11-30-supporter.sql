-- Supporter: the patron account state beside Pro (owner ruling,
-- 2026-11-30, 10:49 PM MST). Depth based monetization was rejected
-- the same ruling; monetization rides on personalization and
-- delivery over the centrally scored events, and Supporter sits on
-- top of that ladder as patronage: it includes Pro, gates nothing
-- extra, and exists so readers who want to keep the feed free and
-- ad free for everyone have a state to hold.
--
-- Same representation pattern as Pro (2026-11-30-accounts-pro.sql):
-- an entitlements table with all client grants revoked, a grant
-- function callable only by the service role, and a get_my_*()
-- function as the only question a client may ask. No payment
-- wiring: the owner grants by hand, exactly like pro_grant.

create table if not exists slow_news.supporter_entitlements (
  user_id uuid primary key references slow_news.profiles(id) on delete cascade,
  source text not null default 'manual',
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table slow_news.supporter_entitlements enable row level security;
revoke all on slow_news.supporter_entitlements from public, anon, authenticated;

-- Grant Supporter by hand (SQL editor or any service role caller):
--   select slow_news.supporter_grant('<user uuid>', 365, 'manual');
-- A null or non-positive day count grants permanently (until 2100).
-- Granting Supporter also grants Pro for the same span, because
-- Supporter includes Pro.
create or replace function slow_news.supporter_grant(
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
        (select until from slow_news.supporter_entitlements where user_id = p_user_id),
        now()
      ),
      now()
    ) + make_interval(days => p_days)
  end;
  insert into slow_news.supporter_entitlements (user_id, source, until, updated_at)
  values (p_user_id, coalesce(p_source, 'manual'), new_until, now())
  on conflict (user_id) do update
    set source = excluded.source, until = excluded.until,
        updated_at = excluded.updated_at;
  perform slow_news.pro_grant(p_user_id, p_days, p_source);
  return new_until;
end;
$$;
revoke all on function slow_news.supporter_grant(uuid, int, text)
  from public, anon, authenticated;

-- The only question a client may ask: am I a Supporter right now?
create or replace function slow_news.get_my_supporter()
returns jsonb
language plpgsql
stable
security definer
set search_path = slow_news, public
as $$
declare
  me uuid := auth.uid();
  r slow_news.supporter_entitlements%rowtype;
begin
  if me is null then
    return jsonb_build_object('active', false, 'signed_in', false);
  end if;
  select * into r from slow_news.supporter_entitlements where user_id = me;
  if not found or r.until <= now() then
    return jsonb_build_object('active', false, 'signed_in', true);
  end if;
  return jsonb_build_object(
    'active', true, 'signed_in', true,
    'until', r.until, 'source', r.source
  );
end;
$$;
grant execute on function slow_news.get_my_supporter() to anon, authenticated;
