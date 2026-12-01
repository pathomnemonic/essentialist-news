import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const S = require("../js/sidefeeds.js");
const F = require("../js/filters.js");

const REGIONS = {
  regions: [
    { id: "tucson-az", name: "Tucson", state: "Arizona", kind: "metro" },
    { id: "az", name: "Arizona", state: "Arizona", kind: "state" },
    { id: "me", name: "Maine", state: "Maine", kind: "state" },
  ],
  metro_prefixes: { "857": "tucson-az", "856": "tucson-az" },
  state_ranges: [
    { lo: 39, hi: 49, code: "me" },
    { lo: 850, hi: 865, code: "az" },
  ],
};

function items(n, lane) {
  return Array.from({ length: n }, (_, i) => ({
    id: lane + "-" + i, lane, headline: "Story " + i,
    summary: "s", url: "https://example.com/" + i,
    score: 9 - i * 0.1, published_at: "2026-06-01T00:00:00Z",
    sources: [{ source: "Outlet", url: "https://example.com/" + i, title: "t" }],
  }));
}

test("zip maps to the expected region for known prefixes", () => {
  assert.equal(S.regionForZip(REGIONS, "85719").id, "tucson-az");
  assert.equal(S.regionForZip(REGIONS, "85719-4242").id, "tucson-az");
  assert.equal(S.regionForZip(REGIONS, "86403").id, "az");
  assert.equal(S.regionForZip(REGIONS, "04901").id, "me");
  assert.equal(S.regionForZip(REGIONS, "12"), null);
  assert.equal(S.regionForZip(REGIONS, ""), null);
});

test("free set never exceeds the snapshot ten, whatever is asked", () => {
  const snapshot = { items: items(25, "ideas") };
  const live = { items: items(15, "ideas") };
  // A free reader gets the snapshot, capped, even with a live
  // file sitting right there.
  const free = S.visibleItems(false, snapshot, live);
  assert.equal(free.kind, "snapshot");
  assert.equal(free.items.length, 10);
  // No filter setting exists in this API at all: widening the
  // set is not a thing a control can ask for. The cap is applied
  // on every read.
  assert.equal(S.capFreeItems(items(40, "local")).length, 10);
  // A Pro reader gets the live set.
  const pro = S.visibleItems(true, snapshot, live);
  assert.equal(pro.kind, "live");
  assert.equal(pro.items.length, 15);
  // Pro without a live file falls back to the snapshot, capped.
  const proNoLive = S.visibleItems(true, snapshot, null);
  assert.equal(proNoLive.kind, "snapshot");
  assert.equal(proNoLive.items.length, 10);
});

test("pro toggles admit side items into the main feed past the bar", () => {
  const main = {
    id: "main-1", domains: ["Policy & Law"], composite: 9.0,
    headline: "Big story", consensus_summary: "s",
    event_date: new Date().toISOString(), links: [],
  };
  // A local story whose lane score sits far under the reader's
  // bar: the main filter would drop it, the lane pass admits it.
  const side = S.toFeedEvent({
    id: "local-1", lane: "local", headline: "Council story",
    summary: "s", url: "https://example.com/l", score: 2.5,
    outlet_count: 1, published_at: new Date().toISOString(),
    why: "Reported by KOLD in Tucson", region_name: "Tucson",
    sources: [{ source: "KOLD", url: "https://example.com/l", title: "t" }],
  });
  assert.equal(side.lane, "local");
  assert.equal(side.lane_label, "Local");
  const criteria = {
    minScore: 8.0, domains: [], timeframe: "7d", now: Date.now(),
  };
  const out = F.filterEvents([main, side], criteria);
  assert.deepEqual(out.map((e) => e.id), ["main-1", "local-1"]);
  // And belowBarCount never counts lane items as main stories.
  assert.equal(F.belowBarCount([main, side], criteria), 0);
});

test("prefs parse: defaults and type discipline", () => {
  assert.deepEqual(S.parsePrefs(null), S.defaultPrefs());
  assert.deepEqual(S.parsePrefs("junk"), S.defaultPrefs());
  const p = S.parsePrefs({
    zip: "85719", regionId: "tucson-az", includeLocalInFeed: true,
    digestIncludeIdeas: "yes", includeIdeasInFeed: 1,
  });
  assert.equal(p.zip, "85719");
  assert.equal(p.regionId, "tucson-az");
  assert.equal(p.includeLocalInFeed, true);
  assert.equal(p.digestIncludeIdeas, false);
  assert.equal(p.includeIdeasInFeed, false);
});

test("cadence copy states the free and pro rhythm plainly", () => {
  assert.match(S.cadenceLine("local", "snapshot"), /once a year/);
  assert.match(S.cadenceLine("local", "snapshot"), /every six hours/);
  assert.match(S.cadenceLine("ideas", "snapshot"), /once a year/);
  assert.match(S.cadenceLine("ideas", "live"), /daily/);
});

test("the free set's span is stated honestly from its own stories", () => {
  const young = [
    { published_at: "2026-10-03T00:00:00Z" },
    { published_at: "2026-11-20T00:00:00Z" },
  ];
  const now = Date.parse("2026-12-01T00:00:00Z");
  assert.match(S.snapshotHeadline("ideas", young, now), /year so far, since October/);
  assert.match(S.snapshotHeadline("local", young, now), /Your region's top stories/);
  const old = [{ published_at: "2025-06-01T00:00:00Z" }];
  assert.match(S.snapshotHeadline("ideas", old, now), /past year/);
  assert.equal(S.proRefreshLine("local"), "Pro refreshes every six hours.");
  assert.equal(S.proRefreshLine("ideas"), "Pro refreshes daily.");
});

test("feed events carry the Ideas numbers the cards read", () => {
  const ev = S.toFeedEvent({
    id: "ideas-x", lane: "ideas", headline: "H", summary: "S",
    score: 6.5, url: "https://example.com/a", source: "Example Blog",
    hn_points: 120, reach_multiplier: 5.7,
    sources: [{ source: "Example Blog", url: "https://example.com/a", title: "H" }],
  });
  assert.equal(ev.hn_points, 120);
  assert.equal(ev.reach_multiplier, 5.7);
  assert.equal(ev.lane_source, "Example Blog");
});
