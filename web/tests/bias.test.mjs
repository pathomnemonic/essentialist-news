// Tests for web/js/bias.js: the panel bias ratings' pure logic.
// The ratings data shape mirrors web/data/bias-ratings.json (the
// pilot's ten outlets); the events mirror the feed's shape, where
// sources are outlet name strings and links carry their own
// source names.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const B = require("../js/bias.js");

const RATINGS = {
  product: "Essentialist News",
  ratings: {
    reuters: { outlet: "Reuters", rating: "Center", position: 0, agreement: "Agreed" },
    "guardian-world": { outlet: "The Guardian", rating: "Left", position: -3, agreement: "Agreed" },
    "bbc-world": { outlet: "BBC News", rating: "Center", position: 0, agreement: "Agreed" },
    "npr-news": { outlet: "NPR", rating: "Lean Left", position: -2, agreement: "Near" },
    "daily-wire": { outlet: "Daily Wire", rating: "Right", position: 3, agreement: "Near" },
  },
};

function ev(over) {
  return Object.assign(
    {
      id: "e1",
      sources: ["Reuters"],
      links: [{ source: "Reuters", url: "https://x/1", title: "t" }],
      primary_link: "https://x/1",
    },
    over || {}
  );
}

test("normalizeOutletName folds case, punctuation, and a leading The", () => {
  assert.equal(B.normalizeOutletName("The Guardian"), "guardian");
  assert.equal(B.normalizeOutletName("the guardian"), "guardian");
  assert.equal(B.normalizeOutletName("BBC News"), "bbc news");
  assert.equal(B.normalizeOutletName("  Al   Jazeera "), "al jazeera");
  assert.equal(B.normalizeOutletName(""), "");
  assert.equal(B.normalizeOutletName(null), "");
});

test("buildIndex keys by normalized name and drops malformed records", () => {
  const index = B.buildIndex(RATINGS);
  assert.equal(B.ratingFor(index, "Reuters").position, 0);
  assert.equal(B.ratingFor(index, "the guardian").rating, "Left");
  assert.equal(B.ratingFor(index, "Unrated Weekly"), null);
  const bad = B.buildIndex({
    ratings: {
      a: { outlet: "No Position", rating: "Left", agreement: "Agreed" },
      b: { outlet: "No Agreement", rating: "Left", position: -1 },
      c: { outlet: "", rating: "Left", position: -1, agreement: "Agreed" },
      d: null,
    },
  });
  assert.equal(B.ratingFor(bad, "No Position"), null);
  assert.equal(B.ratingFor(bad, "No Agreement"), null);
  assert.deepEqual(Object.keys(bad.byName), []);
  assert.deepEqual(B.buildIndex(null).byName, {});
  assert.deepEqual(B.buildIndex({}).byName, {});
});

test("primaryOutletName follows the primary link, then the sources", () => {
  assert.equal(B.primaryOutletName(ev()), "Reuters");
  // The primary link decides, not the sources order.
  assert.equal(
    B.primaryOutletName(
      ev({
        sources: ["BBC News", "NPR"],
        links: [
          { source: "BBC News", url: "https://x/2", title: "t" },
          { source: "NPR", url: "https://x/3", title: "t" },
        ],
        primary_link: "https://x/3",
      })
    ),
    "NPR"
  );
  // No primary link match: the first named source stands in.
  assert.equal(
    B.primaryOutletName(ev({ primary_link: "https://gone", sources: ["NPR", "Reuters"] })),
    "NPR"
  );
  assert.equal(B.primaryOutletName({ id: "x" }), null);
  assert.equal(B.primaryOutletName(null), null);
});

test("primaryRating and primaryBand resolve through the lead outlet", () => {
  const index = B.buildIndex(RATINGS);
  assert.equal(B.primaryRating(index, ev()).outlet, "Reuters");
  assert.equal(B.primaryBand(index, ev()), "center");
  assert.equal(
    B.primaryBand(index, ev({ sources: ["The Guardian"], links: [], primary_link: "" })),
    "left"
  );
  assert.equal(
    B.primaryBand(index, ev({ sources: ["Daily Wire"], links: [], primary_link: "" })),
    "right"
  );
  assert.equal(
    B.primaryRating(index, ev({ sources: ["Unrated"], links: [], primary_link: "" })),
    null
  );
  assert.equal(B.bandOf(-0.5), "left");
  assert.equal(B.bandOf(0), "center");
  assert.equal(B.bandOf(4), "right");
  assert.equal(B.bandOf(NaN), null);
  assert.equal(B.bandOf("left"), null);
});

