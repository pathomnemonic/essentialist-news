import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const P = require("../js/pro.js");
const cfg = require("../js/config.js");

const PRO = { active: true, signed_in: true };
const FREE = { active: false, signed_in: true };
const OUT = { active: false, signed_in: false };

test("the gates: domains, everything so far, and digest topics are Pro", () => {
  for (const feature of ["domains", "everything", "digest-domains", "bars", "export", "color-schemes", "personalization"]) {
    assert.equal(P.canUse(PRO, feature), true, feature);
    assert.equal(P.canUse(FREE, feature), false, feature);
    assert.equal(P.canUse(OUT, feature), false, feature);
    assert.equal(P.canUse(null, feature), false, feature);
  }
});

test("time is free: the timeframe as a whole is not a gate (iteration 14)", () => {
  // Owner ruling, 2026-12-01: Day, Week, and Month are every
  // reader's; only Everything so far is Pro, under "everything".
  // The old whole range key gates nothing anymore.
  assert.equal(P.GATED_FEATURES.includes("timeframe"), false);
  assert.equal(P.GATED_FEATURES.includes("everything"), true);
  assert.equal(P.canUse(FREE, "timeframe"), true);
  assert.equal(P.canUse(OUT, "timeframe"), true);
});

test("the layout is never gated: bottom bar only is every reader's (Dec 1)", () => {
  // Owner correction, 2026-12-01: the standard view has
  // everything at the bottom for every reader; choosing a bar
  // layout is not a paid extra, so "layout" gates nothing.
  assert.equal(P.GATED_FEATURES.includes("layout"), false);
  assert.equal(P.canUse(FREE, "layout"), true);
  assert.equal(P.canUse(OUT, "layout"), true);
});

test("the bar itself is never gated", () => {
  assert.equal(P.canUse(FREE, "bar"), true);
  assert.equal(P.canUse(OUT, "score"), true);
});

test("config mirrors the pipeline taxonomy", () => {
  assert.equal(cfg.REGIONS.length, 7);
  assert.ok(cfg.SUBTOPICS.includes("Artificial Intelligence"));
  assert.ok(cfg.SUBTOPICS.includes("Central Banks"));
  assert.equal(new Set(cfg.SUBTOPICS).size, cfg.SUBTOPICS.length);
});

function ev(overrides) {
  return Object.assign(
    {
      id: "e1",
      headline: "A headline",
      consensus_summary: "A summary.",
      composite: 7.0,
      scale: 7.0,
      permanence: 7.0,
      domains: ["Geopolitics"],
      regions: ["Asia"],
      subtopics: ["Diplomacy"],
      lineage_count: 3,
      languages: ["en", "ja"],
      event_date: "2026-11-30T00:00:00Z",
      links: [{ source: "Wire", url: "https://example.org/x" }],
    },
    overrides || {}
  );
}

test("subfilters: region and subtopic match on the event's tags", () => {
  const sub = P.parseSubfilters(JSON.stringify({ regions: ["Europe"] }));
  assert.equal(P.matchesSubfilters(ev(), sub), false);
  assert.equal(P.matchesSubfilters(ev({ regions: ["Europe", "Asia"] }), sub), true);
  const byTopic = P.parseSubfilters(JSON.stringify({ subtopics: ["Trade"] }));
  assert.equal(P.matchesSubfilters(ev(), byTopic), false);
  assert.equal(P.matchesSubfilters(ev({ subtopics: ["Trade"] }), byTopic), true);
});

test("subfilters: well sourced only is a lineage floor", () => {
  const sub = P.parseSubfilters(JSON.stringify({ minLineages: 3 }));
  assert.equal(P.matchesSubfilters(ev({ lineage_count: 2 }), sub), false);
  assert.equal(P.matchesSubfilters(ev({ lineage_count: 3 }), sub), true);
});

test("subfilters: the hide list reads headline and summary", () => {
  const sub = P.parseSubfilters(JSON.stringify({ hiddenTerms: ["celebrity"] }));
  assert.equal(P.matchesSubfilters(ev({ headline: "A celebrity wedding" }), sub), false);
  assert.equal(P.matchesSubfilters(ev(), sub), true);
});

