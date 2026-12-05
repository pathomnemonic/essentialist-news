// Offline tests for the pure filter logic and the fixture feed shape.
// Run: node --test tests/filters.test.mjs   (from web/).
// No network, no dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const Filters = require("../js/filters.js");
const Config = require("../js/config.js");
const Cards = require("../js/cards.js");

const here = dirname(fileURLToPath(import.meta.url));

// The data files beside these tests are the live build's copies
// except during a fixture build, which stamps feed.json with
// "fixture": true. Tests written against the fixture data skip
// when the built feed is not the fixture (finish line ruling,
// 2026-12-04: a finish line carries no red tests explained away).
function builtFeedIsFixture() {
  try {
    const feed = JSON.parse(
      readFileSync(join(here, "..", "data", "feed.json"), "utf8"));
    return feed.fixture === true;
  } catch {
    return false;
  }
}
const NOW = Date.parse("2026-11-30T12:00:00Z");

function ev(id, composite, domains, hoursAgo, arcId = null) {
  return {
    id,
    headline: id,
    consensus_summary: "summary",
    sources_differ: null,
    scale: composite,
    permanence: composite,
    composite,
    domains,
    source_count: 2,
    sources: ["A", "B"],
    links: [{ source: "A", url: "https://x.example/1", title: "t" }],
    primary_link: "https://x.example/1",
    story_arc_id: arcId,
    event_date: new Date(NOW - hoursAgo * 3600e3).toISOString(),
  };
}

const SAMPLE = [
  ev("low", 4.0, ["Geopolitics"], 2),
  ev("mid", 6.0, ["Science & Medicine"], 30),
  ev("high", 8.5, ["Geopolitics"], 24 * 20),
  ev("arc-old", 7.0, ["Policy & Law"], 24 * 10, "arc-1"),
  ev("arc-new", 7.5, ["Policy & Law"], 24 * 2, "arc-1"),
];

test("min score floor is applied", () => {
  const out = Filters.filterEvents(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "30d", now: NOW,
  });
  assert.deepEqual(out.map((e) => e.id).sort(),
    ["arc-new", "arc-old", "high", "mid"]);
});

test("domain filter: empty means all, otherwise any-match", () => {
  const geo = Filters.filterEvents(SAMPLE, {
    minScore: 0, domains: ["Geopolitics"], timeframe: "30d", now: NOW,
  });
  assert.deepEqual(geo.map((e) => e.id).sort(), ["high", "low"]);
});

test("timeframe windows exclude older events", () => {
  const day = Filters.filterEvents(SAMPLE, {
    minScore: 0, domains: [], timeframe: "24h", now: NOW,
  });
  assert.deepEqual(day.map((e) => e.id), ["low"]);
  const week = Filters.filterEvents(SAMPLE, {
    minScore: 0, domains: [], timeframe: "7d", now: NOW,
  });
  assert.deepEqual(week.map((e) => e.id).sort(), ["arc-new", "low", "mid"]);
});

test("major timeframe ignores age but enforces the 8.0 floor", () => {
  const major = Filters.filterEvents(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "major", now: NOW,
  });
  assert.deepEqual(major.map((e) => e.id), ["high"]);
});

test("arcEvents returns the arc's events oldest first", () => {
  assert.deepEqual(
    Filters.arcEvents(SAMPLE, "arc-1").map((e) => e.id),
    ["arc-old", "arc-new"]
  );
});

test("groupByDate groups and orders newest date first", () => {
  const groups = Filters.groupByDate(SAMPLE);
  assert.equal(groups[0].date, "2026-11-30");
  assert.ok(groups.every((g) => g.events.length >= 1));
  const total = groups.reduce((n, g) => n + g.events.length, 0);
  assert.equal(total, SAMPLE.length);
});

function validateEventShape(e, where) {
  for (const key of ["id", "headline", "consensus_summary", "summary_long",
    "scale",
    "permanence", "composite", "domains", "source_count", "sources",
    "links", "primary_link", "story_arc_id", "event_date",
    "outlet_count", "lineage_count", "single_source", "early_developing"]) {
    assert.ok(key in e, `${where}: missing ${key}`);
  }
  // The longer version of the story rides every event (iteration
  // 11): the pipeline's synthesis contract asks for it and the
  // fixture writes one per event, so a missing or empty one here
  // is a data bug, not a shape the renderer should shrug at. (The
  // renderer still tolerates its absence on a live event.)
  assert.equal(typeof e.summary_long, "string",
    `${where}: summary_long is not a string`);
  assert.ok(e.summary_long.trim().length > 0,
    `${where}: summary_long is empty`);
  assert.ok(Math.abs(e.composite - (e.scale + e.permanence) / 2) < 0.051,
    `${where}: composite is not the mean of scale and permanence`);
  assert.ok(e.domains.length >= 1, `${where}: no domains`);
  for (const d of e.domains)
    assert.ok(Config.DOMAINS.includes(d), `${where}: unknown domain ${d}`);
  assert.equal(e.source_count, e.sources.length,
    `${where}: source_count disagrees with sources`);
  // Trust fields: outlets are mastheads, lineages are independent
  // reports with wire copies counted once.
  assert.equal(e.outlet_count, e.sources.length,
    `${where}: outlet_count disagrees with sources`);
  assert.ok(e.lineage_count >= 1 && e.lineage_count <= e.outlet_count,
    `${where}: lineage_count out of range`);
  assert.equal(e.single_source, e.lineage_count === 1,
    `${where}: single_source disagrees with lineage_count`);
  assert.equal(typeof e.early_developing, "boolean",
    `${where}: early_developing is not a boolean`);
  if (e.sources_differ != null) {
    assert.ok(Array.isArray(e.sources_differ),
      `${where}: sources_differ is not a typed list`);
    for (const entry of e.sources_differ) {
      assert.ok(Object.hasOwn(Cards.DIFFER_LABELS, entry.type),
        `${where}: unknown differ type ${entry.type}`);
      assert.ok(typeof entry.text === "string" && entry.text.trim(),
        `${where}: differ entry has no text`);
      // A differ line is a complete sentence or it is a bug: the text
      // must end with terminal punctuation, never mid word or mid
      // number. (Iteration 1's proof frame cut a line at its edge and
      // the panel read it as a truncation; this keeps the data honest
      // so the two can never be confused again.)
      assert.ok(/[.!?]["']?$/.test(entry.text.trim()),
        `${where}: differ text does not end a sentence: ${entry.text}`);
    }
  }
  assert.ok(e.links.some((l) => l.url === e.primary_link),
    `${where}: primary_link not among links`);
  for (const l of e.links)
    assert.ok([1, 2, 3].includes(l.tier),
      `${where}: link from ${l.source} carries no feed tier`);
  assert.ok(!Number.isNaN(Date.parse(e.event_date)),
    `${where}: unparseable event_date`);
}

test("rich fixture parses and every event matches the feed contract", () => {
  const feed = JSON.parse(
    readFileSync(join(here, "..", "data", "fixture-feed.json"), "utf8"));
  assert.equal(feed.fixture, true);
  assert.ok(feed.events.length >= 24, "fixture should carry ~25 events");
  const seen = new Set();
  for (const d of Config.DOMAINS) seen.add(d);
  for (const e of feed.events) {
    validateEventShape(e, `fixture ${e.id}`);
    e.domains.forEach((d) => seen.delete(d));
  }
  assert.equal(seen.size, 0, "fixture must cover all six domains");
  assert.ok(feed.events.some((e) => e.composite >= 8.0),
    "fixture needs genuinely major events");
  // Major means 8.0: that is the app's own floor for the major
  // view (Filters.MAJOR_FLOOR). The assertion used to demand 8.5;
  // the calibration leg's recalibrated fixture (owner ruling,
  // 2026-11-30: scores ran too high) tops out at 8.0, and a
  // fixture whose best story cannot enter the major view would
  // be the real failure.
  assert.ok(feed.events.some((e) => e.composite < 5),
    "fixture needs below-floor events");
  assert.ok(feed.events.some((e) => e.sources_differ),
    "fixture needs a sources-differ note");
  assert.ok(feed.events.some((e) => e.single_source),
    "fixture needs a single source event");
  assert.ok(feed.events.some((e) => e.early_developing),
    "fixture needs an early developing event");
  assert.ok(feed.events.some((e) =>
    e.outlet_count >= 2 && e.lineage_count === 1),
    "fixture needs an event where outlets share one wire report");
  assert.ok(feed.events.some((e) =>
    Array.isArray(e.sources_differ) &&
    new Set(e.sources_differ.map((d) => d.type)).size >= 2),
    "fixture needs an event with two differently typed differences");
  assert.ok(feed.events.some((e) => e.links.some((l) => l.tier === 1)),
    "fixture needs a tier 1 link so the Primary document label renders");
  assert.ok(feed.story_arcs.length >= 3, "fixture needs story arcs");
  const arcIds = new Set(feed.story_arcs.map((a) => a.id));
  for (const e of feed.events)
    if (e.story_arc_id) assert.ok(arcIds.has(e.story_arc_id));
  assert.ok(feed.story_arcs.some((a) => a.status === "resolved"),
    "fixture needs one resolved arc");
});

test("differ labels cover exactly the four pipeline types", () => {
  assert.deepEqual(Object.keys(Cards.DIFFER_LABELS).sort(),
    ["fact", "forecast", "framing", "interpretation"]);
  assert.equal(Cards.DIFFER_LABELS.fact, "Facts differ");
  assert.equal(Cards.DIFFER_LABELS.framing, "Framing differs");
  assert.equal(Cards.DIFFER_LABELS.interpretation, "Interpretation differs");
  assert.equal(Cards.DIFFER_LABELS.forecast, "Forecasts differ");
});

test("built feed.json (whatever build_site.py copied in) is valid", (t) => {
  if (!builtFeedIsFixture()) {
    t.skip("built feed.json is the live feed, not the fixture");
    return;
  }
  const feed = JSON.parse(
    readFileSync(join(here, "..", "data", "feed.json"), "utf8"));
  assert.ok(Array.isArray(feed.events) && feed.events.length >= 1);
  for (const e of feed.events) validateEventShape(e, `feed ${e.id}`);
  // The default filters must show something from the shipped data.
  const now = Math.max(...feed.events.map((e) => Date.parse(e.event_date)));
  const shown = Filters.filterEvents(feed.events, {
    minScore: Config.DEFAULT_MIN_SCORE, domains: [],
    timeframe: "30d", now: now + 3600e3,
  });
  assert.ok(shown.length >= 1, "default view would be empty");
});

test("belowBarCount counts in-scope stories under the floor", () => {
  // 30d view at 5.5: all five events are in scope, only "low" is under.
  assert.equal(Filters.belowBarCount(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "30d", now: NOW,
  }), 1);
  // 24h view: only "low" is in scope at all, and it is under the bar.
  assert.equal(Filters.belowBarCount(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "24h", now: NOW,
  }), 1);
  // Domain scope narrows the count: Geopolitics holds low (under) and
  // high (over).
  assert.equal(Filters.belowBarCount(SAMPLE, {
    minScore: 5.5, domains: ["Geopolitics"], timeframe: "30d", now: NOW,
  }), 1);
  // The major view's floor is 8.0 whatever the slider says: four of
  // the five events sit under it, and age does not shrink the scope.
  assert.equal(Filters.belowBarCount(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "major", now: NOW,
  }), 4);
  // belowBarCount plus the visible set always adds up to the scope.
  const visible = Filters.filterEvents(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "30d", now: NOW,
  });
  assert.equal(visible.length + 1, SAMPLE.length);
});

test("readingMinutes estimates from headline plus summary words", () => {
  assert.equal(Filters.readingMinutes([]), 0);
  const words = (n) => Array(n).fill("word").join(" ");
  const one = [{ headline: words(10), consensus_summary: words(390) }];
  assert.equal(Filters.readingMinutes(one), 2); // 400 words at 200 wpm
  const short = [{ headline: words(3), consensus_summary: words(20) }];
  assert.equal(Filters.readingMinutes(short), 1); // any real text: 1 min
  const silent = [{ headline: "", consensus_summary: "" }];
  assert.equal(Filters.readingMinutes(silent), 0);
  assert.equal(Filters.countWords("  a  b\tc\n"), 3);
  assert.equal(Filters.countWords(""), 0);
  assert.equal(Filters.countWords(null), 0);
});