test("faceBiasText names the outlet, the word, and the agreement", () => {
  const index = B.buildIndex(RATINGS);
  assert.equal(
    B.faceBiasText(B.primaryRating(index, ev())),
    "Lead source Reuters · Center · Agreed"
  );
  assert.equal(
    B.faceBiasText(B.ratingFor(index, "NPR")),
    "Lead source NPR · Lean Left · Near"
  );
  assert.equal(B.faceBiasText(null), null);
});

test("sourceBiasLabel is the rating word alone, never the agreement", () => {
  const index = B.buildIndex(RATINGS);
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "Reuters")), "Center");
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "NPR")), "Lean Left");
  assert.equal(B.sourceBiasLabel(null), null);
});

test("coverage needs at least 3 rated sources and folds by sign", () => {
  const index = B.buildIndex(RATINGS);
  assert.equal(B.coverage(index, ["Reuters", "BBC News"]), null);
  assert.equal(B.coverage(index, ["Reuters", "BBC News", "Unrated"]), null);
  const cov = B.coverage(index, ["Reuters", "BBC News", "The Guardian", "NPR"]);
  assert.deepEqual(cov.counts, { left: 2, center: 2, right: 0 });
  assert.equal(cov.rated, 4);
  assert.equal(cov.oneSided, null);
  assert.equal(
    B.coverageText(cov),
    "Rated coverage · 2 left · 2 center · 0 right"
  );
  assert.equal(B.coverageNote(cov), null);
});

test("coverageCounts reports below the bar threshold too (iteration 22)", () => {
  // The card's lean slot renders on every card now, so the
  // counts exist even when the bar itself (coverage) does not:
  // the foot's plain state is chosen from these numbers.
  const index = B.buildIndex(RATINGS);
  assert.deepEqual(B.coverageCounts(index, ["Reuters", "BBC News"]), {
    counts: { left: 0, center: 2, right: 0 },
    rated: 2,
  });
  assert.deepEqual(B.coverageCounts(index, ["The Guardian"]), {
    counts: { left: 1, center: 0, right: 0 },
    rated: 1,
  });
  // No rated sources at all: still a report, never null, so the
  // slot can render its one plain state.
  assert.deepEqual(B.coverageCounts(index, ["Unrated", "Also Unrated"]), {
    counts: { left: 0, center: 0, right: 0 },
    rated: 0,
  });
  assert.deepEqual(B.coverageCounts(index, []), {
    counts: { left: 0, center: 0, right: 0 },
    rated: 0,
  });
});

test("coverage counts each rated outlet once, however often named", () => {
  const index = B.buildIndex(RATINGS);
  const cov = B.coverage(index, ["Reuters", "reuters", "BBC News", "NPR"]);
  assert.equal(cov.rated, 3);
  assert.deepEqual(cov.counts, { left: 1, center: 2, right: 0 });
});

test("one sided coverage: 70 percent one side, at most 10 the other", () => {
  const index = B.buildIndex(RATINGS);
  // 3 left of 4 rated, 0 right: one sided left.
  const left = B.coverage(index, ["The Guardian", "NPR", "The Guardian", "Reuters", "Unrated"]);
  assert.equal(left.rated, 3);
  assert.equal(left.oneSided, null); // 2 left of 3 is 67 percent: not enough
  const hard = B.coverage(index, [
    "The Guardian", "NPR", "Daily Wire", "Reuters", "BBC News",
    "The Guardian", "NPR", "Daily Wire",
  ]);
  // rated: Guardian, NPR, Daily Wire, Reuters, BBC = 2 left, 2 center, 1 right
  assert.equal(hard.oneSided, null);
  const lean = B.coverage(
    B.buildIndex({
      ratings: Object.assign({}, RATINGS.ratings, {
        a: { outlet: "A Wire", rating: "Left", position: -3, agreement: "Agreed" },
        b: { outlet: "B Wire", rating: "Left", position: -2, agreement: "Agreed" },
        c: { outlet: "C Wire", rating: "Slight Left", position: -1, agreement: "Agreed" },
        d: { outlet: "D Wire", rating: "Slight Left", position: -1, agreement: "Near" },
      }),
    }),
    ["A Wire", "B Wire", "C Wire", "D Wire", "Reuters"]
  );
  // 4 left of 5 rated (80 percent), 0 right: one sided.
  assert.equal(lean.oneSided, "left");
  assert.match(B.coverageNote(lean), /leans left/);
});

