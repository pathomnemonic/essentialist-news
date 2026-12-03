// Tests for the Dec 2, 2026 reader updates round: read means
// read (grey on engagement only, per edition, surviving a
// refresh), the end of deck read review, the bottom bar's
// update times, the Simple toggle (crayon and pen), collapse
// on scroll back, backward navigation from the caught up
// card, Share and Save on the card face, the X on swipe down,
// and the cleaned up top of the feed.
//
// Run: node --test tests/reader-updates.test.mjs   (from web/).
//
// The pure logic is driven directly; the card and gesture
// behavior is driven with fake nodes the way the deck gesture
// tests drive theirs; the wiring that lives in app.js (which
// no node test loads) is pinned at the source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const appJs = readFileSync(join(here, "../js/app.js"), "utf8");
const cardsJs = readFileSync(join(here, "../js/cards.js"), "utf8");
const chromeJs = readFileSync(join(here, "../js/chrome.js"), "utf8");
const indexHtml = readFileSync(join(here, "../index.html"), "utf8");
const styles = readFileSync(join(here, "../css/styles.css"), "utf8");

let reduced = false;
globalThis.window = {
  matchMedia: () => ({ matches: reduced }),
};
globalThis.requestAnimationFrame = (fn) => fn();

function fakeElement(tag) {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: "",
    children: [],
    style: {},
    attributes: {},
    listeners: {},
    hidden: false,
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    getAttribute(name) {
      return this.attributes[name];
    },
    addEventListener(type, fn) {
      (this.listeners[type] = this.listeners[type] || []).push(fn);
    },
    click() {
      const ev = { stopPropagation() {}, preventDefault() {} };
      (this.listeners.click || []).forEach((fn) => fn(ev));
    },
  };
  return node;
}

globalThis.document = {
  createElement: (tag) => fakeElement(tag),
  createTextNode: (text) => ({ text }),
};

const Filters = require("../js/filters.js");
const Cards = require("../js/cards.js");

function findByClass(node, cls) {
  if (!node) return null;
  if ((" " + (node.className || "") + " ").split(" ").includes(cls)) return node;
  for (const child of node.children || []) {
    const hit = findByClass(child, cls);
    if (hit) return hit;
  }
  return null;
}

function sampleEvent(extra) {
  return Object.assign(
    {
      id: "ev-1",
      headline: "A headline that stays whole",
      consensus_summary: "The normal summary, in the usual register.",
      simple_summary: "The plain version. Short sentences. No hard words.",
      domains: ["Geopolitics"],
      event_date: "2026-12-01T10:00:00Z",
      composite: 7.5,
      scale: 7,
      permanence: 8,
      source_count: 2,
      outlet_count: 2,
      lineage_count: 2,
      single_source: false,
      early_developing: false,
      summary_kind: "ai",
      score_history: [],
      sources_differ: null,
      links: [
        { source: "A", url: "https://x.example/1", title: "A headline", tier: 2 },
      ],
      primary_link: "https://x.example/1",
      story_arc_id: null,
    },
    extra || {}
  );
}

// --- Read state: the parse and the edition gate ---------------------

test("read state parses tolerantly and keeps its edition", () => {
  assert.deepEqual(Filters.parseReadState(null), { edition: null, ids: [] });
  assert.deepEqual(Filters.parseReadState("not json"), {
    edition: null,
    ids: [],
  });
  assert.deepEqual(
    Filters.parseReadState(
      '{"edition": "2026-12-02T06:07:00Z", "ids": ["a", "b", "a", 4]}'
    ),
    { edition: "2026-12-02T06:07:00Z", ids: ["a", "b"] }
  );
  assert.deepEqual(Filters.parseReadState('{"ids": "nope"}'), {
    edition: null,
    ids: [],
  });
});

test("read ids belong to their edition only", () => {
  const stored = Filters.parseReadState(
    '{"edition": "E1", "ids": ["a", "b"]}'
  );
  assert.deepEqual(Filters.readIdsForEdition(stored, "E1"), ["a", "b"]);
  assert.deepEqual(Filters.readIdsForEdition(stored, "E2"), []);
  assert.deepEqual(Filters.readIdsForEdition(stored, null), []);
  assert.deepEqual(Filters.readIdsForEdition(null, "E1"), []);
});

