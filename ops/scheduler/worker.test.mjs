import test from "node:test";
import assert from "node:assert/strict";
import { decide, hoursSinceSuccess, tick } from "./worker.js";

const H = 3600 * 1000;
const now = Date.parse("2026-12-04T12:00:00Z");
const cfg = { minGapHours: 5, retryGapHours: 1, stuckHours: 3, maxRetries: 3 };
const run = (hAgo, conclusion = "success", status = "completed") => ({
  created_at: new Date(now - hAgo * H).toISOString(), conclusion, status,
});

test("no runs: dispatch", () => assert.equal(decide([], now, cfg).dispatch, true));
test("recent success: skip", () => assert.equal(decide([run(3)], now, cfg).dispatch, false));
test("5h+ since success: dispatch", () => assert.equal(decide([run(5.2)], now, cfg).dispatch, true));
test("in progress: wait", () => assert.equal(decide([run(0.5, null, "in_progress")], now, cfg).dispatch, false));
test("stuck run: dispatch", () => assert.equal(decide([run(4, null, "in_progress")], now, cfg).dispatch, true));
test("fresh failure: wait", () => assert.equal(decide([run(0.5, "failure")], now, cfg).dispatch, false));
test("old failure: retry", () => assert.equal(decide([run(1.5, "failure")], now, cfg).dispatch, true));
test("cancelled runs ignored", () => assert.equal(decide([run(0.1, "cancelled"), run(6)], now, cfg).dispatch, true));
test("staleness uses last success", () => {
  assert.equal(hoursSinceSuccess([run(1, "failure"), run(8)], now), 8);
  assert.equal(hoursSinceSuccess([run(1, "failure")], now), Infinity);
});

test("tick dispatches and alerts when stale", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push([init.method || "GET", String(url)]);
    if (String(url).includes("/runs")) return new Response(JSON.stringify({ workflow_runs: [run(9)] }), { status: 200 });
    if (String(url).includes("/dispatches")) return new Response(null, { status: 204 });
    return new Response("ok", { status: 200 });
  };
  const r = await tick({ GITHUB_TOKEN: "t", ALERT_WEBHOOK: "https://hook.example/x" }, now);
  assert.equal(r.dispatched, true);
  assert.ok(calls.some(([m, u]) => m === "POST" && u.includes("/dispatches")));
  assert.ok(calls.some(([, u]) => u === "https://hook.example/x"), "stale alert sent");
});

test("failure streak: retries up to maxRetries, then backs off to the normal gap", () => {
  const f = (h) => run(h, "failure");
  // 3 failures in a row, newest 1.5h ago: still a retry
  assert.equal(decide([f(1.5), f(3), f(5)], now, cfg).dispatch, true);
  // 4 in a row: backed off, 1.5h is under the 5h gap
  const d = decide([f(1.5), f(3), f(5), f(7)], now, cfg);
  assert.equal(d.dispatch, false);
  assert.match(d.reason, /consecutive failures/);
  // 4 in a row, newest 5.5h ago: normal gap reached
  assert.equal(decide([f(5.5), f(7), f(9), f(11)], now, cfg).dispatch, true);
  // a success in between resets the streak
  assert.equal(decide([f(1.5), run(3), f(5), f(7), f(9)], now, cfg).dispatch, true);
});

test("tick alerts an ntfy webhook in ntfy's own shape", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push([String(url), init]);
    if (String(url).includes("/runs")) return new Response(JSON.stringify({ workflow_runs: [run(9)] }), { status: 200 });
    if (String(url).includes("/dispatches")) return new Response(null, { status: 204 });
    return new Response("ok", { status: 200 });
  };
  await tick({ GITHUB_TOKEN: "t", ALERT_WEBHOOK: "https://ntfy.sh/some-topic" }, now);
  const alertCall = calls.find(([u]) => u === "https://ntfy.sh/some-topic");
  assert.ok(alertCall, "alert sent to the ntfy topic URL");
  const [, init] = alertCall;
  assert.equal(typeof init.body, "string");
  assert.match(init.body, /no successful pipeline run/);
  assert.equal(init.headers.Title, "Essentialist scheduler");
});
