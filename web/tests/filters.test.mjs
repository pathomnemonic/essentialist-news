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
  for (const key of ["id", "headline", "consensus_summary", "scale",
    "permanence", "composite", "domains", "source_count", "sources",
    "links", "primary_link", "story_arc_id", "event_date",
    "outlet_count", "lineage_count", "single_source", "early_developing"]) {
    assert.ok(key in e, `${where}: missing ${key}`);
  }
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
  assert.ok(feed.events.some((e) => e.composite >= 8.5),
    "fixture needs genuinely major events");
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

test("built feed.json (whatever build_site.py copied in) is valid", () => {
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

test("trust line shows flags, else a conclusion, else nothing", () => {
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
  // No flags: the conclusion appears at three or more lineages.
  assert.equal(
    Cards.trustLineText({ ...base, lineage_count: 3 }), "Well sourced");
  assert.equal(
    Cards.trustLineText({ ...base, lineage_count: 7 }), "Well sourced");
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
  for (const file of ["fixture-feed.json", "feed.json"]) {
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
  // Both present: one line, trust then arc.
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 4 }, "resolved"),
    "Well sourced · Arc resolved");
  assert.equal(
    Cards.metaLineText({ ...base, lineage_count: 4 }, "stalled"),
    "Well sourced · Story gone quiet");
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
    Cards.metaLineText({ ...base, lineage_count: 4 }, null), "Well sourced");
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
  assert.equal(
    Filters.noMatchesCause({
      minScore: 6, domains: [], domainTotal: all.length,
      noDomains: true, timeframe: "7d",
    }),
    "Your bar is 6.0, and this view includes no domains.");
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

  // Criteria translation: all reads as the empty list, none as the
  // explicit noDomains flag, some as the list itself.
  assert.deepEqual(Filters.criteriaDomains(all, all.length),
    { domains: [], noDomains: false });
  assert.deepEqual(Filters.criteriaDomains([], all.length),
    { domains: [], noDomains: true });
  assert.deepEqual(Filters.criteriaDomains(["Geopolitics"], all.length),
    { domains: ["Geopolitics"], noDomains: false });

  // The matcher honors the none state: nothing is in scope, so the
  // view is empty and the counts are zero, never "all".
  const noneCriteria = {
    minScore: 0, timeframe: "30d", now: NOW,
    ...Filters.criteriaDomains([], all.length),
  };
  assert.deepEqual(Filters.filterEvents(SAMPLE, noneCriteria), []);
  assert.equal(Filters.scopeCount(SAMPLE, noneCriteria), 0);
  assert.equal(Filters.belowBarCount(SAMPLE, noneCriteria), 0);

  // The summary words match the chip state: all, some, one, none.
  const view = (domains) => ({
    minScore: 5.5, domains, domainTotal: all.length,
    noDomains: domains.length === 0, timeframe: "7d",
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
    Filters.summarizeFilters(view([])), "Bar 5.5 · No domains · 7 days");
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
  // feed shows it.
  assert.equal(Filters.statusLine(13, 3),
    "13 stories clear your bar · about 3 minutes of reading.");
  assert.equal(Filters.statusLine(1, 1),
    "1 story clears your bar · about a minute of reading.");
  assert.equal(Filters.statusLine(2, 0), "2 stories clear your bar.");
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

test("card order: story first, then the assessment block, then evidence", () => {
  globalThis.document = {
    createElement: fakeElement,
    createTextNode: (text) => ({ text }),
  };
  try {
    const card = Cards.eventCard({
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
    }, {});
    // The order, top to bottom: tags and date, headline, summary,
    // the assessment block, the scoring disclosure, the differ
    // block, the sources. Every string is the string the card
    // carried before the reorder.
    assert.deepEqual(
      card.children.map((n) => n.className),
      ["card-meta", "card-headline", "summary", "card-assess",
       "why-score", "differ", "sources"]);
    // The headline's words ride in its link (iteration 10): the
    // heading holds one anchor, and the anchor holds the text.
    assert.equal(card.children[1].children.length, 1);
    assert.equal(card.children[1].children[0].textContent, "A headline");
    assert.equal(card.children[2].textContent, "A summary.");
    // Inside the block: the significance line, then the trust and
    // arc line, close together.
    const assess = card.children[3];
    assert.deepEqual(
      assess.children.map((n) => n.className), ["score-line", "meta-line"]);
    assert.equal(assess.children[1].textContent, "Well sourced");
    // Three outlets, two named on the face: the expansion control
    // carries the singular form in the built card, not just in the
    // builder.
    const sources = card.children[6];
    const compact = sources.children.find(
      (n) => n.className === "sources-compact");
    const button = compact.children.find((n) => n.tagName === "BUTTON");
    assert.equal(button.textContent, "Show 1 more source");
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

test("the funnel line states the latest run from the stats the file carries", () => {
  // Against the shipped fixture stats, word for word.
  const stats = JSON.parse(
    readFileSync(join(here, "..", "data", "stats.json"), "utf8"));
  assert.equal(
    Filters.funnelLine(stats),
    "In the latest run, 1,560 items were read and 26 events " +
      "scored at or above 5.5.");
  // Singular forms agree with their counts.
  assert.equal(
    Filters.funnelLine({
      default_bar: 5.5, totals: { raw_items: 1, above_bar: 1 },
    }),
    "In the latest run, 1 item was read and 1 event scored at or above 5.5.");
  // Thousands carry their separator; the bar keeps its decimal.
  assert.equal(
    Filters.funnelLine({
      default_bar: 8, totals: { raw_items: 30125, above_bar: 0 },
    }),
    "In the latest run, 30,125 items were read and 0 events " +
      "scored at or above 8.0.");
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
});
