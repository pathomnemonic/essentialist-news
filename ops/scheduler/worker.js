// Essentialist News scheduler: a Cloudflare Worker that dispatches the
// pipeline workflow on a fixed cadence, independent of GitHub's cron.
//
// Why: GitHub scheduled workflows are best effort and, on this account,
// run 4 to 23 hours late. A workflow_dispatch call starts within seconds.
//
// Flow on every cron tick:
//   1. Read the latest pipeline runs from the GitHub API.
//   2. Decide whether a run is due (see decide()).
//   3. If due, dispatch pipeline.yml with mode=live.
//   4. If the last SUCCESSFUL run is older than STALE_HOURS, alert.
//
// Secrets (wrangler secret put): GITHUB_TOKEN, ALERT_WEBHOOK (optional).
// Vars (wrangler.toml): REPO, WORKFLOW, REF, MIN_GAP_HOURS, RETRY_GAP_HOURS,
// STALE_HOURS.

const HOUR = 3600 * 1000;

// Pure decision: given recent runs (newest first) and now, should we dispatch?
// A run counts for the gap check whatever its event, so the three triggers
// (this Worker, a second external cron, the GitHub cron backup) never stack.
export function decide(runs, now, cfg) {
  const live = runs.filter((r) => r.conclusion !== "cancelled" && r.conclusion !== "skipped");
  const last = live[0];
  if (!last) return { dispatch: true, reason: "no previous run" };
  const ageH = (now - Date.parse(last.created_at)) / HOUR;
  if (last.status !== "completed") {
    // queued or in progress: the concurrency group handles overlap, so wait
    // unless it has been stuck far longer than a run should take.
    return ageH > cfg.stuckHours
      ? { dispatch: true, reason: `last run stuck ${ageH.toFixed(1)}h` }
      : { dispatch: false, reason: "run in progress" };
  }
  if (last.conclusion === "failure" || last.conclusion === "timed_out") {
    // Count the unbroken run of failures, newest first. A failed run can mean
    // the account steps were skipped (the news still published), and a full
    // pipeline run costs LLM budget, so a persistent failure must not be
    // retried hourly forever. After maxRetries consecutive failures the
    // normal gap applies instead.
    let streak = 0;
    for (const r of live) {
      if (r.status === "completed" && (r.conclusion === "failure" || r.conclusion === "timed_out")) streak++;
      else break;
    }
    if (streak <= cfg.maxRetries) {
      return ageH >= cfg.retryGapHours
        ? { dispatch: true, reason: `retry ${streak}/${cfg.maxRetries} after failure ${ageH.toFixed(1)}h ago` }
        : { dispatch: false, reason: "failure too recent to retry" };
    }
    return ageH >= cfg.minGapHours
      ? { dispatch: true, reason: `${streak} consecutive failures, normal gap applies (${ageH.toFixed(1)}h)` }
      : { dispatch: false, reason: `${streak} consecutive failures, backing off to the normal gap` };
  }
  return ageH >= cfg.minGapHours
    ? { dispatch: true, reason: `last run ${ageH.toFixed(1)}h ago` }
    : { dispatch: false, reason: `last run only ${ageH.toFixed(1)}h ago` };
}

// Hours since the last successful run, or Infinity if there is none.
export function hoursSinceSuccess(runs, now) {
  const ok = runs.find((r) => r.conclusion === "success");
  return ok ? (now - Date.parse(ok.created_at)) / HOUR : Infinity;
}

function config(env) {
  return {
    repo: env.REPO || "pathomnemonic/essentialist-news",
    workflow: env.WORKFLOW || "pipeline.yml",
    ref: env.REF || "main",
    minGapHours: Number(env.MIN_GAP_HOURS || 5),
    retryGapHours: Number(env.RETRY_GAP_HOURS || 1),
    maxRetries: Number(env.MAX_RETRIES || 3),
    stuckHours: Number(env.STUCK_HOURS || 3),
    staleHours: Number(env.STALE_HOURS || 7),
  };
}

async function gh(env, path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "essentialist-news-scheduler",
      ...(init.headers || {}),
    },
  });
  return res;
}

async function alert(env, text) {
  console.error(text);
  if (!env.ALERT_WEBHOOK) return;
  // ntfy servers render a JSON body as raw text, so when the webhook
  // points at one, post the plain-text body ntfy expects, with the
  // title in its header. Slack and Discord style endpoints want JSON,
  // so they keep both common keys.
  if (env.ALERT_WEBHOOK.includes("ntfy")) {
    await fetch(env.ALERT_WEBHOOK, {
      method: "POST",
      headers: { Title: "Essentialist scheduler", "Content-Type": "text/plain; charset=utf-8" },
      body: text,
    }).catch((e) => console.error("alert delivery failed", e));
    return;
  }
  await fetch(env.ALERT_WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, content: text }),
  }).catch((e) => console.error("alert delivery failed", e));
}

export async function tick(env, now = Date.now()) {
  const cfg = config(env);
  const listRes = await gh(env, `/repos/${cfg.repo}/actions/workflows/${cfg.workflow}/runs?per_page=20`);
  if (!listRes.ok) {
    await alert(env, `scheduler: cannot list runs (${listRes.status}). Check GITHUB_TOKEN.`);
    return { error: listRes.status };
  }
  const runs = (await listRes.json()).workflow_runs || [];
  const d = decide(runs, now, cfg);
  let dispatched = false;
  if (d.dispatch) {
    const res = await gh(env, `/repos/${cfg.repo}/actions/workflows/${cfg.workflow}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: cfg.ref, inputs: { mode: "live" } }),
    });
    dispatched = res.status === 204;
    if (!dispatched) {
      await alert(env, `scheduler: dispatch failed (${res.status}) ${await res.text()}`);
    }
  }
  const stale = hoursSinceSuccess(runs, now);
  if (stale > cfg.staleHours) {
    await alert(env, `Essentialist News: no successful pipeline run for ${stale === Infinity ? "ever" : stale.toFixed(1) + "h"} (limit ${cfg.staleHours}h).`);
  }
  console.log(JSON.stringify({ ...d, dispatched, staleHours: stale }));
  return { ...d, dispatched, staleHours: stale };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(tick(env));
  },
};

