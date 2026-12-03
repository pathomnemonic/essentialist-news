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
  var zipFormExpanded = false;
  var zipWired = false;
  var deckRevealDone = false;
  var lastStageHeight = 0;
  var introDismissedReveal = false;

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

  // The stage is a full screen of its own: the viewport's
  // height less the bottom bar's own height. The first lane
  // build borrowed the feed's formula, the room between the
  // stage's top and the bar, but the lanes stack far more
  // above the stage than the feed does (title, lede, the ZIP
  // form, the first visit panel), so the formula handed
  // Local a 103px sliver that showed only the card's foot: a
  // progress bar and no stories (Dec 2, 2026, owner
  // screenshot). The feed's stage works because the deck
  // owns its screen there; the lanes now take that same room
  // directly instead of the leftover under the furniture.
  // The reader scrolls to the deck and finds a whole card,
  // as on the feed.
  //
  // The height is also continuous across renders (Dec 2,
  // 2026, owner found defect: "every time I swipe it
  // jumps"). A swipe rebuilds the stage, and a new wrap used
  // to be born at its card's natural height, growing to the
  // measured height only when a later fit landed. In between,
  // the page's height collapsed by the difference, the
  // browser clamped the reader's scroll back to the top, and
  // the card teleported down when the fit arrived. The feed
  // never showed it because its page cannot scroll, so there
  // was no scroll to clamp. A new wrap is therefore born
  // wearing the last measured height, and the fit also runs
  // in the same task as the render, before the browser can
  // clamp anything; the frame and 400ms fits remain as
  // backstops for the browser's own chrome settling.
  function fitDeck(wrap) {
    stageWrap = wrap;
    wrap._fit = function () {
      if (!wrap.isConnected) return;
      var viewport = window.visualViewport;
      var viewportHeight = viewport
        ? viewport.height
        : document.documentElement.clientHeight;
      var barHeight = 0;
      var bar = document.getElementById("bottom-bar");
      if (bar && !bar.hidden && bar.offsetHeight) {
        var barTop = bar.getBoundingClientRect().top;
        // The same guard as the main deck's fit (Dec 2, owner
        // found defect): a fixed bar's top can read displaced
        // below the viewport's bottom for a few hundred
        // milliseconds around a navigation. A reading at or
        // past the viewport bottom cannot be the bar's
        // resting place; fall back to its own height.
        var restingTop = barTop < viewportHeight
          ? barTop
          : viewportHeight - bar.offsetHeight;
        barHeight = Math.max(0, viewportHeight - restingTop);
      }
      var available = Math.max(0, viewportHeight - barHeight);
      lastStageHeight = available;
      wrap.style.height = available + "px";
      wrap.style.setProperty("--stage-available-height", available + "px");
    };
    if (lastStageHeight > 0) {
      wrap.style.height = lastStageHeight + "px";
      wrap.style.setProperty(
        "--stage-available-height", lastStageHeight + "px");
    }
    wrap._fit();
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
    var wrap = el("div", "card-stage-wrap side-stage");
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
    // The page opens on the stories (Dec 1 design, Dec 2,
    // 2026 repair): on a return visit, the first deck render
    // brings the stage to the top of the screen, where the
    // full screen stage then sits exactly as the feed's does.
    // A first visit keeps the reader at the welcome panel
    // until they dismiss it, and the dismissal brings the
    // stage up the same way (the Got it handler below, for a
    // deck already rendered; the flag here, for one still
    // loading). Later renders never move the page under the
    // reader.
    if (!deckRevealDone) {
      deckRevealDone = true;
      var introSeen = true;
      try {
        introSeen =
          localStorage.getItem("side_intro_" + lane + "_seen") === "1";
      } catch (e) { /* storage unavailable: treat as a return visit */ }
      if (introSeen || introDismissedReveal) {
        requestAnimationFrame(function () {
          /* Scroll the CURRENT stage: a re-render landing
           * before this frame replaces the wrap, and
           * scrolling the detached one does nothing (the
           * reveal was lost that way, Dec 2, 2026). */
          if (stageWrap && stageWrap.isConnected) {
            stageWrap.scrollIntoView({ block: "start" });
          }
        });
      }
    }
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
    // Once a region is set, the ZIP form folds to its status
    // line and a Change button (Dec 2, 2026): the feed keeps
    // its controls in the bar and its sheets, not stacked over
    // the deck, and the lanes now do the same. The full form
    // is the page's task only until a region exists.
    if (lane === "local") {
      var zipForm = document.getElementById("zip-form");
      if (zipForm) {
        var folded = Boolean(currentRegion()) && !zipFormExpanded;
        var zipLabel = zipForm.querySelector("label");
        var zipRow = zipForm.querySelector(".zip-row");
        var zipChange = document.getElementById("zip-change");
        if (zipLabel) zipLabel.hidden = folded;
        if (zipRow) zipRow.hidden = folded;
        if (zipChange) zipChange.hidden = !folded;
      }
    }
    deckEvents = view.items
      .map(function (item) { return S.toFeedEvent(item); })
      .filter(function (ev) { return ev && !dismissedHere[ev.id]; });
    if (deckIndex >= deckEvents.length) {
      deckIndex = Math.max(0, deckEvents.length - 1);
    }
    if (empty && deckEvents.length) empty.hidden = true;
    if (empty && !deckEvents.length && !view.items.length) {
      // The empty state says what is actually true (Dec 2,
      // 2026): a region that is set but whose stories did not
      // load is a load failure, not an invitation to set the
      // ZIP again; the ZIP line belongs to a reader who has
      // not set one, with the form right above it.
      var emptyLine = empty.querySelector(".quiet-line");
      if (emptyLine) {
        if (lane === "local") {
          emptyLine.textContent = currentRegion()
            ? "Your region's stories could not be loaded. " +
              "Check back soon."
            : "Set your ZIP above and your region's stories " +
              "will be here.";
        } else {
          emptyLine.textContent =
            "The essay shelf is being restocked. Check back soon.";
        }
      }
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
        // The lane's own scoring, in the sheet the way the
        // feed's funnel rides its sheet (Dec 2, 2026): this
        // text stood over the deck in a disclosure block,
        // stacked on top of the first visit panel saying the
        // same thing.
        funnel: lane === "local"
          ? "Each story is scored for its own place: how " +
            "widely your region's own outlets covered it, and " +
            "how plainly it is your region's story."
          : "Essays from a curated shelf of blogs, ranked by " +
            "breakout rather than fame: a post earns its place " +
            "by far outrunning its own blog's usual reach, or " +
            "by being picked up across the shelf, and then by " +
            "whether it will still matter in a year.",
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

  // The first visit explanation (Dec 1, owner ruling; cut to
  // one line Dec 2, 2026): on a reader's first visit to a
  // lane, the page says the one thing a first visit needs,
  // once only, in a slim panel that never blocks the stories;
  // dismissing it retires it for good. The cadence facts ride
  // the lede and the cadence line, the scoring detail rides
  // the information sheet, and nothing here points at a
  // control the reader cannot see: the first build's panel
  // repeated the standing disclosure at length and told the
  // reader to set their ZIP "above", off screen by then.
  var SIDE_INTRO_COPY = {
    local: {
      title: "Welcome to Local",
      lines: [
        "The news of your own place, scored for what matters " +
          "there. A local score is its own lane, never the " +
          "global bar.",
      ],
    },
    ideas: {
      title: "Welcome to Ideas",
      lines: [
        "Essays ranked by breakout, not fame: a small blog's " +
          "standout week beats a famous name's ordinary one.",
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
      // Dismissing the panel is the reader saying they are
      // here for the stories (Dec 2, 2026): bring the stage
      // to the top of the screen, the way a return visit
      // opens. If the deck has not rendered yet, the flag
      // makes its first render do it.
      introDismissedReveal = true;
      if (stageWrap && stageWrap.isConnected) {
        stageWrap.scrollIntoView({ block: "start" });
      }
    });
    panel.appendChild(done);
    var anchor = main.querySelector(".side-cadence-row");
    if (anchor) main.insertBefore(panel, anchor);
    else main.appendChild(panel);
  }

  function wireZipForm() {
    // Wired once (Dec 2, 2026): the boot path calls this
    // before the regions file lands and again after, and the
    // second call used to stack a second submit handler on
    // the form, so every submit loaded the documents twice.
    if (zipWired) return;
    var form = document.getElementById("zip-form");
    if (!form) return;
    zipWired = true;
    var input = document.getElementById("zip-input");
    var note = document.getElementById("zip-note");
    var prefs = loadPrefs();
    if (input && prefs.zip) input.value = prefs.zip;
    var change = document.getElementById("zip-change");
    if (change) {
      change.addEventListener("click", function () {
        zipFormExpanded = true;
        render();
        if (input) input.focus();
      });
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!regionsDoc) {
        if (note) {
          note.textContent =
            "The regions are still loading. Try again in a moment.";
          note.hidden = false;
        }
        return;
      }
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
      zipFormExpanded = false;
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
    // A loading word in the cadence line until the first
    // render replaces it (Dec 2, 2026): the page used to sit
    // blank above the deck while the files loaded, which read
    // as the same stall as the broken stage.
    var loadingLine = document.getElementById("side-cadence");
    if (loadingLine) {
      loadingLine.textContent = lane === "local"
        ? "Loading your region's stories…"
        : "Loading the year's essays…";
      loadingLine.hidden = false;
    }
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
