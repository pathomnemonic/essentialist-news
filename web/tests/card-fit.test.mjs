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
const swSource = readFileSync(join(here, "../sw.js"), "utf8");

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

test("the lane stage height is continuous across renders, so a swipe cannot jump", () => {
  // Dec 2, 2026 (owner: "every time I swipe it jumps"): a
  // swipe rebuilds the stage, and a wrap born at its card's
  // natural height collapsed the page until a later fit
  // restored the measured height; the browser clamped the
  // reader's scroll to the top in between and the card
  // teleported when the fit landed. The lane fit keeps the
  // last measured height, dresses a new wrap in it, and fits
  // in the render's own task.
  assert.ok(
    sideSource.includes("lastStageHeight"),
    "the lane fit must remember the last measured stage height"
  );
  const fitStart = sideSource.indexOf("function fitDeck(wrap)");
  const fitEnd = sideSource.indexOf("function goDeck", fitStart);
  assert.ok(fitStart !== -1 && fitEnd > fitStart, "fitDeck must exist");
  const fit = sideSource.slice(fitStart, fitEnd);
  assert.ok(
    fit.includes("wrap.style.height = lastStageHeight + \"px\""),
    "a new lane wrap must be born wearing the last measured height"
  );
  const syncFit = fit.indexOf("wrap._fit();");
  const rafFit = fit.indexOf("requestAnimationFrame(wrap._fit)");
  assert.ok(
    syncFit !== -1 && rafFit !== -1 && syncFit < rafFit,
    "the lane fit must run synchronously in the render, before the frame backstop"
  );
});

test("lane cards stand at the stage's top, so the first card clears the bar unscrolled", () => {
  // Dec 2, 2026 (owner screenshot): centered in a full
  // screen stage buried under the page's furniture, the
  // first Ideas card showed over an empty gap with its foot
  // under the bottom bar. The lanes' wrap aligns its card
  // to the top; the feed's stage, which owns its screen,
  // keeps the shared centering.
  const css = readFileSync(join(here, "../css/styles.css"), "utf8");
  assert.ok(
    css.includes(".card-stage-wrap.side-stage"),
    "the stylesheet must carry the lane stage rule"
  );
  assert.match(
    css,
    /\.card-stage-wrap\.side-stage\s*\{[^}]*justify-content:\s*flex-start/,
    "the lane stage must align its card to the top"
  );
  assert.ok(
    sideSource.includes("card-stage-wrap side-stage"),
    "the lane deck must build its wrap with the side-stage class"
  );
  assert.ok(
    sideSource.includes("introDismissedReveal"),
    "dismissing the first visit panel must bring the stage up, like a return visit"
  );
});

test("the service worker never answers a shell request from another version's cache", () => {
  // Dec 2, 2026: a cache-wide match could assemble a mixed
  // shell (one version's page, another's scripts) in the
  // window before the old cache is deleted. Shell and data
  // fallback matches are scoped to the running version.
  assert.ok(
    !swSource.includes("caches.match("),
    "sw.js must not use the cache-wide caches.match"
  );
  assert.ok(
    swSource.includes("cache.match(request)"),
    "sw.js must match within the version's own cache"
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

test("the lane reveal scrolls the current stage and lane cards fade in", () => {
  // Dec 2, 2026: the reveal's animation frame used to
  // capture the wrap of its own render; a re-render landing
  // before the frame replaced that wrap, the scroll hit a
  // detached node, and the reveal was lost. It scrolls
  // whatever stage is current when the frame fires.
  assert.ok(
    sideSource.includes("stageWrap && stageWrap.isConnected"),
    "the reveal must guard on the current stage"
  );
  assert.ok(
    sideSource.includes('stageWrap.scrollIntoView({ block: "start" })'),
    "the reveal must scroll the current stage to the top"
  );
  // And the lane enter animation is a fade only: the
  // shared slide (transform and opacity together) made the
  // browser shift the page's scroll on the first swipe.
  const css = readFileSync(join(here, "../css/styles.css"), "utf8");
  assert.ok(
    css.includes("@keyframes lane-deck-fade"),
    "a fade only keyframe must exist for the lanes"
  );
  assert.match(
    css,
    /\.card-stage-wrap\.side-stage \.card-stage\.deck-enter-next,\s*\.card-stage-wrap\.side-stage \.card-stage\.deck-enter-prev\s*\{\s*animation: lane-deck-fade/,
    "lane cards must enter with the fade, not the slide"
  );
});