test("readingMinutes formula: headline plus summary only, 200 wpm", () => {
  // The formula, pinned: minutes = 0 when the visible events carry
  // no headline or summary words at all, else
  // max(1, round(words / 200)), where words counts the headline and
  // the consensus summary of each event and nothing else. The
  // panel's arithmetic (13 stories, about 3 minutes) is this
  // formula on the shipped data: the default view's stories carry
  // about 40 headline plus summary words each.
  assert.equal(Filters.WORDS_PER_MINUTE, 200);
  const words = (n) => Array(n).fill("word").join(" ");
  // Rounding: 250 words is 1.25 minutes and reads as 1; 300 words
  // is 1.5 and reads as 2.
  assert.equal(
    Filters.readingMinutes([{ headline: words(50), consensus_summary: words(200) }]),
    1);
  assert.equal(
    Filters.readingMinutes([{ headline: words(50), consensus_summary: words(250) }]),
    2);
  // Nothing else on the card counts: not the differ text, not the
  // source names, not the score words. An event padded with a long
  // differ note estimates exactly like the same event without it.
  const lean = { headline: words(10), consensus_summary: words(30) };
  const padded = {
    ...lean,
    sources_differ: [{ type: "fact", text: words(5000) }],
    sources: ["A Very Long Masthead Name Indeed"],
  };
  assert.equal(Filters.readingMinutes([padded]), Filters.readingMinutes([lean]));
  assert.equal(Filters.readingMinutes([padded]), 1);
  // An explicit pace overrides the default.
  assert.equal(Filters.readingMinutes([lean], 20), 2);
});

test("partitionBySeen splits fresh from earlier, order preserved", () => {
  const out = Filters.partitionBySeen(SAMPLE, ["mid", "arc-old"]);
  assert.deepEqual(out.fresh.map((e) => e.id), ["low", "high", "arc-new"]);
  assert.deepEqual(out.earlier.map((e) => e.id), ["mid", "arc-old"]);
  const first = Filters.partitionBySeen(SAMPLE, []);
  assert.equal(first.fresh.length, SAMPLE.length);
  assert.equal(first.earlier.length, 0);
});

test("allSeen drives the completion state", () => {
  const visible = [SAMPLE[1], SAMPLE[3]]; // mid, arc-old
  assert.equal(Filters.allSeen(visible, ["mid", "arc-old", "x"]), true);
  assert.equal(Filters.allSeen(visible, ["mid"]), false);
  assert.equal(Filters.allSeen(visible, []), false);
  // Completion scenario: a return visit where the reader works through
  // the fresh group one card at a time.
  const groups = Filters.partitionBySeen(SAMPLE, ["low"]);
  let seen = ["low"];
  assert.equal(Filters.allSeen(SAMPLE, seen), false);
  for (const e of groups.fresh) {
    seen = Filters.mergeSeenIds(seen, [e.id]);
  }
  assert.equal(Filters.allSeen(SAMPLE, seen), true);
});

test("mergeSeenIds dedupes, appends, and caps", () => {
  assert.deepEqual(Filters.mergeSeenIds(["a", "b"], ["b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(Filters.mergeSeenIds([], []), []);
  assert.deepEqual(Filters.mergeSeenIds(null, ["a"]), ["a"]);
  const capped = Filters.mergeSeenIds(["a", "b", "c"], ["d"], 3);
  assert.deepEqual(capped, ["b", "c", "d"]); // oldest dropped first
});

test("parseSeenState is tolerant and round trips", () => {
  const empty = { ids: [], lastVisit: null, view: null };
  assert.deepEqual(Filters.parseSeenState(null), empty);
  assert.deepEqual(Filters.parseSeenState("not json"), empty);
  assert.deepEqual(Filters.parseSeenState('{"ids": "nope"}'), empty);
  const stored = JSON.stringify({
    ids: ["a", "a", "b", 42],
    lastVisit: 123,
    view: { timeframe: "7d" },
  });
  assert.deepEqual(Filters.parseSeenState(stored), {
    ids: ["a", "b"],
    lastVisit: 123,
    view: { timeframe: "7d" },
  });
});

test("a saved view restores the reader's settings on a fresh load", () => {
  // The settings persistence pin (owner bug report, 2026-11-30:
  // a refresh lost the bar, the domains, and the timeframe). The
  // round trip the app now runs: a non default view is written
  // into the seen state, the stored string is parsed back on the
  // next load, and restoreView hands the reader their own
  // settings again.
  const defaults = {
    minScore: Config.DEFAULT_MIN_SCORE,
    timeframe: Filters.DEFAULT_TIMEFRAME,
    allDomains: Config.DOMAINS,
  };
  const stored = JSON.stringify({
    ids: ["a"],
    lastVisit: 1796000000000,
    view: {
      minScore: 7.5,
      domains: ["Geopolitics", "Climate & Energy"],
      timeframe: "30d",
    },
  });
  const restored = Filters.restoreView(
    Filters.parseSeenState(stored).view, defaults);
  assert.deepEqual(restored, {
    minScore: 7.5,
    domains: ["Geopolitics", "Climate & Energy"],
    timeframe: "30d",
    sort: "significance-desc",
    bias: "any",
  });
  // A first visit has no stored view and gets the defaults exactly.
  assert.deepEqual(
    Filters.restoreView(Filters.parseSeenState(null).view, defaults),
    {
      minScore: Config.DEFAULT_MIN_SCORE,
      domains: Config.DOMAINS,
      timeframe: "7d",
      sort: "significance-desc",
      bias: "any",
    });
  // The sort order (iteration 13) restores like the rest of the
  // view, and an unknown one falls back to the default.
  assert.equal(
    Filters.restoreView({ sort: "time-asc" }, defaults).sort, "time-asc");
  assert.equal(
    Filters.restoreView({ sort: "sideways" }, defaults).sort,
    "significance-desc");
  // A stored empty domain list means all domains (owner ruling,
  // 2026-12-01): it restores as the full set, never as a view
  // with no domains.
  assert.deepEqual(
    Filters.restoreView({ domains: [] }, defaults).domains,
    Config.DOMAINS);
  // Garbage falls back piece by piece, never into a broken view:
  // unknown domains drop, an out of range bar clamps, an unknown
  // window returns to the default week.
  assert.deepEqual(
    Filters.restoreView(
      { minScore: 42, domains: ["Geopolitics", "Nonsense"],
        timeframe: "year" },
      defaults),
    { minScore: 10, domains: ["Geopolitics"], timeframe: "7d",
      sort: "significance-desc", bias: "any" });
  assert.deepEqual(Filters.restoreView("junk", defaults), {
    minScore: Config.DEFAULT_MIN_SCORE,
    domains: Config.DOMAINS,
    timeframe: "7d",
    sort: "significance-desc",
    bias: "any",
  });
});

test("the digest form starts from all domains and refuses an empty choice", () => {
  // Owner ruling, 2026-11-30 (6:28 PM MST): the digest domain
  // checkboxes default to all checked, and a submit with none
  // selected is blocked with an error. The old reading, none
  // selected means all, is retired.
  // A fresh form: no saved preferences at all, all six checked.
  assert.deepEqual(
    Filters.initialDigestDomains(null, Config.DOMAINS), Config.DOMAINS);
  assert.deepEqual(
    Filters.initialDigestDomains(undefined, Config.DOMAINS),
    Config.DOMAINS);
  // A legacy save can hold an empty list (it meant all under the
  // old reading); it still opens with all six checked.
  assert.deepEqual(
    Filters.initialDigestDomains([], Config.DOMAINS), Config.DOMAINS);
  // A saved subset opens with exactly that subset checked.
  assert.deepEqual(
    Filters.initialDigestDomains(["Science & Medicine", "Geopolitics"],
      Config.DOMAINS),
    ["Science & Medicine", "Geopolitics"]);
  // Unknown names in a saved list drop out.
  assert.deepEqual(
    Filters.initialDigestDomains(["Science & Medicine", "Nonsense"],
      Config.DOMAINS),
    ["Science & Medicine"]);
  // The submit guard: none checked is the error, word for word;
  // any real choice passes.
  assert.equal(Filters.digestDomainsError(0),
    "Choose at least one domain. The digest is drawn only from " +
    "the domains you choose.");
  assert.equal(Filters.digestDomainsError(1), null);
  assert.equal(Filters.digestDomainsError(6), null);
});

test("summarizeFilters words a filter view in one line", () => {
  // Short words throughout, so the one line stays short: "All" for
  // all domains, bare spans for the timeframes. Since iteration 8
  // the feed no longer renders this line (the collapsed bar is
  // gone); the words remain the canonical description of a view,
  // cross checked against the chip and criteria logic below.
  assert.equal(
    Filters.summarizeFilters({ minScore: 5.5, domains: [], timeframe: "7d" }),
    "Bar 5.5 · All · 7 days");
  assert.equal(
    Filters.summarizeFilters({
      minScore: 6, domains: ["Geopolitics"], timeframe: "24h",
    }),
    "Bar 6.0 · Geopolitics · 24 hours");
  assert.equal(
    Filters.summarizeFilters({
      minScore: 5.5,
      domains: ["Geopolitics", "Climate & Energy"],
      timeframe: "30d",
    }),
    "Bar 5.5 · Geopolitics, Climate & Energy · 30 days");
  // Three or more chosen domains become a count, keeping the line short.
  assert.equal(
    Filters.summarizeFilters({
      minScore: 5.5,
      domains: ["Geopolitics", "Climate & Energy", "Policy & Law"],
      timeframe: "7d",
    }),
    "Bar 5.5 · 3 domains · 7 days");
  // The major view's effective bar is 8.0 whatever the slider says.
  assert.equal(
    Filters.summarizeFilters({ minScore: 5.5, domains: [], timeframe: "major" }),
    "Bar 8.0 · All · Major events");
});

test("filters control: plain at the defaults, marked when the view differs", () => {
  const all = Config.DOMAINS; // six domains, all included at rest
  const defaults = {
    minScore: Config.DEFAULT_MIN_SCORE, timeframe: "7d",
    domainTotal: all.length,
  };
  const view = (over) => ({
    minScore: Config.DEFAULT_MIN_SCORE, domains: all, timeframe: "7d",
    ...over,
  });
  // At the defaults the control is one plain word: the reader's
  // view is the standard view, and nothing needs marking.
  assert.equal(Filters.filtersDiffer(view({}), defaults), false);
  assert.equal(Filters.filtersControlText(view({}), defaults), "Filters");
  // A moved bar marks the control.
  assert.equal(Filters.filtersDiffer(view({ minScore: 6.5 }), defaults), true);
  assert.equal(
    Filters.filtersControlText(view({ minScore: 10 }), defaults),
    "Filters · set");
  // One domain switched off marks it; so does every domain off.
  assert.equal(
    Filters.filtersDiffer(
      view({ domains: all.filter((d) => d !== "Geopolitics") }), defaults),
    true);
  assert.equal(Filters.filtersDiffer(view({ domains: [] }), defaults), true);
  // A different window marks it, including the major view, whose
  // slider value alone would look default.
  assert.equal(Filters.filtersDiffer(view({ timeframe: "24h" }), defaults), true);
  assert.equal(Filters.filtersDiffer(view({ timeframe: "30d" }), defaults), true);
  assert.equal(
    Filters.filtersControlText(view({ timeframe: "major" }), defaults),
    "Filters · set");
  // Back at the defaults in every part, the mark clears.
  assert.equal(
    Filters.filtersControlText(
      view({ minScore: 5.5, domains: all.slice(), timeframe: "7d" }), defaults),
    "Filters");
});

test("isFirstVisit reads the stored seen state", () => {
  assert.equal(Filters.isFirstVisit(Filters.parseSeenState(null)), true);
  assert.equal(Filters.isFirstVisit(Filters.parseSeenState("{}")), true);
  assert.equal(
    Filters.isFirstVisit(Filters.parseSeenState('{"ids": [], "lastVisit": null}')),
    true);
  assert.equal(
    Filters.isFirstVisit(
      Filters.parseSeenState('{"ids": ["a"], "lastVisit": 1796000000000}')),
    false);
  assert.equal(Filters.isFirstVisit(null), true);
});

test("trust line shows flags, else nothing (no Well sourced line)", () => {
  const base = {
    single_source: false, early_developing: false,
    lineage_count: 2, outlet_count: 2, source_count: 2,
  };
  // Caution flags only, singly and together; counts never appear.
  assert.equal(
    Cards.trustLineText({ ...base, single_source: true, lineage_count: 1 }),
    "Single source");
  assert.equal(
    Cards.trustLineText({ ...base, early_developing: true }),
    "Still developing");
  assert.equal(
    Cards.trustLineText({
      ...base, single_source: true, early_developing: true, lineage_count: 1,
    }),
    "Single source · Still developing");
  // A flag wins over the conclusion even on a well reported event.
  assert.equal(
    Cards.trustLineText({ ...base, early_developing: true, lineage_count: 5 }),
    "Still developing");
  // No flags: no conclusion at any lineage (iteration 21: the
  // Well sourced line is gone; the exception is flagged by the
  // top row mark instead, pinned below).
  assert.equal(Cards.trustLineText({ ...base, lineage_count: 3 }), null);
  assert.equal(Cards.trustLineText({ ...base, lineage_count: 7 }), null);
  assert.equal(Cards.notWellSourced({ ...base, lineage_count: 2 }), true);
  assert.equal(Cards.notWellSourced({ ...base, lineage_count: 3 }), false);
  assert.equal(Cards.notWellSourced({ ...base, lineage_count: null }), false);
  assert.equal(
    Cards.notWellSourced({ ...base, single_source: true, lineage_count: 9 }),
    true);
  // No flags and unremarkable sourcing: the face carries nothing.
  assert.equal(Cards.trustLineText({ ...base, lineage_count: 2 }), null);
  assert.equal(Cards.trustLineText({ ...base, lineage_count: 1 }), null);
  assert.equal(
    Cards.trustLineText({ ...base, lineage_count: null }), null);
});

test("the Phase III differ line is complete in fixture and built feed", () => {
  const full =
    "Medical press reports a 31 percent slowing; the company's release " +
    "says 35 percent, using a different analysis population.";
  const files = ["fixture-feed.json"];
  if (builtFeedIsFixture()) files.push("feed.json");
  for (const file of files) {
    const feed = JSON.parse(
      readFileSync(join(here, "..", "data", file), "utf8"));
    const ev = feed.events.find((e) => e.id === "fixture-06");
    assert.ok(ev, `${file}: fixture-06 missing`);
    assert.equal(ev.sources_differ.length, 1);
    assert.equal(ev.sources_differ[0].text, full,
      `${file}: the differ line is not the complete sentence`);
  }
});

test("fixture arcs carry the lifecycle fields; one event a moved score", () => {  const feed = JSON.parse(
    readFileSync(join(here, "..", "data", "fixture-feed.json"), "utf8"));
  assert.ok(feed.story_arcs.some((a) => a.status === "stalled"),
    "fixture needs one stalled arc");
  const resolved = feed.story_arcs.find((a) => a.status === "resolved");
  assert.ok(resolved.resolution_note,
    "the resolved arc needs its retrospective note");
  for (const a of feed.story_arcs) {
    assert.ok(Array.isArray(a.still_unknown),
      `${a.id}: still_unknown missing`);
    assert.ok("what_would_resolve" in a,
      `${a.id}: what_would_resolve missing`);
    assert.ok(a.headline_event_id, `${a.id}: headline_event_id missing`);
    assert.ok(Array.isArray(a.score_history) && a.score_history.length >= 1,
      `${a.id}: headline score history missing`);
  }
  const moved = feed.events.find(
    (e) => Array.isArray(e.score_history) && e.score_history.length === 2);
  assert.ok(moved, "fixture needs one event with a two entry score history");
  const last = moved.score_history[moved.score_history.length - 1];
  assert.equal(last.composite, moved.composite,
    "the newest history entry is the event's current score");
  assert.notEqual(moved.score_history[0].composite, moved.composite,
    "the older entry shows the judgment before it moved");
});

test("sortForFeed orders by day, then significance, then recency", () => {
  const mk = (id, composite, iso) => ({ id, composite, event_date: iso });
  const out = Filters.sortForFeed([
    mk("older-day-high", 9.0, "2026-11-28T10:00:00Z"),
    mk("same-day-early-high", 7.5, "2026-11-30T06:00:00Z"),
    mk("same-day-late-low", 6.0, "2026-11-30T11:00:00Z"),
    mk("same-day-late-high", 7.5, "2026-11-30T09:00:00Z"),
  ]).map((e) => e.id);
  assert.deepEqual(out, [
    "same-day-late-high", // same score as early-high, but newer
    "same-day-early-high",
    "same-day-late-low", // newest of the day, but the day's lowest score
    "older-day-high", // a newer day leads, whatever the score
  ]);
});

test("groupByDate orders events inside a day by significance", () => {
  const groups = Filters.groupByDate([
    ev("early-low", 5.5, ["Geopolitics"], 6),
    ev("late-high", 8.0, ["Geopolitics"], 1),
    ev("mid", 6.5, ["Geopolitics"], 3),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].events.map((e) => e.id),
    ["late-high", "mid", "early-low"]);
});

test("scopeCount counts everything in scope, above and below the bar", () => {
  assert.equal(Filters.scopeCount(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "30d", now: NOW,
  }), 5);
  assert.equal(Filters.scopeCount(SAMPLE, {
    minScore: 5.5, domains: ["Geopolitics"], timeframe: "30d", now: NOW,
  }), 2);
  assert.equal(Filters.scopeCount(SAMPLE, {
    minScore: 5.5, domains: [], timeframe: "24h", now: NOW,
  }), 1);
  // Scope is visible plus below bar, by construction.
  const criteria = { minScore: 5.5, domains: [], timeframe: "30d", now: NOW };
  assert.equal(
    Filters.scopeCount(SAMPLE, criteria),
    Filters.filterEvents(SAMPLE, criteria).length +
      Filters.belowBarCount(SAMPLE, criteria));
});

test("silenceKind separates a quiet day from a filtered empty view", () => {
  // The run produced a story above the app's floor: an empty view is
  // the reader's filters at work.
  assert.equal(Filters.silenceKind([
    ev("a", 7.0, ["Geopolitics"], 2), ev("b", 4.0, ["Geopolitics"], 3),
  ], 5.5), "no-matches");
  // Nothing in the run cleared the app's floor: a quiet day, whatever
  // the reader's filters say.
  assert.equal(Filters.silenceKind([
    ev("a", 5.0, ["Geopolitics"], 2), ev("b", 4.0, ["Geopolitics"], 3),
  ], 5.5), "quiet-day");
  assert.equal(Filters.silenceKind([], 5.5), "quiet-day");
  // At the floor counts as clearing it.
  assert.equal(Filters.silenceKind(
    [ev("a", 5.5, ["Geopolitics"], 2)], 5.5), "no-matches");
});

test("score face text names the score and its scale plainly", () => {
  assert.equal(Cards.scoreFaceText({ composite: 6 }), "Significance 6.0 of 10");
  assert.equal(Cards.scoreFaceText({ composite: 7.5 }), "Significance 7.5 of 10");
});

test("score history joins dates and scores with arrows, no colons", () => {
  const text = Cards.scoreHistoryText({
    score_history: [
      { at: "2026-11-25T18:00:00Z", composite: 6.0 },
      { at: "2026-11-27T18:00:00Z", composite: 7.5 },
    ],
  });
  assert.equal(text, "Score history · Nov 25 · 6.0 → Nov 27 · 7.5");
  assert.ok(!text.includes(":"), "no colon survives in the history line");
});

test("meta line merges trust and arc status on one row, trust first", () => {
  const base = {
    single_source: false, early_developing: false,
    lineage_count: 2, outlet_count: 2, source_count: 2,
  };
  // Both present: one line, trust then arc. With no caution the
  // arc stands alone (no Well sourced conclusion, iteration 21).
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 4 }, "resolved"),
    "Arc resolved");
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 4 }, "stalled"),
    "Story gone quiet");
  // A caution leads the line when an arc status follows it.
  assert.equal(
    Cards.metaLineText(
      { ...base, single_source: true, lineage_count: 1 }, "resolved"),
    "Single source · Arc resolved");
  assert.equal(
    Cards.metaLineText(
      { ...base, single_source: true, early_developing: true, lineage_count: 1 },
      "stalled"),
    "Single source · Still developing · Story gone quiet");
  // Only one present: it renders alone.
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 4 }, null), null);
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 2 }, "resolved"),
    "Arc resolved");
  // Neither: no line at all.
  assert.equal(Cards.metaLineText({ ...base, lineage_count: 2 }, null), null);
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 2 }, "developing"), null);
});

