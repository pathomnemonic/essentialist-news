// The product name lives in exactly ONE place on the frontend: PRODUCT_NAME
// below. It mirrors PRODUCT_NAME in app/src/pipeline/config.py (the single
// source of truth for the whole product). The name was decided by the
// owner on 2026-11-30: "Essentialist News". If it changes, change it in
// the pipeline config and here, nowhere else. Every template, title,
// manifest, and label reads the name from this constant.
(function (global) {
  "use strict";

  var PRODUCT_NAME = "Essentialist News";

  var DOMAINS = [
    "Geopolitics",
    "Science & Medicine",
    "AI & Technology",
    "Macroeconomics",
    "Climate & Energy",
    "Policy & Law",
  ];

  // Default minimum significance shown on first load (ARCHITECTURE.md SS3).
  var DEFAULT_MIN_SCORE = 5.5;

  // Personal RSS links are static files at unguessable token URLs
  // (ARCHITECTURE.md SS1b). Display-only until accounts exist.
  var RSS_URL_TEMPLATE = "/rss/{token}.xml";
  var RSS_TOKEN_PLACEHOLDER = "your-token";

  var AppConfig = {
    PRODUCT_NAME: PRODUCT_NAME,
    DOMAINS: DOMAINS,
    DEFAULT_MIN_SCORE: DEFAULT_MIN_SCORE,
    RSS_URL_TEMPLATE: RSS_URL_TEMPLATE,
    RSS_TOKEN_PLACEHOLDER: RSS_TOKEN_PLACEHOLDER,
    FEED_URL: "data/feed.json",
    STATS_URL: "data/stats.json",
    ARCHIVE_INDEX_URL: "data/archive/index.json",
    // The on device store's keys for the gesture model (iteration
    // 12): saved story snapshots, and the dismissed id list. One
    // spelling, read by the feed, the Saved view, and the tutorial.
    SAVED_KEY: "saved_stories",
    DISMISSED_KEY: "feed_dismissed",
  };

  global.AppConfig = AppConfig;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = AppConfig;
  }
})(typeof window !== "undefined" ? window : globalThis);