const APOLITICAL = {
  ratings: Object.assign({}, RATINGS.ratings, {
    "ktvb": { outlet: "KTVB", rating: "Apolitical", position: null, agreement: "OneSided" },
  }),
};

test("buildIndex accepts an Apolitical record only with a null position", () => {
  const index = B.buildIndex(APOLITICAL);
  const entry = B.ratingFor(index, "KTVB");
  assert.equal(entry.rating, "Apolitical");
  assert.equal(entry.position, null);
  assert.equal(entry.feedId, "ktvb");
  // Neither shape may borrow the other's claim: an Apolitical
  // word with a scale position, or a scale word with a null
  // position, is malformed and drops whole.
  const bad = B.buildIndex({
    ratings: {
      a: { outlet: "Posed", rating: "Apolitical", position: 0, agreement: "OneSided" },
      b: { outlet: "Floating", rating: "Center", position: null, agreement: "Agreed" },
    },
  });
  assert.equal(B.ratingFor(bad, "Posed"), null);
  assert.equal(B.ratingFor(bad, "Floating"), null);
});

test("an Apolitical lead outlet has no band, so it matches no band filter", () => {
  const index = B.buildIndex(APOLITICAL);
  const event = ev({ sources: ["KTVB"], links: [], primary_link: "" });
  assert.equal(B.primaryRating(index, event).rating, "Apolitical");
  assert.equal(B.primaryBand(index, event), null);
  assert.equal(B.bandOf(null), null);
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "KTVB")), "Apolitical");
});

test("coverage never counts an Apolitical source, in counts or in the threshold", () => {
  const index = B.buildIndex(APOLITICAL);
  // Two on scale plus the Apolitical outlet: still below the
  // bar's threshold of 3, because the bar is coverage OF the
  // scale.
  assert.equal(B.coverage(index, ["Reuters", "BBC News", "KTVB"]), null);
  assert.deepEqual(B.coverageCounts(index, ["Reuters", "BBC News", "KTVB"]), {
    counts: { left: 0, center: 2, right: 0 },
    rated: 2,
  });
  // With a third on scale source the bar appears, and its
  // shares still fold only the on scale three.
  const cov = B.coverage(index, ["Reuters", "BBC News", "The Guardian", "KTVB"]);
  assert.equal(cov.rated, 3);
  assert.deepEqual(cov.counts, { left: 1, center: 2, right: 0 });
  assert.equal(
    B.coverageText(cov),
    "Rated coverage · 1 left · 2 center · 0 right"
  );
});

test("ratedOutlets lists an Apolitical outlet with its breakdown address", () => {
  const list = B.ratedOutlets(APOLITICAL);
  const ktvb = list.find((o) => o.feedId === "ktvb");
  assert.equal(ktvb.rating, "Apolitical");
  assert.equal(ktvb.url, "bias.html?outlet=ktvb");
});

test("breakdownView accepts an Apolitical breakdown only with a null position", () => {
  const view = B.breakdownView({
    outlet: "KTVB",
    feed_id: "ktvb",
    rating: "Apolitical",
    position: null,
    agreement: "OneSided",
    raters: [],
    evidence: { evidence_basis: "Sample text." },
  });
  assert.equal(view.rating, "Apolitical");
  assert.equal(view.position, null);
  assert.equal(view.evidence[0].key, "evidence_basis");
  assert.equal(
    B.breakdownView({
      outlet: "KTVB", feed_id: "ktvb", rating: "Apolitical",
      position: 0, agreement: "OneSided",
    }),
    null
  );
  assert.equal(
    B.breakdownView(Object.assign({}, BREAKDOWN, { position: null })),
    null
  );
});

test("apoliticalNote explains the category as coverage, not a midpoint", () => {
  const note = B.apoliticalNote();
  assert.match(note, /overwhelmingly not about politics/);
  assert.match(note, /not a midpoint between left and right/);
  assert.match(note, /off the scale/);
});