test("source entries dedupe outlets and keep pipeline order", () => {
  const entries = Cards.sourceEntries({
    headline: "Consensus headline",
    primary_link: "https://x.example/2",
    links: [
      { source: "A", url: "https://x.example/1", title: "t1", tier: 2 },
      { source: "B", url: "https://x.example/2", title: "t2", tier: 2 },
      { source: "A", url: "https://x.example/3", title: "t3", tier: 2 },
      { source: "C", url: "https://x.example/4", title: "t4", tier: 1 },
    ],
  });
  // The primary link's outlet leads; each outlet appears once.
  assert.deepEqual(entries.map((l) => l.source), ["B", "A", "C"]);
  assert.equal(Cards.FACE_SOURCE_NAMES, 2);
});

test("link labels rest on the emitted tier only", () => {
  assert.deepEqual(Cards.linkLabels({ tier: 1 }), ["Primary document"]);
  assert.deepEqual(Cards.linkLabels({ tier: 2 }), []);
  assert.deepEqual(Cards.linkLabels({ tier: 3 }), []);
  assert.deepEqual(Cards.linkLabels({}), []);
  assert.deepEqual(Cards.linkLabels(null), []);
});

test("arc face marker names only an ended arc", () => {
  assert.equal(Cards.arcStatusText("resolved"), "Arc resolved");
  assert.equal(Cards.arcStatusText("stalled"), "Story gone quiet");
  assert.equal(Cards.arcStatusText("developing"), null);
  assert.equal(Cards.arcStatusText("faded"), null);
  assert.equal(Cards.arcStatusText(null), null);
  assert.equal(Cards.arcStatusText(undefined), null);
});

test("each silence carries the copy its selection logic earns", () => {
  // The titles are three distinct sentences for three distinct states.
  assert.equal(Filters.SILENCE_TITLES["caught-up"], "You are all caught up.");
  assert.equal(
    Filters.SILENCE_TITLES["no-matches"], "Nothing matches this view.");
  // The quiet title follows the window the state was computed on:
  // a day, a week, a month, and for the major view, which has no
  // fixed span, the run itself.
  assert.equal(Filters.quietDayTitle("24h"), "A quiet day.");
  assert.equal(Filters.quietDayTitle("7d"), "A quiet week.");
  assert.equal(Filters.quietDayTitle("30d"), "A quiet month.");
  assert.equal(Filters.quietDayTitle("major"), "A quiet run.");

  // Quiet day: silenceKind says the run itself was quiet, and the one
  // line names the window the state was computed on, never "today"
  // about a longer view.
  const quietRun = [
    ev("a", 5.0, ["Geopolitics"], 2), ev("b", 4.0, ["Geopolitics"], 3),
  ];
  assert.equal(Filters.silenceKind(quietRun, 5.5), "quiet-day");
  assert.equal(Filters.quietDayLine("24h"),
    "Nothing in the last 24 hours cleared your bar.");
  assert.equal(Filters.quietDayLine("7d"),
    "Nothing in the last 7 days cleared your bar.");
  assert.equal(Filters.quietDayLine("30d"),
    "Nothing in the last 30 days cleared your bar.");
  assert.equal(Filters.quietDayLine("major"),
    "Nothing in the full run cleared your bar.");
  for (const tf of ["24h", "7d", "30d", "major"])
    assert.ok(!Filters.quietDayLine(tf).includes("today"),
      `${tf}: the quiet day line must not say today`);

  // No matches: silenceKind says the run had stories and the reader's
  // choices emptied the view; the cause names the bar and the domains.
  const loudRun = [
    ev("a", 7.0, ["Geopolitics"], 2), ev("b", 4.0, ["Geopolitics"], 3),
  ];
  assert.equal(Filters.silenceKind(loudRun, 5.5), "no-matches");
  const all = Config.DOMAINS;
  assert.equal(
    Filters.noMatchesCause({
      minScore: 10, domains: all, domainTotal: all.length,
      noDomains: false, timeframe: "7d",
    }),
    "Your bar is 10.0, and this view covers every domain.");
  assert.equal(
    Filters.noMatchesCause({
      minScore: 6, domains: ["Geopolitics"], domainTotal: all.length,
      noDomains: false, timeframe: "7d",
    }),
    "Your bar is 6.0, and this view covers only Geopolitics.");
  assert.equal(
    Filters.noMatchesCause({
      minScore: 6, domains: ["Geopolitics", "Climate & Energy"],
      domainTotal: all.length, noDomains: false, timeframe: "7d",
    }),
    "Your bar is 6.0, and this view covers only Geopolitics and Climate & Energy.");
  assert.equal(
    Filters.noMatchesCause({
      minScore: 6,
      domains: ["Geopolitics", "Climate & Energy", "Policy & Law"],
      domainTotal: all.length, noDomains: false, timeframe: "7d",
    }),
    "Your bar is 6.0, and this view covers only the 3 domains you chose.");
  // An empty domain list reads as every domain (owner ruling,
  // 2026-12-01): the "includes no domains" state no longer exists.
  assert.equal(
    Filters.noMatchesCause({
      minScore: 6, domains: [], domainTotal: all.length,
      noDomains: false, timeframe: "7d",
    }),
    "Your bar is 6.0, and this view covers every domain.");
  // The major view's cause names its effective bar, not the slider's.
  assert.equal(
    Filters.noMatchesCause({
      minScore: 5.5, domains: all, domainTotal: all.length,
      noDomains: false, timeframe: "major",
    }),
    "Your bar is 8.0, and this view covers every domain.");

  // None of the silence copy reassures or over claims.
  const copy = [
    ...Object.values(Filters.SILENCE_TITLES),
    Filters.quietDayTitle("24h"),
    Filters.quietDayTitle("7d"),
    Filters.quietDayTitle("30d"),
    Filters.quietDayTitle("major"),
    Filters.quietDayLine("7d"),
    Filters.noMatchesCause({
      minScore: 10, domains: all, domainTotal: all.length,
      noDomains: false, timeframe: "7d",
    }),
  ].join(" ");
  for (const banned of ["filter working", "needed you", "news when there is"])
    assert.ok(!copy.includes(banned), `banned phrase present: ${banned}`);
});

