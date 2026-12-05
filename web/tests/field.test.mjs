import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
global.window = global;
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
require("../js/config.js");
require("../js/filters.js");
require("../js/field.js");
const V = window.FieldView;
const ev = (s, p) => ({ id: `${s}-${p}-${Math.random()}`, scale: s, permanence: p, composite: (s + p) / 2 });

test("the field is off by default and keeps the deck", () => {
  assert.equal(V.homeView(), "deck");
  store.home_view = "field";
  assert.equal(V.homeView(), "field");
  delete store.home_view;
});

test("a story must clear both bars", () => {
  const bars = { scale: 5.5, permanence: 5.5 };
  assert.ok(V.clears(ev(6, 6), bars));
  assert.ok(!V.clears(ev(8, 5), bars), "high scale alone is not enough");
  assert.ok(!V.clears(ev(5, 8), bars), "high permanence alone is not enough");
});

test("bars default to 5.5 and 5.5, clamp, and survive bad storage", () => {
  assert.deepEqual(V.loadBars(), { scale: 5.5, permanence: 5.5 });
  store.field_bars = JSON.stringify({ scale: 99, permanence: 1 });
  assert.deepEqual(V.loadBars(), { scale: 9, permanence: 3 });
  store.field_bars = "not json";
  assert.deepEqual(V.loadBars(), { scale: 5.5, permanence: 5.5 });
  assert.equal(V.clampBar(5.3), 5.5);
});

test("barsForCount picks the shared bar nearest the wanted count", () => {
  const pool = [ev(8, 8), ev(7, 7), ev(6, 6), ev(6, 6), ev(5, 5), ev(5, 5), ev(5, 5), ev(5, 5), ev(4, 4)];
  const pick = V.barsForCount(pool, 4);
  assert.equal(pick.bar, 5.5, "the lowest bar that shows the same stories");
  assert.equal(pick.count, 4);
  assert.deepEqual(V.barsForCount([], 5), { bar: 3, count: 0 });
});

test("More of the story drops sentences that restate the summary in new words", () => {
  global.document = { createElement: () => ({}), addEventListener() {} };
  require("../js/cards.js");
  const preview = "Major technology companies, including Amazon, Google and Microsoft, joined U.S. national security agencies in issuing a joint statement urging organizations to accelerate their migration to post-quantum cryptography.";
  const full = "Major technology companies, including Amazon, Google and Microsoft, have joined U.S. national security agencies in issuing an urgent call for organizations to accelerate their migration to post-quantum cryptography. The call follows private discoveries by AI labs about possible weaknesses.";
  assert.equal(window.Cards.continuationText(preview, full), "The call follows private discoveries by AI labs about possible weaknesses.");
  assert.equal(window.Cards.continuationText(preview, preview.replace("joined", "have joined")), "");
});

test("More of the story never cuts U.S. or a decimal in half", () => {
  const preview = "The Commission proposed a loan to Ukraine on Thursday.";
  const full = "The Commission proposed a loan to Ukraine on Thursday. It would give Kyiv 1.79 billion euros under the U.S. backed plan. Analysts in the U.S. Senate disagreed.";
  assert.equal(
    window.Cards.continuationText(preview, full),
    "It would give Kyiv 1.79 billion euros under the U.S. backed plan. Analysts in the U.S. Senate disagreed."
  );
});