// --- The next edition slot ------------------------------------------

test("the next slot is 17 past the sixth hour UTC, strictly after the edition", () => {
  const slot = (iso) => new Date(Filters.nextEditionSlot(iso)).toISOString();
  assert.equal(slot("2026-12-02T06:07:00Z"), "2026-12-02T06:17:00.000Z");
  assert.equal(slot("2026-12-02T06:17:00Z"), "2026-12-02T12:17:00.000Z");
  assert.equal(slot("2026-12-02T12:17:00Z"), "2026-12-02T18:17:00.000Z");
  assert.equal(slot("2026-12-02T18:17:00Z"), "2026-12-03T00:17:00.000Z");
  assert.equal(slot("2026-12-01T23:00:00Z"), "2026-12-02T00:17:00.000Z");
  assert.equal(slot("2026-12-02T00:16:59Z"), "2026-12-02T00:17:00.000Z");
  assert.equal(Filters.nextEditionSlot("not a date"), null);
  assert.equal(Filters.nextEditionSlot(null), null);
});

// --- Simple mode ------------------------------------------------------

test("the simple preference parses as a stored word", () => {
  assert.equal(Filters.parseSimpleMode("1"), true);
  assert.equal(Filters.parseSimpleMode("0"), false);
  assert.equal(Filters.parseSimpleMode(null), false);
  assert.equal(Filters.parseSimpleMode("yes"), false);
});

test("simple mode shows the plain summary, and falls back without the field", () => {
  const simple = Cards.eventCard(sampleEvent(), { simple: true });
  assert.equal(
    findByClass(simple, "summary").textContent,
    "The plain version. Short sentences. No hard words."
  );
  const noField = sampleEvent();
  delete noField.simple_summary;
  const fallback = Cards.eventCard(noField, { simple: true });
  assert.equal(
    findByClass(fallback, "summary").textContent,
    "The normal summary, in the usual register."
  );
  const normal = Cards.eventCard(sampleEvent(), {});
  assert.equal(
    findByClass(normal, "summary").textContent,
    "The normal summary, in the usual register."
  );
  // The headline shows whole in every mode.
  assert.equal(
    findByClass(simple, "card-headline").children[0].textContent,
    "A headline that stays whole"
  );
});

// --- The read treatment on cards --------------------------------------

test("a read card builds grey, and applyRead lands the same state live", () => {
  const read = Cards.eventCard(sampleEvent(), { read: true });
  assert.equal(read.className, "card card-read card-list");
  const fresh = Cards.eventCard(sampleEvent(), {});
  assert.equal(fresh.className, "card card-list");
  Cards.applyRead(fresh);
  Cards.applyRead(fresh);
  assert.equal(fresh.className, "card card-list card-read");
  assert.ok(styles.includes(".card-read"), "the read treatment is styled");
  assert.ok(
    styles.includes(".card-read .card-headline"),
    "a read headline dims but stays readable"
  );
});

// --- Quick actions on the stage face ----------------------------------

test("a stage card carries Share and Save on its face; a list card does not", () => {
  let shared = 0;
  let saved = 0;
  const stage = Cards.eventCard(sampleEvent(), {
    stage: true,
    saved: false,
    onShare: () => {
      shared += 1;
    },
    onSave: () => {
      saved += 1;
    },
    onDismiss: () => {},
  });
  const quick = findByClass(stage, "card-quick");
  assert.ok(quick, "the quick row rides the stage card's face");
  // It sits before the expansion region: visible with no scrolling.
  const order = stage.children.map((c) => c.className);
  assert.ok(
    order.indexOf("card-quick") < order.indexOf("card-more"),
    "the quick row precedes the expansion"
  );
  const shareBtn = findByClass(quick, "card-quick-share");
  const saveBtn = findByClass(quick, "card-quick-save");
  assert.ok(shareBtn && saveBtn, "both buttons render");
  assert.equal(saveBtn.attributes["aria-pressed"], "false");
  shareBtn.click();
  saveBtn.click();
  assert.equal(shared, 1, "the face Share runs the share handler");
  assert.equal(saved, 1, "the face Save runs the save handler");
  // The store's answer syncs the face button too.
  Cards.setSavedState(stage, true);
  assert.equal(saveBtn.attributes["aria-pressed"], "true");
  Cards.setSavedState(stage, false);
  assert.equal(saveBtn.attributes["aria-pressed"], "false");

  const list = Cards.eventCard(sampleEvent(), {
    saved: false,
    onShare: () => {},
    onSave: () => {},
    onDismiss: () => {},
  });
  assert.equal(
    findByClass(list, "card-quick"),
    null,
    "the list form keeps its actions in the expansion"
  );
});