test("subfilters: a missing languages field reads as English", () => {
  const sub = P.parseSubfilters(JSON.stringify({ languages: ["en"] }));
  const noLang = ev();
  delete noLang.languages;
  assert.equal(P.matchesSubfilters(noLang, sub), true);
  const fr = P.parseSubfilters(JSON.stringify({ languages: ["fr"] }));
  assert.equal(P.matchesSubfilters(noLang, fr), false);
  assert.equal(P.matchesSubfilters(ev({ languages: ["fr"] }), fr), true);
});

test("subfilters: an empty set filters nothing and reads inactive", () => {
  const sub = P.defaultSubfilters();
  assert.equal(P.subfiltersActive(sub), false);
  assert.equal(P.applySubfilters([ev(), ev({ id: "e2" })], sub).length, 2);
});

test("archive is not gated: no recency boundary exists", () => {
  // Owner ruling 2026-11-30 (10:49 PM): depth based monetization
  // rejected; archive access and archive search are free.
  assert.equal(P.FREE_ARCHIVE_DAYS, undefined);
  assert.equal(P.archiveDayFree, undefined);
  assert.equal(P.GATED_FEATURES.includes("archive"), false);
  assert.equal(P.canUse(null, "archive"), true);
});

test("account plan: supporter includes pro and wins the label", () => {
  const pro = { active: true };
  const sup = { active: true };
  assert.equal(P.accountPlan(pro, sup), "supporter");
  assert.equal(P.accountPlan(pro, null), "pro");
  assert.equal(P.accountPlan(pro, { active: false }), "pro");
  assert.equal(P.accountPlan(null, sup), "supporter");
  assert.equal(P.accountPlan(null, null), "free");
  assert.equal(P.accountPlan({ active: false }, { active: false }), "free");
});

test("prefs mapping round trips view, digest, and subfilters", () => {
  const view = { minScore: 6.5, domains: ["Geopolitics"], timeframe: "30d", sort: "time-desc" };
  const digest = { digest_cadence: "daily", min_stories_per_digest: 3, email_enabled: false, push_enabled: true };
  const sub = { regions: ["Asia"], subtopics: [], hiddenTerms: ["x"], languages: ["ja"], minLineages: 2, topicFollows: [] };
  const row = P.prefsRowFromState(view, digest, sub, "dark", "forest");
  assert.equal(row.noise_floor, 6.5);
  assert.equal(row.digest_cadence, "daily");
  assert.deepEqual(row.regions, ["Asia"]);
  assert.equal(row.min_lineages, 2);
  assert.equal(row.color_scheme, "forest");
  const back = P.stateFromPrefsRow(row);
  assert.deepEqual(back.view, view);
  assert.equal(back.digest.digest_cadence, "daily");
  assert.deepEqual(back.subfilters.hiddenTerms, ["x"]);
  assert.equal(back.theme, "dark");
  assert.equal(back.scheme, "forest");
});