test("domain chips: toggle, criteria, and summary agree in every state", () => {
  const all = Config.DOMAINS; // six domains
  // Toggle switches one domain off or back on, from a full set.
  assert.deepEqual(
    Filters.toggleDomain(all, "Geopolitics"),
    all.filter((d) => d !== "Geopolitics"));
  assert.deepEqual(
    Filters.toggleDomain(["Geopolitics"], "Geopolitics"), []);
  assert.deepEqual(
    Filters.toggleDomain(["Geopolitics"], "Climate & Energy"),
    ["Geopolitics", "Climate & Energy"]);
  assert.deepEqual(
    Filters.toggleDomain([], "Geopolitics"), ["Geopolitics"]);

  // Criteria translation: all reads as the empty list, and empty
  // reads as all (owner ruling, 2026-12-01); some as the list.
  assert.deepEqual(Filters.criteriaDomains(all, all.length),
    { domains: [], noDomains: false });
  assert.deepEqual(Filters.criteriaDomains([], all.length),
    { domains: [], noDomains: false });
  assert.deepEqual(Filters.criteriaDomains(["Geopolitics"], all.length),
    { domains: ["Geopolitics"], noDomains: false });

  // The matcher reads an empty selection as every domain: the
  // owner's live scenario (bar 5.5, an empty stored domain list,
  // stories at 7.0 and 6.5 in the data) shows the stories.
  const emptyCriteria = {
    minScore: 5.5, timeframe: "30d", now: NOW,
    ...Filters.criteriaDomains([], all.length),
  };
  const ownerEvents = [
    ev("top", 7.0, ["Geopolitics"], 2),
    ev("mid1", 6.5, ["Science & Medicine"], 3),
    ev("mid2", 6.5, ["Climate & Energy"], 2),
    ev("low", 4.0, ["Geopolitics"], 2),
  ];
  assert.deepEqual(
    Filters.filterEvents(ownerEvents, emptyCriteria).map((e) => e.id),
    ["top", "mid1", "mid2"]);
  // A stored view whose domains list is empty restores as all.
  const restored = Filters.restoreView(
    { minScore: 5.5, domains: [], timeframe: "7d" },
    { minScore: 5.5, timeframe: "7d", allDomains: all });
  assert.deepEqual(restored.domains, all);

  // The summary words match the chip state: all, some, one.
  const view = (domains) => ({
    minScore: 5.5, domains, domainTotal: all.length,
    noDomains: false, timeframe: "7d",
  });
  assert.equal(Filters.summarizeFilters(view(all)), "Bar 5.5 · All · 7 days");
  assert.equal(
    Filters.summarizeFilters(view(["Geopolitics", "Climate & Energy"])),
    "Bar 5.5 · Geopolitics, Climate & Energy · 7 days");
  assert.equal(
    Filters.summarizeFilters(
      view(["Geopolitics", "Climate & Energy", "Policy & Law"])),
    "Bar 5.5 · 3 domains · 7 days");
  assert.equal(
    Filters.summarizeFilters(view(["Geopolitics"])),
    "Bar 5.5 · Geopolitics · 7 days");
  assert.equal(
    Filters.summarizeFilters(view([])), "Bar 5.5 · All · 7 days");
});

test("threshold wording matches the rule: at the bar clears it", () => {
  // The rule itself: a story scored exactly at the bar is in the
  // clearing set, and not in the below bar set.
  const atBar = [ev("edge", 5.5, ["Geopolitics"], 2)];
  const criteria = {
    minScore: 5.5, domains: [], timeframe: "30d", now: NOW,
  };
  assert.deepEqual(
    Filters.filterEvents(atBar, criteria).map((e) => e.id), ["edge"]);
  assert.equal(Filters.belowBarCount(atBar, criteria), 0);

  // The status line uses the clearing verb, in the exact form the
  // feed shows it. Iteration 12 (owner direction 2026-11-30): the
  // line is the only line under the header now, and it names the
  // window when the window is a plain span of time: "cleared your
  // bar this week".
  assert.equal(Filters.statusLine(13, 3, "this week"),
    "13 stories cleared your bar this week · about 3 minutes of reading.");
  assert.equal(Filters.statusLine(1, 1, "today"),
    "1 story cleared your bar today · about a minute of reading.");
  assert.equal(Filters.statusLine(2, 0, "this month"),
    "2 stories cleared your bar this month.");
  assert.equal(Filters.statusLine(13, 3),
    "13 stories cleared your bar · about 3 minutes of reading.");
  assert.equal(Filters.statusWindowWord("24h"), "today");
  assert.equal(Filters.statusWindowWord("7d"), "this week");
  assert.equal(Filters.statusWindowWord("30d"), "this month");
  assert.equal(Filters.statusWindowWord("all"), null);
  assert.equal(Filters.statusWindowWord("major"), null);
  assert.ok(!Filters.statusLine(13, 3).includes("above"),
    "the status line must not say above: at the bar clears it");

  // The caught up line and the no matches line keep "sit below".
  assert.equal(Filters.completionLine(3),
    "3 stories sit below your bar.");
  assert.equal(Filters.completionLine(1),
    "1 story sits below your bar.");
  assert.equal(Filters.completionLine(0),
    "Nothing sits below your bar in this view.");
  assert.equal(Filters.noMatchesBelowLine(16),
    "16 stories sit below your bar in this view.");
  assert.equal(Filters.noMatchesBelowLine(1),
    "1 story sits below your bar in this view.");
});

test("sources expansion label agrees with its count", () => {
  // One hidden source is singular; every other count is plural.
  // The feed and the archive share this builder, so both carry the
  // same words.
  assert.equal(Cards.moreSourcesLabel(1), "Show 1 more source");
  assert.equal(Cards.moreSourcesLabel(2), "Show 2 more sources");
  assert.equal(Cards.moreSourcesLabel(12), "Show 12 more sources");
});

// A minimal DOM stub, just enough for Cards.eventCard to build a
// card under node: elements record their children in order, which
// is all the structure test reads.
function fakeElement(tag) {
  return {
    tagName: tag.toUpperCase(),
    className: "",
    children: [],
    style: {},
    attributes: {},
    appendChild(child) { this.children.push(child); return child; },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener() {},
  };
}

test("card order: the lean face, then the expand region with the rest", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const event = {
      id: "card-1",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 3, outlet_count: 3, lineage_count: 3,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [{ at: "2026-11-29T10:00:00Z", composite: 7.5 }],
      sources_differ: [{ type: "fact", text: "Reports differ on the toll." }],
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
        { source: "B", url: "https://x.example/2", title: "A headline", tier: 2 },
        { source: "C", url: "https://x.example/3", title: "A headline", tier: 1 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    };
    // The list form (iteration 13, owner ruling): the face is
    // exactly three things, the one small top line (subject,
    // how long ago, the score tile), the title, and the short
    // description. Everything else waits in the region the
    // card's own arrow opens.
    const card = Cards.eventCard(event, {});
    assert.deepEqual(
      card.children.map((n) => n.className),
      ["card-meta", "card-headline", "summary", "card-more",
       "card-expand", "card-foot"]);
    // The top line: the subject tile (carrying its color
    // family), the age, and the score tile carrying just the
    // number, colored by its heat.
    const meta = card.children[0];
    assert.deepEqual(
      meta.children.map((n) => n.className),
      ["tag tag-domain-geopolitics", "card-date", "score-tile heat-orange"]);
    assert.equal(meta.children[2].textContent, "7.5");
    // The headline's words ride in its link (iteration 10): the
    // heading holds one anchor, and the anchor holds the text.
    assert.equal(card.children[1].children.length, 1);
    assert.equal(card.children[1].children[0].textContent, "A headline");
    assert.equal(card.children[2].textContent, "A summary.");
    // The region starts closed, and carries the rest in the
    // card's settled order: the assessment block (cautions and
    // arc only; the repeated score sentence is gone, iteration
    // 21), the scoring disclosure, the differ block. Sources
    // are not inline any more: they live behind the foot's
    // Sources button, in the pop up.
    const region = card.children[3];
    assert.equal(region.hidden, true);
    assert.deepEqual(
      region.children.map((n) => n.className),
      ["card-assess", "why-score", "differ"]);
    const assess = region.children[0];
    assert.deepEqual(assess.children.map((n) => n.className), []);
    const foot = card.children[5];
    assert.equal(foot.className, "card-foot");
    assert.ok(
      foot.children.some((n) => n.className === "sources-button"),
      "the foot carries the Sources button");
    // The expand control starts closed, and setCardExpanded moves
    // the region, the state, and the More line's word together
    // (iteration 14: the control is a chevron and a word, More
    // closed and Less open, centered at the card's foot).
    const expand = card.children[4];
    assert.equal(expand.attributes["aria-expanded"], "false");
    assert.deepEqual(
      expand.children.map((n) => n.className),
      ["expand-chevron", "expand-word"]);
    assert.equal(expand.children[1].textContent, "More");
    assert.equal(Cards.setCardExpanded(card, true), true);
    assert.equal(region.hidden, false);
    assert.equal(expand.attributes["aria-expanded"], "true");
    assert.equal(expand.children[1].textContent, "Less");
    assert.equal(Cards.setCardExpanded(card, false), false);
    assert.equal(region.hidden, true);
    assert.equal(expand.children[1].textContent, "More");

    // The full form is the whole card at once: no region, no
    // control, the assessment block back under the summary.
    const full = Cards.eventCard(event, { full: true });
    assert.deepEqual(
      full.children.map((n) => n.className),
      ["card-meta", "card-headline", "summary", "card-assess",
       "why-score", "differ", "card-foot"]);
    assert.deepEqual(
      full.children[3].children.map((n) => n.className), []);
  } finally {
    delete globalThis.document;
  }
});

test("the longer version rides in the expanded set, under its heading", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const event = {
      id: "card-long",
      headline: "A headline",
      consensus_summary: "A summary.",
      summary_long: "A longer telling. It runs to several sentences.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    };
    // In the list form the longer version leads the expand
    // region's story set, right after the assessment block.
    const card = Cards.eventCard(event, {});
    const region = card.children.find((n) => n.className === "card-more");
    const extended = region.children.find((n) => n.className === "extended");
    assert.equal(region.children[0].className, "card-assess");
    assert.equal(extended.children[0].textContent, "More of the story");
    assert.equal(extended.children[1].textContent,
      "A longer telling. It runs to several sentences.");
    // In the expanded form it follows the assessment block.
    const full = Cards.eventCard(event, { full: true });
    assert.deepEqual(
      full.children.map((n) => n.className),
      ["card-meta", "card-headline", "summary", "card-assess",
       "extended", "why-score", "card-foot"]);
    // An event without one has no block, in either form.
    const bare = { ...event, summary_long: null };
    assert.equal(Cards.extendedBlock(bare), null);
    assert.equal(Cards.extendedBlock({ ...event, summary_long: "  " }),
      null);
    assert.equal(
      Cards.eventCard(bare, { full: true }).children
        .some((n) => n.className === "extended"),
      false);
  } finally {
    delete globalThis.document;
  }
});

test("a seen story stays in the list and turns quiet, with no marker word", () => {
  // Iteration 13 (owner ruling): the word Read came off the face;
  // it read as a broken control. The muted class alone carries
  // the seen state now, and its persistence is untouched.
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const event = {
      id: "card-seen",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    };
    const hasMarker = (node) =>
      (node.className || "").split(" ").includes("seen-marker") ||
      (node.children || []).some(hasMarker);
    // Built seen: the muted class, and no marker anywhere.
    const seen = Cards.eventCard(event, { seen: true });
    assert.equal(seen.className, "card card-seen card-list");
    assert.equal(hasMarker(seen), false);
    // Built unseen: neither.
    const fresh = Cards.eventCard(event, {});
    assert.equal(fresh.className, "card card-list");
    assert.equal(hasMarker(fresh), false);
    // Applied live, as a story scrolls past: the same end state,
    // and applying it twice changes nothing twice.
    Cards.applySeen(fresh);
    Cards.applySeen(fresh);
    assert.equal(fresh.className, "card card-list card-seen");
    assert.equal(hasMarker(fresh), false);
  } finally {
    delete globalThis.document;
  }
});