// --- Deck gestures: the X, the collapse, the way back -----------------

function fakeDeckNode() {
  const listeners = {};
  const classes = new Set();
  return {
    style: {},
    children: [],
    scrollTop: 0,
    offsetWidth: 360,
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      contains: (n) => classes.has(n),
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener: (type, fn) => {
      (listeners[type] = listeners[type] || []).push(fn);
    },
    removeEventListener: (type, fn) => {
      listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
    },
    setPointerCapture: () => {},
    fire: (type, props) => {
      const e = Object.assign(
        {
          button: 0,
          pointerId: 1,
          cancelable: true,
          preventDefault: () => {},
        },
        props
      );
      e.target = e.target || this;
      (listeners[type] || []).slice().forEach((fn) => fn(e));
    },
  };
}

function rig(opts = {}) {
  const node = fakeDeckNode();
  if (opts.noExpand) node._noExpand = true;
  if (opts.scrollTop != null) node.scrollTop = opts.scrollTop;
  const calls = { nav: [], dismiss: 0, toggle: 0, boundary: [] };
  let open = !!opts.startOpen;
  Cards.attachDeckGestures(node, {
    isExpanded: opts.alwaysExpanded ? () => true : () => open,
    onNav: (dir) => calls.nav.push(dir),
    atBoundary: (dir) => (opts.atBoundary ? opts.atBoundary(dir) : false),
    onBoundary: (dir) => calls.boundary.push(dir),
    onDoubleTap: () => {},
    onDismiss: () => {
      calls.dismiss += 1;
    },
    onToggleExpand: () => {
      calls.toggle += 1;
      open = !open;
    },
  });
  return { node, calls, isOpen: () => open };
}

function drag(node, fromX, fromY, steps) {
  node.fire("pointerdown", { clientX: fromX, clientY: fromY });
  let last = [fromX, fromY];
  for (const [x, y] of steps) {
    node.fire("pointermove", { clientX: x, clientY: y });
    last = [x, y];
  }
  node.fire("pointerup", { clientX: last[0], clientY: last[1] });
}

function dismissStampOf(node) {
  return node.children.find((c) =>
    (c.className || "").includes("swipe-stamp-dismiss")
  );
}

test("the X fades in with a downward swipe, and an early release keeps the story", () => {
  reduced = false;
  const { node, calls } = rig();
  node.fire("pointerdown", { clientX: 100, clientY: 100 });
  node.fire("pointermove", { clientX: 100, clientY: 120 });
  const stamp = dismissStampOf(node);
  assert.ok(stamp, "the X appears during the swipe");
  const p = parseFloat(stamp.style.opacity);
  assert.ok(p > 0.3 && p < 0.42, `the X fades with progress, got ${p}`);
  node.fire("pointerup", { clientX: 100, clientY: 120 });
  assert.equal(calls.dismiss, 0, "an early release dismisses nothing");
  assert.equal(stamp.style.opacity, "", "the X clears as the card settles");
  assert.ok(!node.style.transform, "the card settles home");
});

test("a full downward swipe dismisses with the X at full strength", async () => {
  reduced = false;
  const { node, calls } = rig();
  drag(node, 100, 100, [
    [100, 140],
    [100, 180],
    [100, 220],
  ]);
  const stamp = dismissStampOf(node);
  assert.ok(stamp, "the X rides the dismissal");
  assert.equal(stamp.style.opacity, "1", "the X lands at full strength");
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 1);
});