test("color schemes: a curated set, dusk the default, each with a name and swatches", () => {
  const schemes = cfg.COLOR_SCHEMES;
  assert.ok(Array.isArray(schemes) && schemes.length >= 5);
  const ids = schemes.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(cfg.DEFAULT_SCHEME, "dusk");
  assert.equal(ids[0], cfg.DEFAULT_SCHEME);
  for (const s of schemes) {
    assert.ok(typeof s.name === "string" && s.name.length > 0, s.id);
    assert.match(s.light, /^#[0-9a-f]{6}$/i, s.id);
    assert.match(s.dark, /^#[0-9a-f]{6}$/i, s.id);
  }
  // No scheme stored yet maps to a null column, and a row without
  // the column reads back as no scheme.
  const bare = P.prefsRowFromState(null, null, null, null);
  assert.equal(bare.color_scheme, null);
  assert.equal(P.stateFromPrefsRow({}).scheme, null);
});

test("export carries the score, the reasoning, and the sources", () => {
  const text = P.exportStoryText(ev({ sources_differ: "One wire says two." }));
  assert.match(text, /Significance 7\.0 of 10/);
  assert.match(text, /Where sources differ: One wire says two\./);
  assert.match(text, /https:\/\/example\.org\/x/);
});

test("week events keeps only the last seven days", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const inside = ev({ event_date: "2026-11-28T00:00:00Z" });
  const outside = ev({ id: "e2", event_date: "2026-11-01T00:00:00Z" });
  assert.deepEqual(P.weekEvents([inside, outside], now), [inside]);
});

test("auth return url keeps the app subpath (the Google sign in fix)", () => {
  // Live shape: the app lives under /essentialist-news/ on the
  // shared GitHub Pages host. Origin alone dropped the subpath and
  // the return landed on a GitHub 404, or on the shared project's
  // Site URL (another app) once Supabase rejected the address.
  assert.equal(
    P.authReturnUrl("https://pathomnemonic.github.io", "/essentialist-news/account.html"),
    "https://pathomnemonic.github.io/essentialist-news/account.html"
  );
  // From any page inside the app, the return is the account page
  // in the same directory.
  assert.equal(
    P.authReturnUrl("https://pathomnemonic.github.io", "/essentialist-news/index.html"),
    "https://pathomnemonic.github.io/essentialist-news/account.html"
  );
  assert.equal(
    P.authReturnUrl("https://pathomnemonic.github.io", "/essentialist-news/"),
    "https://pathomnemonic.github.io/essentialist-news/account.html"
  );
  // Local development keeps working the same way.
  assert.equal(
    P.authReturnUrl("http://localhost:5173", "/account.html"),
    "http://localhost:5173/account.html"
  );
});

// --- Monetization (2026-12-05) ------------------------------------------------

import { readFileSync } from "node:fs";

test("every Pro perk on the Pro page is a real gate, and every gate has a perk", () => {
  const perkGates = P.PLAN.pro.map((p) => p.gate);
  for (const g of perkGates) assert.ok(P.GATED_FEATURES.includes(g), `${g} is not a gate`);
  for (const g of P.GATED_FEATURES) assert.ok(perkGates.includes(g), `gate ${g} is missing from the Pro page`);
});

test("every data-pro-gate in the pages is a known gate", () => {
  for (const f of ["index", "settings", "digest", "account", "saved"]) {
    const html = readFileSync(new URL(`../${f}.html`, import.meta.url), "utf8");
    for (const m of html.matchAll(/data-pro-gate="([^"]+)"/g)) {
      assert.ok(P.GATED_FEATURES.includes(m[1]), `${f}.html uses unknown gate ${m[1]}`);
    }
  }
});

test("the promise: nothing editorial is a gate", () => {
  for (const never of ["summary", "score", "reasoning", "sources", "archive", "timeframe", "bar"]) {
    assert.ok(!P.GATED_FEATURES.includes(never), never);
  }
  assert.ok(P.PLAN.never.some((t) => /never locked/.test(t)));
});

test("a couple of arcs are free: the two most significant, the rest are Pro", () => {
  const arcs = { a: {}, b: {}, c: {}, d: {} };
  const day = (n) => `2026-12-0${n}T10:00:00+00:00`;
  const events = [
    { story_arc_id: "a", composite: 6.0, event_date: day(1) },
    { story_arc_id: "a", composite: 5.0, event_date: day(2) },
    { story_arc_id: "b", composite: 7.5, event_date: day(1) },
    { story_arc_id: "c", composite: 6.0, event_date: day(3) },
    { story_arc_id: "d", composite: 4.0, event_date: day(4) },
    { composite: 9, event_date: day(4) },
  ];
  assert.equal(P.FREE_ARC_COUNT, 2);
  assert.deepEqual(P.freeArcIds(arcs, events), ["b", "c"], "highest score, newest breaks the tie with a");
  assert.equal(P.canOpenArc(FREE, "b", arcs, events), true);
  assert.equal(P.canOpenArc(OUT, "c", arcs, events), true);
  assert.equal(P.canOpenArc(FREE, "a", arcs, events), false);
  assert.equal(P.canOpenArc(FREE, "d", arcs, events), false);
  assert.equal(P.canOpenArc(PRO, "d", arcs, events), true);
  assert.deepEqual(P.freeArcIds({}, []), []);
});

