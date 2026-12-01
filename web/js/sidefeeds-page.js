// The Local and Ideas tab pages (2026-12-01). One script serves
// both; the page names its lane in <body data-side-lane>.
//
// What a reader sees is decided by SideFeedLogic.visibleItems:
// Pro readers get the live file, everyone else gets the baked
// yearly snapshot, and the live file is not even fetched until
// the account state says Pro. There is no refresh button, no
// filter, and no bar on these pages: nothing here can widen a
// free reader's set past the snapshot's ten.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var S = window.SideFeedLogic;
  var C = window.Cards;

  var lane = document.body.getAttribute("data-side-lane") || "local";
  var regionsDoc = null;
  var snapshotDoc = null;
  var liveDoc = null;
  var liveRequested = false;
  var biasIndex = null;

  function loadPrefs() {
    try {
      return S.parsePrefs(localStorage.getItem(S.PREFS_KEY));
    } catch (e) {
      return S.defaultPrefs();
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(S.PREFS_KEY, JSON.stringify(prefs));
    } catch (e) { /* storage unavailable; the page still renders */ }
  }

  function isPro() {
    var A = window.EssentialistAccount;
    return Boolean(A && A.state && A.state.pro && A.state.pro.active);
  }

  function currentRegion() {
    var prefs = loadPrefs();
    if (prefs.regionId) return S.regionById(regionsDoc, prefs.regionId);
    if (prefs.zip) return S.regionForZip(regionsDoc, prefs.zip);
    return null;
  }

  function fetchJson(url) {
    return fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function snapshotUrl(region) {
    if (lane === "ideas") return "data/side/ideas-snapshot.json";
    return region ? "data/side/local/" + region.id + ".snapshot.json" : null;
  }

  function liveUrl(region) {
    if (lane === "ideas") return "data/side/ideas-live.json";
    return region ? "data/side/local/" + region.id + ".live.json" : null;
  }

  function loadDocs() {
    var region = lane === "local" ? currentRegion() : null;
    var jobs = [];
    var snapUrl = snapshotUrl(region);
    if (snapUrl) {
      jobs.push(fetchJson(snapUrl).then(function (doc) {
        snapshotDoc = doc;
      }));
    } else {
      snapshotDoc = null;
    }
    if (isPro()) {
      var url = liveUrl(region);
      if (url) {
        liveRequested = true;
        jobs.push(fetchJson(url).then(function (doc) {
          liveDoc = doc;
        }));
      }
    }
    return Promise.all(jobs).then(render);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function render() {
    var list = document.getElementById("side-list");
    var status = document.getElementById("side-status");
    var cadence = document.getElementById("side-cadence");
    var empty = document.getElementById("side-empty");
    if (!list) return;
    var view = S.visibleItems(isPro(), snapshotDoc, liveDoc);
    if (cadence) {
      cadence.textContent = S.cadenceLine(lane, view.kind);
      cadence.hidden = view.kind === "none";
    }
    if (status && lane === "local") {
      var region = currentRegion();
      status.textContent = region
        ? "Your region: " + region.name + ", " + region.state +
          (region.kind === "state"
            ? " (no metro covers your ZIP, so your region is your state)"
            : "")
        : "";
    }
    list.textContent = "";
    view.items.forEach(function (item) {
      var ev = S.toFeedEvent(item);
      if (!ev) return;
      var node = C.eventCard(ev, { now: Date.now(), biasIndex: biasIndex });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
    });
    if (empty) empty.hidden = view.items.length > 0;
  }

  function wireZipForm() {
    var form = document.getElementById("zip-form");
    if (!form) return;
    var input = document.getElementById("zip-input");
    var note = document.getElementById("zip-note");
    var prefs = loadPrefs();
    if (input && prefs.zip) input.value = prefs.zip;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var zip = (input.value || "").trim();
      var region = S.regionForZip(regionsDoc, zip);
      if (!region) {
        if (note) {
          note.textContent =
            "That does not look like a US ZIP code. Check it and try again.";
          note.hidden = false;
        }
        return;
      }
      var next = loadPrefs();
      next.zip = zip;
      next.regionId = region.id;
      savePrefs(next);
      if (note) note.hidden = true;
      snapshotDoc = null;
      liveDoc = null;
      loadDocs();
    });
  }

  function loadBias() {
    if (!window.BiasLogic || !cfg.BIAS_RATINGS_URL) return;
    fetchJson(cfg.BIAS_RATINGS_URL).then(function (data) {
      if (!data) return;
      biasIndex = window.BiasLogic.buildIndex(data);
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    wireZipForm();
    loadBias();
    if (lane === "local") {
      fetchJson("data/side/regions.json").then(function (doc) {
        regionsDoc = doc;
        wireZipForm();
        loadDocs();
      });
    } else {
      loadDocs();
    }
    // Pro arriving after sign in upgrades the page from the
    // snapshot to the live set through the same selection rule.
    document.addEventListener("essentialist-state-changed", function () {
      if (isPro() && !liveRequested) {
        loadDocs();
      } else {
        render();
      }
    });
  });
})();
