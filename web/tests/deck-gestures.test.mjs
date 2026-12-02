// Tests for the deck gesture layer (cards.js attachDeckGestures)
// and for the stylesheet cascade that decides whether a real
// browser ever delivers vertical drags to that layer.
//
// Run: node --test tests/deck-gestures.test.mjs   (from web/).
//
// The gesture tests drive the handlers with synthetic pointer
// events on a minimal fake node. The cascade test exists
// because of the Dec 1, 2026 owner found defect: the stage
// card's `touch-action: none` (the .card-stage rule) lost the
// cascade to the later, equal specificity `.card` rule's
// `touch-action: pan-y`, so real browsers claimed every
// vertical drag for native scrolling, fired pointercancel, and
// neither swipe up expansion nor swipe down dismissal ever
// received the moves. Synthetic event tests cannot see that
// failure; the cascade test can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));

// cards.js reads window.matchMedia and requestAnimationFrame
// at gesture time; give it calm stubs before it loads.
let reduced = false;
globalThis.window = {
  matchMedia: () => ({ matches: reduced }),
};
globalThis.requestAnimationFrame = (fn) => fn();

const Cards = require("../js/cards.js");

function fakeNode() {
  const listeners = {};
  const classes = new Set();
  return {
    style: {},
    scrollTop: 0,
    offsetWidth: 360,
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      contains: (n) => classes.has(n),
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
  const node = fakeNode();
  if (opts.noExpand) node._noExpand = true;
  const calls = { nav: [], dismiss: 0, toggle: 0, boundary: [] };
  let open = !!opts.startOpen;
  Cards.attachDeckGestures(node, {
    isExpanded: () => open,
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
  let last = null;
  for (const [x, y] of steps) {
    node.fire("pointermove", { clientX: x, clientY: y });
    last = [x, y];
  }
  node.fire("pointerup", { clientX: last[0], clientY: last[1] });
}

function downDrag(node, total = 120) {
  drag(node, 100, 100, [
    [100, 100 + total * 0.3],
    [100, 100 + total * 0.6],
    [100, 100 + total],
  ]);
}

test("swipe down on an unexpanded card dismisses it", async () => {
  reduced = false;
  const { node, calls } = rig();
  downDrag(node);
  // The dismissal is a breath out: the handler lands after the
  // throw's 430ms, not at the release itself.
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 1);
  assert.equal(calls.toggle, 0);
});

test("swipe down under reduced motion dismisses at once, as a plain cut", () => {
  reduced = true;
  const { node, calls } = rig();
  downDrag(node);
  assert.equal(calls.dismiss, 1);
  reduced = false;
});

test("swipe down on a card with nothing more to show still dismisses", async () => {
  // _noExpand cards (the Ideas form) have no expansion at all;
  // the downward drag scrolls nothing and must still dismiss.
  reduced = false;
  const { node, calls } = rig({ noExpand: true });
  downDrag(node);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 1);
  assert.equal(calls.toggle, 0);
});

test("the read further drag opens the card mid gesture and the same drag then scrolls it", () => {
  reduced = false;
  const { node, calls, isOpen } = rig();
  node.fire("pointerdown", { clientX: 100, clientY: 300 });
  node.fire("pointermove", { clientX: 100, clientY: 270 });
  assert.equal(calls.toggle, 0, "not open before the threshold");
  node.fire("pointermove", { clientX: 100, clientY: 230 }); // dy = -70
  assert.equal(calls.toggle, 1, "opens once past the threshold");
  assert.equal(isOpen(), true);
  // The rest of the same drag scrolls the opened story.
  node.scrollTop = 40;
  node.fire("pointermove", { clientX: 100, clientY: 210 });
  assert.equal(node.scrollTop, 60, "continued drag scrolls the card");
  node.fire("pointerup", { clientX: 100, clientY: 210 });
  assert.equal(calls.toggle, 1, "the release never toggles it shut");
  assert.equal(calls.dismiss, 0);
});

test("a vertical drag on an expanded card scrolls and never dismisses", async () => {
  reduced = false;
  const { node, calls } = rig({ startOpen: true });
  node.scrollTop = 100;
  node.fire("pointerdown", { clientX: 100, clientY: 100 });
  node.fire("pointermove", { clientX: 100, clientY: 160 });
  node.fire("pointermove", { clientX: 100, clientY: 220 });
  assert.equal(node.scrollTop, -20, "the drag scrolled the content");
  node.fire("pointerup", { clientX: 100, clientY: 220 });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 0);
  assert.equal(calls.toggle, 0);
});