test("the subject label is a reading path when the feed wires it", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const event = {
      id: "card-subject",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics", "Policy & Law"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    };
    // With the handler (the feed): each label is a button carrying
    // its subject's name.
    const wired = Cards.eventCard(event, { onSubjectClick: () => {} });
    const tags = wired.children[0].children.slice(0, 2);
    assert.deepEqual(tags.map((n) => n.tagName), ["BUTTON", "BUTTON"]);
    assert.deepEqual(tags.map((n) => n.textContent),
      ["Geopolitics", "Policy & Law"]);
    // Without it (the archive): the labels stay plain spans.
    const plain = Cards.eventCard(event, {});
    assert.deepEqual(
      plain.children[0].children.slice(0, 2).map((n) => n.tagName),
      ["SPAN", "SPAN"]);
  } finally {
    delete globalThis.document;
  }
});

test("card time is an age while fresh, a short date inside a week, a full date beyond", () => {
  // NOW is pinned at 2026-11-30T12:00:00Z at the top of this file.
  const at = (msAgo) => new Date(NOW - msAgo).toISOString();
  const MIN = 60e3, HOUR = 3600e3, DAY = 24 * HOUR;
  // Under a minute, and the singular forms.
  assert.equal(Cards.formatRelative(at(30e3), NOW), "just now");
  assert.equal(Cards.formatRelative(at(1 * MIN), NOW), "1 minute ago");
  assert.equal(Cards.formatRelative(at(40 * MIN), NOW), "40 minutes ago");
  // The boundaries the format turns on.
  assert.equal(Cards.formatRelative(at(59 * MIN), NOW), "59 minutes ago");
  assert.equal(Cards.formatRelative(at(1 * HOUR), NOW), "1 hour ago");
  assert.equal(Cards.formatRelative(at(3 * HOUR), NOW), "3 hours ago");
  assert.equal(Cards.formatRelative(at(23 * HOUR), NOW), "23 hours ago");
  assert.equal(Cards.formatRelative(at(24 * HOUR), NOW), "Nov 29");
  assert.equal(Cards.formatRelative(at(6 * DAY), NOW), "Nov 24");
  assert.equal(Cards.formatRelative(at(7 * DAY), NOW), "Nov 23, 2026");
  // An unparseable date falls back to the full form, untouched.
  assert.equal(Cards.formatRelative("not a date", NOW), "not a date");
});

test("a built card carries the relative time judged against the given clock", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const card = Cards.eventCard({
      id: "card-rel",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: new Date(NOW - 3 * 3600e3).toISOString(),
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    }, { now: NOW });
    const meta = card.children[0];
    const date = meta.children.find((n) => n.className === "card-date");
    assert.equal(date.textContent, "3 hours ago");
  } finally {
    delete globalThis.document;
  }
});

test("the headline opens the event's primary article in a new tab", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const base = {
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      story_arc_id: null,
    };
    const headlineOf = (card) => card.children[1];
    // The primary link governs, even when it is not the first
    // link in the array: it is the pipeline's named article.
    const withPrimary = Cards.eventCard({
      ...base, id: "card-link-1",
      links: [
        { source: "B", url: "https://x.example/2", title: "A headline", tier: 2 },
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
    }, {});
    const anchor = headlineOf(withPrimary).children[0];
    assert.equal(anchor.tagName, "A");
    assert.equal(anchor.href, "https://x.example/1");
    assert.equal(anchor.target, "_blank");
    assert.equal(anchor.rel, "noopener noreferrer");
    assert.equal(anchor.textContent, "A headline");
    // Without a primary link, the first source in the card's own
    // order stands in.
    const noPrimary = Cards.eventCard({
      ...base, id: "card-link-2",
      links: [
        { source: "B", url: "https://x.example/2", title: "A headline", tier: 2 },
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: null,
    }, {});
    assert.equal(headlineOf(noPrimary).children[0].href, "https://x.example/2");
    // With no links at all, the headline is plain text: no anchor.
    const noLinks = Cards.eventCard({
      ...base, id: "card-link-3", links: [], primary_link: null,
    }, {});
    assert.equal(headlineOf(noLinks).children.length, 0);
    assert.equal(headlineOf(noLinks).textContent, "A headline");
    assert.equal(Cards.headlineHref({ links: [], primary_link: null }), null);
  } finally {
    delete globalThis.document;
  }
});

test("the funnel line states the latest run from the stats the file carries", (t) => {
  if (!builtFeedIsFixture()) {
    t.skip("shipped stats are the live run's, not the fixture's");
    return;
  }
  // Against the shipped fixture stats, word for word. The counts
  // are the calibration leg's recalibrated run (2026-11-30):
  // 12 events at or above the bar, where the pre calibration
  // fixture claimed 26. The archive backfill (owner ruling,
  // 2026-11-30) then deepened the fixture to six months: the stats
  // now total the whole archive, 35 events at or above the bar of
  // 150 scored.
  const stats = JSON.parse(
    readFileSync(join(here, "..", "data", "stats.json"), "utf8"));
  // Iteration 12 (owner ruling 2026-11-30, 6:55 PM): the line
  // states all three stages in one breath: items read, events
  // they covered, and how many of those scored at or above the bar.
  assert.equal(
    Filters.funnelLine(stats),
    "In the latest run, 1,560 items were read, covering 150 " +
      "events; 35 of them scored at or above 5.5.");
  // Singular forms agree with their counts.
  assert.equal(
    Filters.funnelLine({
      default_bar: 5.5,
      totals: { raw_items: 1, events_published: 1, above_bar: 1 },
    }),
    "In the latest run, 1 item was read, covering 1 event; " +
      "1 of them scored at or above 5.5.");
  // Thousands carry their separator; the bar keeps its decimal.
  assert.equal(
    Filters.funnelLine({
      default_bar: 8,
      totals: { raw_items: 30125, events_published: 900, above_bar: 0 },
    }),
    "In the latest run, 30,125 items were read, covering 900 " +
      "events; 0 of them scored at or above 8.0.");
});

test("the funnel line is absent when the stats do not carry its numbers", () => {
  assert.equal(Filters.funnelLine(null), null);
  assert.equal(Filters.funnelLine({}), null);
  assert.equal(Filters.funnelLine({ totals: {} }), null);
  assert.equal(
    Filters.funnelLine({ default_bar: 5.5, totals: { raw_items: 10 } }),
    null);
  assert.equal(
    Filters.funnelLine({
      default_bar: "5.5", totals: { raw_items: 10, above_bar: 2 },
    }),
    null);
  // The events stage is required now (iteration 12): without the
  // covered count the line would skip the middle of the funnel.
  assert.equal(
    Filters.funnelLine({
      default_bar: 5.5, totals: { raw_items: 10, above_bar: 2 },
    }),
    null);
});

test("the default window is the week, everywhere it is read", () => {
  // Owner ruling, 2026-11-30, 6:14 PM MST: enough stories to
  // read is the week's count, so the week is the default. The
  // constant is the one value the app state, the panel's checked
  // radio, and the Filters control's defaults all read.
  assert.equal(Filters.DEFAULT_TIMEFRAME, "7d");
  // The quiet title for the default view is the week form.
  assert.equal(Filters.quietDayTitle(Filters.DEFAULT_TIMEFRAME),
    "A quiet week.");
  assert.equal(Filters.quietDayLine(Filters.DEFAULT_TIMEFRAME),
    "Nothing in the last 7 days cleared your bar.");
  // At the week default the Filters control is plain; the day
  // window is a choice away from the defaults, and marks it.
  const defaults = {
    minScore: Config.DEFAULT_MIN_SCORE,
    timeframe: Filters.DEFAULT_TIMEFRAME,
    domainTotal: Config.DOMAINS.length,
  };
  const view = (timeframe) => ({
    minScore: Config.DEFAULT_MIN_SCORE,
    domains: Config.DOMAINS,
    timeframe,
  });
  assert.equal(Filters.filtersControlText(view("7d"), defaults), "Filters");
  assert.equal(
    Filters.filtersControlText(view("24h"), defaults), "Filters · set");
  assert.equal(
    Filters.filtersControlText(view("30d"), defaults), "Filters · set");
});

test("the completion run line states the run's scale from the stats", (t) => {
  if (!builtFeedIsFixture()) {
    t.skip("shipped stats are the live run's, not the fixture's");
    return;
  }
  // Against the shipped fixture stats, word for word: what the
  // run read, what it scored, and how much of that cleared the
  // default bar. This is the line that rides under "You are all
  // caught up." so the filtering is visible at the finish. The
  // counts cover the whole fixture archive since the backfill
  // (owner ruling, 2026-11-30): 150 events scored, 35 above the bar.
  const stats = JSON.parse(
    readFileSync(join(here, "..", "data", "stats.json"), "utf8"));
  // Iteration 12 (owner ruling 2026-11-30, 6:55 PM): the same
  // three stages as the funnel line, in one breath.
  assert.equal(
    Filters.completionRunLine(stats),
    "In the latest run, 1,560 items were read, covering 150 " +
      "events; 35 of them cleared the default bar of 5.5.");
  // Singular forms agree with their counts.
  assert.equal(
    Filters.completionRunLine({
      default_bar: 5.5,
      totals: { raw_items: 1, events_published: 1, above_bar: 1 },
    }),
    "In the latest run, 1 item was read, covering 1 event; " +
      "1 of them cleared the default bar of 5.5.");
  // The title it rides under is untouched.
  assert.equal(Filters.SILENCE_TITLES["caught-up"], "You are all caught up.");
});

test("the completion run line is absent when the stats lack its numbers", () => {
  assert.equal(Filters.completionRunLine(null), null);
  assert.equal(Filters.completionRunLine({}), null);
  assert.equal(Filters.completionRunLine({ totals: {} }), null);
  assert.equal(
    Filters.completionRunLine({
      default_bar: 5.5, totals: { raw_items: 10, above_bar: 2 },
    }),
    null);
  assert.equal(
    Filters.completionRunLine({
      default_bar: 5.5,
      totals: { raw_items: 10, events_published: "32", above_bar: 2 },
    }),
    null);
});

test("subject reading narrows the criteria to the one subject", () => {
  const base = {
    minScore: 5.5, domains: ["Science & Medicine"], noDomains: false,
    timeframe: "7d", now: NOW,
  };
  const narrowed = Filters.subjectCriteria(base, "Geopolitics");
  assert.deepEqual(narrowed, { ...base, domains: ["Geopolitics"] });
  // The reader's own criteria are not mutated by the reading path.
  assert.deepEqual(base.domains, ["Science & Medicine"]);
  // The none state clears too: a subject read from a view with
  // every domain off still reads.
  assert.deepEqual(
    Filters.subjectCriteria({ ...base, domains: [], noDomains: true },
      "Geopolitics"),
    { ...base, domains: ["Geopolitics"], noDomains: false });
});

test("subject reading wins over the saved domain switches", () => {
  // The saved view excludes Geopolitics entirely.
  const saved = {
    minScore: 0, domains: ["Science & Medicine"], timeframe: "30d", now: NOW,
  };
  assert.deepEqual(
    Filters.filterEvents(SAMPLE, saved).map((e) => e.id), ["mid"]);
  // Reading Geopolitics on its own shows its stories anyway: the
  // tap is the intent, and the filters do not overrule it.
  const reading = Filters.subjectCriteria(saved, "Geopolitics");
  assert.deepEqual(
    Filters.filterEvents(SAMPLE, reading).map((e) => e.id).sort(),
    ["high", "low"]);
});

test("the subject view's note names an excluded subject, else is silent", () => {
  const all = Config.DOMAINS;
  assert.equal(Filters.subjectExcludedNote("Geopolitics", all), null);
  assert.equal(
    Filters.subjectExcludedNote("Geopolitics", ["Science & Medicine"]),
    "Geopolitics is not among the domains your filters include. " +
      "It is shown here because you chose to read it.");
  assert.equal(
    Filters.subjectExcludedNote("Geopolitics", []),
    "Geopolitics is not among the domains your filters include. " +
      "It is shown here because you chose to read it.");
  assert.equal(Filters.subjectExcludedNote(null, []), null);
});

