// Tests for the Dec 2, 2026 sharing round: story links that land
// on the story, view links that carry the view, and the one share
// path (system sheet where it exists, clipboard where it does
// not). Plus the wiring pins: the Share action on cards in both
// views, the push payload's deep link handling in the service
// worker, and a VAPID public key actually present in the config.
//
// Run: node --test tests/share.test.mjs   (from web/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const Share = require(join(here, "../js/share.js"));
const cfg = require(join(here, "../js/config.js"));

const read = (rel) => readFileSync(join(here, rel), "utf8");

test("storyUrl lands on the feed page with the story named", () => {
  assert.equal(
    Share.storyUrl("https://example.org/essentialist-news/index.html", "ev-1"),
    "https://example.org/essentialist-news/index.html#story=ev-1"
  );
  assert.equal(
    Share.storyUrl("https://example.org/essentialist-news/saved.html?x=1#y", "ev 2"),
    "https://example.org/essentialist-news/index.html#story=ev%202"
  );
  assert.equal(
    Share.storyUrl("https://example.org/essentialist-news/", "ev-3"),
    "https://example.org/essentialist-news/index.html#story=ev-3"
  );
});

test("viewHash carries only what differs from the defaults", () => {
  const defaults = {
    minScore: 5.5,
    timeframe: "7d",
    sort: "significance-desc",
    domains: ["A", "B"],
  };
  assert.equal(Share.viewHash({}, defaults), "");
  assert.equal(
    Share.viewHash({ minScore: 5.5, timeframe: "7d", sort: "significance-desc", domains: ["B", "A"] }, defaults),
    ""
  );
  assert.equal(
    Share.viewHash({ subject: "Geopolitics" }, defaults),
    "#subject=Geopolitics"
  );
  assert.equal(
    Share.viewHash({ minScore: 7, timeframe: "30d", sort: "time-desc", domains: ["A"] }, defaults),
    "#min=7.0&tf=30d&sort=time-desc&dom=A"
  );
});

test("parseHash reads back what viewHash wrote, and forgives the rest", () => {
  const parts = Share.parseHash("#subject=Science%20%26%20Medicine&min=6.5&tf=all&sort=time-asc&dom=Geopolitics,Policy%20%26%20Law");
  assert.equal(parts.subject, "Science & Medicine");
  assert.equal(parts.minScore, 6.5);
  assert.equal(parts.timeframe, "all");
  assert.equal(parts.sort, "time-asc");
  assert.deepEqual(parts.domains, ["Geopolitics", "Policy & Law"]);
  const story = Share.parseHash("#story=ev-9");
  assert.equal(story.storyId, "ev-9");
  const junk = Share.parseHash("#min=banana&min2=5&=x&tf=");
  assert.equal(junk.minScore, null);
  assert.equal(junk.timeframe, null);
  assert.deepEqual(Share.parseHash(""), {
    storyId: null, subject: null, minScore: null,
    timeframe: null, sort: null, domains: null,
  });
});

test("the share text is the headline, whole", () => {
  const long = "A very long headline that no surface is allowed to shorten, ever, under any circumstances at all";
  assert.equal(Share.storyShareText({ headline: long }), long);
  assert.equal(Share.storyShareText({}), "");
});

function setNavigator(value) {
  Object.defineProperty(globalThis, "navigator", {
    value,
    configurable: true,
    writable: true,
  });
}

test("shareLink prefers the system sheet and treats a cancel as a share", async () => {
  const seen = [];
  setNavigator({
    share: (data) => {
      seen.push(data);
      return Promise.resolve();
    },
  });
  const how = await Share.shareLink({ title: "T", text: "X", url: "https://e/x" });
  assert.equal(how, "shared");
  assert.equal(seen[0].url, "https://e/x");

  setNavigator({
    share: () => Promise.reject(Object.assign(new Error("no"), { name: "AbortError" })),
  });
  assert.equal(await Share.shareLink({ url: "https://e/x" }), "shared");
});

test("shareLink falls back to copying the link", async () => {
  let copied = null;
  setNavigator({
    clipboard: {
      writeText: (text) => {
        copied = text;
        return Promise.resolve();
      },
    },
  });
  const how = await Share.shareLink({ title: "T", text: "X", url: "https://e/x" });
  assert.equal(how, "copied");
  assert.equal(copied, "https://e/x");
  setNavigator(undefined);
});

test("wiring: cards carry Share, the feed passes it in both views", () => {
  const cards = read("../js/cards.js");
  assert.ok(cards.includes("card-action-share"), "cards.js builds the Share action");
  assert.ok(cards.includes("opts.onShare"), "the Share action is opt-in per page");
  const app = read("../js/app.js");
  const passes = app.split("onShare: shareStoryLink").length - 1;
  // Card view, list view, and the end of feed pool view (2026-12-02):
  // every card rendering path passes onShare.
  // plus the field view's story sheet (2026-12-04).
  assert.equal(passes, 4, "card, list, pool and field sheet pass onShare");
  assert.ok(app.includes("parseHash(location.hash)"), "the feed reads share links");
  assert.ok(app.includes("linkedStoryId"), "a linked story is seated in the view");
  assert.ok(app.includes("shareCurrentView"), "the edition share exists");
});

test("wiring: the service worker lands a tap on the story", () => {
  const sw = read("../sw.js");
  assert.ok(sw.includes("shell-v51"), "shell bumped");
  assert.ok(sw.includes('"js/share.js"'), "share.js is in the shell");
  assert.ok(sw.includes("data: { url: data.url }"), "the push payload's url rides the notification");
  assert.ok(sw.includes("navigate"), "an open window is navigated to the story");
});

test("wiring: chrome's info sheet carries the edition share", () => {
  const chrome = read("../js/chrome.js");
  assert.ok(chrome.includes("info-share"), "the sheet has the share row");
  assert.ok(chrome.includes("data.onShare"), "the sheet takes the page's share action");
});

test("the VAPID public key is present in the config", () => {
  assert.equal(typeof cfg.VAPID_PUBLIC_KEY, "string");
  // An uncompressed P-256 point, base64url: 87 characters.
  assert.equal(cfg.VAPID_PUBLIC_KEY.length, 87);
  assert.match(cfg.VAPID_PUBLIC_KEY, /^[A-Za-z0-9_-]+$/);
});