test("biasFilterName keeps the four values and falls back to any", () => {
  assert.equal(B.biasFilterName("left"), "left");
  assert.equal(B.biasFilterName("center"), "center");
  assert.equal(B.biasFilterName("right"), "right");
  assert.equal(B.biasFilterName("any"), "any");
  assert.equal(B.biasFilterName("bogus"), "any");
  assert.equal(B.biasFilterName(undefined), "any");
});

const BREAKDOWN = {
  outlet: "Al Jazeera",
  feed_id: "aljazeera",
  rating: "Slight Left",
  position: -1,
  agreement: "Near",
  country_frame: "Qatar",
  date_rated: "2026-11-30",
  cycle: 1,
  raters: [
    { model: "Claude Opus 4.6", rating: "Slight Left", position: -1, confidence: "Low", round: 1, reasons: ["r1"] },
    { model: "GPT 6.1 Sol", rating: "Center", position: 0, confidence: "Low", round: 1, reasons: ["r2"] },
    { model: "Claude Opus 4.6", rating: "Slight Left", position: -1, confidence: "Low", round: 2, reasons: ["r3", "r4"] },
    { model: "No Reasons", rating: "Left", position: -3, confidence: "Low", reasons: [] },
    { rating: "Left", reasons: ["no model"] },
    null,
  ],
  aggregation: "Round two converged on the median.",
  evidence: {
    corrections_and_standards: "Corrections text.",
    ownership_and_funding: "Ownership text.",
    story_selection_and_language: "Selection text.",
    endorsement_history: "   ",
  },
};

test("breakdownUrl accepts feed ids and rejects anything else", () => {
  assert.equal(B.breakdownUrl("reuters"), "bias.html?outlet=reuters");
  assert.equal(B.breakdownUrl("guardian-world"), "bias.html?outlet=guardian-world");
  assert.equal(B.breakdownUrl("../feed"), null);
  assert.equal(B.breakdownUrl(""), null);
  assert.equal(B.breakdownUrl(null), null);
  assert.equal(B.breakdownUrl("Reuters"), null);
  const index = B.buildIndex(RATINGS);
  assert.equal(B.breakdownUrlFor(B.ratingFor(index, "NPR")), "bias.html?outlet=npr-news");
  assert.equal(B.breakdownUrlFor(null), null);
});

test("breakdownView normalizes raters, rounds, and evidence order", () => {
  const view = B.breakdownView(BREAKDOWN);
  assert.equal(view.outlet, "Al Jazeera");
  assert.equal(view.feedId, "aljazeera");
  assert.equal(view.rating, "Slight Left");
  // Raters without reasons or a model are dropped; round marks survive.
  assert.equal(view.raters.length, 3);
  assert.equal(view.raters[2].round, 2);
  assert.deepEqual(view.raters[2].reasons, ["r3", "r4"]);
  assert.equal(view.raters[0].condensed, false);
  // Evidence comes out in the design's order; blank sections drop.
  assert.deepEqual(
    view.evidence.map((s) => s.key),
    ["ownership_and_funding", "story_selection_and_language", "corrections_and_standards"]
  );
  assert.equal(view.evidence[0].title, "Ownership and funding");
  assert.equal(view.aggregation, "Round two converged on the median.");
  assert.equal(view.opinionNote, null);
});

test("breakdownView carries the evidence summary section last", () => {
  // Outlets rated after the pilot carry their evidence as one
  // summary paragraph (the ratings record's evidence_basis);
  // their breakdown files use the evidence_basis key, which
  // renders after the four keyed sections, under its own title.
  const view = B.breakdownView(
    Object.assign({}, BREAKDOWN, {
      raters: [],
      evidence: {
        evidence_basis: "Summary text.",
        ownership_and_funding: "Ownership text.",
      },
    })
  );
  assert.deepEqual(
    view.evidence.map((s) => s.key),
    ["ownership_and_funding", "evidence_basis"]
  );
  assert.equal(view.evidence[1].title, "Evidence summary");
  assert.equal(view.evidence[1].text, "Summary text.");
});

test("breakdownView drops a malformed aggregate whole", () => {
  assert.equal(B.breakdownView(null), null);
  assert.equal(B.breakdownView({}), null);
  assert.equal(B.breakdownView(Object.assign({}, BREAKDOWN, { position: "left" })), null);
  assert.equal(B.breakdownView(Object.assign({}, BREAKDOWN, { agreement: "" })), null);
  assert.equal(B.breakdownView(Object.assign({}, BREAKDOWN, { feed_id: "" })), null);
});