test("view state parses tolerantly and the deck math holds its ends", () => {
  // Nothing stored: card view is the default (iteration 21,
  // owner ruling). A stored choice stands either way.
  assert.deepEqual(Filters.parseViewState(null),
    { mode: "cards", eventId: null });
  assert.deepEqual(Filters.parseViewState("not json"),
    { mode: "cards", eventId: null });
  assert.deepEqual(
    Filters.parseViewState('{"mode": "list", "eventId": "e1"}'),
    { mode: "list", eventId: "e1" });
  assert.deepEqual(
    Filters.parseViewState('{"mode": "cards", "eventId": "e1"}'),
    { mode: "cards", eventId: "e1" });
  assert.deepEqual(
    Filters.parseViewState('{"mode": "weird", "eventId": 42}'),
    { mode: "list", eventId: null });
  // The deck reopens at the remembered story when it is still in
  // the feed, and at the first story when it is gone.
  assert.equal(Filters.cardIndexForId(SAMPLE, "high"), 2);
  assert.equal(Filters.cardIndexForId(SAMPLE, "gone"), 0);
  assert.equal(Filters.cardIndexForId(SAMPLE, null), 0);
  assert.equal(Filters.cardIndexForId([], "high"), 0);
  // No wrapping: the ends are the ends.
  assert.equal(Filters.clampCardIndex(0, 5), 0);
  assert.equal(Filters.clampCardIndex(4, 5), 4);
  assert.equal(Filters.clampCardIndex(9, 5), 4);
  assert.equal(Filters.clampCardIndex(-2, 5), 0);
  assert.equal(Filters.clampCardIndex(2, 0), 0);
  assert.equal(Filters.clampCardIndex(1.7, 5), 1);
  // The position reads in the reader's terms.
  assert.equal(Filters.cardPositionText(0, 13), "Story 1 of 13");
  assert.equal(Filters.cardPositionText(12, 13), "Story 13 of 13");
});

test("all time: every age is in scope, and the bar stays the reader's", () => {
  // Iteration 12 (owner ruling 2026-11-30): a plain All time
  // timeframe exists alongside the windows. It scopes by age not
  // at all, so even the oldest sample event is in; the effective
  // floor is the reader's own bar, never the major preset's 8.0.
  const out = Filters.filterEvents(SAMPLE, {
    minScore: 0, domains: [], timeframe: "all", now: NOW,
  });
  assert.deepEqual(out.map((e) => e.id).sort(),
    ["arc-new", "arc-old", "high", "low", "mid"]);
  assert.equal(
    Filters.effectiveFloor({ minScore: 5.5, timeframe: "all" }), 5.5);
  assert.equal(
    Filters.effectiveFloor({ minScore: 7.5, timeframe: "all" }), 7.5);
  assert.equal(
    Filters.effectiveFloor({ minScore: 5.5, timeframe: "major" }), 8.0);
  // The view names it (Everything so far since the iteration 13
  // rename: the app has only been logging recently, and the name
  // says so), the quiet titles cover it, and a stored view of it
  // restores as itself.
  assert.equal(Filters.TIMEFRAME_LABELS.all, "Everything so far");
  assert.equal(Filters.quietDayTitle("all"), "A quiet run.");
  const restored = Filters.restoreView(
    { minScore: 8.0, domains: [], timeframe: "all" },
    { minScore: 5.5, domains: null, timeframe: "7d" },
    Config);
  assert.equal(restored.timeframe, "all");
  assert.equal(restored.minScore, 8.0);
  // Choosing All time differs from the defaults, so the Filters
  // control says so.
  const defaults = {
    minScore: Config.DEFAULT_MIN_SCORE,
    timeframe: Filters.DEFAULT_TIMEFRAME,
    domainTotal: Config.DOMAINS.length,
  };
  assert.equal(
    Filters.filtersControlText(
      { minScore: 8.0, domains: Config.DOMAINS, timeframe: "all" },
      defaults),
    "Filters · set");
});

test("dismissed ids: parse, add, remove, and the cap", () => {
  // Iteration 12: the dismissal store is a plain id list, parsed
  // as strictly as the rest of the reader's state.
  assert.deepEqual(Filters.parseDismissed(null), []);
  assert.deepEqual(Filters.parseDismissed("not json"), []);
  assert.deepEqual(Filters.parseDismissed('{"a":1}'), []);
  assert.deepEqual(Filters.parseDismissed('["a", 2, "b", "a"]'),
    ["a", "b"]);
  let ids = Filters.addDismissedId([], "x");
  ids = Filters.addDismissedId(ids, "x");
  assert.deepEqual(ids, ["x"], "adding twice keeps one entry");
  ids = Filters.addDismissedId(ids, "y");
  assert.deepEqual(Filters.removeDismissedId(ids, "x"), ["y"]);
  assert.deepEqual(Filters.removeDismissedId(ids, "gone"), ["x", "y"]);
  // The cap keeps the most recent dismissals.
  let many = [];
  for (let i = 0; i < Filters.DISMISSED_CAP + 5; i++) {
    many = Filters.addDismissedId(many, "id-" + i);
  }
  assert.equal(many.length, Filters.DISMISSED_CAP);
  assert.equal(many[many.length - 1], "id-" + (Filters.DISMISSED_CAP + 4));
});

test("saved stories: snapshots, most recent first, one per story", () => {
  // Iteration 12: saving keeps the whole event record, so the
  // Saved view can render a story whole after it leaves the feed.
  const a = { id: "a", headline: "A" };
  const b = { id: "b", headline: "B" };
  let stories = Filters.upsertSavedStory([], a);
  stories = Filters.upsertSavedStory(stories, b);
  assert.deepEqual(Filters.savedIds(stories), ["b", "a"]);
  // Saving the same story again refreshes its snapshot and moves
  // it to the front, never duplicates it.
  stories = Filters.upsertSavedStory(stories,
    { id: "a", headline: "A, updated" });
  assert.deepEqual(Filters.savedIds(stories), ["a", "b"]);
  assert.equal(stories[0].headline, "A, updated");
  stories = Filters.removeSavedStory(stories, "a");
  assert.deepEqual(Filters.savedIds(stories), ["b"]);
  // Parsing is as strict as the rest of the store: only records
  // with a string id survive, and junk yields an empty list.
  assert.deepEqual(Filters.parseSavedStories(null), []);
  assert.deepEqual(Filters.parseSavedStories("[1, 2]"), []);
  assert.deepEqual(
    Filters.savedIds(Filters.parseSavedStories(
      '[{"id":"x","headline":"X"},{"headline":"no id"}]')),
    ["x"]);
});

test("save toggles both ways, and both directions survive a reload", () => {
  // Iteration 14 (owner ruling): save is a toggle. The store
  // path is the same in both directions, and what a reload reads
  // back (the serialized store, parsed) is what the toggle left.
  const a = { id: "a", headline: "A" };
  let stories = Filters.upsertSavedStory([], a);
  const afterSave = Filters.parseSavedStories(JSON.stringify(stories));
  assert.deepEqual(Filters.savedIds(afterSave), ["a"],
    "saved once, present after a reload");
  stories = Filters.removeSavedStory(afterSave, "a");
  const afterUnsave = Filters.parseSavedStories(JSON.stringify(stories));
  assert.deepEqual(Filters.savedIds(afterUnsave), [],
    "unsaved, gone after a reload");
  // And back on again: the toggle never wedges.
  stories = Filters.upsertSavedStory(afterUnsave, a);
  assert.deepEqual(
    Filters.savedIds(Filters.parseSavedStories(JSON.stringify(stories))),
    ["a"]);
});

test("the score histogram: real bands, real heights, the bar placed", (t) => {
  if (!builtFeedIsFixture()) {
    t.skip("shipped stats are the live run's, not the fixture's");
    return;
  }
  // Iteration 12: the Scoring page's histogram geometry is a pure
  // builder over the run's band counts. Heights are relative to
  // the tallest band; the bar's position is its score as a share
  // of the 0 to 10 scale, because the bands are uniform.
  const stats = JSON.parse(
    readFileSync(join(here, "..", "data", "stats.json"), "utf8"));
  const hist = Filters.scoreHistogram(stats, 5.5);
  assert.equal(hist.bands.length, 10);
  assert.equal(hist.total, 150);
  assert.equal(hist.total,
    hist.bands.reduce((sum, b) => sum + b.count, 0));
  const tallest = Math.max(...hist.bands.map((b) => b.count));
  for (const band of hist.bands) {
    assert.equal(band.heightPct,
      Math.round((band.count / tallest) * 1000) / 10);
  }
  assert.equal(hist.barPct, 55);
  assert.equal(hist.barAlign, "center");
  // Edge bars keep their labels inside the chart.
  assert.equal(Filters.scoreHistogram(stats, 0.5).barAlign, "start");
  assert.equal(Filters.scoreHistogram(stats, 9.5).barAlign, "end");
  // The bar is clamped to the scale.
  assert.equal(Filters.scoreHistogram(stats, 12).bar, 10);
  assert.equal(Filters.scoreHistogram(stats, -2).bar, 0);
  // Missing or malformed bands render nothing.
  assert.equal(Filters.scoreHistogram(null, 5.5), null);
  assert.equal(Filters.scoreHistogram({}, 5.5), null);
  assert.equal(Filters.scoreHistogram({ score_bands: [] }, 5.5), null);
  assert.equal(
    Filters.scoreHistogram({ score_bands: [{ min: 0, max: 1 }] }, 5.5),
    null);
});

test("card actions: Save and Dismiss ride only when handlers are given", () => {
  // Iteration 12: the non touch form of the two gestures. Feed
  // cards (list and full) carry the actions row; a card built
  // without the handlers (the archive) carries none.
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const base = {
      id: "card-actions-1",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      sources_differ: null,
      links: [{ source: "A", url: "https://x.example/1", title: "t" }],
      primary_link: "https://x.example/1",
    };
    const findByClass = (node, cls) => {
      if ((node.className || "").split(" ").includes(cls)) return node;
      for (const child of node.children || []) {
        const hit = findByClass(child, cls);
        if (hit) return hit;
      }
      return null;
    };
    const withActions = Cards.eventCard(base, {
      now: NOW,
      saved: true,
      onSave() {},
      onDismiss() {},
    });
    const row = findByClass(withActions, "card-actions");
    assert.ok(row, "the actions row renders when handlers are given");
    const save = findByClass(row, "card-action-save");
    const dismiss = findByClass(row, "card-action-dismiss");
    assert.ok(save && dismiss, "both actions render");
    assert.equal(save.textContent, "Saved");
    assert.equal(save.attributes["aria-pressed"], "true");
    assert.equal(dismiss.textContent, "Dismiss");
    const plain = Cards.eventCard(base, { now: NOW });
    assert.equal(findByClass(plain, "card-actions"), null,
      "no handlers, no actions row");
  } finally {
    delete globalThis.document;
  }
});

test("status line: the out of form counts scored stories against scored stories", () => {
  // Iteration 14 (owner ruling, superseding iteration 13's
  // denominator): the line compares like with like, the cleared
  // scored stories against all the scored stories in the view,
  // so at a bar of 0.0 it shows every scored story. The articles
  // read are a different population and live in the completion
  // block's volume line. Without a total the plain form stands.
  assert.equal(
    Filters.statusLine(47, 3, "this week", 48),
    "47 out of 48 scored stories cleared your bar this week · about 3 minutes of reading.");
  assert.equal(
    Filters.statusLine(1, 1, "today", 1),
    "1 out of 1 scored stories cleared your bar today · about a minute of reading.");
  assert.equal(
    Filters.statusLine(6, 1, "this week", null),
    "6 stories cleared your bar this week · about a minute of reading.");
  assert.equal(
    Filters.statusLine(6, 1, null, 1560),
    "6 out of 1,560 scored stories cleared your bar · about a minute of reading.");
});

test("scored in scope: only stories carrying a score enter the count", () => {
  // The status line's denominator (iteration 14): in scope
  // stories with a numeric composite. A story in scope without
  // one was never scored and stays out, as does a scored story
  // outside the view's domains or window.
  const events = [
    ev("a", 7, ["Geopolitics"], 2),
    ev("b", 6, ["Geopolitics"], 3),
    { ...ev("c", 6, ["Geopolitics"], 3), composite: undefined },
    ev("e", 6, ["Climate & Energy"], 3),
    ev("f", 6, ["Geopolitics"], 40 * 24),
  ];
  const crit = { minScore: 5.5, domains: ["Geopolitics"], timeframe: "7d", now: NOW };
  assert.equal(Filters.scoredInScope(events, crit), 2);
  // A null score is no score either.
  assert.equal(
    Filters.scoredInScope(
      [{ ...ev("d", 6, ["Geopolitics"], 3), composite: null }], crit),
    0);
  // At a bar of 0.0 the cleared set is the whole scored set:
  // the numerator the feed computes (the view's stories at or
  // above the floor) equals the denominator, word for word the
  // truth the owner asked the line to tell.
  const crit0 = { ...crit, minScore: 0 };
  const cleared = Filters.filterEvents(events, crit0)
    .filter((e) => e.composite >= 0).length;
  assert.equal(cleared, Filters.scoredInScope(events, crit0));
  assert.equal(Filters.scoredInScope(events, crit0), 2);
});

