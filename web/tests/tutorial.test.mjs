// Tests for the tutorial's fidelity to the live UI (Dec 2,
// owner found defects). The tutorial's words and highlight
// targets are a contract with the chrome as it exists now:
// the bottom bar layout, the one icon view toggle, Save as a
// toggle, Reset's real job, the status block's home in the
// information sheet. Synthetic DOM tests cannot see copy
// drift; these read the sources the way the cascade tests in
// deck-gestures.test.mjs read the stylesheet, and pin the
// facts the Dec 2 audit verified against the running app.
//
// Run: node --test tests/tutorial.test.mjs   (from web/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const introJs = readFileSync(join(here, "..", "js", "intro.js"), "utf8");
const appJs = readFileSync(join(here, "..", "js", "app.js"), "utf8");
const css = readFileSync(join(here, "..", "css", "styles.css"), "utf8");

// The copy lives in concatenated string literals; join them
// back into prose so phrases can be searched whole.
function prose(src) {
  return src.replace(/"\s*\+\s*"/g, "").replace(/\s+/g, " ");
}
const intro = prose(introJs);
const app = prose(appJs);

function ruleBody(stylesheet, selector) {
  const stripped = stylesheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripped)) !== null) {
    const sels = m[1].split(",").map((s) => s.trim());
    if (sels.includes(selector)) return m[2];
  }
  return null;
}

test("no tutorial text places a control at the top of the screen", () => {
  // The top bar is gone; the menu and the filter symbol live
  // in the bar at the bottom. Any surviving top left or top
  // right direction is the Dec 2 defect come back.
  for (const [name, text] of [
    ["intro.js", intro],
    ["app.js tour", app],
  ]) {
    for (const phrase of ["Top left", "Top right", "top left", "top right"]) {
      assert.ok(
        !text.includes(phrase),
        `${name} still says "${phrase}"; the controls it names sit in the bottom bar`
      );
    }
  }
});

test("the orientation captions put the menu and the filter symbol in the bottom bar", () => {
  assert.ok(
    intro.includes(
      "In the bar at the bottom, the menu: the sections of the app. " +
        "At the far end of the bar, the filter symbol: your bar and your subjects."
    ),
    "the feed orientation caption must name the bottom bar and the filter's far end"
  );
  assert.ok(
    intro.includes(
      "the filter symbol sits at the far end of the same bar"
    ),
    "the menu only orientation caption must place the filter at the bar's far end"
  );
  assert.ok(
    intro.includes(
      "the menu, in the bar at the bottom, holds the sections of the app"
    ),
    "the menu only orientation caption must name the bottom bar"
  );
});

test("the orientation step highlights the real bar controls", () => {
  // enterOrient rings the menu toggle and the filter toggle;
  // chrome.js moves those very elements into the bottom bar,
  // so the rings land on the controls the caption names.
  assert.ok(
    introJs.includes('querySelector("[data-menu-toggle]")'),
    "the orientation must ring the menu toggle"
  );
  assert.ok(
    introJs.includes('getElementById("filter-toggle")'),
    "the orientation must ring the filter toggle where it exists"
  );
});

test("the orientation panel clears the bottom bar it points at", () => {
  const body = ruleBody(css, ".intro-orient-panel");
  assert.ok(body, "the .intro-orient-panel rule must exist");
  const m = /bottom:\s*([0-9.]+)rem/.exec(body);
  assert.ok(m, "the panel's bottom offset must be in rem");
  assert.ok(
    parseFloat(m[1]) >= 5,
    `the panel's bottom offset is ${m[1]}rem; under about 5rem it ` +
      "covers the bottom bar's controls at phone width"
  );
});

test("the Reset lesson places Reset in the bottom bar and says what it does", () => {
  assert.ok(
    intro.includes("Reset, in the bar at the bottom of the feed, returns the view to its defaults and touches nothing saved."),
    "the Reset lesson must place Reset in the bottom bar"
  );
});

test("double tap is taught as the toggle it is, in the lessons and the tour", () => {
  assert.ok(
    intro.includes("double tap saves a story, or lets it go again"),
    "the last lesson must teach double tap as save or unsave"
  );
  assert.ok(
    app.includes("Double tap saves, or lets go again."),
    "the view tour must teach double tap as save or unsave"
  );
  assert.ok(
    !app.includes("Double tap saves."),
    "the tour's old one way claim must not survive"
  );
});

test("the view tour's last step tells the truth about its highlighted button", () => {
  // The step rings #view-reset; Reset returns the view to its
  // defaults. Restoring dismissed stories is Settings' job,
  // and the step may say so, but it must also say what the
  // ringed button itself does.
  assert.ok(
    app.includes("This button resets the view itself, back to its defaults."),
    "the tour step over #view-reset must say what Reset does"
  );
  assert.ok(
    app.includes('"#view-reset"'),
    "the step must keep the Reset button as its target"
  );
});

test("the subject lesson teaches the pill's way out", () => {
  assert.ok(
    intro.includes("The pill that names it then carries a small X"),
    "the subject lesson must mention the subject pill's close control"
  );
});

test("a hidden status row stays hidden, so card view keeps the block in the sheet", () => {
  // The status row is display: flex, which beats the hidden
  // attribute's UA rule; without the stylesheet's own hidden
  // rule the block renders over the deck in card view (the
  // Dec 2 defect). List view unhides the row and keeps it.
  const row = ruleBody(css, ".status-row");
  assert.ok(row && /display:\s*flex/.test(row), "the row is a flex row");
  const hidden = ruleBody(css, ".status-row[hidden]");
  assert.ok(hidden, "the .status-row[hidden] rule must exist");
  assert.match(
    hidden,
    /display:\s*none/,
    "a hidden status row must compute to display: none"
  );
});

test("the practice card carries the spectrum slot its lesson points at", () => {
  // The lean lesson rings .lean-bar on the practice card; the
  // slot renders only when the card is built with the bias
  // index, which insertPracticeCard must pass, as the real
  // deck and list renders do.
  const start = appJs.indexOf("function insertPracticeCard");
  const end = appJs.indexOf("function removePracticeCard");
  assert.ok(start >= 0 && end > start, "insertPracticeCard must exist");
  const body = appJs.slice(start, end);
  assert.ok(
    body.includes("biasIndex: state.biasIndex"),
    "insertPracticeCard must pass the bias index, or the practice " +
      "card has no spectrum slot and the lean lesson points at nothing"
  );
});
