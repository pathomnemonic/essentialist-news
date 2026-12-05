-- Stripe billing for Pro (PROPOSED 2026-12-05; NOT applied). Run once, by the owner or Orion
-- through the same route as the accounts migration, after reading it. Everything here is
-- additive and uses the existing slow_news.pro_entitlements and pro_grant.

create table if not exists slow_news.stripe_customers (
  customer_id text primary key,
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists slow_news.stripe_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);
alter table slow_news.stripe_customers enable row level security;
alter table slow_news.stripe_events enable row level security;
revoke all on slow_news.stripe_customers, slow_news.stripe_events from public, anon, authenticated;

create or replace function slow_news.stripe_link_customer(p_customer text, p_user uuid)
returns void language sql security definer set search_path = slow_news, public as $$
  insert into slow_news.stripe_customers (customer_id, user_id)
  values (p_customer, p_user)
  on conflict (customer_id) do update set user_id = excluded.user_id;
$$;

-- Idempotent by event id: a Stripe retry never extends Pro twice.
create or replace function slow_news.stripe_grant(p_event_id text, p_customer text, p_days int)
returns timestamptz language plpgsql security definer set search_path = slow_news, public as $$
declare uid uuid; fresh int;
begin
  insert into slow_news.stripe_events (event_id) values (p_event_id) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 0 then return null; end if;
  select user_id into uid from slow_news.stripe_customers where customer_id = p_customer;
  if uid is null then
    -- Invoice arrived before the checkout event: let Stripe retry once the link exists.
    delete from slow_news.stripe_events where event_id = p_event_id;
    raise exception 'unknown stripe customer %', p_customer;
  end if;
  return slow_news.pro_grant(uid, p_days, 'stripe');
end $$;

create or replace function slow_news.stripe_revoke(p_event_id text, p_customer text)
returns void language plpgsql security definer set search_path = slow_news, public as $$
declare uid uuid; fresh int;
begin
  insert into slow_news.stripe_events (event_id) values (p_event_id) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 0 then return; end if;
  select user_id into uid from slow_news.stripe_customers where customer_id = p_customer;
  if uid is not null then
    update slow_news.pro_entitlements set until = now(), updated_at = now()
     where user_id = uid and source = 'stripe';
  end if;
end $$;

revoke all on function slow_news.stripe_link_customer(text, uuid), slow_news.stripe_grant(text, text, int),
  slow_news.stripe_revoke(text, text) from public, anon, authenticated;
grant execute on function slow_news.stripe_link_customer(text, uuid), slow_news.stripe_grant(text, text, int),
  slow_news.stripe_revoke(text, text) to service_role;
