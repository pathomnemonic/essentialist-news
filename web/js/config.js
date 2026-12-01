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
    // Region and subtopic lists for the Pro subfilters. These mirror
    // app/src/pipeline/tags.py (REGIONS and the SUBTOPICS taxonomy),
    // which computes the tags carried on every event record; keep
    // the two in step. The web reads the tags, it never invents them.
    REGIONS: [
      "Africa",
      "Asia",
      "Europe",
      "Latin America",
      "Middle East",
      "North America",
      "Oceania",
    ],
    SUBTOPICS: [
      "Artificial Intelligence",
      "Batteries & Storage",
      "Biology",
      "Central Banks",
      "Chips",
      "Civil Rights",
      "Climate Policy",
      "Climate Science",
      "Conflict",
      "Consumer Tech",
      "Courts",
      "Cybersecurity",
      "Diplomacy",
      "Elections",
      "Extreme Weather",
      "Fossil Fuels",
      "Housing",
      "Immigration",
      "Inflation",
      "Jobs",
      "Legislation",
      "Markets",
      "Medicine",
      "Migration",
      "Nuclear",
      "Physics",
      "Policy & Regulation",
      "Public Health",
      "Regulation",
      "Renewables",
      "Space",
      "Trade",
    ],
    // Each subtopic's home subject, mirroring the SUBTOPICS
    // taxonomy in tags.py the same way the list above does. The
    // subtopic chips in Filters take their subject's color family
    // from this (iteration 13). "Trade" is not here: the taxonomy
    // files it under two subjects, so its chip keeps the neutral
    // treatment rather than claim one family.
    SUBTOPIC_DOMAINS: {
      "Diplomacy": "Geopolitics",
      "Conflict": "Geopolitics",
      "Elections": "Geopolitics",
      "Migration": "Geopolitics",
      "Medicine": "Science & Medicine",
      "Public Health": "Science & Medicine",
      "Space": "Science & Medicine",
      "Climate Science": "Science & Medicine",
      "Biology": "Science & Medicine",
      "Physics": "Science & Medicine",
      "Artificial Intelligence": "AI & Technology",
      "Chips": "AI & Technology",
      "Cybersecurity": "AI & Technology",
      "Policy & Regulation": "AI & Technology",
      "Consumer Tech": "AI & Technology",
      "Central Banks": "Macroeconomics",
      "Inflation": "Macroeconomics",
      "Jobs": "Macroeconomics",
      "Markets": "Macroeconomics",
      "Housing": "Macroeconomics",
      "Renewables": "Climate & Energy",
      "Fossil Fuels": "Climate & Energy",
      "Climate Policy": "Climate & Energy",
      "Extreme Weather": "Climate & Energy",
      "Nuclear": "Climate & Energy",
      "Batteries & Storage": "Climate & Energy",
      "Courts": "Policy & Law",
      "Legislation": "Policy & Law",
      "Regulation": "Policy & Law",
      "Civil Rights": "Policy & Law",
      "Immigration": "Policy & Law",
    },
    // Color schemes (Pro personalization, 2026-11-30): the reader
    // picks the room's colors. Dusk, the settled dusk blue, is the
    // default and needs no CSS overrides; every other scheme is a
    // block of variable overrides in styles.css keyed by the id
    // here, in both light and dark mode. The score heat colors and
    // the subject colors are functional and never change with the
    // scheme; only the chrome and accent do. The swatches are the
    // scheme's accent in light and dark mode, for the picker's
    // split dot. Keep the ids in step with styles.css and with
    // chrome.js, which applies the stored choice.
    COLOR_SCHEMES: [
      { id: "dusk", name: "Dusk", light: "#2565c7", dark: "#8ab4ff" },
      { id: "forest", name: "Forest", light: "#2e7d46", dark: "#7fd79b" },
      { id: "ember", name: "Ember", light: "#bc5633", dark: "#f2a173" },
      { id: "plum", name: "Plum", light: "#6d4bc0", dark: "#bda5f5" },
      { id: "rose", name: "Rose", light: "#b83a5e", dark: "#f28bab" },
    ],
    DEFAULT_SCHEME: "dusk",
    SCHEME_KEY: "color_scheme",
    // The Supabase project every PathoMnemonic app shares. The anon
    // key is a public client key by design (row level security is
    // the boundary); the service role key never appears in client
    // code.
    SUPABASE_URL: "https://replaqmcwynrxclunkck.supabase.co",
    SUPABASE_ANON_KEY:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJlcGxhcW1jd3lucnhjbHVua2NrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0NDM0ODMsImV4cCI6MjEwNTAxOTQ4M30.Eoe2ObROPcSWIi_7JypKo1IEjGprNS4mlRL68OyUW2k",
    // The Web Push public key (VAPID). Empty until the owner
    // generates the key pair; push sign up stays quietly
    // unavailable until then.
    VAPID_PUBLIC_KEY: "",
  };

  global.AppConfig = AppConfig;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = AppConfig;
  }
})(typeof window !== "undefined" ? window : globalThis);