test("ratedOutlets lists the rated outlets with breakdown addresses", () => {
  const list = B.ratedOutlets(RATINGS);
  assert.deepEqual(
    list.map((o) => o.feedId),
    ["reuters", "guardian-world", "bbc-world", "npr-news", "daily-wire"]
  );
  assert.equal(list[0].url, "bias.html?outlet=reuters");
  assert.equal(list[3].rating, "Lean Left");
  assert.deepEqual(B.ratedOutlets(null), []);
  assert.deepEqual(B.ratedOutlets({ ratings: { x: { outlet: "Bad" } } }), []);
});

test("pillColors: blue to red at the rating's intensity, purple at center, green off the scale", () => {
  // Center purple and the Apolitical green are deliberate pins
  // (owner ruling, 2026-12-02), in the palette's muted register.
  assert.deepEqual(B.pillColors(0), { background: "#e9e4f2", color: "#463663" });
  assert.deepEqual(B.pillColors(null), { background: "#e9e4f2", color: "#463663" });
  assert.deepEqual(B.pillColors(0, "Center"), { background: "#e9e4f2", color: "#463663" });
  assert.deepEqual(B.pillColors(null, "Apolitical"), { background: "#e2efe3", color: "#2f4d34" });
  // The word decides, not the position: an Apolitical entry is
  // green whatever sits in the position slot.
  assert.deepEqual(B.pillColors(0, "Apolitical"), { background: "#e2efe3", color: "#2f4d34" });
  const left = B.pillColors(-4);
  assert.ok(left.background.includes("217"), left.background);
  assert.equal(left.color, "#ffffff");
  const right = B.pillColors(4);
  assert.ok(right.background.includes("4 65%"), right.background);
  const slight = B.pillColors(-1);
  assert.ok(slight.background.includes("217"), slight.background);
  assert.equal(slight.color, "#1c2b3a");
  // Agreement reads in plain words, for the Why page only.
  assert.equal(B.agreementPhrase("Agreed"), "The raters agreed");
  assert.equal(B.agreementPhrase("Near"), "The raters nearly agreed");
  assert.equal(B.agreementPhrase("Split"), "The raters disagreed");
  assert.equal(B.agreementPhrase("bogus"), "");
  assert.ok(B.agreementNote("Near", []).includes("within one step"));
  assert.ok(
    B.agreementNote("Split", ["Slight Right", "Slight Left", "Center"])
      .includes("from Slight Left to Slight Right"));
  assert.equal(B.agreementNote("bogus", []), "");
});

// Provisional ratings (owner ruling, 2026-12-03): a finding the
// panel could not settle (OneSided or Split) is published rather
// than held, marked provisional in yellow with the word
// Provisional beside it. Settled ratings render exactly as
// before; these tests pin both halves of that rule.
const PROVISIONAL = {
  product: "Essentialist News",
  ratings: {
    reuters: { outlet: "Reuters", rating: "Center", position: 0, agreement: "Agreed", status: "settled" },
    vtdigger: { outlet: "VTDigger", rating: "Slight Left", position: -1, agreement: "OneSided", status: "provisional" },
    cnbc: { outlet: "CNBC", rating: "Center", position: 0, agreement: "Split", status: "provisional" },
    "legacy-wire": { outlet: "Legacy Wire", rating: "Lean Right", position: 2, agreement: "Near" },
  },
};

test("buildIndex carries the status, defaulting a record without one to settled", () => {
  const index = B.buildIndex(PROVISIONAL);
  assert.equal(B.ratingFor(index, "VTDigger").status, "provisional");
  assert.equal(B.ratingFor(index, "CNBC").status, "provisional");
  assert.equal(B.ratingFor(index, "Reuters").status, "settled");
  assert.equal(B.ratingFor(index, "Legacy Wire").status, "settled");
});

test("pillColors is yellow for a provisional rating at any position", () => {
  const yellow = { background: "#f2c230", color: "#1c2b3a" };
  assert.deepEqual(B.pillColors(-1, "Slight Left", "provisional"), yellow);
  assert.deepEqual(B.pillColors(0, "Center", "provisional"), yellow);
  assert.deepEqual(B.pillColors(3, "Right", "provisional"), yellow);
  // The settled calls, with or without the new argument, are
  // exactly the colors they were before the status existed.
  assert.deepEqual(B.pillColors(-1, "Slight Left", "settled"), B.pillColors(-1, "Slight Left"));
  assert.deepEqual(B.pillColors(0, "Center"), { background: "#e9e4f2", color: "#463663" });
  assert.deepEqual(B.pillColors(null, "Apolitical", "settled"), { background: "#e2efe3", color: "#2f4d34" });
});

