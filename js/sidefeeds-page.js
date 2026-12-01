// The Local and Ideas tab pages (2026-12-01; the deck form is
// iteration 23). One script serves both; the page names its
// lane in <body data-side-lane>.
//
// What a reader sees is decided by SideFeedLogic.visibleItems:
// Pro readers get the live file, everyone else gets the baked
// yearly snapshot, and the live file is not even fetched until
// the account state says Pro. There is no filter and no bar on
// these pages: nothing here can widen a free reader's set past
// the snapshot's ten.
//
// The stories render through the same card deck as the main
// feed (iteration 23, owner ruling): one stage card at a time,
// the same gestures, the same save store. Lane differences are
// the ruled ones only, and they live in cards.js. A dismissal
// here lasts for the visit; the lanes keep no dismissal store
// of their own.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var S = window.SideFeedLogic;
  var C = window.Cards;
  var F = window.Filters;

  var lane = document.body.getAttribute("data-side-lane") || "local";
  var regionsDoc = null;
  var snapshotDoc = null;
  var liveDoc = null;
  var liveRequested = false;
  var biasIndex = null;

  var deckEvents = [];
  var deckIndex = 0;
  var deckExpanded = false;
  var lastNavDir = 0;
  var dismissedHere = {};
  var stageWrap = null;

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

  // The save store is the main feed's own (same key, same
  // helpers, same account sync), so a story saved here is
  // saved everywhere.
  function loadSavedStories() {
    try {
      return F.parseSavedStories(localStorage.getItem(cfg.SAVED_KEY));
    } catch (e) {
      return [];
    }
  }

  function isSaved(id) {
    return F.savedIds(loadSavedStories()).indexOf(id) !== -1;
  }

  function toggleSave(ev, node) {
    var stories = loadSavedStories();
    var outcome;
    if (F.savedIds(stories).indexOf(ev.id) !== -1) {
      stories = F.removeSavedStory(stories, ev.id);
      outcome = "unsaved";
    } else {
      stories = F.upsertSavedStory(stories, ev);
      outcome = "saved";
    }
    try {
      localStorage.setItem(cfg.SAVED_KEY, JSON.stringify(stories));
    } catch (e) { /* storage unavailable; the mark lives for the visit */ }
    if (window.EssentialistAccount) {
      window.EssentialistAccount.syncSavedStories(stories);
    }
    if (node) C.setSavedState(node, outcome === "saved");
    return outcome;
  }

  // The stage takes the room between its own top and the top
  // of the fixed bottom bar, measured where both actually are:
  // the same fit the main deck uses (iteration 23).
  function fitDeck(wrap) {
    stageWrap = wrap;
    wrap._fit = function () {
      if (!wrap.isConnected) return;
      var viewport = window.visualViewport;
      var viewportHeight = viewport
        ? viewport.height
        : document.documentElement.clientHeight;
      var bar = document.getElementById("bottom-bar");
      var bottom = viewportHeight;
      if (bar && !bar.hidden) {
        bottom = Math.min(bottom, bar.getBoundingClientRect().top);
      }
      var available = Math.max(0, bottom - wrap.getBoundingClientRect().top);
      wrap.style.height = available + "px";
    };
    requestAnimationFrame(wrap._fit);
  }

  function goDeck(dir) {
    var target = deckIndex + dir;
    if (target < 0 || target >= deckEvents.length) return;
    deckIndex = target;
    lastNavDir = dir;
    renderDeck();
    lastNavDir = 0;
  }

  function dismissCurrent() {
    var ev = deckEvents[deckIndex];
    if (!ev) return;
    dismissedHere[ev.id] = true;
    deckEvents.splice(deckIndex, 1);
    if (deckIndex >= deckEvents.length) {
      deckIndex = Math.max(0, deckEvents.length - 1);
    }
    renderDeckOrEmpty();
  }

  function renderDeckOrEmpty() {
    var empty = document.getElementById("side-empty");
    if (!deckEvents.length) {
      var list = document.getElementById("side-list");
      if (list) list.textContent = "";
      if (empty) {
        var line = empty.querySelector(".quiet-line");
        if (line) {
          line.textContent =
            "You have dismissed everything here for now. " +
            "It all comes back on your next visit.";
        }
        empty.hidden = false;
      }
      return;
    }
    if (empty) empty.hidden = true;
    renderDeck();
  }

  function renderDeck() {
    var list = document.getElementById("side-list");
    if (!list) return;
    list.textContent = "";
    if (deckIndex >= deckEvents.length) {
      deckIndex = Math.max(0, deckEvents.length - 1);
    }
    if (deckIndex < 0) deckIndex = 0;
    deckExpanded = false;
    var ev = deckEvents[deckIndex];
    if (!ev) return;
    var wrap = el("div", "card-stage-wrap");
    var node = C.eventCard(ev, {
      stage: true,
      now: Date.now(),
      biasIndex: biasIndex,
      saved: isSaved(ev.id),
      onToggleExpand: function (cardNode, open) {
        deckExpanded = open;
      },
      onSave: function () {
        C.flashStamp(node, toggleSave(ev, node) === "unsaved"
          ? "unsave"
          : "save");
      },
      onDismiss: function () {
        dismissCurrent();
      },
    });
    node.setAttribute("data-event-id", ev.id);
    if (lastNavDir) {
      node.classList.add(
        "deck-enter",
        lastNavDir > 0 ? "deck-enter-next" : "deck-enter-prev"
      );
    }
    C.attachStageRipple(node);
    var remaining = F.readingMinutes(deckEvents.slice(deckIndex));
    C.setStageProgress(
      node,
      deckIndex + 1,
      deckEvents.length,
      remaining > 0
        ? "about " + remaining + (remaining === 1 ? " minute" : " minutes")
        : ""
    );
    wrap.appendChild(node);
    list.appendChild(wrap);
    C.attachDeckGestures(node, {
      isExpanded: function () {
        return deckExpanded;
      },
      onNav: function (dir) {
        goDeck(dir);
      },
      atBoundary: function (dir) {
        return dir < 0
          ? deckIndex <= 0
          : deckIndex >= deckEvents.length - 1;
      },
      onBoundary: function (dir) {
        C.showDeckBoundary(
          dir < 0
            ? "You've reached the first card"
            : "You've reached the end of the deck"
        );
      },
      onDoubleTap: function () {
        C.flashStamp(node, toggleSave(ev, node) === "unsaved"
          ? "unsave"
          : "save");
      },
      onDismiss: function () {
        dismissCurrent();
      },
      onToggleExpand: function () {
        if (node._toggleExpand) node._toggleExpand();
      },
    });
    fitDeck(wrap);
  }

  function render() {
    var status = document.getElementById("side-status");
    var chip = document.getElementById("side-cadence-chip");
    var line = document.getElementById("side-cadence");
    var empty = document.getElementById("side-empty");
    var view = S.visibleItems(isPro(), snapshotDoc, liveDoc);
    if (chip && line) {
      if (view.kind === "live") {
        chip.textContent = "Live";
        chip.hidden = false;
        line.textContent = S.cadenceLine(lane, "live");
        line.hidden = false;
      } else if (view.kind === "snapshot") {
        chip.textContent = "Yearly snapshot";
        chip.hidden = false;
        line.textContent =
          S.snapshotHeadline(lane, view.items) +
          " " +
          S.proRefreshLine(lane);
        line.hidden = false;
      } else {
        chip.hidden = true;
        line.hidden = true;
      }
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
    deckEvents = view.items
      .map(function (item) { return S.toFeedEvent(item); })
      .filter(function (ev) { return ev && !dismissedHere[ev.id]; });
    if (deckIndex >= deckEvents.length) {
      deckIndex = Math.max(0, deckEvents.length - 1);
    }
    if (empty && deckEvents.length) empty.hidden = true;
    if (empty && !deckEvents.length && !view.items.length) {
      empty.hidden = false;
    }
    if (deckEvents.length) {
      renderDeck();
    } else {
      var list = document.getElementById("side-list");
      if (list) list.textContent = "";
    }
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
      dismissedHere = {};
      deckIndex = 0;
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
    window.addEventListener("resize", function () {
      if (stageWrap && stageWrap._fit) stageWrap._fit();
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", function () {
        if (stageWrap && stageWrap._fit) stageWrap._fit();
      });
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
