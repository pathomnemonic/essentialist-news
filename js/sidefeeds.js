// The side feeds (Local and Ideas, 2026-12-01): pure logic, no
// DOM, no network, so the same file runs in the browser and under
// `node --test`. The DOM wiring lives in sidefeeds-page.js; the
// feed integration in app.js reads the same helpers.
//
// The anti gaming shape of the design lives here, in code a test
// can pin:
// - A free reader's items come from the baked yearly snapshot and
//   from nowhere else. visibleItems never returns the live set
//   unless the reader's own Pro state is active.
// - The free set is capped at the snapshot's ten by capFreeItems,
//   whatever any control asks for. Filters and bars are simply
//   never applied to side items; there is no path that widens
//   the set.
// - Region switching for a free reader selects a different
//   snapshot file. It is the same yearly content class, never
//   fresh stories.
(function (global) {
  "use strict";

  var PREFS_KEY = "side_feeds";
  var FREE_SET_SIZE = 10;

  function defaultPrefs() {
    return {
      zip: "",
      regionId: "",
      includeLocalInFeed: false,
      includeIdeasInFeed: false,
      digestIncludeLocal: false,
      digestIncludeIdeas: false,
    };
  }

  function parsePrefs(raw) {
    var out = defaultPrefs();
    if (!raw) return out;
    var parsed;
    try {
      parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e) {
      return out;
    }
    if (!parsed || typeof parsed !== "object") return out;
    if (typeof parsed.zip === "string") out.zip = parsed.zip.slice(0, 10);
    if (typeof parsed.regionId === "string") out.regionId = parsed.regionId;
    ["includeLocalInFeed", "includeIdeasInFeed",
     "digestIncludeLocal", "digestIncludeIdeas"].forEach(function (key) {
      if (typeof parsed[key] === "boolean") out[key] = parsed[key];
    });
    return out;
  }

  // ZIP to region, the mirror of pipeline/regions.py, driven by
  // data/side/regions.json so the two can never disagree. Metro
  // prefixes first, then the state ranges.
  function regionForZip(regionsDoc, zip) {
    if (!regionsDoc) return null;
    var digits = String(zip || "").replace(/\D/g, "");
    if (digits.length < 3) return null;
    var prefix = parseInt(digits.slice(0, 3), 10);
    var byId = {};
    (regionsDoc.regions || []).forEach(function (r) { byId[r.id] = r; });
    var metro = (regionsDoc.metro_prefixes || {})[String(prefix)];
    if (metro && byId[metro]) return byId[metro];
    var ranges = regionsDoc.state_ranges || [];
    for (var i = 0; i < ranges.length; i++) {
      if (prefix >= ranges[i].lo && prefix <= ranges[i].hi) {
        return byId[ranges[i].code] || null;
      }
    }
    return null;
  }

  function regionById(regionsDoc, id) {
    if (!regionsDoc || !id) return null;
    var found = null;
    (regionsDoc.regions || []).forEach(function (r) {
      if (r.id === id) found = r;
    });
    return found;
  }

  // The one selection rule for what a reader sees in a side tab.
  // Pro readers with a live file get the live set; everyone else
  // gets the snapshot. There is deliberately no third branch.
  function visibleItems(pro, snapshotDoc, liveDoc) {
    if (pro && liveDoc && Array.isArray(liveDoc.items)) {
      return { items: liveDoc.items, kind: "live" };
    }
    if (snapshotDoc && Array.isArray(snapshotDoc.items)) {
      return { items: capFreeItems(snapshotDoc.items), kind: "snapshot" };
    }
    return { items: [], kind: "none" };
  }

  // The free set's hard edge: ten, whatever the file or any
  // control says. Applied on every free read, not just at build
  // time, so a hand edited data file cannot widen it either.
  function capFreeItems(items) {
    return (items || []).slice(0, FREE_SET_SIZE);
  }

  function cadenceLine(lane, kind) {
    if (kind === "live") {
      return lane === "local"
        ? "Live for Pro: refreshed every six hours with the main feed."
        : "Live for Pro: refreshed daily.";
    }
    if (kind === "snapshot") {
      return lane === "local"
        ? "The year's top stories for this region. Free snapshots refresh once a year; Pro refreshes every six hours."
        : "The year's top essays. Free snapshots refresh once a year; Pro refreshes daily.";
    }
    return "";
  }

  // A side item in the main feed's event shape, carrying its
  // lane so the card can badge it and the filters can leave it
  // to its toggle. The composite is the lane's own score: side
  // items join the significance order by it, and the reader's
  // bar never removes them (the toggle is the reader's choice
  // to see them; filters.js passes lane items for that reason).
  function toFeedEvent(item) {
    if (!item) return null;
    var sources = (item.sources || []).map(function (s) {
      return { source: s.source || "", url: s.url || "", title: s.title || "", tier: 3 };
    });
    return {
      id: item.id,
      headline: item.headline || "",
      consensus_summary: item.summary || "",
      summary_long: item.summary || "",
      sources_differ: null,
      scale: item.score || 0,
      permanence: item.permanence != null ? item.permanence : (item.score || 0),
      composite: item.score || 0,
      domains: [],
      source_count: item.outlet_count || sources.length || 1,
      outlet_count: item.outlet_count || sources.length || 1,
      lineage_count: item.outlet_count || sources.length || 1,
      item_count: sources.length || 1,
      languages: ["en"],
      regions: [],
      subtopics: [],
      single_source: (item.outlet_count || 1) < 2,
      early_developing: false,
      sources: sources.map(function (s) { return s.source; }),
      links: sources,
      primary_link: item.url || "",
      story_arc_id: null,
      score_history: [],
      event_date: item.published_at || "",
      lane: item.lane || "",
      lane_label: item.lane === "local" ? "Local" : "Ideas",
      lane_why: item.why || "",
      hn_points: item.hn_points != null ? item.hn_points : null,
      reach_multiplier:
        item.reach_multiplier != null ? item.reach_multiplier : null,
      lane_source: item.source || "",
      region_name: item.region_name || "",
    };
  }


  var MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November",
    "December"
  ];

  // The free set's honest span (iteration 23, owner flag): the
  // bank is young, so the label names the real window from the
  // earliest story the set itself carries. "Past year" is said
  // only once the bank truly covers a year.
  function snapshotHeadline(lane, items, nowMs) {
    var earliest = null;
    (items || []).forEach(function (item) {
      var t = Date.parse(item && item.published_at);
      if (!isNaN(t) && (earliest === null || t < earliest)) earliest = t;
    });
    var lead =
      lane === "local"
        ? "Your region's top stories"
        : "The top essays";
    if (earliest === null) return lead + " of the year so far.";
    var now = nowMs != null ? nowMs : Date.now();
    if (now - earliest >= 364 * 24 * 60 * 60 * 1000) {
      return lead + " of the past year.";
    }
    return (
      lead +
      " of the year so far, since " +
      MONTH_NAMES[new Date(earliest).getUTCMonth()] +
      "."
    );
  }

  function proRefreshLine(lane) {
    return lane === "local"
      ? "Pro refreshes every six hours."
      : "Pro refreshes daily.";
  }

  var SideFeedLogic = {
    PREFS_KEY: PREFS_KEY,
    FREE_SET_SIZE: FREE_SET_SIZE,
    defaultPrefs: defaultPrefs,
    parsePrefs: parsePrefs,
    regionForZip: regionForZip,
    regionById: regionById,
    visibleItems: visibleItems,
    capFreeItems: capFreeItems,
    cadenceLine: cadenceLine,
    snapshotHeadline: snapshotHeadline,
    proRefreshLine: proRefreshLine,
    toFeedEvent: toFeedEvent,
  };

  global.SideFeedLogic = SideFeedLogic;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = SideFeedLogic;
  }
})(typeof window !== "undefined" ? window : globalThis);