test("timeframe gate: only Everything so far is gated (iteration 14)", () => {
  // Day, Week, and Month are free for every reader, signed out
  // included; "all" alone maps to its Pro feature.
  assert.equal(Filters.timeframeGate("all"), "everything");
  assert.equal(Filters.timeframeGate("24h"), null);
  assert.equal(Filters.timeframeGate("7d"), null);
  assert.equal(Filters.timeframeGate("30d"), null);
  assert.equal(Filters.timeframeGate("major"), null);
});

test("window volume line: articles read and stories scored, honestly absent", () => {
  // The completion block's line (iteration 14): the read count
  // the status line no longer carries, in the funnel's plain
  // voice, with the units kept straight (articles are read;
  // stories are scored).
  assert.equal(
    Filters.windowVolumeLine(1507, 48),
    "1,507 articles read in this window · 48 scored");
  assert.equal(
    Filters.windowVolumeLine(1, 1),
    "1 article read in this window · 1 scored");
  assert.equal(Filters.windowVolumeLine(null, 48), null);
  assert.equal(Filters.windowVolumeLine(1507, null), null);
  assert.equal(Filters.windowVolumeLine(undefined, undefined), null);
});

test("window story total: sums what the events carry, never a partial sum", () => {
  // The honesty rule: the total is the sum of item_count over
  // the in scope events only, and if any in scope event carries
  // no count the total is null (the completion volume line then
  // leaves itself out) rather than a padded or partial number.
  // Iteration 14 moved this total from the status line to the
  // completion block; the counting rule did not change.
  const counted = [
    { ...ev("a", 7, ["Geopolitics"], 2), item_count: 12 },
    { ...ev("b", 6, ["Geopolitics"], 3), item_count: 30 },
    { ...ev("c", 6, ["Climate & Energy"], 3), item_count: 99 },
  ];
  const crit = { minScore: 5.5, domains: ["Geopolitics"], timeframe: "7d", now: NOW };
  assert.equal(Filters.windowStoryTotal(counted, crit), 42);
  const partial = [
    { ...ev("a", 7, ["Geopolitics"], 2), item_count: 12 },
    { ...ev("b", 6, ["Geopolitics"], 3) },
  ];
  assert.equal(Filters.windowStoryTotal(partial, crit), null);
  assert.equal(Filters.windowStoryTotal([], crit), null);
  // An out of scope event without a count does not poison it.
  const outsideUncounted = [
    { ...ev("a", 7, ["Geopolitics"], 2), item_count: 12 },
    { ...ev("c", 6, ["Climate & Energy"], 3) },
  ];
  assert.equal(Filters.windowStoryTotal(outsideUncounted, crit), 12);
});

test("one level below: the band under the floor, named plainly", () => {
  // Iteration 13 (owner ruling): a bar of 7.0 offers the 6.0 to
  // 6.9 band, counting only stories inside the view's other
  // criteria; the offer steps down band by band and stops at
  // the floor of the scale and at an empty band.
  const events = [
    ev("in-band", 6.5, ["Geopolitics"], 2),
    ev("in-band-2", 6.0, ["Geopolitics"], 3),
    ev("at-bar", 7.0, ["Geopolitics"], 2),
    ev("lower", 5.5, ["Geopolitics"], 2),
    ev("other-domain", 6.5, ["Climate & Energy"], 2),
  ];
  const crit = { minScore: 7.0, domains: ["Geopolitics"], timeframe: "7d", now: NOW };
  assert.deepEqual(Filters.bandBelow(events, crit), { lo: 6, hi: 7, count: 2 });
  assert.equal(Filters.revealLabel(Filters.bandBelow(events, crit)),
    "Show stories scored 6.0 to 6.9");
  assert.equal(Filters.loweredFloor(crit), 6);
  // Stepped down once (the override), the next band is 5 to 6.
  const stepped = { ...crit, floorOverride: 6 };
  assert.deepEqual(Filters.bandBelow(events, stepped), { lo: 5, hi: 6, count: 1 });
  // Nothing in the band: no offer. Nothing below zero: no offer.
  assert.equal(Filters.bandBelow([ev("x", 7.5, ["Geopolitics"], 2)], crit), null);
  assert.equal(
    Filters.bandBelow(events, { ...crit, minScore: 0.5, floorOverride: 0 }),
    null);
  assert.equal(Filters.revealLabel(null), null);
});

test("floor override: the reveal lowers a view without touching the bar", () => {
  const crit = { minScore: 7.0, domains: [], timeframe: "7d", now: NOW };
  const events = [ev("a", 6.5, ["Geopolitics"], 2), ev("b", 7.5, ["Geopolitics"], 2)];
  assert.deepEqual(
    Filters.filterEvents(events, crit).map((e) => e.id), ["b"]);
  assert.deepEqual(
    Filters.filterEvents(events, { ...crit, floorOverride: 6 }).map((e) => e.id).sort(),
    ["a", "b"]);
  assert.equal(Filters.effectiveFloor({ ...crit, floorOverride: 6 }), 6);
  // Below counts read the same floor the view reads.
  assert.equal(Filters.belowBarCount(events, { ...crit, floorOverride: 6 }), 0);
  assert.equal(Filters.belowBarCount(events, crit), 1);
});

test("sort orders: significance or time, each way, defaulting to significance down", () => {
  // Iteration 13 (owner ruling): the reader's order, applied
  // across the whole window. Ties in significance break by
  // recency; an unknown order falls back to the default.
  const events = [
    ev("old-high", 8.0, ["Geopolitics"], 48),
    ev("new-mid", 6.0, ["Geopolitics"], 2),
    ev("mid-high", 8.0, ["Geopolitics"], 24),
    ev("new-low", 4.0, ["Geopolitics"], 1),
  ];
  const ids = (list) => list.map((e) => e.id);
  assert.deepEqual(ids(Filters.sortEvents(events, "significance-desc")),
    ["mid-high", "old-high", "new-mid", "new-low"]);
  assert.deepEqual(ids(Filters.sortEvents(events, "significance-asc")),
    ["new-low", "new-mid", "mid-high", "old-high"]);
  assert.deepEqual(ids(Filters.sortEvents(events, "time-desc")),
    ["new-low", "new-mid", "mid-high", "old-high"]);
  assert.deepEqual(ids(Filters.sortEvents(events, "time-asc")),
    ["old-high", "mid-high", "new-mid", "new-low"]);
  assert.deepEqual(ids(Filters.sortEvents(events, "bogus")),
    ids(Filters.sortEvents(events, "significance-desc")));
  assert.equal(Filters.DEFAULT_SORT, "significance-desc");
});

test("the score tile heat: green low, yellow middle, red at the top", () => {
  // Iteration 13 (owner ruling): the mapping pinned band by
  // band, honest to the score bands.
  assert.equal(Cards.scoreHeatClass(0), "heat-green");
  assert.equal(Cards.scoreHeatClass(3.9), "heat-green");
  assert.equal(Cards.scoreHeatClass(4.0), "heat-lime");
  assert.equal(Cards.scoreHeatClass(4.9), "heat-lime");
  assert.equal(Cards.scoreHeatClass(5.0), "heat-yellow");
  assert.equal(Cards.scoreHeatClass(5.9), "heat-yellow");
  assert.equal(Cards.scoreHeatClass(6.0), "heat-amber");
  assert.equal(Cards.scoreHeatClass(6.9), "heat-amber");
  assert.equal(Cards.scoreHeatClass(7.0), "heat-orange");
  assert.equal(Cards.scoreHeatClass(7.9), "heat-orange");
  assert.equal(Cards.scoreHeatClass(8.0), "heat-red");
  assert.equal(Cards.scoreHeatClass(10), "heat-red");
});

test("domain slugs name the six color families", () => {
  assert.equal(Cards.domainSlug("Geopolitics"), "geopolitics");
  assert.equal(Cards.domainSlug("Science & Medicine"), "science-medicine");
  assert.equal(Cards.domainSlug("AI & Technology"), "ai-technology");
  assert.equal(Cards.domainSlug("Macroeconomics"), "macroeconomics");
  assert.equal(Cards.domainSlug("Climate & Energy"), "climate-energy");
  assert.equal(Cards.domainSlug("Policy & Law"), "policy-law");
});

test("the stage card: the same three thing face, the full list in its expansion", () => {
  // Iteration 13 (owner rulings 10 and 13): the card view's
  // card is the three thing face at full screen size; its
  // expansion carries the sources as a full list, open, with
  // no second toggle and no compact line.
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const event = {
      id: "card-stage-1",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 3, outlet_count: 3, lineage_count: 3,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "t", tier: 2 },
        { source: "B", url: "https://x.example/2", title: "t", tier: 2 },
        { source: "C", url: "https://x.example/3", title: "t", tier: 1 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    };
    const findByClass = (node, cls) => {
      if ((node.className || "").split(" ").includes(cls)) return node;
      for (const child of node.children || []) {
        const hit = findByClass(child, cls);
        if (hit) return hit;
      }
      return null;
    };
    const card = Cards.eventCard(event, { stage: true, now: NOW });
    assert.ok(card.className.includes("card-stage"));
    // No More button in card view (iteration 21): expansion is
    // the swipe up gesture. Sources are not inline either; the
    // foot's Sources button opens the pop up.
    assert.deepEqual(
      card.children.map((n) => n.className),
      ["card-meta", "card-headline", "summary", "card-more", "card-foot"]);
    const region = card.children[3];
    assert.equal(region.children[0].className, "card-assess");
    assert.equal(findByClass(region, "sources"), null,
      "no inline sources in the stage expansion");
    assert.equal(findByClass(card, "card-expand"), null,
      "no More button on the stage card");
    assert.ok(findByClass(card, "sources-button"),
      "the foot carries the Sources button");
    // The face's tile carries its heat class.
    const tile = findByClass(card, "score-tile");
    assert.ok(tile.className.includes("heat-orange"));
    assert.equal(tile.textContent, "7.5");
    // And the subject tag carries its color family.
    const tag = findByClass(card, "tag");
    assert.ok(tag.className.includes("tag-domain-geopolitics"));
  } finally {
    delete globalThis.document;
  }
});

test("setSavedState follows the save button into the expansion", () => {
  // Iteration 13: the actions live in the expanded set; the
  // in place save sync finds the button there.
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const event = {
      id: "card-save-sync",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 7.5, scale: 7, permanence: 8,
      source_count: 2, outlet_count: 2, lineage_count: 2,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [{ source: "A", url: "https://x.example/1", title: "t", tier: 2 }],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    };
    const findByClass = (node, cls) => {
      if ((node.className || "").split(" ").includes(cls)) return node;
      for (const child of node.children || []) {
        const hit = findByClass(child, cls);
        if (hit) return hit;
      }
      return null;
    };
    const card = Cards.eventCard(event, {
      now: NOW, saved: false, onSave() {}, onDismiss() {},
    });
    // The face carries no actions; the region does.
    assert.equal(findByClass(card.children[0], "card-actions"), null);
    const region = findByClass(card, "card-more");
    assert.ok(findByClass(region, "card-actions"));
    const save = findByClass(card, "card-action-save");
    assert.equal(save.textContent, "Save");
    Cards.setSavedState(card, true);
    assert.equal(save.textContent, "Saved");
    assert.equal(save.attributes["aria-pressed"], "true");
    Cards.setSavedState(card, false);
    assert.equal(save.textContent, "Save");
    assert.equal(save.attributes["aria-pressed"], "false");
  } finally {
    delete globalThis.document;
  }
});

test("subtopic families mirror the taxonomy honestly", () => {
  const map = Config.SUBTOPIC_DOMAINS;
  assert.ok(map && typeof map === "object");
  for (const [subtopic, domain] of Object.entries(map)) {
    assert.ok(Config.SUBTOPICS.includes(subtopic),
      subtopic + " is not a known subtopic");
    assert.ok(Config.DOMAINS.includes(domain),
      domain + " is not a known domain");
    // Every mapped subtopic resolves to a real domain color class.
    assert.ok(Cards.domainSlug(domain), domain + " has no slug");
  }
  // Trade sits in two subjects' taxonomies, so it claims neither
  // family and keeps the neutral chip.
  assert.equal(map["Trade"], undefined);
  // Every subtopic but Trade has exactly one home.
  assert.equal(Object.keys(map).length, Config.SUBTOPICS.length - 1);
});

