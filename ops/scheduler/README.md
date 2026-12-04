# Pipeline scheduler (Cloudflare Worker)

GitHub's cron is best effort. On this account scheduled workflows run 4 to 23
hours after their slot (median about 8 hours), so a six hour promise cannot
rest on it. This Worker calls `workflow_dispatch` on `pipeline.yml` instead.
Dispatch starts a run within seconds and does not go through GitHub's delayed
scheduler.

## How it behaves

The Worker wakes every 3 hours (`7 */3 * * *`, off the top of the hour). Each
tick it reads the latest `pipeline.yml` runs and decides:

| Last run | Action |
|---|---|
| none | dispatch |
| in progress, under 3 h old | wait |
| in progress, over 3 h old | dispatch (treated as stuck) |
| failed or timed out, 1 h+ ago | dispatch (retry), up to `MAX_RETRIES` (3) in a row; after that the normal 5 h gap applies |
| failed, under 1 h ago | wait |
| succeeded, 5 h+ ago | dispatch |
| succeeded, under 5 h ago | skip |

Cancelled and skipped runs are ignored. The gap check counts runs from any
trigger, so a second scheduler or the GitHub cron backup never stacks extra
runs on the LLM budget. `pipeline.yml` also has `concurrency: group: pipeline`
with `cancel-in-progress: false`, which queues overlaps as a second safeguard.

Result: ticks at 00:07, 03:07, 06:07 ... produce a run about every 6 hours. If
one tick is lost, the next tick 3 hours later still lands inside the limit.

Each tick also checks the **last successful run**. If it is older than 7 hours,
it sends an alert to `ALERT_WEBHOOK`. This catches the case dispatch cannot fix:
the pipeline running but failing. When the webhook points at an ntfy server the
alert goes out in ntfy's own shape (from the Worker, a plain-text post with a
Title header; from the pg_cron leg, ntfy JSON publishing), since ntfy renders a
generic JSON body as raw text.

A run can now be red because an account step (RSS, digest or push) was
skipped after the news had already published; the pipeline's last step,
`account_gate`, fails the job for that. The retry cap above keeps such a run from
being re-dispatched hourly, since each full run spends LLM budget. After editing
`wrangler.toml` or `worker.js`, redeploy with `npx wrangler deploy`.

## Setup (about 15 minutes)

### 1. Create the GitHub token

GitHub, then Settings, Developer settings, Personal access tokens,
Fine-grained tokens, Generate new token.

- Resource owner: `pathomnemonic`
- Repository access: **Only select repositories**, then `essentialist-news`
- Repository permissions: **Actions: Read and write**. Leave everything else
  at "No access" (Metadata read is added automatically).
- Expiration: the longest allowed. Put the expiry date in your calendar; when
  the token expires the Worker alerts "cannot list runs (401)".

### 2. Deploy the Worker

Needs Node 18+ and a free Cloudflare account.

```bash
cd ops/scheduler
npx wrangler login
npx wrangler secret put GITHUB_TOKEN     # paste the token when prompted
npx wrangler secret put ALERT_WEBHOOK    # optional, see step 3
npx wrangler deploy
```

### 3. Pick an alert channel (optional but recommended)

`ALERT_WEBHOOK` accepts a plain POST. Easiest options:

- **ntfy.sh:** pick a long random topic, e.g. `https://ntfy.sh/en-sched-<random>`,
  install the ntfy phone app and subscribe to that topic.
- **Slack or Discord:** an incoming webhook URL.

### 4. Verify

```bash
npx wrangler tail                         # leave running
```
In the Cloudflare dashboard, Workers, essentialist-news-scheduler, Triggers,
use "Run" on the cron (or wait for the next tick). The log prints one JSON line
such as `{"dispatch":true,"reason":"last run 6.2h ago","dispatched":true,...}`.
Then confirm a new `workflow_dispatch` run appears:

```bash
gh api 'repos/pathomnemonic/essentialist-news/actions/workflows/pipeline.yml/runs?per_page=3' \
  --jq '.workflow_runs[]|[.event,.status,.conclusion,.created_at]|@tsv'
```

### 5. Add a second, independent trigger

If Cloudflare or this Worker is down, nothing fires. A second scheduler on a
different provider closes that gap. With cron-job.org (free):

- URL: `https://api.github.com/repos/pathomnemonic/essentialist-news/actions/workflows/pipeline.yml/dispatches`
- Method: POST
- Headers: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`,
  `User-Agent: essentialist-news-backup`
- Body: `{"ref":"main","inputs":{"mode":"live"}}`
- Schedule: every 6 hours at an offset from the Worker (for example minute 37).

Unlike the Worker, this one has no gap check, so it runs every 6 hours whatever
happens. The 6 hour offset keeps it from doubling up with the Worker most of the
time. Use a **separate token** for it so you can revoke one without the other.
If you would rather not run unconditional extra runs, skip this step and rely on
the alert.

### 6. Leave the GitHub cron alone

Do not edit `pipeline-schedule.yml`. It stays as a free third backup; the gap
check stops it from causing duplicate runs.

## Supabase trigger (no Cloudflare needed)

`supabase/pg_cron_dispatch.sql` runs the same job from inside the shared
Supabase project, using `pg_cron` and `pg_net`. It lives in its own `ops`
schema (not exposed through the REST API; `slow_news` is untouched).

Each hour at :07 it resolves earlier requests, skips if a dispatch succeeded in
the last 5 hours, otherwise POSTs `workflow_dispatch` for `pipeline.yml`
(`mode=live`). A failed dispatch is retried the next hour. If nothing has
succeeded for 7 hours it alerts the optional Vault secret `alert_webhook` (at
most every 3 hours); with no webhook it only logs a row.

1. Enable `pg_cron` and `pg_net` (Database, Extensions) if the file reports
   them missing.
2. Run the file once in the SQL editor. It is safe to re-run.
3. Store the token in Vault (the commented step A at the bottom of the file).
   Use its own fine-grained token, separate from the Worker's.
4. Verify with `select ops.dispatch_pipeline(true);` and read `ops.dispatch_log`
   (step B in the file). A `status_code` of 204 means GitHub accepted it.

This job cannot see runs started by other triggers, so running it alongside the
Worker can occasionally start one extra run per cycle. The pipeline's
`concurrency` group queues it and the Worker's gap check sees real runs, so the
cost is one redundant run at most.

## Changing the cadence

Edit `wrangler.toml`, then `npx wrangler deploy`:

- Faster: lower `MIN_GAP_HOURS` (for a 3 h target use `MIN_GAP_HOURS = "2.5"`
  and a cron of `7 */1 * * *`, hourly ticks).
- Alert sooner or later: `STALE_HOURS`.

## Known limits

- The Worker guarantees that a dispatch is **sent**. If the pipeline itself
  fails (bad key, feed outage, LLM budget exhausted), runs fail and only the
  alert tells you. As of 2026-12-03 the most recent `pipeline` run
  (`47012144220`) ended in failure, so check why before relying on this.
- Free Cloudflare cron triggers are reliable but carry no formal SLA. That is
  why step 5 exists.
- GitHub outages can delay a dispatch. The 3 hour tick plus the stale alert is
  the mitigation.

## Tests

```bash
cd ops/scheduler
node --test worker.test.mjs
```
