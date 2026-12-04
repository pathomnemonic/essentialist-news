import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
global.window = global;
const F = require("../js/filters.js");
const crit = { minScore: 5.5, domains: [], noDomains: false, timeframe: "all", now: Date.now() };
const mk = (c) => ({ id: String(Math.random()), composite: c, domains: ["Geopolitics"], event_date: new Date().toISOString() });

test("a cliff resolves to the nearer side, not an overshoot", () => {
  const ev = [7, 6.5].map(mk).concat(Array.from({ length: 16 }, () => mk(5.0)));
  const pick = F.barForCount(ev, crit, 5);
  assert.equal(pick.bar, 5.5);
  assert.equal(pick.count, 2);
});

test("a smooth spread lands on about n", () => {
  const ev = [8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4].map(mk);
  const pick = F.barForCount(ev, crit, 5);
  assert.ok(Math.abs(pick.count - 5) <= 1, String(pick.count));
});

test("an empty feed gives bar 0 and count 0", () => {
  assert.deepEqual(F.barForCount([], crit, 5), { bar: 0, count: 0 });
});

test("sorts break composite ties by outlet count", () => {
  const t = new Date().toISOString();
  const a = { id: "a", composite: 5, outlet_count: 4, event_date: t };
  const b = { id: "b", composite: 5, outlet_count: 90, event_date: t };
  assert.equal(F.sortEvents([a, b], "significance-desc")[0].id, "b");
  assert.equal(F.sortForFeed([a, b])[0].id, "b");
});