test("restoreView validates the bias band like the rest of the view", () => {
  // The lead source bias control (iteration 15): the band
  // restores with the rest of the view, an unknown band falls
  // back to any, and the control reads as set exactly while a
  // band is chosen.
  const defaults = {
    minScore: Config.DEFAULT_MIN_SCORE,
    timeframe: Filters.DEFAULT_TIMEFRAME,
    allDomains: Config.DOMAINS,
  };
  assert.equal(Filters.restoreView({}, defaults).bias, "any");
  assert.equal(Filters.restoreView({ bias: "left" }, defaults).bias, "left");
  assert.equal(Filters.restoreView({ bias: "center" }, defaults).bias, "center");
  assert.equal(Filters.restoreView({ bias: "bogus" }, defaults).bias, "any");
  assert.equal(Filters.restoreView({ bias: 3 }, defaults).bias, "any");
  const base = {
    minScore: Config.DEFAULT_MIN_SCORE,
    timeframe: Filters.DEFAULT_TIMEFRAME,
    allDomains: Config.DOMAINS,
  };
  assert.equal(
    Filters.filtersDiffer(Filters.restoreView({}, defaults), base), false);
  assert.equal(
    Filters.filtersDiffer(Filters.restoreView({ bias: "right" }, defaults), base),
    true);
});

test("the bias band scopes the matcher and the below bar count", () => {
  // With a band chosen, only stories whose lead outlet's resolved
  // band matches are in scope: an unrated lead (no resolved band)
  // matches nothing, and the below bar count follows the same
  // scope, so the subject reveal and the status line never count
  // stories the band has excluded.
  const events = [
    ev("lead-left", 9.0, ["Geopolitics"], 2),
    ev("lead-center", 9.0, ["Geopolitics"], 2),
    ev("lead-unrated", 9.0, ["Geopolitics"], 2),
    ev("lead-left-low", 3.0, ["Geopolitics"], 2),
  ];
  const criteria = {
    minScore: 5.5,
    domains: ["Geopolitics"],
    timeframe: "7d",
    now: NOW,
    biasBand: "left",
    biasByEvent: {
      "lead-left": "left",
      "lead-center": "center",
      "lead-left-low": "left",
    },
  };
  assert.deepEqual(
    Filters.filterEvents(events, criteria).map((e) => e.id),
    ["lead-left"]);
  assert.equal(Filters.belowBarCount(events, criteria), 1);
  // No band chosen: the bias fields are simply absent and every
  // story is judged on the old criteria alone.
  const open = {
    minScore: 5.5, domains: ["Geopolitics"], timeframe: "7d", now: NOW,
  };
  assert.deepEqual(
    Filters.filterEvents(events, open).map((e) => e.id).sort(),
    ["lead-center", "lead-left", "lead-unrated"]);
  // A subject view keeps the band: subjectCriteria carries the
  // whole criteria through.
  const subject = Filters.subjectCriteria(criteria, "Geopolitics");
  assert.equal(subject.biasBand, "left");
  assert.deepEqual(
    Filters.filterEvents(events, subject).map((e) => e.id),
    ["lead-left"]);
});

test("continuation: the expansion never repeats the preview (iteration 21)", () => {
  // Exact prefix: only what follows the preview remains.
  assert.equal(
    Cards.continuationText(
      "First sentence. Second one.",
      "First sentence. Second one. Third arrives. And a fourth."),
    "Third arrives. And a fourth.");
  // Sentence overlap without an exact prefix: the shared
  // leading sentences drop, the rest stands.
  assert.equal(
    Cards.continuationText(
      "First sentence.",
      "First sentence. Then the new part."),
    "Then the new part.");
  // Nothing new: no block at all.
  assert.equal(
    Cards.continuationText("Only this.", "Only this."), "");
  assert.equal(Cards.continuationText("P.", ""), "");
  assert.equal(Cards.continuationText("", "Full text."), "Full text.");
});

test("viewing never dismisses: seen round trip keeps the story (iteration 21)", () => {
  // The owner's scenario, at the logic layer the feed runs on:
  // a story is viewed (marked seen), the reader navigates away
  // (both stores persist), and returns (both stores reparse).
  // The story must still be in the feed: seen is not dismissed,
  // and the split only moves it to the Earlier group.
  const evs = SAMPLE;
  const target = evs[0];
  let seen = Filters.parseSeenState(null);
  seen = { ...seen, ids: Filters.mergeSeenIds(seen.ids, [target.id]) };
  const seenRaw = JSON.stringify(seen);
  const dismissedRaw = JSON.stringify(
    Filters.parseDismissed(localStorageLike(null)));
  function localStorageLike(v) { return v; }
  const seenBack = Filters.parseSeenState(seenRaw);
  const dismissedBack = Filters.parseDismissed(dismissedRaw);
  assert.ok(seenBack.ids.includes(target.id), "the view was recorded");
  assert.ok(!dismissedBack.includes(target.id), "viewing is not dismissing");
  const groups = Filters.partitionBySeen(evs, seenBack.ids);
  const everywhere = [...groups.fresh, ...groups.earlier];
  assert.ok(
    everywhere.some((e) => e.id === target.id),
    "the story is still in the feed after the return");
  assert.ok(groups.earlier.some((e) => e.id === target.id));
  // And restoring dismissed stories is a plain clearing of the
  // dismissed store: parse of the cleared store is empty.
  assert.deepEqual(Filters.parseDismissed("[]"), []);
});

test("window funnel line: real stages or nothing (iteration 21)", () => {
  assert.equal(
    Filters.windowFunnelLine(10500, 39, 14),
    "10,500 stories analyzed · 39 earned a score · 14 above your bar");
  assert.equal(
    Filters.windowFunnelLine(1, 1, 1),
    "1 story analyzed · 1 earned a score · 1 above your bar");
  assert.equal(Filters.windowFunnelLine(null, 39, 14), null);
  assert.equal(Filters.windowFunnelLine(10500, undefined, 14), null);
});

// --- The end of feed pools (owner refinement, 2026-12-02) -------------

function poolEv(id, scale, permanence, outlets, hoursAgo, domains = ["Geopolitics"]) {
  const base = ev(id, (scale + permanence) / 2, domains, hoursAgo);
  base.scale = scale;
  base.permanence = permanence;
  base.outlet_count = outlets;
  return base;
}

const POOL_CRIT = { minScore: 5.5, domains: [], timeframe: "30d", now: NOW };

test("pool labels: the owner's pattern with the reader's bar in the number's place", () => {
  assert.equal(
    Filters.poolButtonLabel("widely", 5.5, 3),
    "Show widely discussed (Scale > 5.5, low Permanence) · 3 stories");
  assert.equal(
    Filters.poolButtonLabel("widely", 5.5, 1),
    "Show widely discussed (Scale > 5.5, low Permanence) · 1 story");
  assert.equal(
    Filters.poolButtonLabel("underrated", 5.5, 2),
    "Show underrated (low Scale, Permanence > 5.5) · 2 stories");
  // A different reader, a different number: the bar is theirs.
  assert.equal(
    Filters.poolButtonLabel("widely", 6.0, 3),
    "Show widely discussed (Scale > 6.0, low Permanence) · 3 stories");
  assert.equal(
    Filters.poolButtonLabel("underrated", 4.5, 1),
    "Show underrated (low Scale, Permanence > 4.5) · 1 story");
  assert.equal(
    Filters.poolHeading("widely", 5.5),
    "Widely discussed (Scale > 5.5, low Permanence)");
  assert.equal(
    Filters.poolHeading("underrated", 5.5),
    "Underrated (low Scale, Permanence > 5.5)");
});

test("widely discussed: Scale over the bar, low Permanence, fresh, below the composite bar", () => {
  const story = poolEv("talked", 7.5, 2.5, 95, 13);
  const out = Filters.resolvePoolEvents([story], POOL_CRIT, "widely", [], NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].pool, "widely");
  assert.equal(out[0].coverage_count, 95);
  // The resolver marks a copy; the edition's own record is untouched.
  assert.equal(story.pool, undefined);
  // No coverage gate (the owner removed the 30 outlet threshold
  // on 2026-12-02): a narrowly carried story qualifies, and its
  // count rides along as information.
  const narrow = poolEv("narrow", 7.5, 2.5, 3, 13);
  const narrowOut = Filters.resolvePoolEvents([narrow], POOL_CRIT, "widely", [], NOW);
  assert.equal(narrowOut.length, 1);
  assert.equal(narrowOut[0].coverage_count, 3);
  // Each remaining condition is load bearing.
  const rejects = [
    poolEv("low-scale", 5.0, 2.5, 95, 13),       // Scale not over the bar
    poolEv("high-perm", 7.5, 5.5, 95, 13),       // Permanence not below it
    poolEv("in-feed", 9.0, 5.4, 95, 13),         // composite 7.2: in the feed
    poolEv("stale-48", 7.5, 2.5, 95, 48),        // the hard window's edge
    poolEv("stale-old", 7.5, 2.5, 95, 72),       // past the window
  ];
  assert.deepEqual(
    Filters.resolvePoolEvents(rejects, POOL_CRIT, "widely", [], NOW), []);
  // The reader's own bar judges: at a bar of 4.0 a Scale of 5.5
  // clears it, and the same story fails at the default bar.
  const lowerBarStory = poolEv("lower-bar", 5.5, 2.0, 60, 5);
  assert.equal(
    Filters.resolvePoolEvents([lowerBarStory],
      { ...POOL_CRIT, minScore: 4.0 }, "widely", [], NOW).length, 1);
  assert.equal(
    Filters.resolvePoolEvents([lowerBarStory], POOL_CRIT, "widely", [], NOW)
      .length, 0);
  // Dismissed stories stay out, and scope still applies.
  assert.deepEqual(
    Filters.resolvePoolEvents([story], POOL_CRIT, "widely", ["talked"], NOW),
    []);
  assert.deepEqual(
    Filters.resolvePoolEvents([story],
      { ...POOL_CRIT, domains: ["Climate & Energy"] }, "widely", [], NOW),
    []);
});

test("underrated: Permanence over the bar, low Scale, below the composite bar, no 48 hour expiry", () => {
  const story = poolEv("slow-burn", 2.5, 7.5, 3, 24 * 20);
  const out = Filters.resolvePoolEvents([story], POOL_CRIT, "underrated", [], NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].pool, "underrated");
  // The mirror conditions are load bearing too.
  const rejects = [
    poolEv("low-perm", 2.5, 5.0, 3, 5),          // Permanence not over the bar
    poolEv("high-scale", 5.5, 7.5, 3, 5),        // Scale not below it
    poolEv("in-feed", 5.4, 9.0, 3, 5),           // composite 7.2: in the feed
  ];
  assert.deepEqual(
    Filters.resolvePoolEvents(rejects, POOL_CRIT, "underrated", [], NOW), []);
  // No expiry of its own, but the edition's normal story window
  // applies: outside the view's window it is out, in Everything
  // so far it is in.
  const ancient = poolEv("ancient", 2.5, 7.5, 3, 24 * 40);
  assert.deepEqual(
    Filters.resolvePoolEvents([ancient], POOL_CRIT, "underrated", [], NOW), []);
  assert.equal(
    Filters.resolvePoolEvents([ancient],
      { ...POOL_CRIT, timeframe: "all" }, "underrated", [], NOW).length, 1);
});

test("a pool card shows no score tile and no score breakdown", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const base = {
      id: "pool-card",
      headline: "A headline",
      consensus_summary: "A summary.",
      domains: ["Geopolitics"],
      event_date: "2026-11-30T10:00:00Z",
      composite: 5.0, scale: 7.5, permanence: 2.5,
      source_count: 40, outlet_count: 95, lineage_count: 30,
      single_source: false, early_developing: false,
      summary_kind: "ai",
      score_history: [{ at: "2026-11-29T10:00:00Z", composite: 5.0 }],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
      pool: "widely",
      coverage_count: 95,
    };
    const findByClass = (node, cls) => {
      if ((node.className || "").split(" ").includes(cls)) return node;
      for (const child of node.children || []) {
        const hit = findByClass(child, cls);
        if (hit) return hit;
      }
      return null;
    };
    const card = Cards.eventCard(base, { now: NOW });
    assert.ok(card.className.includes("card-pool-widely"));
    assert.equal(findByClass(card, "score-tile"), null,
      "no score tile on a pool card");
    assert.equal(findByClass(card, "why-score"), null,
      "no score breakdown on a pool card");
    // The coverage count is stated plainly instead.
    const coverage = findByClass(card, "pool-coverage");
    assert.ok(coverage, "the coverage line renders");
    assert.equal(coverage.textContent, "Covered by 95 outlets");
    // The same story without the pool mark renders its score as usual.
    const plain = { ...base };
    delete plain.pool;
    delete plain.coverage_count;
    const feedCard = Cards.eventCard(plain, { now: NOW });
    assert.ok(findByClass(feedCard, "score-tile"));
    assert.ok(findByClass(feedCard, "why-score"));
  } finally {
    delete globalThis.document;
  }
});