test("the checkout links ship empty until the owner sets them, and prices are numbers", () => {
  assert.equal(cfg.CHECKOUT_URL_MONTH, "");
  assert.equal(cfg.CHECKOUT_URL_YEAR, "");
  assert.equal(typeof cfg.PRO_PRICE_MONTH, "number");
  assert.equal(typeof cfg.PRO_PRICE_YEAR, "number");
  assert.ok(cfg.PRO_PRICE_YEAR < cfg.PRO_PRICE_MONTH * 12, "the year costs less than twelve months");
});

// --- The profile claim (C1 fix, 2026-12-21) ---------------------------------
// A fake supabase client: from(t).select/insert/update(...).eq(...).select()
// are thenables over a script of responses, recording every call.
function fakeSb(rows, opts = {}) {
  const calls = [];
  const sb = {
    calls,
    from(table) {
      const q = { op: null, payload: null, table };
      const chain = {
        select(cols) { if (!q.op) q.op = "select"; q.cols = cols; return chain; },
        insert(p) { q.op = "insert"; q.payload = p; return chain; },
        update(p) { q.op = "update"; q.payload = p; return chain; },
        eq() { return chain; },
        then(ok, bad) {
          calls.push({ op: q.op, payload: q.payload, cols: q.cols });
          let out;
          if (q.op === "select") {
            out = opts.selectError && String(q.cols).includes("is_active")
              ? { error: { message: "column is_active does not exist" } }
              : { data: rows.slice() };
          } else if (q.op === "insert") {
            rows.push({ ...q.payload, rss_token: "t" }); out = { data: [rows[rows.length - 1]] };
          } else {
            Object.assign(rows[0], q.payload); out = { data: [rows[0]] };
          }
          return Promise.resolve(out).then(ok, bad);
        },
      };
      return chain;
    },
  };
  return sb;
}

test("claim: a missing profile is inserted active, with the display name", async () => {
  const sb = fakeSb([]);
  const row = await P.claimProfile(sb, { id: "u1", user_metadata: { full_name: "Ada" } });
  const ins = sb.calls.find((c) => c.op === "insert");
  assert.deepEqual(ins.payload, { id: "u1", display_name: "Ada", is_active: true });
  assert.equal(row.is_active, true);
});

test("claim: an inactive profile (made by the old shared trigger) is activated and renamed", async () => {
  const sb = fakeSb([{ id: "u1", is_active: false, display_name: null }]);
  const row = await P.claimProfile(sb, { id: "u1", user_metadata: { name: "Grace" } });
  const up = sb.calls.find((c) => c.op === "update");
  assert.deepEqual(up.payload, { is_active: true, display_name: "Grace" });
  assert.equal(row.is_active, true);
});

test("claim: an inactive profile with no name is activated without touching the name", async () => {
  const sb = fakeSb([{ id: "u1", is_active: false, display_name: "Keep" }]);
  await P.claimProfile(sb, { id: "u1" });
  assert.deepEqual(sb.calls.find((c) => c.op === "update").payload, { is_active: true });
});

test("claim: an active profile is left alone, no write", async () => {
  const sb = fakeSb([{ id: "u1", is_active: true }]);
  await P.claimProfile(sb, { id: "u1" });
  assert.equal(sb.calls.filter((c) => c.op !== "select").length, 0);
});

test("claim: before the migration (no is_active column) sign in still works and claims nothing", async () => {
  const sb = fakeSb([{ id: "u1" }], { selectError: true });
  const row = await P.claimProfile(sb, { id: "u1" });
  assert.equal(row.id, "u1");
  assert.equal(sb.calls.filter((c) => c.op !== "select").length, 0);
});

test("claim: any failure returns null instead of throwing", async () => {
  const sb = { from() { throw new Error("offline"); } };
  assert.equal(await P.claimProfile(sb, { id: "u1" }), null);
});
