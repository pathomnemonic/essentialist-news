// The Local and Ideas tab pages (2026-12-01; the deck form is
// iteration 23). One script serves both; the page names its
// lane in <body data-side-lane>.
//
// What a reader sees is decided by SideFeedLogic.visibleItems:
// Pro readers get the live file, everyone else gets the baked
// yearly snapshot, and the live file is not even fetched until
// the account state says Pro. Filter and bar controls never
// apply to lane items: nothing here can widen a free reader's
// set past the snapshot's ten.
//
// The chrome is the main feed's own (Dec 1, owner ruling): the
// pages carry the shared bottom bar markup, chrome.js moves
// the same set between the bars by layout, and this script
// wires the view toggle (card deck or list) and the reset the
// way the feed wires its own. On a reader's first visit the
// page also explains itself once, below.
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
  var viewMode = "cards";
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
        var barTop = bar.getBoundingClientRect().top;
        // The same guard as the main deck's fit (Dec 2, owner
        // found defect): a fixed bar's top can read displaced
        // below the viewport's bottom for a few hundred
        // milliseconds around a navigation, and taking it at
        // face value hands the stage the full viewport height.
        // A reading at or past the viewport bottom cannot be
        // the bar's resting place; fall back to its own height.
        bottom = Math.min(
          bottom,
          barTop < viewportHeight
            ? barTop
            : viewportHeight - bar.offsetHeight
        );
      }
      var available = Math.max(0, bottom - wrap.getBoundingClientRect().top);
      wrap.style.height = available + "px";
    };
    requestAnimationFrame(wrap._fit);
    // One more fit once the entry motion and the browser's
    // chrome have settled, as on the main deck.
    window.setTimeout(wrap._fit, 400);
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

  // The view control (Dec 1, owner ruling): the same one
  // toggle button the feed carries, showing the icon of the
  // view it switches to. The lanes read as a deck or as a
  // list, the way the feed does; the choice lasts the visit.
  function updateSideViewControl() {
    var btn = document.getElementById("view-toggle-btn");
    if (!btn) return;
    var toList = viewMode === "cards";
    btn.setAttribute(
      "aria-label",
      toList ? "Switch to list view" : "Switch to card view"
    );
    btn.title = toList ? "List view" : "Card view";
    var iconList = btn.querySelector(".icon-to-list");
    var iconCards = btn.querySelector(".icon-to-cards");
    if (iconList) iconList.hidden = !toList;
    if (iconCards) iconCards.hidden = toList;
  }

  function dismissListed(ev) {
    dismissedHere[ev.id] = true;
    deckEvents = deckEvents.filter(function (item) {
      return item.id !== ev.id;
    });
    if (deckIndex >= deckEvents.length) {
      deckIndex = Math.max(0, deckEvents.length - 1);
    }
    if (deckEvents.length) renderList();
    else renderDeckOrEmpty();
  }

  function renderList() {
    var list = document.getElementById("side-list");
    if (!list) return;
    list.textContent = "";
    deckEvents.forEach(function (ev) {
      var node = C.eventCard(ev, {
        now: Date.now(),
        biasIndex: biasIndex,
        saved: isSaved(ev.id),
        onSave: function () {
          C.flashStamp(node, toggleSave(ev, node) === "unsaved"
            ? "unsave"
            : "save");
        },
        onDismiss: function () {
          dismissListed(ev);
        },
      });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
    });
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
    // Collapsed only when it must be, as on the main deck
    // (Dec 2, owner ruling): a story whose expanded form fits
    // the stage the fit just measured opens expanded.
    requestAnimationFrame(function () {
      if (node.isConnected) C.autoExpandIfFits(node, wrap.clientHeight);
    });
    // The fullscreen button's one quiet invitation, as on the
    // main deck (Dec 2, owner ruling).
    if (window.EssentialistChrome && EssentialistChrome.fsDropHint) {
      EssentialistChrome.fsDropHint(deckIndex);
    }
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
    // The information sheet (Dec 1, owner ruling): the lanes
    // fill the shared sheet with their own lines, the way the
    // feed fills it with its status and funnel lines.
    if (window.EssentialistChrome) {
      var region = lane === "local" ? currentRegion() : null;
      window.EssentialistChrome.setInfo({
        title: lane === "local" ? "About Local" : "About Ideas",
        status: region
          ? "Your region: " + region.name + ", " + region.state
          : "",
        updated: line && !line.hidden ? line.textContent : "",
        scoringUrl: "about.html",
        scoringLabel: "How scoring works",
      });
    }
    if (deckEvents.length) {
      if (viewMode === "list") renderList();
      else renderDeck();
    } else {
      var list = document.getElementById("side-list");
      if (list) list.textContent = "";
    }
  }

  // The first visit explanation (Dec 1, owner ruling): the
  // tutorial no longer carries this text. On a reader's first
  // visit to a lane, the page explains itself here, once only,
  // in a calm panel above the stories; dismissing it retires
  // it for good, and the page opens on the stories from then
  // on. The "How this works" disclosure below the lede is a
  // separate, standing thing and does not change.
  var SIDE_INTRO_COPY = {
    local: {
      title: "Welcome to Local",
      lines: [
        "This is the news of your own place, scored for what " +
          "matters there: how widely your region's own outlets " +
          "covered a story, and how plainly it is your region's " +
          "story. A local score is its own lane, never the " +
          "global bar.",
        "Set your ZIP above and this page reads your region. " +
          "Local is a Pro feature with a free taste: free shows " +
          "a snapshot of your region's top stories, refreshed " +
          "once a year. Pro refreshes every six hours.",
      ],
    },
    ideas: {
      title: "Welcome to Ideas",
      lines: [
        "Essays and ideas that will still matter in a year, " +
          "ranked by breakout, not fame: a post earns its place " +
          "by far outrunning its own blog's usual reach, so a " +
          "small blog's standout week beats a famous name's " +
          "ordinary one.",
        "On an Ideas card, the numbers along the top can be " +
          "tapped to learn what they mean. Ideas is a Pro " +
          "feature with a free taste: free shows a snapshot of " +
          "the year's ten best essays, refreshed once a year. " +
          "Pro refreshes daily.",
      ],
    },
  };

  function maybeShowSideIntro() {
    var key = "side_intro_" + lane + "_seen";
    try {
      if (localStorage.getItem(key) === "1") return;
    } catch (e) {
      return; // storage unavailable: never nag
    }
    var copy = SIDE_INTRO_COPY[lane];
    var main = document.getElementById("main");
    if (!copy || !main) return;
    var panel = el("section", "side-intro");
    panel.appendChild(el("h2", null, copy.title));
    copy.lines.forEach(function (line) {
      panel.appendChild(el("p", null, line));
    });
    var done = el("button", "filters-button", "Got it");
    done.type = "button";
    done.addEventListener("click", function () {
      try {
        localStorage.setItem(key, "1");
      } catch (e) { /* ignore */ }
      if (panel.parentNode) panel.parentNode.removeChild(panel);
    });
    panel.appendChild(done);
    var anchor = main.querySelector(".side-cadence-row");
    if (anchor) main.insertBefore(panel, anchor);
    else main.appendChild(panel);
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
    maybeShowSideIntro();
    // The shared bar's own controls (Dec 1, owner ruling):
    // the view toggle and the reset, wired the way the feed
    // wires its own. Reset returns the lane to its defaults:
    // nothing dismissed, the deck back at the first story. It
    // touches nothing saved and no preference.
    var viewToggle = document.getElementById("view-toggle-btn");
    if (viewToggle) {
      viewToggle.addEventListener("click", function () {
        viewMode = viewMode === "cards" ? "list" : "cards";
        updateSideViewControl();
        render();
        window.scrollTo(0, 0);
      });
    }
    updateSideViewControl();
    var viewReset = document.getElementById("view-reset");
    if (viewReset) {
      viewReset.addEventListener("click", function () {
        dismissedHere = {};
        deckIndex = 0;
        render();
      });
    }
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
