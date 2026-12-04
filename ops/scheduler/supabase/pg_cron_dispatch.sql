-- Hourly watchdog that dispatches the pipeline from inside Supabase, so the
-- six hour cadence does not depend on GitHub's delayed cron.
--
-- Target: shared project replaqmcwynrxclunkck. Everything lives in a
-- dedicated schema, `ops`, which is NOT exposed through the REST API and is
-- locked to anon and authenticated. The `slow_news` schema is not touched.
--
-- Run this file in the SQL editor (or via the Management API) once. It is
-- idempotent: running it again replaces the functions and the cron job.
--
-- BEFORE the job can succeed, store the GitHub token in Vault (step A below).
-- The token never appears in this file.
--
-- Behaviour, each hour at :07:
--   1. Resolve the status of earlier dispatch requests (GitHub answers 204).
--   2. Skip if a dispatch succeeded in the last 5 hours, or one is in flight.
--   3. Otherwise POST workflow_dispatch for pipeline.yml (mode=live).
--   4. If nothing has succeeded for 7 hours, send an alert to the optional
--      Vault secret `alert_webhook` (at most once every 3 hours). With no
--      webhook set, the alert is just a row in ops.dispatch_log.
-- A failed dispatch is retried at the next tick (within the hour), so the
-- gap between dispatches stays about 5 to 6 hours. The pipeline workflow's
-- own `concurrency: group: pipeline` queues any overlap with other triggers.

------------------------------------------------------------------------
-- 0. Extensions (pg_cron and pg_net may need enabling in the dashboard:
--    Database, Extensions). Vault is on by default.
------------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault;

------------------------------------------------------------------------
-- 1. Schema, log table, alert state
------------------------------------------------------------------------
create schema if not exists ops;
revoke all on schema ops from public, anon, authenticated;

create table if not exists ops.dispatch_log (
  id           bigint generated always as identity primary key,
  requested_at timestamptz not null default now(),
  request_id   bigint,
  status_code  int,
  note         text,
  resolved_at  timestamptz
);
create index if not exists dispatch_log_requested_at on ops.dispatch_log (requested_at desc);

create table if not exists ops.alert_state (
  id         boolean primary key default true check (id),
  last_alert timestamptz
);
insert into ops.alert_state (id) values (true) on conflict do nothing;

alter table ops.dispatch_log enable row level security;
alter table ops.alert_state  enable row level security;
revoke all on ops.dispatch_log, ops.alert_state from public, anon, authenticated;

------------------------------------------------------------------------
-- 2. Resolve the outcome of earlier requests from pg_net's response table
--    (pg_net keeps responses for about 6 hours; ticks are hourly).
------------------------------------------------------------------------
create or replace function ops.resolve_dispatches()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update ops.dispatch_log d
     set status_code = r.status_code,
         note        = coalesce(r.error_msg,
                                case when r.status_code <> 204
                                     then 'HTTP ' || r.status_code || ': ' || left(coalesce(r.content, ''), 300)
                                end),
         resolved_at = now()
    from net._http_response r
   where d.request_id = r.id
     and d.resolved_at is null;
end;
$$;