test("a browser claimed gesture (pointercancel) fires nothing", async () => {
  // What a real browser does when its own scrolling takes the
  // drag: the moves stop and a cancel arrives. The layer must
  // settle quietly, never complete the half seen gesture.
  reduced = false;
  const { node, calls } = rig();
  node.fire("pointerdown", { clientX: 100, clientY: 100 });
  node.fire("pointermove", { clientX: 100, clientY: 150 });
  node.fire("pointercancel", { clientX: 100, clientY: 150 });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(calls.dismiss, 0);
  assert.equal(calls.toggle, 0);
  assert.deepEqual(calls.nav, []);
});

test("a backward drag at the first card settles home and names the edge", () => {
  reduced = false;
  const { node, calls } = rig({ atBoundary: (dir) => dir < 0 });
  drag(node, 100, 100, [
    [140, 100],
    [180, 100],
  ]);
  assert.deepEqual(calls.nav, [], "the card never leaves at the edge");
  assert.deepEqual(calls.boundary, [-1], "the edge is named once");
});

test("a sideways drag past the threshold pages the deck", async () => {
  reduced = false;
  const { node, calls } = rig();
  drag(node, 300, 100, [
    [240, 100],
    [180, 100],
  ]);
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(calls.nav, [1]);
});

// --- The cascade that gates all of the above on a real phone ---

function touchActionWinner(css, elementClasses) {
  // Every rule that declares touch-action and whose rightmost
  // compound selector names only classes the element carries.
  // Specificity is (classes and pseudo classes, elements) over
  // the whole selector; ties go to the later rule, as in CSS.
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  let order = 0;
  while ((m = re.exec(stripped)) !== null) {
    order += 1;
    const body = m[2];
    const ta = /touch-action\s*:\s*([^;]+);/.exec(body);
    if (!ta) continue;
    for (const rawSel of m[1].split(",")) {
      const sel = rawSel.trim();
      if (!sel || sel.startsWith("@")) continue;
      const compounds = sel.split(/\s*[>+~]\s*|\s+/).filter(Boolean);
      const rightmost = compounds[compounds.length - 1];
      const classes = [...rightmost.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map(
        (x) => x[1]
      );
      if (classes.length === 0) continue;
      if (!classes.every((c) => elementClasses.includes(c))) continue;
      const classCount = (sel.match(/\./g) || []).length;
      const elemCount = compounds.filter((c) => /^[a-z]/.test(c)).length;
      rules.push({
        sel,
        value: ta[1].trim(),
        spec: [classCount, elemCount],
        order,
      });
    }
  }
  rules.sort(
    (a, b) =>
      a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.order - b.order
  );
  return rules.length ? rules[rules.length - 1] : null;
}

test("the stage card's computed touch-action is none, so vertical drags reach the gesture layer", () => {
  const css = readFileSync(join(here, "..", "css", "styles.css"), "utf8");
  const winner = touchActionWinner(css, ["card", "card-stage"]);
  assert.ok(winner, "some rule must set touch-action on the stage card");
  assert.equal(
    winner.value,
    "none",
    `stage card touch-action resolves to "${winner.value}" via ${winner.sel}; ` +
      "anything else lets the browser claim vertical drags and the deck's " +
      "swipe up and swipe down never fire"
  );
});

test("a plain list card keeps pan-y, so the list still scrolls natively", () => {
  const css = readFileSync(join(here, "..", "css", "styles.css"), "utf8");
  const winner = touchActionWinner(css, ["card"]);
  assert.ok(winner, "some rule must set touch-action on a list card");
  assert.equal(winner.value, "pan-y");
});
