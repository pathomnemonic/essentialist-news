import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const PL = require("../js/personalize.js");
const F = require("../js/filters.js");

function ev(id, domains, composite, extra) {
  return Object.assign({
    id,
    domains,
    composite,
    headline: "Story " + id,
    consensus_summary: "Summary " + id,
    event_date: new Date(Date.now() - 3600e3).toISOString(),
    links: [{ source: "Reuters", url: "https://example.com/" + id }],
  }, extra || {});
}

test("parse: defaults, clamping, and list cleaning", () => {
  const d = PL.defaultPersonalization();
  assert.deepEqual(PL.parsePersonalization(null), d);
  assert.deepEqual(PL.parsePersonalization("not json"), d);
  const p = PL.parsePersonalization({
    subjectBars: { "World": 12, "Science": -2, "Arts": "high" },
    watchWords: [" mars ", "mars", "", 7],
    density: "roomy",
    readingFont: "serif",
    frontPage: true,
  });
  assert.equal(p.subjectBars.World, 10);
  assert.equal(p.subjectBars.Science, 0);
  assert.equal("Arts" in p.subjectBars, false);
  assert.deepEqual(p.watchWords, ["mars"]);
  assert.equal(p.density, "roomy");
  assert.equal(p.readingFont, "serif");
  assert.equal(p.frontPage, true);
  const bad = PL.parsePersonalization({ density: "huge", readingFont: "mono" });
  assert.equal(bad.density, "standard");
  assert.equal(bad.readingFont, "sans");
});

test("per subject bars judge each event against its subject's bar", () => {
  const criteria = {
    minScore: 5.5, domains: [], timeframe: "7d", now: Date.now(),
    subjectBars: { "World": 7, "Science": 5 },
  };
  const events = [
    ev("w6", ["World"], 6.0),   // under World's own bar of 7
    ev("w8", ["World"], 8.0),
    ev("s52", ["Science"], 5.2), // over Science's own bar of 5
    ev("a6", ["Arts"], 6.0),     // no subject bar: the view's 5.5
    ev("a5", ["Arts"], 5.0),
  ];
  assert.deepEqual(
    F.filterEvents(events, criteria).map((e) => e.id),
    ["w8", "s52", "a6"]
  );
  assert.equal(F.belowBarCount(events, criteria), 2);
  assert.equal(F.floorForEvent(criteria, events[0]), 7);
  assert.equal(F.floorForEvent(criteria, events[3]), 5.5);
  // The reveal's floorOverride wins outright over subject bars.
  const reveal = Object.assign({}, criteria, { floorOverride: 4 });
  assert.equal(F.floorForEvent(reveal, events[0]), 4);
});

test("outlet controls: mute hides led stories, boost marks any appearance", () => {
  const pers = PL.parsePersonalization({
    mutedOutlets: ["Daily Wire"],
    boostedOutlets: ["Reuters"],
  });
  const led = ev("a", ["World"], 7, {
    links: [{ source: "Daily Wire", url: "https://x" },
            { source: "Reuters", url: "https://y" }],
  });
  const carried = ev("b", ["World"], 7, {
    links: [{ source: "Reuters", url: "https://y" },
            { source: "Daily Wire", url: "https://x" }],
  });
  assert.equal(PL.isMuted(led, pers), true);
  assert.equal(PL.isMuted(carried, pers), false);
  assert.equal(PL.isBoosted(led, pers), true);
  assert.deepEqual(
    PL.applyOutletControls([led, carried], pers).map((e) => e.id), ["b"]);
});

test("watch words match headline and summaries, case aside", () => {
  const pers = PL.parsePersonalization({ watchWords: ["Mars", "fusion"] });
  assert.equal(PL.watchWordHit(ev("a", ["Science"], 7, {
    headline: "A MARS mission launches",
  }), pers), "Mars");
  assert.equal(PL.watchWordHit(ev("b", ["Science"], 7, {
    consensus_summary: "Cold fusion, claimed again",
  }), pers), "fusion");
  assert.equal(PL.watchWordHit(ev("c", ["Science"], 7), pers), null);
});

test("ordering: pinned first, then read weight, boost floats inside a subject", () => {
  const pers = PL.parsePersonalization({
    pinnedSubjects: ["Science"],
    boostedOutlets: ["AP"],
    frontPage: true,
  });
  const events = [
    ev("w1", ["World"], 9),
    ev("s1", ["Science"], 6),
    ev("a1", ["Arts"], 8),
    ev("s2", ["Science"], 7, {
      links: [{ source: "AP", url: "https://ap" }],
    }),
    ev("a2", ["Arts"], 7),
  ];
  const counts = { "Arts": 3, "World": 1 };
  assert.deepEqual(
    PL.orderEvents(events, pers, counts).map((e) => e.id),
    ["s2", "s1", "a1", "a2", "w1"]
  );
  // Front page off and nothing pinned or boosted: order untouched.
  const plain = PL.parsePersonalization({});
  assert.deepEqual(
    PL.orderEvents(events, plain, counts).map((e) => e.id),
    ["w1", "s1", "a1", "s2", "a2"]
  );
});

test("digest length: essentials caps at five, everything keeps all", () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ id: String(i) }));
  assert.equal(PL.styledDigestEvents(many, "essentials").length, 5);
  assert.equal(PL.styledDigestEvents(many, "everything").length, 8);
  assert.equal(PL.ESSENTIALS_COUNT, 5);
});