test("a pull down from the top of an open card collapses it, and never dismisses", async () => {
  reduced = false;
  const { node, calls, isOpen } = rig({ startOpen: true, scrollTop: 0 });
  drag(node, 100, 100, [
    [100, 140],
    [100, 180],
    [100, 220],
  ]);
  assert.equal(calls.toggle, 1, "the card collapsed once");
  assert.equal(isOpen(), false);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 0, "the release after a collapse dismisses nothing");
});

test("a drag that starts mid scroll on an open card only scrolls", () => {
  reduced = false;
  const { node, calls } = rig({ startOpen: true, scrollTop: 100 });
  drag(node, 100, 100, [
    [100, 160],
    [100, 220],
  ]);
  assert.equal(calls.toggle, 0, "no collapse from a scrolling drag");
  assert.equal(calls.dismiss, 0);
});

test("the wheel back collapses an open card at its top, and only there", () => {
  reduced = false;
  const atTop = rig({ startOpen: true, scrollTop: 0 });
  atTop.node.fire("wheel", { deltaY: -30 });
  assert.equal(atTop.calls.toggle, 1, "wheel up at the top collapses");

  const scrolled = rig({ startOpen: true, scrollTop: 80 });
  scrolled.node.fire("wheel", { deltaY: -30 });
  assert.equal(scrolled.calls.toggle, 0, "wheel up mid story just scrolls");

  const closed = rig({ scrollTop: 0 });
  closed.node.fire("wheel", { deltaY: 30 });
  assert.equal(closed.calls.toggle, 1, "wheel down still opens a closed card");
});

test("the caught up card pages back, and its vertical drags dismiss nothing", async () => {
  reduced = false;
  const { node, calls } = rig({
    alwaysExpanded: true,
    atBoundary: (dir) => dir > 0,
  });
  // Backward swipe: back to the last card.
  drag(node, 100, 100, [
    [160, 100],
    [220, 100],
  ]);
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(calls.nav, [-1], "swiping back returns to the last card");
  // Forward is the end: it settles and names the edge.
  drag(node, 300, 100, [
    [240, 100],
    [180, 100],
  ]);
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(calls.nav, [-1], "forward from the end goes nowhere");
  assert.deepEqual(calls.boundary, [1], "the end is named");
  // A downward drag scrolls the card's content; it cannot dismiss.
  node.scrollTop = 50;
  drag(node, 100, 100, [
    [100, 160],
    [100, 220],
  ]);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 0);
});

// --- The wiring that lives in app.js, chrome.js, and the page ---------

test("the feed wires read, the review, the times, and the clean top", () => {
  assert.ok(appJs.includes("READ_DWELL_MS = 2500"), "the dwell threshold is 2.5s");
  assert.ok(
    appJs.includes('"See articles you already read that meet your bar"') ||
      appJs.includes("See articles you already read that meet your bar"),
    "the end of deck offers the read review"
  );
  assert.ok(appJs.includes("nextEditionSlot"), "the next time derives from the schedule");
  assert.ok(appJs.includes("feed-times-updated"), "the bar's updated line is filled");
  assert.ok(appJs.includes("resolveReadState"), "the read set resolves per edition");
  assert.ok(
    !appJs.includes("updated.hidden = false"),
    "nothing unhides the Updated line at the top again"
  );
  assert.ok(
    !appJs.includes("statusRowEl"),
    "nothing unhides the status row at the top again"
  );
  assert.ok(
    appJs.includes("attachDeckGestures(endCard"),
    "the caught up card carries the deck's gestures"
  );
});

test("the bar carries the times and the Simple toggle, crayon and pen", () => {
  for (const marker of [
    'id="feed-times"',
    'id="feed-times-updated"',
    'id="feed-times-next"',
    'id="simple-toggle"',
    "icon-crayon",
    "icon-pen",
  ]) {
    assert.ok(indexHtml.includes(marker), `index.html carries ${marker}`);
  }
  assert.ok(chromeJs.includes('"feed-times"'), "chrome moves the times with the feed controls");
  assert.ok(chromeJs.includes('"simple-toggle"'), "chrome moves the toggle with the feed controls");
  assert.ok(
    styles.includes('html[data-simple="1"] .summary'),
    "simple text reads larger"
  );
  assert.ok(styles.includes(".feed-times"), "the times are styled small");
  assert.ok(styles.includes(".card-quick"), "the quick actions are styled");
});