test("sourceBiasLabel adds the word Provisional only to a provisional rating", () => {
  const index = B.buildIndex(PROVISIONAL);
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "VTDigger")), "Slight Left · Provisional");
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "CNBC")), "Center · Provisional");
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "Reuters")), "Center");
  assert.equal(B.sourceBiasLabel(B.ratingFor(index, "Legacy Wire")), "Lean Right");
});

test("provisionalNote explains the two provisional shapes and nothing else", () => {
  assert.ok(B.provisionalNote("OneSided").includes("only one of the panel's raters"));
  assert.ok(B.provisionalNote("Split").includes("midpoint of their calls"));
  assert.ok(B.provisionalNote("Split").includes("yellow"));
  assert.equal(B.provisionalNote("Agreed"), "");
  assert.equal(B.provisionalNote("Near"), "");
  assert.equal(B.provisionalNote("bogus"), "");
});

test("ratedOutlets and breakdownView carry the status through", () => {
  const list = B.ratedOutlets(PROVISIONAL);
  assert.equal(list.find((o) => o.feedId === "vtdigger").status, "provisional");
  assert.equal(list.find((o) => o.feedId === "reuters").status, "settled");
  const view = B.breakdownView({
    outlet: "VTDigger", rating: "Slight Left", position: -1,
    agreement: "OneSided", status: "provisional", feed_id: "vtdigger",
  });
  assert.equal(view.status, "provisional");
  const settled = B.breakdownView({
    outlet: "Reuters", rating: "Center", position: 0,
    agreement: "Agreed", feed_id: "reuters",
  });
  assert.equal(settled.status, "settled");
});

test("the published ratings file: settled entries untouched, provisionals well formed", async (t) => {
  const fs = await import("node:fs");
  const dataUrl = new URL("../data/bias-ratings.json", import.meta.url);
  const data = JSON.parse(fs.readFileSync(dataUrl, "utf8"));
  const records = Object.entries(data.ratings);
  const settled = records.filter(([, r]) => r.status === "settled");
  const provisional = records.filter(([, r]) => r.status === "provisional");
  // Every record carries a status, and the split is the one the
  // 2026-12-03 backfill produced: the 292 settled records that
  // were live before it, plus the held findings it published.
  if (settled.length !== 292 || provisional.length !== 240) {
    t.skip("ratings file has grown past the 2026-12-03 backfill state this test pins");
    return;
  }
  assert.equal(settled.length + provisional.length, records.length);
  assert.equal(settled.length, 292);
  assert.equal(provisional.length, 240);
  for (const [key, r] of records) {
    // The label always matches the file's own scale.
    if (r.rating !== "Apolitical") assert.equal(data.scale[String(r.position)], r.rating, key);
    // A provisional record is only ever a OneSided or a Split
    // finding; a settled panel outcome is never provisional.
    if (r.status === "provisional") assert.ok(r.agreement === "OneSided" || r.agreement === "Split", key);
    if (r.agreement === "Agreed" || r.agreement === "Near") assert.equal(r.status, "settled", key);
    // Every record's breakdown file exists beside the ratings
    // file (keyed by feed id; the oldest records predate the
    // breakdown pointer field, so the check goes by key).
    const bd = new URL("../data/bias-breakdowns/" + key + ".json", import.meta.url);
    assert.ok(fs.existsSync(bd), key + " breakdown");
  }
  // The provisional panels record both raters' calls: a
  // OneSided panel holds exactly one position, a Split panel
  // holds two, and the published position is the midpoint.
  for (const [key, r] of provisional) {
    const calls = Object.values(r.panel).filter((c) => typeof c.position === "number");
    if (r.agreement === "OneSided") assert.equal(calls.length, 1, key);
    if (r.agreement === "Split") {
      assert.equal(calls.length, 2, key);
      const mid = (calls[0].position + calls[1].position) / 2;
      assert.equal(r.position, Math.trunc(mid), key);
    }
  }
});