------------------------------------------------------------------------
-- 3. Optional alert, rate limited. Silent no-op without an alert_webhook.
------------------------------------------------------------------------
create or replace function ops.alert(p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hook text;
  v_last timestamptz;
  v_target text;
  v_body jsonb;
begin
  select last_alert into v_last from ops.alert_state where id;
  if v_last is not null and v_last > now() - interval '3 hours' then
    return;
  end if;
  update ops.alert_state set last_alert = now() where id;
  insert into ops.dispatch_log (note) values ('ALERT: ' || p_text);

  select decrypted_secret into v_hook
    from vault.decrypted_secrets where name = 'alert_webhook';
  if v_hook is not null then
    -- ntfy renders a generic JSON body as raw text, and a pg_net body
    -- is always jsonb, so for an ntfy webhook use ntfy's JSON
    -- publishing: POST to the server root with the topic (the webhook
    -- URL's last path segment) and a title inside the body. Other
    -- webhooks keep the {text, content} body posted to the URL itself.
    if v_hook like '%ntfy%' then
      v_target := regexp_replace(v_hook, '^(https?://[^/]+).*$', '\1');
      v_body := jsonb_build_object(
        'topic', regexp_replace(v_hook, '^.*/([^/]+)/?$', '\1'),
        'title', 'Essentialist scheduler',
        'message', p_text
      );
    else
      v_target := v_hook;
      v_body := jsonb_build_object('text', p_text, 'content', p_text);
    end if;
    perform net.http_post(
      url     := v_target,
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body    := v_body
    );
  end if;
end;
$$;

------------------------------------------------------------------------
-- 4. The dispatcher. p_force skips the 5 hour gap (for a manual kick).
------------------------------------------------------------------------
create or replace function ops.dispatch_pipeline(p_force boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_repo     constant text := 'pathomnemonic/essentialist-news';
  c_workflow constant text := 'pipeline.yml';
  c_ref      constant text := 'main';
  c_min_gap  constant interval := interval '5 hours';
  c_stale    constant interval := interval '7 hours';
  v_token    text;
  v_req      bigint;
begin
  perform ops.resolve_dispatches();
  delete from ops.dispatch_log where requested_at < now() - interval '30 days';

  -- Staleness alert is independent of whether we dispatch this tick. It
  -- only counts once this job has been running longer than the limit, so a
  -- fresh install does not alert before it has had a chance to succeed.
  if not exists (select 1 from ops.dispatch_log
                  where status_code = 204 and requested_at > now() - c_stale)
     and exists (select 1 from ops.dispatch_log
                  where requested_at < now() - c_stale) then
    perform ops.alert('Essentialist News: no successful pipeline dispatch from Supabase for over 7 hours. Check ops.dispatch_log and the GitHub token.');
  end if;

  if not p_force then
    if exists (select 1 from ops.dispatch_log
                where status_code = 204 and requested_at > now() - c_min_gap) then
      return 'skipped: successful dispatch within 5 hours';
    end if;
    if exists (select 1 from ops.dispatch_log
                where request_id is not null and resolved_at is null
                  and requested_at > now() - interval '10 minutes') then
      return 'skipped: request in flight';
    end if;
  end if;

  select decrypted_secret into v_token
    from vault.decrypted_secrets where name = 'github_dispatch_token';
  if v_token is null then
    insert into ops.dispatch_log (note) values ('error: Vault secret github_dispatch_token is missing');
    return 'error: token missing';
  end if;

  select net.http_post(
           url     := 'https://api.github.com/repos/' || c_repo
                      || '/actions/workflows/' || c_workflow || '/dispatches',
           headers := jsonb_build_object(
                        'Authorization', 'Bearer ' || v_token,
                        'Accept', 'application/vnd.github+json',
                        'X-GitHub-Api-Version', '2022-11-28',
                        'User-Agent', 'essentialist-news-supabase-dispatch',
                        'Content-Type', 'application/json'),
           body    := jsonb_build_object('ref', c_ref,
                        'inputs', jsonb_build_object('mode', 'live')),
           timeout_milliseconds := 10000)
    into v_req;

  insert into ops.dispatch_log (request_id, note)
  values (v_req, case when p_force then 'forced' end);
  return 'dispatched request ' || v_req;
end;
$$;

revoke all on function ops.resolve_dispatches()      from public, anon, authenticated;
revoke all on function ops.alert(text)               from public, anon, authenticated;
revoke all on function ops.dispatch_pipeline(boolean) from public, anon, authenticated;

------------------------------------------------------------------------
-- 5. The hourly job (replaced if it already exists)
------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'essentialist-pipeline-dispatch') then
    perform cron.unschedule('essentialist-pipeline-dispatch');
  end if;
  perform cron.schedule('essentialist-pipeline-dispatch', '7 * * * *',
                        $job$select ops.dispatch_pipeline()$job$);
end;
$$;

------------------------------------------------------------------------
-- A. STORE THE TOKEN (run once, separately, with the real value; do not
--    commit it anywhere). Fine-grained GitHub token, repo
--    pathomnemonic/essentialist-news only, "Actions: Read and write".
------------------------------------------------------------------------
--   select vault.create_secret('<GITHUB_TOKEN>', 'github_dispatch_token',
--                              'workflow_dispatch for essentialist-news');
--   -- rotate later with: select vault.update_secret(id, '<NEW>') from
--   --   vault.secrets where name = 'github_dispatch_token';
--   -- optional alert channel (ntfy.sh topic URL, Slack or Discord webhook):
--   select vault.create_secret('<WEBHOOK_URL>', 'alert_webhook');

------------------------------------------------------------------------
-- B. VERIFY
------------------------------------------------------------------------
--   select ops.dispatch_pipeline(true);          -- force one dispatch now
--   -- wait about 10 seconds, then:
--   select ops.resolve_dispatches();
--   select id, requested_at, status_code, note from ops.dispatch_log order by id desc limit 5;
--   -- status_code 204 = GitHub accepted it; then confirm a new
--   -- workflow_dispatch run appears for pipeline.yml in the Actions tab.
--   select jobid, jobname, schedule, active from cron.job where jobname = 'essentialist-pipeline-dispatch';
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;

------------------------------------------------------------------------
-- C. UNDO
------------------------------------------------------------------------
--   select cron.unschedule('essentialist-pipeline-dispatch');
--   drop schema ops cascade;
--   delete from vault.secrets where name in ('github_dispatch_token', 'alert_webhook');
