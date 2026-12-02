// Tests for the Dec 2, 2026 card fit round: the stage fit's
// displaced bar guard, and collapsed only when it must be (a
// stage card whose expanded form fits the stage opens
// expanded).
//
// Run: node --test tests/card-fit.test.mjs   (from web/).
//
// The fit itself is layout, which node cannot run; its guard
// is pinned at the source, the way the tutorial tests pin the
// orientation copy, and the round's report carries the real
// browser measurements. autoExpandIfFits is a cards.js
// function and is driven here with fake nodes, the way the
// deck gesture tests drive the gesture layer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const appSource = readFileSync(join(here, "../js/app.js"), "utf8");
const sideSource = readFileSync(join(here, "../js/sidefeeds-page.js"), "utf8");

globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.requestAnimationFrame = (fn) => fn();
const Cards = require("../js/cards.js");

test("the stage fit never takes a displaced bar reading at face value", () => {
  for (const [name, src] of [["app.js", appSource], ["sidefeeds-page.js", sideSource]]) {
    assert.ok(
      src.includes("barTop < viewportHeight"),
      `${name}: the fit must check the bar reading against the viewport`
    );
    assert.ok(
      src.includes("viewportHeight - bar.offsetHeight"),
      `${name}: a displaced reading must fall back to the bar's own height`
    );
    assert.ok(
      src.includes("window.setTimeout(wrap._fit, 400)"),
      `${name}: the fit must run once more after the entry motion settles`
    );
  }
});

test("the side lanes' stage is a full stage, not the leftover under the page", () => {
  // Dec 2, 2026 (owner screenshot): the lanes borrowed the
  // feed's formula, the room between the stage's top and the
  // bar, but they stack far more above the stage than the
  // feed does, so Local's stage measured 103px and showed
  // only the card's foot. The lane fit now takes the room
  // directly: the viewport less the bar's own height.
  assert.ok(
    sideSource.includes("viewportHeight - barHeight"),
    "the lane fit must measure the stage against the viewport and the bar alone"
  );
  assert.ok(
    !sideSource.includes("bottom - wrap.getBoundingClientRect().top"),
    "the lane fit must not subtract the stage's position under the page furniture"
  );
});

test("the first visit panel never points at a control off screen", () => {
  // The first build's Local panel told the reader to set
  // their ZIP "above", off screen by the time the panel was
  // read. The panel's copy stays free of directions.
  const start = sideSource.indexOf("SIDE_INTRO_COPY");
  const end = sideSource.indexOf("maybeShowSideIntro");
  assert.ok(start !== -1 && end > start, "the intro copy block must exist");
  assert.ok(
    !sideSource.slice(start, end).includes("Set your ZIP"),
    "the intro copy must not point at the ZIP form"
  );
});

test("both decks open a fitting card through the shared fit measurement", () => {
  assert.ok(
    appSource.includes("C.autoExpandIfFits(node, wrap.clientHeight)"),
    "the feed must auto expand against the wrap's fitted height"
  );
  assert.ok(
    sideSource.includes("C.autoExpandIfFits(node, wrap.clientHeight)"),
    "the side lanes must auto expand against the wrap's fitted height"
  );
});

function fakeStageCard(expandedHeight) {
  const region = { className: "card-more", hidden: true, children: [] };
  const card = {
    className: "card card-stage",
    children: [region],
    scrollHeight: expandedHeight,
    _noExpand: false,
    opened: false,
    _toggleExpand() {
      region.hidden = false;
      card.opened = true;
    },
  };
  return { card, region };
}

test("a card whose expanded height fits the stage opens expanded", () => {
  const { card, region } = fakeStageCard(700);
  assert.equal(Cards.autoExpandIfFits(card, 855), true);
  assert.equal(card.opened, true);
  assert.equal(region.hidden, false);
});

test("a card whose expanded height exceeds the stage stays collapsed", () => {
  const { card, region } = fakeStageCard(1200);
  assert.equal(Cards.autoExpandIfFits(card, 855), false);
  assert.equal(card.opened, false);
  assert.equal(region.hidden, true);
});

test("auto expand leaves no-expand cards and open cards alone", () => {
  const ideas = fakeStageCard(100);
  ideas.card._noExpand = true;
  assert.equal(Cards.autoExpandIfFits(ideas.card, 855), false);
  assert.equal(ideas.region.hidden, true);

  const open = fakeStageCard(100);
  open.region.hidden = false;
  assert.equal(Cards.autoExpandIfFits(open.card, 855), false);
});
