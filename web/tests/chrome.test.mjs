// Tests for the Dec 2, 2026 chrome round: the filter button
// stands at the far end of the bottom bar, and the fullscreen
// button's one time raindrop invitation (fires once, at a
// stored random card index in the 2 to 4 range, as a series
// of drops; never after fullscreen use; never under reduced
// motion).
//
// Run: node --test tests/chrome.test.mjs   (from web/).
//
// chrome.js loads against a stubbed document and storage; the
// invitation's decision is read through the public
// EssentialistChrome surface, and its drops are counted in the
// stubbed body.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const chromeSource = readFileSync(join(here, "../js/chrome.js"), "utf8");
const styles = readFileSync(join(here, "../css/styles.css"), "utf8");

// --- Stubs -------------------------------------------------------------
let reduced = false;
const timers = [];
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

function fakeEl(tag) {
  return {
    tagName: tag,
    className: "",
    children: [],
    style: {},
    parentNode: null,
    setAttribute() {},
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
      return child;
    },
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i !== -1) this.children.splice(i, 1);
      child.parentNode = null;
      return child;
    },
    getBoundingClientRect() {
      return { left: 300, top: 850, width: 42, height: 42 };
    },
  };
}

const fsButton = fakeEl("button");
const appended = [];
const created = [];
const documentStub = {
  fullscreenElement: null,
  addEventListener() {},
  querySelector(sel) {
    return sel === "[data-fullscreen]" ? fsButton : null;
  },
  querySelectorAll() {
    return [];
  },
  createElement: (tag) => fakeEl(tag),
  body: {
    appendChild(el) {
      appended.push(el);
      created.push(el);
      el.parentNode = this;
      return el;
    },
    removeChild(el) {
      const i = appended.indexOf(el);
      if (i !== -1) appended.splice(i, 1);
      el.parentNode = null;
      return el;
    },
  },
  documentElement: {
    getAttribute: () => null,
    setAttribute() {},
  },
};
globalThis.document = documentStub;
globalThis.window = {
  AppConfig: {},
  matchMedia: () => ({ matches: reduced }),
  setTimeout: (fn) => {
    timers.push(fn);
    return timers.length;
  },
  localStorage: globalThis.localStorage,
};

require("../js/chrome.js");
const Chrome = globalThis.window.EssentialistChrome;

function reset() {
  store.clear();
  appended.length = 0;
  created.length = 0;
  timers.length = 0;
  reduced = false;
  documentStub.fullscreenElement = null;
}

function flushTimers() {
  while (timers.length) timers.shift()();
}

// Every drop ever made (the drops remove themselves on their
// own timers, so the count is taken from the created record,
// not from what is still in the body).
function drops() {
  return created.filter((el) => el.className === "fs-drop");
}

// --- The bar's order ---------------------------------------------------
test("the filter button is appended last in the bottom bar", () => {
  const start = chromeSource.indexOf('layout === "bottom"');
  const end = chromeSource.indexOf("} else {", start);
  const branch = chromeSource.slice(start, end);
  const menu = branch.indexOf("bottom.appendChild(menuToggle)");
  const full = branch.indexOf("bottom.appendChild(fullscreen)");
  const info = branch.indexOf("bottom.appendChild(info)");
  const filter = branch.indexOf("bottom.appendChild(filter)");
  assert.ok(menu !== -1 && full !== -1 && info !== -1 && filter !== -1,
    "the bottom branch must place all four controls");
  assert.ok(
    menu < full && full < info && info < filter,
    "order in the bottom bar: menu, the feed controls, fullscreen, info, filter last"
  );
});

// --- The invitation ----------------------------------------------------
test("the invitation's index is chosen once, in the 2 to 4 range, and stored", () => {
  reset();
  assert.equal(Chrome.fsDropHint(0), 0, "card 0 never fires");
  const idx = Chrome.fsDropIndex();
  assert.ok(idx >= 2 && idx <= 4, `index ${idx} must be in the 2 to 4 range`);
  assert.equal(store.get("fs_drop_index"), String(idx));
  assert.equal(Chrome.fsDropIndex(), idx, "the index never re rolls");
});

test("the invitation fires at the stored index as a series of drops", () => {
  reset();
  const idx = Chrome.fsDropIndex();
  const planned = Chrome.fsDropHint(idx);
  assert.ok(planned > 1, "the series holds more than one drop");
  flushTimers();
  assert.equal(drops().length, planned, "every planned drop was made");
  for (const drop of drops()) {
    assert.equal(drop.children.length, 3, "each drop carries three rings");
  }
});

test("the invitation fires once per device", () => {
  reset();
  const idx = Chrome.fsDropIndex();
  Chrome.fsDropHint(idx);
  flushTimers();
  const made = drops().length;
  assert.ok(made > 0);
  created.length = 0;
  assert.equal(Chrome.fsDropHint(idx), 0, "it never fires again");
  flushTimers();
  assert.equal(drops().length, 0);
});

test("the invitation never fires after fullscreen has been used", () => {
  reset();
  const idx = Chrome.fsDropIndex();
  documentStub.fullscreenElement = {};
  assert.equal(Chrome.fsDropHint(idx), 0, "no hint while in fullscreen");
  documentStub.fullscreenElement = null;
  assert.equal(
    Chrome.fsDropHint(idx), 0,
    "fullscreen use by any route retires the hint for good"
  );
  flushTimers();
  assert.equal(drops().length, 0);
});

test("the invitation makes no drops under reduced motion", () => {
  reset();
  reduced = true;
  const idx = Chrome.fsDropIndex();
  assert.equal(Chrome.fsDropHint(idx), 0);
  flushTimers();
  assert.equal(drops().length, 0);
});

test("the drop stylesheet carries the raindrop's shape and its reduced motion rule", () => {
  assert.ok(styles.includes(".fs-drop"), "the drop class exists");
  assert.ok(
    styles.includes("animation: fs-drop-ring 1100ms cubic-bezier(.2, .7, .2, 1) forwards"),
    "1100ms on the soft bezier, as in Cathology"
  );
  assert.ok(styles.includes(".fs-drop i:nth-child(2) { animation-delay: 140ms"),
    "the second ring is staggered 140ms");
  assert.ok(styles.includes(".fs-drop i:nth-child(3) { animation-delay: 300ms"),
    "the third ring is staggered 300ms");
  assert.ok(styles.includes("100% { opacity: 0; transform: scale(5.2); }"),
    "the rings expand to 5.2 while fading");
  assert.ok(
    /@media \(prefers-reduced-motion: reduce\) \{\s*\.fs-drop \{ display: none; \}/.test(styles),
    "reduced motion removes the drops entirely"
  );
});
