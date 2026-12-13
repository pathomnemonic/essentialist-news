// Feed view: load feed.json, wire the filter bar, render event cards, and
// run the story-arc drawer ("Previously on this story" + tell me when
// this resolves).
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var F = window.Filters;
  var C = window.Cards;

  var state = {
    events: [],
    arcs: {},
    minScore: cfg.DEFAULT_MIN_SCORE,
    // The explicit list of included domains. Every domain starts
    // included, every chip starts checked, and tapping a chip
    // switches that one domain off or back on. Filters.criteriaDomains
    // translates the list for the matcher, so "all" and "none" can
    // never be confused.
    domains: cfg.DOMAINS.slice(),
    // The week is the default window (Filters.DEFAULT_TIMEFRAME,
    // owner ruling 2026-11-30): enough stories to read, few enough
    // to matter.
    timeframe: F.DEFAULT_TIMEFRAME,
    now: null, // set once when the feed loads; the briefing is frozen
    // Subject reading (iteration 11): the one subject the reader
    // chose to read on its own, or null. A reading path over the
    // filter state, never a second filter system.
    subject: null,
    // The reading mode: "list", or "cards" for one story at a
    // time. The list is the default; the mode and the card view's
    // place are the reader's, kept on this device.
    viewMode: "list",
    cardIndex: 0,
    // One level below (iteration 13): how many score bands below
    // the reader's bar the end of feed reveal has opened in this
    // view. Session state only: it is never written to the stored
    // view, and the bar itself never moves; changing any filter
    // (the bar, a domain, the timeframe, the subject) closes the
    // reveal back to the reader's own bar.
    revealLevels: 0,
    // The end of deck read review (Dec 2, 2026): while on, the
    // view shows only the stories the reader has read that meet
    // their bar, in their grey read state. Session state like
    // the reveal: changing any filter or the subject closes it.
    readReview: false,
    // Simple mode (Dec 2, 2026): the plain language version of
    // each story on the face, when the feed carries one. A view
    // preference like the mode, kept on this device; restored
    // at load below, beside the reading view state.
    simpleMode: false,
    // The loaded feed's own stamp (its generated_at), resolved
    // when the feed lands: the read set's edition, and the
    // bottom bar's update times both key off it.
    edition: null,
    // The reader's order (iteration 13): one of the Filters
    // sort values, restored and stored with the rest of the view.
    sort: "significance-desc",
    // The lead source bias control (iteration 15): "any", or the
    // band the lead outlet's panel rating must fall in. Restored
    // and stored with the rest of the view, like the order.
    bias: "any",
    // The built ratings index (bias.js), once the ratings file
    // arrives; null until then, and every bias surface stays
    // absent without it.
    biasIndex: null,
    // Side feed items admitted into the main feed (2026-12-01):
    // the converted live Local and Ideas items for this reader's
    // Pro toggles, loaded by loadSideEvents. Kept out of
    // state.events so every count the feed prints (the status
    // line, the below bar count, the funnel) describes the main
    // filter alone. sideKey remembers what they were loaded for
    // (Pro state, toggles, region) so a re render never refetches.
    sideEvents: [],
    sideKey: "",
    // The subject view's below bar reveal (iteration 15): whether
    // this subject view is showing the stories under the reader's
    // bar. Per view session state, like revealLevels: changing
    // the subject or any filter closes it, and it never touches
    // the saved bar.
    subjectReveal: false,
    // The end of feed pools (owner refinement, 2026-12-02):
    // which pool the reader opened from the completion state,
    // "widely" or "underrated", or null in the feed itself.
    // Session state only, like the reveal; the pools are
    // resolved fresh on every render from the reader's current
    // bar, so a bar change re judges them in place.
    poolView: null,
    poolReturn: null,
  };

  var follows = loadFollows();

  // --- Seen state ---------------------------------------------------------
  //
  // Kept on this device only, in localStorage, as
  // { ids, lastVisit, view } (shape owned by Filters.parseSeenState).
  // priorSeenIds is the snapshot taken when the page opened: it decides
  // the split between new and earlier stories, and it never changes
  // while the page is open, so groups cannot jump mid session.
  // sessionSeenIds grows as cards come into view and decides the
  // completion state at the end of the feed.
  var SEEN_KEY = "feed_seen_state";
  var seenState = loadSeenState();
  var priorSeenIds = seenState.ids.slice();
  var sessionSeenIds = seenState.ids.slice();

  // The reader's own view, restored from the stored state (owner
  // bug report, 2026-11-30: a refresh lost the bar, the domains,
  // and the timeframe). The stored view was always written and
  // never read back, and the load time save below overwrote it
  // with the defaults; now the state starts from it, and a first
  // visit, which has none, starts from the defaults exactly.
  var restoredView = F.restoreView(seenState.view, {
    minScore: cfg.DEFAULT_MIN_SCORE,
    timeframe: F.DEFAULT_TIMEFRAME,
    allDomains: cfg.DOMAINS,
  });
  state.minScore = restoredView.minScore;
  state.domains = restoredView.domains;
  state.timeframe = restoredView.timeframe;
  state.sort = restoredView.sort;
  state.bias = restoredView.bias;

  function loadSeenState() {
    try {
      return F.parseSeenState(localStorage.getItem(SEEN_KEY));
    } catch (e) {
      return F.parseSeenState(null);
    }
  }

  function saveSeenState() {
    try {
      localStorage.setItem(
        SEEN_KEY,
        JSON.stringify({
          ids: sessionSeenIds,
          lastVisit: Date.now(),
          view: {
            minScore: state.minScore,
            domains: state.domains.slice(),
            timeframe: state.timeframe,
            sort: state.sort,
            bias: state.bias,
          },
        })
      );
    } catch (e) {
      /* storage unavailable; the feed still works */
    }
    // Account sync (accounts task): a signed in reader's view
    // follows their account. Debounced inside account.js; a no-op
    // signed out and when the module is absent.
    if (window.EssentialistAccount) {
      window.EssentialistAccount.noteViewChanged();
    }
  }

  function markSeen(id) {
    if (sessionSeenIds.indexOf(id) !== -1) return;
    sessionSeenIds = F.mergeSeenIds(sessionSeenIds, [id]);
    saveSeenState();
    noteRead(id);
  }

  // --- Read state (Dec 2, 2026, owner refinement) -------------------
  //
  // Grey means READ, not merely passed, and it survives a
  // refresh. A story counts as read only on real engagement,
  // through exactly three signals:
  //   1. Dwell: the story stayed the active card (the deck's
  //      current card, or a list card at least 60 percent on
  //      screen) for READ_DWELL_MS without interruption.
  //   2. Opening: the reader expanded the story, in either view.
  //   3. Saving: the reader saved the story.
  // A fast swipe through reaches none of them: the dwell timer
  // is cancelled the moment the card stops being active, so a
  // card that was only passed stays unread, ungreyed, and back
  // in the unread flow on the next load.
  //
  // The set is kept per edition on this device only, as
  // { edition, ids } under its own key (shape owned by
  // Filters.parseReadState): the edition is the feed's
  // generated_at stamp, resolved when the feed lands, and a
  // new edition starts a new set. Device only, deliberately:
  // the seen state's family is device only, and the account
  // sync that exists covers the view (and, for Pro, saved
  // stories), never per story marks of this kind, so no new
  // sync system is built for it.
  var READ_KEY = "feed_read_state";
  var READ_DWELL_MS = 2500;
  var readIds = [];
  var readIdSet = {};
  var deckDwellTimer = null;
  var listDwellTimers = {};

  function loadReadState() {
    try {
      return F.parseReadState(localStorage.getItem(READ_KEY));
    } catch (e) {
      return F.parseReadState(null);
    }
  }

  function saveReadState() {
    try {
      localStorage.setItem(
        READ_KEY,
        JSON.stringify({ edition: state.edition || null, ids: readIds })
      );
    } catch (e) {
      /* storage unavailable; read still paints for this session */
    }
  }

  // Called when the feed lands: the stored set belongs to the
  // loaded edition or to none.
  function resolveReadState(edition) {
    state.edition = edition || null;
    var stored = loadReadState();
    readIds = F.readIdsForEdition(stored, edition);
    readIdSet = F.idLookup(readIds);
    if (stored.edition !== (edition || null)) saveReadState();
  }

  function markRead(id) {
    if (!id || readIdSet[id]) return;
    readIds = F.mergeSeenIds(readIds, [id]);
    readIdSet = F.idLookup(readIds);
    saveReadState();
    // The grey lands live, on every rendered copy of the story.
    var nodes = document.querySelectorAll("#feed-list .card");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute("data-event-id") === id) {
        C.applyRead(nodes[i]);
      }
    }
  }

  function isRead(id) {
    return !!readIdSet[id];
  }

  // The deck's dwell: armed for the card on screen, cancelled
  // by any render (the deck rebuilds on every move), so only a
  // card that stays active the whole threshold counts.
  function armDeckDwell(id) {
    clearDeckDwell();
    if (!id || readIdSet[id]) return;
    deckDwellTimer = setTimeout(function () {
      deckDwellTimer = null;
      markRead(id);
    }, READ_DWELL_MS);
  }

  function clearDeckDwell() {
    if (deckDwellTimer) {
      clearTimeout(deckDwellTimer);
      deckDwellTimer = null;
    }
  }

  // The list's dwell: one timer per card, armed while a real
  // share of the card is on screen, cancelled when it leaves.
  function armListDwell(id) {
    if (!id || readIdSet[id] || listDwellTimers[id]) return;
    listDwellTimers[id] = setTimeout(function () {
      delete listDwellTimers[id];
      markRead(id);
    }, READ_DWELL_MS);
  }

  function disarmListDwell(id) {
    if (listDwellTimers[id]) {
      clearTimeout(listDwellTimers[id]);
      delete listDwellTimers[id];
    }
  }

  function clearListDwell() {
    Object.keys(listDwellTimers).forEach(disarmListDwell);
  }

  // Personalization (iteration 21, gap G9): the reader's settings
  // object, parsed by personalize.js from its device store. The
  // feed applies it only for Pro readers (the roadmap's basis);
  // free readers' stored settings simply wait, the way a locked
  // color scheme's choice waits.
  function personalization() {
    if (!window.PersonalLogic) return null;
    if (!window.EssentialistAccount ||
        !window.EssentialistAccount.canUse("personalization")) {
      return null;
    }
    var raw = null;
    try {
      raw = localStorage.getItem(cfg.PERSONAL_KEY || "personalization");
    } catch (e) { /* storage unavailable */ }
    return window.PersonalLogic.parsePersonalization(raw);
  }

  function readCounts() {
    try {
      return JSON.parse(
        localStorage.getItem(cfg.READ_COUNTS_KEY || "subject_read_counts") ||
        "{}") || {};
    } catch (e) {
      return {};
    }
  }

  // One more story read in its subject, counted on this device:
  // the personal front page's only input.
  function noteRead(id) {
    var ev = null;
    (state.events || []).forEach(function (e) {
      if (e.id === id) ev = e;
    });
    var domain = ev && ev.domains ? ev.domains[0] : null;
    if (!domain) return;
    var counts = readCounts();
    counts[domain] = (counts[domain] || 0) + 1;
    try {
      localStorage.setItem(
        cfg.READ_COUNTS_KEY || "subject_read_counts",
        JSON.stringify(counts));
    } catch (e) { /* storage unavailable: the front page just weighs less */ }
  }

  // --- Reading view state -------------------------------------------------
  //
  // The reading mode and the card view's place, kept on this device
  // only, as { mode, eventId } (shape owned by Filters.parseViewState).
  // Restored at load: a reader who left in the card view returns to
  // it, at the story they left, when that story is still in the feed.
  var VIEW_KEY = "feed_view_state";
  var viewState = loadViewState();
  state.viewMode = viewState.mode;
  // The Simple preference rides its own key (the view state's
  // shape is pinned by its parser and its tests), restored the
  // same way: a stored choice is the reader's and stands.
  var SIMPLE_KEY = "feed_simple_mode";
  state.simpleMode = loadSimpleMode();

  function loadSimpleMode() {
    try {
      return F.parseSimpleMode(localStorage.getItem(SIMPLE_KEY));
    } catch (e) {
      return false;
    }
  }

  function saveSimpleMode() {
    try {
      localStorage.setItem(SIMPLE_KEY, state.simpleMode ? "1" : "0");
    } catch (e) {
      /* storage unavailable; the mode holds for this session */
    }
  }
  var pendingCardId = viewState.eventId;
  // A story named by a share or push link (#story=), resolved
  // once the feed lands: the deck opens on it, and render()
  // seats it at the head of the view for that first render even
  // when the reader's own filters would have left it out.
  var linkedStoryId = null;
  var lastVisible = [];

  function loadViewState() {
    try {
      return F.parseViewState(localStorage.getItem(VIEW_KEY));
    } catch (e) {
      return F.parseViewState(null);
    }
  }

  function saveViewState() {
    try {
      var current =
        lastVisible.length && state.viewMode === "cards"
          ? lastVisible[F.clampCardIndex(state.cardIndex, lastVisible.length)]
          : null;
      localStorage.setItem(
        VIEW_KEY,
        JSON.stringify({
          mode: state.viewMode,
          eventId: current ? current.id : pendingCardId,
        })
      );
    } catch (e) {
      /* storage unavailable; the feed still works */
    }
  }

  function loadFollows() {
    try {
      return JSON.parse(localStorage.getItem("arc_follows") || "[]");
    } catch (e) {
      return [];
    }
  }
  function saveFollows() {
    try {
      localStorage.setItem("arc_follows", JSON.stringify(follows));
    } catch (e) {
      /* ignore */
    }
    if (window.EssentialistAccount) {
      window.EssentialistAccount.syncArcFollows(follows);
    }
  }

  function isFollowing(arcId) {
    return follows.some(function (f) {
      return f.story_arc_id === arcId;
    });
  }

  // Follow rows are shaped like slow_news.arc_follows (minus user_id,
  // which only exists once accounts do) so the Supabase wiring drops in.
  function toggleFollow(arcId) {
    if (isFollowing(arcId)) {
      follows = follows.filter(function (f) {
        return f.story_arc_id !== arcId;
      });
    } else {
      follows.push({
        story_arc_id: arcId,
        created_at: new Date().toISOString(),
        notified_at: null,
      });
    }
    saveFollows();
  }

  // --- Saved and dismissed (iteration 12) ---------------------------------
  //
  // The gesture model's marks, kept on this device in the same
  // store family as the rest of the reader's state. Saved stories
  // are snapshots of the event records (the feed file only carries
  // the recent run; a saved story must stay whole), reviewed in
  // the Saved view. Dismissed stories leave the feed and stay out:
  // the dismissal is the reader's, and it persists like their
  // other settings. The most recent dismissal can be taken back
  // from the dismiss bar, in either view; in the card view the
  // deck returns to the restored story.
  var savedStories = loadSavedStories();
  var dismissedIds = loadDismissed();
  var lastDismissedId = null;

  function loadSavedStories() {
    try {
      return F.parseSavedStories(localStorage.getItem(cfg.SAVED_KEY));
    } catch (e) {
      return [];
    }
  }

  function storeSavedStories() {
    try {
      localStorage.setItem(cfg.SAVED_KEY, JSON.stringify(savedStories));
    } catch (e) {
      /* storage unavailable; the marks live for this session */
    }
    // Pro: saved stories sync through the account (account.js
    // checks the reader's Pro state itself).
    if (window.EssentialistAccount) {
      window.EssentialistAccount.syncSavedStories(savedStories);
    }
  }

  function loadDismissed() {
    try {
      return F.parseDismissed(localStorage.getItem(cfg.DISMISSED_KEY));
    } catch (e) {
      return [];
    }
  }

  function storeDismissed() {
    try {
      localStorage.setItem(cfg.DISMISSED_KEY, JSON.stringify(dismissedIds));
    } catch (e) {
      /* ignore */
    }
  }

  function isSaved(id) {
    return F.savedIds(savedStories).indexOf(id) !== -1;
  }

  // Save is a toggle (iteration 14): saving an already saved
  // story lets it go, through the same store path in both
  // directions, so the Saved view and any synced copy follow at
  // once. Returns what the toggle did, "saved" or "unsaved", so
  // the caller can answer with the matching stamp.
  function toggleSave(ev, node) {
    var outcome;
    if (isSaved(ev.id)) {
      savedStories = F.removeSavedStory(savedStories, ev.id);
      outcome = "unsaved";
    } else {
      // A pool story saved for later is saved as the story
      // itself: the pool mark and its coverage count are this
      // view's, not the story's, and the Saved view renders the
      // plain card with its score, like any saved story.
      var snapshot = ev;
      if (ev.pool) {
        snapshot = {};
        Object.keys(ev).forEach(function (key) {
          if (key !== "pool" && key !== "coverage_count")
            snapshot[key] = ev[key];
        });
      }
      savedStories = F.upsertSavedStory(savedStories, snapshot);
      outcome = "saved";
    }
    storeSavedStories();
    if (node) C.setSavedState(node, isSaved(ev.id));
    // Saving is engagement (Dec 2, 2026): a saved story counts
    // as read, and takes the grey at once. Letting it go again
    // does not unread it; the reader plainly read it.
    if (outcome === "saved") markRead(ev.id);
    return outcome;
  }

  // The stamp answer for a save made by button or key rather
  // than by swipe (the gesture layer flashes its own): the save
  // stamp on a save, the Unsaved pill on an unsave.
  function flashSaveOutcome(node, outcome) {
    if (node) C.flashStamp(node, outcome === "unsaved" ? "unsave" : "save");
  }

  function showDismissBar() {
    var bar = document.getElementById("dismiss-bar");
    if (bar) bar.hidden = false;
  }

  function hideDismissBar() {
    var bar = document.getElementById("dismiss-bar");
    if (bar) bar.hidden = true;
  }

  function dismissStory(ev) {
    dismissedIds = F.addDismissedId(dismissedIds, ev.id);
    storeDismissed();
    lastDismissedId = ev.id;
    showDismissBar();
    render();
  }

  function undoDismiss() {
    if (lastDismissedId == null) return;
    var id = lastDismissedId;
    dismissedIds = F.removeDismissedId(dismissedIds, id);
    storeDismissed();
    lastDismissedId = null;
    hideDismissBar();
    // In the card view the reader goes back to the story they
    // just dismissed (owner ruling, 2026-11-30): the deck reopens
    // on it, through the same remembered place the view restores.
    if (state.viewMode === "cards") pendingCardId = id;
    render();
  }

  // The filters live behind one quiet control on the status row.
  // The feed opens onto the stories: no filter chrome is visible
  // until the reader asks for it, on any visit. One open state is
  // shared by every path that opens the panel: this control, and
  // the no matches state's own Adjust control. The control is the
  // filter symbol alone (iteration 14, owner ruling): readers
  // learn the symbol at startup, from the tutorial's orientation,
  // and the button's accessible name and tooltip still say
  // Filters. Its set state rides in its fill, as it has since
  // iteration 13, and in the hidden text for assistive readers.
  var filterOpen = false;

  // While the Field is the front page the Filters sheet's single bar and
  // count chips would set a number the Field does not read, so they step
  // aside for one plain line pointing at the Field's own grips (Dec 13).
  function syncFieldBarRow(on) {
    var slider = document.getElementById("min-score");
    var row = slider && slider.closest(".filter-row");
    if (!row) return;
    var note = document.getElementById("field-bar-note");
    if (!note) {
      note = document.createElement("p");
      note.id = "field-bar-note";
      note.className = "filter-note";
      note.textContent = "The Field is your front page, so your bar is the two grips on it. Drag them, or set them in Settings.";
      row.parentNode.insertBefore(note, row);
    }
    note.hidden = !on;
    row.hidden = on;
  }

  function updateFilterControl() {
    var toggle = document.getElementById("filter-toggle");
    var text = document.getElementById("filter-toggle-text");
    if (!toggle || !text) return;
    toggle.setAttribute("aria-expanded", filterOpen ? "true" : "false");
    // The button shows the symbol, never a word (iteration 14);
    // the hidden text carries the name and the set state for
    // assistive readers, worded as the button was before.
    var label = F.filtersControlText(
      {
        minScore: state.minScore,
        domains: state.domains,
        timeframe: state.timeframe,
        bias: state.bias,
      },
      {
        minScore: cfg.DEFAULT_MIN_SCORE,
        timeframe: F.DEFAULT_TIMEFRAME,
        domainTotal: cfg.DOMAINS.length,
      }
    );
    // Reading one subject is also a view that differs from the
    // defaults, and the control says so the same way.
    if (state.subject) label = "Filters · set";
    text.textContent = label;
    // The button carries its set state in its fill (iteration
    // 13): a view that differs from the defaults tints the
    // symbol's button, so the state reads at a glance.
    toggle.classList.toggle("is-set", label !== "Filters");
  }

  function setFilterOpen(open) {
    var wasOpen = filterOpen;
    filterOpen = open;
    // Opening the sheet pushes a history state (iteration 21),
    // so Back closes the sheet instead of leaving the feed.
    if (open && !wasOpen && !suppressHistory) {
      try {
        history.pushState({ essentialist: "filters" }, "");
      } catch (e) { /* history unavailable; the sheet still works */ }
    }
    var bar = document.querySelector(".filter-bar");
    if (bar) bar.hidden = !open;
    var backdrop = document.getElementById("filter-backdrop");
    if (backdrop) backdrop.hidden = !open;
    updateFilterControl();
    if (open) {
      var close = document.getElementById("filter-close");
      if (close) close.focus();
    }
  }

  function buildFilterBar() {
    var toggle = document.getElementById("filter-toggle");
    if (toggle) {
      toggle.addEventListener("click", function () {
        setFilterOpen(true);
      });
    }
    // The pop up's own ways out (iteration 13): its X, the
    // backdrop, and Escape. Choosing filters inside never closes
    // it; the reader closes it when they are done.
    var closeBtn = document.getElementById("filter-close");
    if (closeBtn)
      closeBtn.addEventListener("click", function () {
        setFilterOpen(false);
      });
    var backdrop = document.getElementById("filter-backdrop");
    if (backdrop)
      backdrop.addEventListener("click", function () {
        setFilterOpen(false);
      });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && filterOpen) setFilterOpen(false);
    });
    setFilterOpen(false);

    var chips = document.getElementById("domain-chips");
    cfg.DOMAINS.forEach(function (domain) {
      var chip = C.el("button", "chip tag-domain-" + C.domainSlug(domain));
      // Selection shows by a check mark as well as by color, so the
      // state reads without relying on the tint. On a first visit
      // every domain is included and every chip starts checked; a
      // returning reader's chips start from their saved view, so
      // the chips and the view agree from the first paint either way.
      var check = C.el("span", "chip-check", "✓");
      check.setAttribute("aria-hidden", "true");
      chip.appendChild(check);
      chip.appendChild(document.createTextNode(domain));
      chip.type = "button";
      // The chip reflects the reader's restored view, not a fixed
      // all on: a domain they switched off stays off across a
      // refresh, and its chip says so from the first paint.
      chip.setAttribute(
        "aria-pressed",
        state.domains.indexOf(domain) !== -1 ? "true" : "false"
      );
      chip.addEventListener("click", function () {
        // Domain filtering is Pro (owner ruling, 2026-11-30): a
        // free reader's domains stay as they are, and the chips
        // carry the small lock (account.js decorates them).
        if (
          window.EssentialistAccount &&
          !window.EssentialistAccount.canUse("domains")
        ) {
          return;
        }
        // The last domain cannot be switched off (owner ruling,
        // 2026-12-01): a zero domain selection may not be saved
        // from any surface, and an empty list means all domains
        // everywhere it is read, so a chip click that would empty
        // the set simply does not happen.
        if (
          state.domains.length === 1 &&
          state.domains[0] === domain
        ) {
          return;
        }
        state.domains = F.toggleDomain(state.domains, domain);
        state.revealLevels = 0;
        state.readReview = false;
        state.subjectReveal = false;
        chip.setAttribute(
          "aria-pressed",
          state.domains.indexOf(domain) !== -1 ? "true" : "false"
        );
        render();
      });
      chips.appendChild(chip);
    });

    var slider = document.getElementById("min-score");
    var out = document.getElementById("min-score-value");
    slider.value = String(state.minScore);
    out.textContent = state.minScore.toFixed(1);
    slider.addEventListener("input", function () {
      state.minScore = parseFloat(slider.value);
      state.revealLevels = 0;
      state.readReview = false;
        state.subjectReveal = false;
      out.textContent = state.minScore.toFixed(1);
      render();
    });

    // "How much to read" chips (2026-12-04): each sets the bar that
    // shows about that many stories from what the feed holds now.
    // The slider stays the precise control; this is the plain one.
    var countHint = document.getElementById("count-hint");
    document.querySelectorAll(".count-chips [data-count]").forEach(function (b) {
      b.addEventListener("click", function () {
        var pick = F.barForCount(
          state.events,
          currentCriteria(),
          parseInt(b.getAttribute("data-count"), 10)
        );
        state.minScore = pick.bar;
        state.revealLevels = 0;
        state.readReview = false;
        state.subjectReveal = false;
        slider.value = String(pick.bar);
        out.textContent = pick.bar.toFixed(1);
        if (countHint) {
          countHint.textContent =
            "Bar set to " + pick.bar.toFixed(1) + ": " + pick.count +
            (pick.count === 1 ? " story" : " stories") + " right now.";
        }
        render();
      });
    });

    // Layout (iteration 21, owner addition): the density choice
    // sits in the Filters sheet itself, where a reader looks for
    // it, visible to everyone and locked for Free under the
    // personalization gate, the sheet's own decoration carrying
    // the lock. Choosing writes the reader's personalization
    // object and applies at once through chrome.js; the same
    // choice lives in Settings under Personalization.
    var densityRadios = document.querySelectorAll('input[name="density"]');
    function syncDensityControl() {
      var pers = window.PersonalLogic
        ? window.PersonalLogic.parsePersonalization((function () {
            try {
              return localStorage.getItem(cfg.PERSONAL_KEY || "personalization");
            } catch (e) { return null; }
          })())
        : null;
      var locked = !window.EssentialistAccount ||
        !window.EssentialistAccount.canUse("personalization");
      densityRadios.forEach(function (radio) {
        radio.checked = pers ? radio.value === pers.density : radio.value === "standard";
        radio.disabled = locked;
      });
    }
    densityRadios.forEach(function (radio) {
      radio.addEventListener("change", function () {
        if (!window.PersonalLogic) return;
        var raw = null;
        try {
          raw = localStorage.getItem(cfg.PERSONAL_KEY || "personalization");
        } catch (e) { /* storage unavailable */ }
        var pers = window.PersonalLogic.parsePersonalization(raw);
        pers.density = radio.value;
        try {
          localStorage.setItem(
            cfg.PERSONAL_KEY || "personalization", JSON.stringify(pers));
        } catch (e) { /* the attribute below still applies it here */ }
        if (window.EssentialistChrome) {
          window.EssentialistChrome.applyDensity(radio.value);
        }
        syncDensityControl();
      });
    });
    syncDensityControl();
    document.addEventListener("essentialist-state-changed", syncDensityControl);

    document
      .querySelectorAll('input[name="timeframe"]')
      .forEach(function (radio) {
        // The checked radio is the reader's restored window, not
        // always the markup's default: the week is where a first
        // visit starts, and where a returning reader left it is
        // where they resume.
        radio.checked = radio.value === state.timeframe;
        radio.addEventListener("change", function () {
          // Time is mostly free (iteration 14, owner ruling,
          // 2026-12-01): Day, Week, and Month are every reader's.
          // Only Everything so far is Pro, gated as its own
          // feature; choosing it without Pro changes nothing and
          // the checked radio stays the reader's own, the same
          // quiet path as every gated control. Its option carries
          // the lock and the word Pro, grayed, in the sheet.
          var gate = F.timeframeGate(radio.value);
          if (
            gate &&
            window.EssentialistAccount &&
            !window.EssentialistAccount.canUse(gate)
          ) {
            document
              .querySelectorAll('input[name="timeframe"]')
              .forEach(function (r) {
                r.checked = r.value === state.timeframe;
              });
            return;
          }
          var was = state.timeframe;
          state.timeframe = radio.value;
          state.revealLevels = 0;
          state.readReview = false;
        state.subjectReveal = false;
          // All time (iteration 12, owner ruling 2026-11-30):
          // choosing it moves the bar to 8.0 as a starting
          // position, and leaves the bar fully the reader's from
          // there. Adjusting the bar afterward does not leave the
          // All time view; the preset is a position, not a lock.
          if (radio.value === "all" && was !== "all") {
            state.minScore = 8.0;
            slider.value = "8";
            out.textContent = state.minScore.toFixed(1);
          }
          render();
        });
      });

    // The order option (iteration 13, owner ruling): by
    // significance or by time, each way, persisting with the
    // rest of the view. The checked radio is the reader's
    // restored order.
    document.querySelectorAll('input[name="sort"]').forEach(function (radio) {
      radio.checked = radio.value === state.sort;
      radio.addEventListener("change", function () {
        state.sort = radio.value;
        state.revealLevels = 0;
        state.readReview = false;
        state.subjectReveal = false;
        state.cardIndex = 0;
        render();
      });
    });

    // The lead source bias picker is gone (iteration 21, owner
    // ruling): bias is no longer a filter. Each story carries a
    // pill naming its lead outlet, colored by that outlet's
    // rating, built in cards.js from the same ratings index.
  }

  // --- Feed rendering -----------------------------------------------------
  //
  // The briefing is frozen: render always works from the events and
  // the clock captured when the page opened. Changing the filters
  // re-slices that same briefing; nothing new is fetched, inserted,
  // or reordered underneath the reader.

  var seenObserver = null;
  var closingBlock = null;

  function currentCriteria() {
    var translated = F.criteriaDomains(state.domains, cfg.DOMAINS.length);
    var criteria = {
      minScore: state.minScore,
      domains: translated.domains,
      noDomains: translated.noDomains,
      timeframe: state.timeframe,
      now: state.now || Date.now(),
    };
    // Subject reading narrows the domains to the one subject, over
    // the reader's saved switches: reading intent wins for this
    // view (Filters.subjectCriteria). The bar and the window stay
    // the reader's own.
    if (state.subject) criteria = F.subjectCriteria(criteria, state.subject);
    // Per subject bars (iteration 21): the reader's own bar per
    // subject rides the criteria, and filters.js judges each
    // event against its subject's bar. Pro only, through the
    // personalization gate, like the subfilters below.
    var pers = personalization();
    if (pers && Object.keys(pers.subjectBars).length) {
      criteria.subjectBars = pers.subjectBars;
    }
    return criteria;
  }

  function groupLabel(text) {
    return C.el("p", "feed-group-label", text);
  }

  // The three silences, kept distinct because they mean different
  // things. Which one an empty view is comes from Filters.silenceKind.

  // No matches: the run produced stories, but the reader's own bar,
  // domains, or timeframe leave none of them in this view. The copy
  // names that cause plainly (the bar, the domains), keeps the below
  // bar count, and offers the way back to the controls. Nothing more:
  // no reassurance about the filter, no claim about what the reader
  // needed.
  function noMatchesBlock(belowCount, inScope) {
    var wrap = C.el("div", "quiet-state");
    wrap.appendChild(
      C.el("p", "quiet-title", F.SILENCE_TITLES["no-matches"])
    );
    wrap.appendChild(
      C.el(
        "p",
        "quiet-line",
        F.noMatchesCause({
          minScore: state.minScore,
          // In the subject view the cause names the subject: it,
          // not the saved domain switches, is what narrowed the
          // view to this.
          domains: state.subject ? [state.subject] : state.domains,
          domainTotal: cfg.DOMAINS.length,
          // There is no no domains state (owner ruling,
          // 2026-12-01): an empty domain list means all domains.
          noDomains: false,
          timeframe: state.timeframe,
        })
      )
    );
    if (belowCount > 0) {
      wrap.appendChild(
        C.el("p", "quiet-line", F.noMatchesBelowLine(belowCount))
      );
    } else if (inScope === 0) {
      wrap.appendChild(
        C.el("p", "quiet-line", "No stories fall inside these filters.")
      );
    }
    var adjust = C.el("button", "quiet-adjust", "Adjust your filters");
    adjust.type = "button";
    adjust.addEventListener("click", function () {
      setFilterOpen(true);
      window.scrollTo(0, 0);
      var toggle = document.getElementById("filter-toggle");
      if (toggle) toggle.focus();
    });
    wrap.appendChild(adjust);
    return wrap;
  }

  // A quiet day: the run itself produced nothing at or above the
  // app's own floor. This is a designed moment, not an empty result:
  // the message is the screen's primary content, in open space, with
  // the breathing dot present, and nothing filter shaped above it:
  // the panel starts closed on every visit now, quiet day or not.
  // The copy is the heading and one line, worded from the
  // window the state was computed on: the heading names the span,
  // the line says what did not happen in it, and that is the whole
  // message.
  function quietDayBlock() {
    var wrap = C.el("div", "quiet-day");
    var dot = C.el("span", "quiet-day-dot");
    dot.setAttribute("aria-hidden", "true");
    wrap.appendChild(dot);
    wrap.appendChild(
      C.el("p", "quiet-day-title", F.quietDayTitle(state.timeframe))
    );
    wrap.appendChild(
      C.el("p", "quiet-day-line", F.quietDayLine(state.timeframe))
    );
    return wrap;
  }

  // The completion state (iteration 13, owner ruling): the
  // title, the below your bar line, and the one level below
  // button directly under it. Every number here counts the
  // reader's current view and nothing else: the below count is
  // computed over the view's own criteria (see render), and the
  // run totals sentence that used to ride here is gone; the
  // funnel's three stages live on the Scoring page only.
  // Iteration 14 adds one quiet line under the below bar line:
  // the window's volume, articles read and stories scored, the
  // read count the status line no longer mixes into its own
  // comparison. It arrives built (or null) from render.
  // The read review's population (Dec 2, 2026): the stories
  // the reader has read that meet their own bar, the saved bar
  // through the same floor logic the feed itself uses, never
  // the reveal's lowered floor, and never a dismissed story.
  function readAtBarEvents() {
    var criteria = currentCriteria();
    return state.events.filter(function (ev) {
      return (
        dismissedIds.indexOf(ev.id) === -1 &&
        readIdSet[ev.id] &&
        ev.composite >= F.floorForEvent(criteria, ev)
      );
    });
  }

  function completionBlock(belowCount, viewCriteria, volumeLine) {
    var wrap = C.el("div", "completion-state");
    wrap.appendChild(
      C.el("p", "completion-title", F.SILENCE_TITLES["caught-up"])
    );
    if (state.poolView) {
      // The end of a pool: the reader has seen everything the
      // pool holds, and the one way onward is back to the feed.
      wrap.appendChild(
        C.el(
          "p",
          "completion-line",
          state.poolView === "widely"
            ? "That is everything widely discussed right now."
            : "That is everything underrated right now."
        )
      );
      var backWrap = C.el("div", "reveal-block");
      var backBtn = C.el("button", "reveal-button", "Back to your feed");
      backBtn.type = "button";
      backBtn.addEventListener("click", function () {
        exitPool(false);
      });
      backWrap.appendChild(backBtn);
      wrap.appendChild(backWrap);
      return wrap;
    }
    wrap.appendChild(
      C.el("p", "completion-line", F.completionLine(belowCount))
    );
    // Closing ritual: one quiet sentence saying the day is done.
    // A count of what the reader read, never a streak or a goal.
    var readCount = readAtBarEvents().length;
    if (readCount > 0 && !state.readReview) {
      wrap.appendChild(
        C.el(
          "p",
          "completion-line completion-ritual",
          "You read " +
            readCount +
            (readCount === 1 ? " story" : " stories") +
            " that mattered. That is the day."
        )
      );
    }
    if (volumeLine) {
      wrap.appendChild(
        C.el("p", "completion-line completion-volume", volumeLine)
      );
    }
    // The end of deck read option (Dec 2, 2026, owner ruling):
    // reopen what you already read that meets your bar, in its
    // grey read state. In the review itself the same place
    // offers the way back to the full feed. The band reveal
    // below is untouched either way.
    var reviewWrap = C.el("div", "reveal-block");
    var reviewBtn;
    if (state.readReview) {
      reviewBtn = C.el("button", "reveal-button", "Back to the full feed");
      reviewBtn.type = "button";
      reviewBtn.addEventListener("click", function () {
        state.readReview = false;
        state.cardIndex = 0;
        render();
      });
      reviewWrap.appendChild(reviewBtn);
      wrap.appendChild(reviewWrap);
    } else if (readAtBarEvents().length > 0) {
      reviewBtn = C.el(
        "button",
        "reveal-button",
        "See articles you already read that meet your bar"
      );
      reviewBtn.type = "button";
      reviewBtn.addEventListener("click", function () {
        state.readReview = true;
        state.cardIndex = 0;
        render();
      });
      reviewWrap.appendChild(reviewBtn);
      wrap.appendChild(reviewWrap);
    }
    var reveal = revealBlock(viewCriteria);
    if (reveal) wrap.appendChild(reveal);
    // The end of feed pools (owner refinement, 2026-12-02):
    // on the main feed only, never in a subject view, each
    // option present only while its pool holds stories.
    if (!state.subject) {
      var widelyOption = poolOptionBlock("widely");
      if (widelyOption) wrap.appendChild(widelyOption);
      var underratedOption = poolOptionBlock("underrated");
      if (underratedOption) wrap.appendChild(underratedOption);
    }
    return wrap;
  }

  // --- The end of feed pools -----------------------------------
  //
  // Widely discussed and underrated (owner refinement,
  // 2026-12-02): two pools of below bar stories, offered only
  // at the end of the main feed, each under the owner's label
  // with the reader's current bar in the number's place. The
  // definitions live in filters.js (resolvePoolEvents) and are
  // judged against the reader's own bar on every render; the
  // edition data carries the same pools at the default bar.
  // Opening a pool is a place, like a subject view: it pushes
  // a history state, Back returns to the feed, and the feed's
  // place (deck position, scroll) is remembered and restored.

  function poolEvents(kind) {
    return F.sortEvents(
      F.resolvePoolEvents(
        state.events,
        currentCriteria(),
        kind,
        dismissedIds,
        state.now || Date.now()
      ),
      state.sort
    );
  }

  function poolOptionBlock(kind) {
    var events = poolEvents(kind);
    if (!events.length) return null;
    var wrap = C.el("div", "reveal-block pool-block");
    var btn = C.el(
      "button",
      "reveal-button",
      F.poolButtonLabel(kind, state.minScore, events.length)
    );
    btn.type = "button";
    btn.addEventListener("click", function () {
      openPool(kind);
    });
    wrap.appendChild(btn);
    return wrap;
  }

  function openPool(kind) {
    state.poolReturn = {
      cardIndex: state.cardIndex,
      scrollY: window.scrollY || 0,
    };
    state.poolView = kind;
    state.cardIndex = 0;
    if (!suppressHistory) {
      try {
        history.pushState({ essentialist: "pool" }, "");
      } catch (e) { /* history unavailable; the view still works */ }
    }
    render();
    window.scrollTo(0, 0);
  }

  function exitPool(fromPop) {
    if (!state.poolView) return;
    state.poolView = null;
    var ret = state.poolReturn;
    state.poolReturn = null;
    state.cardIndex = ret ? ret.cardIndex : 0;
    render();
    if (state.viewMode !== "cards") {
      window.scrollTo(0, ret ? ret.scrollY : 0);
    }
  }

  function poolHeadingBlock() {
    var wrap = C.el("div", "pool-heading");
    wrap.appendChild(
      groupLabel(F.poolHeading(state.poolView, state.minScore))
    );
    var back = C.el("button", "quiet-adjust pool-back", "Back to your feed");
    back.type = "button";
    back.addEventListener("click", function () {
      exitPool(false);
    });
    wrap.appendChild(back);
    return wrap;
  }

  function renderPoolView(list, status, poolList) {
    lastVisible = poolList;
    openCard = null;
    saveSeenState();
    list.textContent = "";
    list.classList.toggle("card-mode", state.viewMode === "cards");
    closingBlock = null;
    if (seenObserver) seenObserver.disconnect();
    if (state.viewMode === "cards") {
      renderCardView(list, poolList, 0, currentCriteria(), null);
      return;
    }
    restoreTopMeta();
    status.textContent = "";
    var funnelEl = document.getElementById("feed-funnel");
    if (funnelEl) {
      funnelEl.textContent = "";
      funnelEl.hidden = true;
    }
    syncFeedInfo();
    list.appendChild(poolHeadingBlock());
    var cards = [];
    poolList.forEach(function (ev) {
      var arc = ev.story_arc_id ? state.arcs[ev.story_arc_id] : null;
      var node = C.eventCard(ev, {
        onArcClick: openArc,
        arcStatus: arc ? arc.status : null,
        now: state.now,
        seen: sessionSeenIds.indexOf(ev.id) !== -1,
        biasIndex: state.biasIndex,
        onSubjectClick: setSubject,
        onToggleExpand: trackOpenCard,
        saved: isSaved(ev.id),
        onSave: function (e) {
          flashSaveOutcome(node, toggleSave(e, node));
        },
        onShare: shareStoryLink,
        onDismiss: dismissStory,
      });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
      attachCardGestures(node, ev);
      cards.push(node);
    });
    closingBlock = completionBlock(0, currentCriteria(), null);
    closingBlock.hidden = true;
    list.appendChild(closingBlock);
    watchCards(cards, poolList);
    refreshCompletion(poolList);
  }

  // Show the closing block once every visible event has been seen.
  function refreshCompletion(visible) {
    if (!closingBlock) return;
    closingBlock.hidden = !F.allSeen(visible, sessionSeenIds);
  }

  // A card counts as seen when a real share of it has been on screen.
  // Seen no longer removes or moves anything (iteration 11), and
  // since Dec 2, 2026 it no longer paints anything either: grey
  // means READ, and read is the engagement state above (dwell,
  // opening, saving), never a card merely scrolled past. Seen
  // stays what it always was underneath: the new and earlier
  // split, and the completion state at the end of the feed.
  // The same observer carries the list's dwell signal: a card
  // at least 60 percent on screen arms its read timer, and
  // leaving the screen cancels it, so a fast scroll through
  // marks nothing read. Without IntersectionObserver, fall back
  // to counting rendered cards as seen so the completion state
  // still works; read then rests on opening and saving alone.
  function watchCards(cards, visible) {
    if (seenObserver) seenObserver.disconnect();
    seenObserver = null;
    clearListDwell();
    if (!("IntersectionObserver" in window)) {
      cards.forEach(function (node) {
        markSeen(node.getAttribute("data-event-id"));
      });
      refreshCompletion(visible);
      return;
    }
    seenObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var id = entry.target.getAttribute("data-event-id");
          if (entry.isIntersecting) markSeen(id);
          if (entry.intersectionRatio >= 0.6) armListDwell(id);
          else disarmListDwell(id);
        });
        refreshCompletion(visible);
      },
      { threshold: [0.2, 0.6] }
    );
    cards.forEach(function (node) {
      seenObserver.observe(node);
    });
  }

  // One card open at a time in the list: when a card's expand
  // control opens it, the one that was open closes. Calm is one
  // full story at a time; the rest stay one More line away.
  var openCard = null;

  // The current render's below bar set (iteration 15): event id
  // to true for the stories the subject reveal let in under the
  // bar, so the card builders can give them the quieter
  // treatment. Rebuilt by every render.
  var belowIdSet = {};

  // The swipe model, wired the same in both views (iteration 12):
  // right saves the story, left dismisses it. Save toggles
  // (iteration 14): a right swipe on a saved story unsaves it,
  // and the gesture layer answers with the Unsaved pill, which
  // is why the handler reports what it did and the layer can ask
  // whether the story under the finger is saved. The card's own
  // Save and Dismiss buttons, wired where the card is built, are
  // the non touch equivalents.
  function attachCardGestures(node, ev) {
    C.attachSwipe(node, {
      isSaved: function () {
        return isSaved(ev.id);
      },
      onSwipeSave: function () {
        return saveFromGesture(ev, node);
      },
      onSwipeDismiss: function () {
        dismissStory(ev);
      },
    });
  }

  // A save, from a swipe, the button, or the keyboard. In the
  // list it lands where the reader is. In the card view a save
  // moves the reader on (iteration 13): the saved stamp lands,
  // the story is kept, and the deck steps to the next story, the
  // way a swipe carries you forward in the apps this view is
  // modeled on. An unsave never steps the deck: letting a story
  // go is not a way forward. On the last story there is nowhere
  // to step to, and the save simply lands. Returns the toggle's
  // outcome, "saved" or "unsaved".
  function saveFromGesture(ev, node) {
    // A save never moves the reader (iteration 21): the deck's
    // sideways motion is navigation only, and saving, by button,
    // key, or double tap, lands where the reader is. (Before,
    // a card view save stepped the deck forward after a beat.)
    return toggleSave(ev, node);
  }

  // One level below (iteration 13, owner ruling): at the end of
  // the articles in the current view, a button offering the next
  // score band under the view's floor, when stories actually sit
  // in it under the view's other criteria. Pressing it steps the
  // session's reveal down one band and the view re renders with
  // everything already shown still in place; the reader's saved
  // bar never moves. Null when nothing sits below.
  function revealBlock(viewCriteria) {
    var pool = state.events.filter(function (ev) {
      return dismissedIds.indexOf(ev.id) === -1;
    });
    var band = F.bandBelow(pool, viewCriteria);
    if (!band) return null;
    var wrap = C.el("div", "reveal-block");
    var btn = C.el("button", "reveal-button", F.revealLabel(band));
    btn.type = "button";
    btn.addEventListener("click", function () {
      state.revealLevels += 1;
      render();
    });
    wrap.appendChild(btn);
    return wrap;
  }

  // The subject view's below bar reveal (iteration 15, gap G3):
  // at the foot of a subject view, one control offering every
  // story in this subject under the reader's bar, counted in its
  // words ("Show 6 stories below your bar"). A subject whose
  // scored stories all sit under the bar otherwise reads as an
  // empty subject; this is the way down to them. Pressing it
  // shows them in place, under the stories that cleared the bar,
  // in the quieter below bar treatment; pressing it again hides
  // them. The reveal is this view's alone: it never changes the
  // saved bar, and changing the subject or any filter closes it.
  // Null outside a subject view, and null when nothing sits
  // below and nothing is being shown.
  function subjectRevealBlock(belowTotal) {
    if (!state.subject) return null;
    if (!state.subjectReveal && belowTotal === 0) return null;
    var wrap = C.el("div", "subject-reveal-block");
    var label = state.subjectReveal
      ? "Hide the stories below your bar"
      : "Show " +
        belowTotal +
        (belowTotal === 1 ? " story" : " stories") +
        " below your bar";
    var btn = C.el("button", "reveal-button", label);
    btn.type = "button";
    btn.setAttribute(
      "aria-expanded",
      state.subjectReveal ? "true" : "false"
    );
    btn.addEventListener("click", function () {
      state.subjectReveal = !state.subjectReveal;
      render();
    });
    wrap.appendChild(btn);
    return wrap;
  }

  function trackOpenCard(node, open) {
    if (open) {
      if (openCard && openCard !== node) C.setCardExpanded(openCard, false);
      openCard = node;
      // Opening a story is engagement (Dec 2, 2026): the story
      // counts as read from the moment it opens.
      var id = node.getAttribute && node.getAttribute("data-event-id");
      if (id) markRead(id);
    } else if (openCard === node) {
      openCard = null;
    }
  }

  function renderSubjectBar() {
    var bar = document.getElementById("subject-bar");
    if (!bar) return;
    if (!state.subject) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    var name = document.getElementById("subject-name");
    name.textContent = state.subject;
    // The subject's name carries its color family here too
    // (iteration 13): the header reads in the subject's color,
    // the way its tag does on every card.
    name.className = "tag tag-domain-" + C.domainSlug(state.subject);
    var note = document.getElementById("subject-note");
    var text = F.subjectExcludedNote(state.subject, state.domains);
    note.hidden = !text;
    if (text) note.textContent = text;
    // The pill's own way out (iteration 23, owner ruling): a
    // close control with a full 44px of touch area, doing
    // exactly what All subjects in the filter sheet does.
    var close = bar.querySelector("[data-subject-close]");
    if (!close) {
      close = C.el("button", "subject-close", "\u00d7");
      close.type = "button";
      close.setAttribute("data-subject-close", "");
      close.setAttribute("aria-label", "Show all subjects");
      close.title = "Show all subjects";
      close.addEventListener("click", function () {
        clearSubject(false);
      });
      bar.appendChild(close);
    }
  }

  // Subject views and the browser's Back button (iteration 21,
  // owner found defect): entering a subject view used to change
  // state with no history entry, so Back left the feed entirely
  // for whatever page came before. Entering now pushes a
  // history state, and Back returns to the main feed with its
  // scroll and filter state intact (the filters never changed;
  // the scroll is remembered here). The filter sheet gets the
  // same treatment: Back closes it. View switches and in place
  // expansions were audited and left alone: the view mode is a
  // standing preference, not a place, and an expanded story
  // closes with its own control in place.
  var feedScrollY = 0;
  var suppressHistory = false;

  function setSubject(domain, opts) {
    if (cfg.DOMAINS.indexOf(domain) === -1) return;
    var entering = state.subject !== domain;
    state.subject = domain;
    state.poolView = null;
    state.poolReturn = null;
    state.revealLevels = 0;
    state.readReview = false;
    state.subjectReveal = false;
    state.cardIndex = 0;
    if (entering && !(opts && opts.viaLink) && !suppressHistory) {
      feedScrollY = window.scrollY || 0;
      try {
        history.pushState({ essentialist: "subject" }, "");
      } catch (e) { /* history unavailable; the view still works */ }
    }
    render();
    var bar = document.getElementById("subject-bar");
    if (bar) bar.scrollIntoView({ block: "start" });
  }

  function clearSubject(fromPop) {
    if (!state.subject) return;
    state.subject = null;
    state.poolView = null;
    state.poolReturn = null;
    state.revealLevels = 0;
    state.readReview = false;
    state.subjectReveal = false;
    state.cardIndex = 0;
    // A subject arrived by link (the Scoring page) should not
    // re-enter itself on the next load once the reader has left it.
    if (/(^#|&)subject=/.test(location.hash)) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    render();
    if (fromPop) window.scrollTo(0, feedScrollY || 0);
  }

  // The view control (iteration 21; iteration 22, owner
  // ruling): ONE toggle button in the bottom bar, not two. It
  // shows the icon of the view it switches to: in card view the
  // bulleted list, in list view the overlapping rectangles, the
  // way other platforms mark them. Its label and tooltip name
  // the destination too, and it meets the 44px touch floor.
  function updateViewControl() {
    var btn = document.getElementById("view-toggle-btn");
    if (!btn) return;
    var toList = state.viewMode === "cards";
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


  // The Simple control (Dec 2, 2026, owner ruling): one toggle
  // button in the bottom bar, in the bar's own icon style. It
  // shows where the reader is: a crayon in simple mode, a pen
  // in normal mode. The mode itself is a view preference like
  // the reading mode, kept on this device, and it changes only
  // the article text on the face: never a score, a rating, or
  // the bar. The larger simple text rides a data attribute on
  // the root, set here and at first paint in index.html.
  function updateSimpleControl() {
    if (state.simpleMode) {
      document.documentElement.setAttribute("data-simple", "1");
    } else {
      document.documentElement.removeAttribute("data-simple");
    }
    var btn = document.getElementById("simple-toggle");
    if (!btn) return;
    btn.setAttribute("aria-pressed", state.simpleMode ? "true" : "false");
    btn.setAttribute(
      "aria-label",
      state.simpleMode ? "Simple version on" : "Simple version"
    );
    btn.title = state.simpleMode ? "Simple on" : "Simple";
    var crayon = btn.querySelector(".icon-crayon");
    var pen = btn.querySelector(".icon-pen");
    if (crayon) crayon.hidden = !state.simpleMode;
    if (pen) pen.hidden = state.simpleMode;
  }

  function setSimpleMode(on) {
    if (state.simpleMode === on) return;
    state.simpleMode = on;
    saveSimpleMode();
    updateSimpleControl();
    render();
  }

  function setViewMode(mode) {
    if (state.viewMode === mode) return;
    state.viewMode = mode;
    state.readReview = false;
    saveViewState();
    render();
    window.scrollTo(0, 0);
    // The mini tour (iteration 21, owner ruling): card view is
    // the default now, so the tour arrives the first time a
    // reader switches to list view, once only, and explains
    // both views at that moment. It never nags again; the
    // tutorial and Settings can call it back.
    if (mode === "list") maybeShowViewTour();
  }

  var VIEW_TOUR_KEY = "view_tour_seen";

  function maybeShowViewTour() {
    try {
      if (localStorage.getItem(VIEW_TOUR_KEY) === "1") return;
    } catch (e) { return; }
    showViewTour();
  }

  // The view tour (iteration 22, owner ruling, replacing the
  // iteration 21 pop up): the wall of text is gone. The tour is
  // a short walk of steps, one idea each, each step lighting
  // the control it is about. It still fires once, the first
  // time a reader switches to list view, and it still covers
  // both views; it just says each thing where the thing is.
  var VIEW_TOUR_STEPS = [
    {
      title: "Welcome to list view",
      text: "Stories in a scrolling list. Swipe right to save " +
        "one, right again to let it go, left to dismiss it.",
      target: "#feed-list",
    },
    {
      title: "One story at a time",
      text: "Card view fills the screen with a single story. " +
        "This button switches between the two views.",
      target: "#view-toggle-btn",
    },
    {
      title: "In card view",
      text: "Swipe sideways to move between stories. Swipe up " +
        "to read the whole story, down to dismiss. Double tap " +
        "saves, or lets go again.",
      target: "#feed-list",
    },
    {
      title: "Reading never removes a story",
      text: "A story leaves only when you dismiss it, and " +
        "Settings can restore everything you have dismissed. " +
        "This button resets the view itself, back to its " +
        "defaults.",
      target: "#view-reset",
    },
  ];

  function showViewTour() {
    if (document.querySelector(".view-tour")) return;
    var overlay = C.el("div", "bias-pop-overlay view-tour-overlay");
    var pop = C.el("div", "bias-pop view-tour");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-modal", "true");
    pop.setAttribute("aria-label", "A short tour of the two views");
    var title = C.el("h3", "bias-pop-title", "");
    var text = C.el("p", "bias-pop-text", "");
    pop.appendChild(title);
    pop.appendChild(text);
    var nav = C.el("div", "view-tour-nav");
    var back = C.el("button", "arc-button", "Back");
    back.type = "button";
    var next = C.el("button", "bias-pop-close", "Next");
    next.type = "button";
    nav.appendChild(back);
    nav.appendChild(next);
    pop.appendChild(nav);
    overlay.appendChild(pop);
    document.body.appendChild(overlay);

    var step = 0;
    var spotted = null;
    function unspot() {
      if (spotted) spotted.classList.remove("tour-spot");
      spotted = null;
    }
    function finish() {
      unspot();
      overlay.remove();
      try {
        localStorage.setItem(VIEW_TOUR_KEY, "1");
      } catch (e) { /* storage unavailable */ }
    }
    function show() {
      var s = VIEW_TOUR_STEPS[step];
      title.textContent = s.title;
      text.textContent = s.text;
      back.hidden = step === 0;
      next.textContent =
        step === VIEW_TOUR_STEPS.length - 1 ? "Done" : "Next";
      unspot();
      var target = document.querySelector(s.target);
      if (target) {
        target.classList.add("tour-spot");
        spotted = target;
      }
      next.focus();
    }
    back.addEventListener("click", function () {
      if (step > 0) step -= 1;
      show();
    });
    next.addEventListener("click", function () {
      if (step === VIEW_TOUR_STEPS.length - 1) finish();
      else {
        step += 1;
        show();
      }
    });
    show();
  }

  // The card view (iteration 13, owner ruling): one story as one
  // full screen card, fitted to the screen it is read on. The
  // card's face holds the whole story at that size; the rest
  // waits behind its expand arrow, and only then can the card
  // scroll inside itself. The way through the deck is the swipe
  // (the card gestures) and the keys; the position rides the
  // bottom bar's counter (iteration 22, the pager buttons are
  // gone). The deck's height is a bound, not a stretch: a card
  // takes the height its content needs, up to the bound, and
  // sits centered in the stage when it is shorter.
  var stageWrap = null;

  // The deck's height bound (iteration 22, owner found defect):
  // mobile Chrome hides and shows its own top bar as the reader
  // scrolls, and window.innerHeight breathes with it. A deck
  // fitted to the live height stretches and shrinks with the
  // browser's chrome, and a short story's card ballooned to
  // fill the taller measure with dead space. The bound is now
  // measured once per screen width and held: height only
  // changes from the browser's own bar no longer refit the
  // deck, so nothing resizes or jumps as the chrome comes and
  // goes. A real width change (a turn, a new window) remeasures.


  function fitStage(wrap) {
    stageWrap = wrap;
    // The stage takes the room between its own top and the top
    // of the fixed bottom bar, measured where both actually are
    // (iteration 23): no stored viewport height and no minimum
    // that could push the card under the bar on a short screen.
    // Refit on resize, on visual viewport changes, and when the
    // layout attribute changes (the init hooks below).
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
        // A fixed bar's top can read displaced for a few hundred
        // milliseconds around a deck navigation (the browser is
        // re anchoring its chrome; Dec 2, owner found defect):
        // the rect lands below the viewport's own bottom, and
        // taking it at face value hands the stage the full
        // viewport height, so a tall card grows past the bar and
        // its foot slides under it, with no later refit to call
        // it back. A reading at or past the viewport bottom
        // cannot be the bar's resting place: the bar sits on the
        // viewport's bottom edge, so its top is one bar height
        // above that edge. Fall back to the bar's own height,
        // which does not move.
        bottom = Math.min(
          bottom,
          barTop < viewportHeight
            ? barTop
            : viewportHeight - bar.offsetHeight
        );
      }
      // While the introduction's lessons bar is up, it is the
      // nearer bound (Dec 2): the practice card's foot, which
      // two lessons point at, stays above the bar instead of
      // behind it. The lessons nudge a resize when the bar
      // shows and hides, so this bound comes and goes with it.
      var lessonBar = document.querySelector(".intro-bar");
      if (lessonBar && !lessonBar.hidden) {
        bottom = Math.min(
          bottom,
          lessonBar.getBoundingClientRect().top - 8
        );
      }
      var top = wrap.getBoundingClientRect().top;
      var available = Math.max(0, bottom - top);
      wrap.style.height = available + "px";
      wrap.style.setProperty("--stage-available-height", available + "px");
    };
    requestAnimationFrame(wrap._fit);
    // One more fit once the entry motion and the browser's
    // chrome have settled (the displaced reading above lasts
    // about as long as the entry animation): the stage the
    // reader is left with is measured in calm conditions.
    window.setTimeout(wrap._fit, 400);
  }

  // The zen focus fade (iteration 22, owner ruling): while the
  // reader is working the deck, everything that is not the card
  // (the header, the controls, the bottom bar, the page ground)
  // fades toward black, slowly, so the card sits in a darkened
  // stage. It is a feel of fullscreen without the fullscreen
  // API. A tap anywhere outside the card restores the furniture
  // at full strength; the state machine is filters.js
  // nextFocusState, and the stylesheet carries the slow
  // transition. With reduced motion there is no fade at all:
  // the furniture simply stays, which is the calmer reading of
  // the same rule.

  function focusReducedMotion() {
    return !!(
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }


  // Whether the deck's current story is expanded (iteration
  // 21): reset on every page of the deck, set by the card's own
  // toggle, read by the deck gestures so a vertical drag on an
  // open story scrolls it instead of dismissing it.
  var deckExpanded = false;

  // Card view carries no small print of its own (iteration
  // 23): the status row and the Updated line hide here; the
  // information sheet holds their text. List view restores
  // them in restoreTopMeta. Every card view render path hides
  // them, the empty view included (Dec 2): the empty path
  // returns before renderCardView, and the row rendered over
  // the deck anyway, its flex display beating the hidden
  // attribute until the stylesheet's own hidden rule landed.
  function hideTopMeta() {
    var statusRow = document.querySelector(".status-row");
    if (statusRow) statusRow.hidden = true;
    var updatedLine = document.getElementById("feed-updated");
    if (updatedLine) updatedLine.hidden = true;
  }

  function renderCardView(list, visible, belowCount, viewCriteria, volumeLine) {
    hideTopMeta();
    syncFeedInfo();
    if (pendingCardId != null) {
      state.cardIndex = F.cardIndexForId(visible, pendingCardId);
      pendingCardId = null;
    }
    // The deck holds one more card than it holds stories
    // (iteration 21, owner ruling): the end of deck card, in the
    // deck itself, carrying what the completion block says and
    // the below bar offer as a working action. In card view it
    // replaces the separate completion block under the deck.
    var deckLength = visible.length + 1;
    state.cardIndex = F.clampCardIndex(state.cardIndex, deckLength);
    deckExpanded = false;
    var wrap = C.el("div", "card-stage-wrap");
    // An opened pool names itself once at the top of its deck,
    // with the same criteria text its button carried. The end
    // of deck card is not a story and carries no heading.
    if (state.poolView && state.cardIndex < visible.length) {
      list.appendChild(
        groupLabel(F.poolHeading(state.poolView, state.minScore))
      );
    }

    if (state.cardIndex >= visible.length) {
      var endCard = C.el("article", "card card-stage completion-card");
      var done = completionBlock(belowCount, viewCriteria, volumeLine);
      done.hidden = false;
      endCard.appendChild(done);
      markDeckEntry(endCard);
      // The caught up card is not a dead end (Dec 2, 2026,
      // owner ruling): swiping back from it returns to the
      // last card, the same backward navigation the deck
      // offers everywhere. It rides the deck's own gesture
      // layer as a card that is always "expanded": sideways
      // swipes page, vertical drags only scroll its content,
      // and nothing can dismiss it. Forward is the deck's end
      // and answers with the boundary message; the wheel
      // scrolling back steps back too, one card per gesture.
      C.attachDeckGestures(endCard, {
        isExpanded: function () {
          return true;
        },
        onNav: function (dir) {
          goCard(dir);
        },
        atBoundary: function (dir) {
          return dir > 0 ? true : state.cardIndex <= 0;
        },
        onBoundary: function (dir) {
          showDeckBoundary(
            dir < 0
              ? "You've reached the first card"
              : "You've reached the end of the deck"
          );
        },
      });
      var endWheelAt = 0;
      endCard.addEventListener("wheel", function (e) {
        if (e.deltaY >= -2) return;
        var now = Date.now();
        if (now - endWheelAt < 350) return;
        endWheelAt = now;
        goCard(-1);
      });
      wrap.appendChild(endCard);
      list.appendChild(wrap);
      fitStage(wrap);
      closingBlock = null;
      saveViewState();
      return;
    }

    var ev = visible[state.cardIndex];
    var arc = ev.story_arc_id ? state.arcs[ev.story_arc_id] : null;
    var node = C.eventCard(ev, {
      stage: true,
      onArcClick: openArc,
      arcStatus: arc ? arc.status : null,
      now: state.now,
      biasIndex: state.biasIndex,
      read: isRead(ev.id),
      simple: state.simpleMode,
      belowBar: !!belowIdSet[ev.id],
      onSubjectClick: setSubject,
      onToggleExpand: function (cardNode, open) {
        deckExpanded = open;
      },
      saved: isSaved(ev.id),
      onSave: function (e) {
        flashSaveOutcome(node, saveFromGesture(e, node));
      },
      onShare: shareStoryLink,
      onDismiss: dismissStory,
    });
    node.setAttribute("data-event-id", ev.id);
    C.attachStageRipple(node);
    var remainingMinutes = F.readingMinutes(visible.slice(state.cardIndex));
    C.setStageProgress(
      node,
      state.cardIndex + 1,
      visible.length,
      remainingMinutes > 0
        ? "about " + remainingMinutes +
          (remainingMinutes === 1 ? " minute" : " minutes")
        : ""
    );
    markDeckEntry(node);
    wrap.appendChild(node);
    list.appendChild(wrap);
    // The deck's gestures (iteration 21; iteration 22 makes
    // them physical): sideways navigates and only navigates;
    // double tap saves or unsaves, with the card's bookmark
    // state changing through the same path the Save button
    // uses; swipe down dismisses; swipe up, or keeping
    // scrolling down on the card, expands or collapses. Every
    // one of them is also a card interaction for the focus
    // fade: working the deck dims the furniture around it.
    C.attachDeckGestures(node, {
      isExpanded: function () {
        return deckExpanded;
      },
      onNav: function (dir) {
        goCard(dir);
      },
      atBoundary: function (dir) {
        return dir < 0
          ? state.cardIndex <= 0
          : state.cardIndex >= lastVisible.length;
      },
      onBoundary: function (dir) {
        showDeckBoundary(
          dir < 0
            ? "You've reached the first card"
            : "You've reached the end of the deck"
        );
      },
      onDoubleTap: function () {
            flashSaveOutcome(node, toggleSave(ev, node));
      },
      onDismiss: function () {
        dismissStory(ev);
      },
      onToggleExpand: function () {
            // Opening the story from the gesture layer is the
            // reader's own expansion (Dec 2, 2026): it counts
            // as read. The same call closing an open card, and
            // the fit's automatic opening of a card that fits,
            // never reach this handler as an opening: the fit
            // calls the card's own toggle, not the gesture's.
            var opening = !deckExpanded;
            if (node._toggleExpand) node._toggleExpand();
            if (opening && deckExpanded) markRead(ev.id);
      },
    });
    // The story on the screen counts as seen, for the new and
    // earlier split and the completion state. Seen paints
    // nothing since Dec 2, 2026: the grey is read's, and read
    // is armed as a dwell for the card now on screen, so a
    // card the reader stays on turns grey here, and a card
    // swiped past quickly never does.
    markSeen(ev.id);
    armDeckDwell(ev.id);

    fitStage(wrap);

    // Collapsed only when it must be (Dec 2, owner ruling): a
    // story whose expanded form fits the stage the fit just
    // measured opens expanded, with no read further step owed.
    // The check rides the same frame as the fit, and reads the
    // same number the fit produced (the wrap's own height), so
    // the two decisions can never disagree about the room.
    requestAnimationFrame(function () {
      if (node.isConnected) C.autoExpandIfFits(node, wrap.clientHeight);
    });
    // The fullscreen button's one quiet invitation (Dec 2,
    // owner ruling): at one stored card index early in the
    // deck, the chrome gives it the raindrop treatment.
    if (window.EssentialistChrome && EssentialistChrome.fsDropHint) {
      EssentialistChrome.fsDropHint(state.cardIndex);
    }

    closingBlock = null;
    saveViewState();
  }

  // The pager is gone (iteration 22, owner ruling): Previous
  // and Next duplicated the swipe on a phone, and their bar
  // taxed every card's height. Swipes and the arrow keys move
  // through the deck; the position rides the bottom bar's
  // counter as a bare fraction. What replaces the bar here is
  // the entry motion: the thrown card leaves one side and the
  // next is pulled in from the side it enters, so paging reads
  // as one continuous deck, never a jump cut. lastNavDir is
  // set by goCard and read once by the render that follows it.
  var lastNavDir = 0;

  function markDeckEntry(node) {
    if (!lastNavDir || focusReducedMotion()) return;
    node.classList.add(
      "deck-enter",
      lastNavDir > 0 ? "deck-enter-next" : "deck-enter-prev"
    );
  }


  function restoreTopMeta() {
    // The top of the feed opens straight into the stories
    // (Dec 2, 2026, owner ruling): the status line, the funnel
    // line, and the Updated line no longer stand above the
    // feed in either view. Their text is still computed on
    // every render and mirrored into the information sheet by
    // syncFeedInfo, which is where those stats live now; the
    // update times themselves ride the bottom bar. So this
    // still brings the elements home before the list rebuilds
    // (nothing can strand them inside it), and it keeps them
    // hidden, in list view exactly as in card view.
    syncFeedInfo();
    var row = document.querySelector(".status-row");
    var status = document.getElementById("feed-status");
    var funnel = document.getElementById("feed-funnel");
    var updated = document.getElementById("feed-updated");
    if (row) row.hidden = true;
    if (updated) updated.hidden = true;
    if (row && status) row.appendChild(status);
    if (row && funnel) row.appendChild(funnel);
    var main = document.getElementById("main");
    var backdrop = document.getElementById("filter-backdrop");
    if (main && updated) main.insertBefore(updated, backdrop || null);
  }

  // The information sheet's feed (iteration 23): the status,
  // funnel, and Updated lines and the scoring link live in the
  // shell's sheet now, not under the deck. The elements keep
  // their text either way; this mirrors it into the sheet
  // whenever it changes.
  function syncFeedInfo() {
    var chrome = window.EssentialistChrome;
    if (!chrome || !chrome.setInfo) return;
    var status = document.getElementById("feed-status");
    var funnel = document.getElementById("feed-funnel");
    var updated = document.getElementById("feed-updated");
    chrome.setInfo({
      status: status ? status.textContent : "",
      funnel: funnel ? funnel.textContent : "",
      updated: updated ? updated.textContent : "",
      scoringUrl: "about.html",
      scoringLabel: "How scoring works",
      shareLabel: "Share this view",
      onShare: shareCurrentView
    });
  }

  // Edition share (Dec 2, 2026): the view in front of the reader
  // as a link, from the information sheet. The link carries the
  // view's own state in the feed's hash (share.js spells it), so
  // the recipient opens the same view: the subject if there is
  // one, the bar, the window, the order, the subjects switched
  // on. Nothing about the reader rides along.
  function shareCurrentView() {
    if (!window.EssentialistShare) return;
    window.EssentialistShare.shareView(
      {
        subject: state.subject,
        minScore: state.minScore,
        timeframe: state.timeframe,
        sort: state.sort,
        domains: state.domains,
      },
      {
        minScore: cfg.DEFAULT_MIN_SCORE,
        timeframe: F.DEFAULT_TIMEFRAME,
        sort: F.DEFAULT_SORT,
        domains: cfg.DOMAINS,
      }
    );
  }

  function shareStoryLink(ev) {
    if (window.EssentialistShare) window.EssentialistShare.shareStory(ev);
  }

  // The bottom bar's update times (Dec 2, 2026, owner ruling):
  // when this edition was made, and when the next is expected,
  // in the reader's own local time, small, on the bar itself.
  // The last update is the feed's own edition stamp, the data
  // the app already loads. The next is the pipeline's schedule
  // read off that stamp: the schedule runs at 17 minutes past
  // every sixth hour UTC, and the next such slot after the
  // edition is the expectation (Filters.nextEditionSlot owns
  // the math). "About", because a schedule is a plan, not a
  // promise, and GitHub's scheduler is the plan's keeper.
  function formatClockTime(date) {
    return date.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function updateFeedTimes(feed) {
    var wrap = document.getElementById("feed-times");
    if (!wrap || !feed || !feed.generated_at) return;
    var made = new Date(feed.generated_at);
    if (!isFinite(made)) return;
    var upEl = document.getElementById("feed-times-updated");
    var nextEl = document.getElementById("feed-times-next");
    if (upEl) upEl.textContent = "Updated " + formatClockTime(made);
    var slot = F.nextEditionSlot(feed.generated_at);
    if (nextEl) {
      nextEl.textContent = slot
        ? "Next about " + formatClockTime(new Date(slot))
        : "";
    }
    wrap.hidden = false;
  }

  // The deck's edges answer back (iteration 23): the message
  // itself lives in cards.js, shared by every deck in the app.
  function showDeckBoundary(message) {
    C.showDeckBoundary(message);
  }

  function goCard(delta) {
    // One past the last story is the end of deck card.
    var deckLength = lastVisible.length + 1;
    var current = F.clampCardIndex(state.cardIndex, deckLength);
    var target = F.clampCardIndex(current + delta, deckLength);
    if (target === current) {
      showDeckBoundary(
        delta < 0
          ? "You've reached the first card"
          : "You've reached the end of the deck"
      );
      return;
    }
    state.cardIndex = target;
    lastNavDir = delta;
    render();
    lastNavDir = 0;
    // Paging never scrolls the page (iteration 22, owner
    // ruling): the deck is fitted where it sits; the card
    // changes, the page does not move.
  }

  // The field view's pool: everything in the reader's window, domains and
  // dismissals, at any score; the field's own two bars decide what clears.
  var FIELD_SCOPE = { "24h": "Last 24 hours", "7d": "This week", "30d": "This month", all: "All time" };
  function renderField(list, status, criteria) {
    list.textContent = "";
    status.textContent = "";
    var scope = Object.assign({}, criteria, { floorOverride: 0 });
    var pool = F.filterEvents(state.events, scope).filter(function (ev) {
      return dismissedIds.indexOf(ev.id) === -1;
    });
    if (window.EssentialistAccount) {
      pool = window.EssentialistAccount.applyFeedFilters(pool);
    }
    window.FieldView.mount(list, {
      pool: pool,
      scopeLabel: FIELD_SCOPE[state.timeframe] || "",
      splitBars: !window.EssentialistAccount || window.EssentialistAccount.canUse("split-bars"),
      onOpen: openFieldStory,
    });
    if (window.FieldCoach && !window.FieldCoach.seen()) {
      // Wait for the app's own first-run intro to be put away, so two
      // overlays never stack.
      var waited = 0;
      var tryCoach = function () {
        if (document.querySelector(".intro") && waited < 120000) {
          waited += 700;
          setTimeout(tryCoach, 700);
          return;
        }
        if (document.querySelector(".field-view")) window.FieldCoach.start();
      };
      setTimeout(tryCoach, 400);
    }
  }

  // A story opened from the field: the full card in a sheet over the field.
  function openFieldStory(ev) {
    var old = document.querySelector(".field-sheet");
    if (old) old.remove();
    var sheet = document.createElement("div");
    sheet.className = "field-sheet";
    var body = document.createElement("div");
    body.className = "field-sheet-body";
    var arc = ev.story_arc_id ? state.arcs[ev.story_arc_id] : null;
    var node = C.eventCard(ev, {
      full: true,
      onArcClick: openArc,
      arcStatus: arc ? arc.status : null,
      now: state.now,
      read: isRead(ev.id),
      simple: state.simpleMode,
      biasIndex: state.biasIndex,
      onSubjectClick: setSubject,
      saved: isSaved(ev.id),
      onSave: function (e) { flashSaveOutcome(node, toggleSave(e, node)); },
      onShare: shareStoryLink,
      onDismiss: function (e) { sheet.remove(); dismissStory(e); },
    });
    node.setAttribute("data-event-id", ev.id);
    body.appendChild(node);
    var close = document.createElement("button");
    close.type = "button";
    close.className = "field-sheet-close";
    close.textContent = "Back to the field";
    function done() { document.removeEventListener("keydown", onKey); sheet.remove(); }
    function onKey(e) { if (e.key === "Escape") done(); }
    close.addEventListener("click", done);
    document.addEventListener("keydown", onKey);
    // Swipe down from the top of the card to put it away, the way it came.
    var dragY = null;
    body.addEventListener("pointerdown", function (e) { dragY = body.scrollTop <= 0 ? e.clientY : null; });
    body.addEventListener("pointerup", function (e) {
      if (dragY != null && e.clientY - dragY > 90 && body.scrollTop <= 0) done();
      dragY = null;
    });
    sheet.appendChild(body);
    sheet.appendChild(close);
    document.body.appendChild(sheet);
    close.focus();
  }

  function render() {
    // A rebuild restarts every dwell: the card on screen after
    // the render arms its own timer (renderCardView, watchCards).
    clearDeckDwell();
    clearListDwell();
    // The status elements live in the controls row in list view
    // and at the deck's bottom in card view; bring them home
    // before the list is rebuilt, so clearing the list can never
    // strand them inside it.
    restoreTopMeta();
    var list = document.getElementById("feed-list");
    var status = document.getElementById("feed-status");
    updateFilterControl();
    renderSubjectBar();
    updateViewControl();
    var criteria = currentCriteria();
    // The field view (2026-12-04): a second way to read, off by default.
    // Home view "Field" (Settings) hands the feed to js/field.js; the
    // deck, the list and every filter below are untouched when it is off.
    var fieldOn = !!(window.FieldView && window.FieldView.homeView() === "field" && !state.subject && !state.poolView);
    syncFieldBarRow(fieldOn);
    if (fieldOn) {
      renderField(list, status, criteria);
      return;
    }
    if (window.FieldView) window.FieldView.unmount();
    // The reveal (iteration 13): the reader's saved bar never
    // moves. When they have asked to see one level below, the
    // view's floor steps down by whole score bands for this
    // render only, through the criteria copy the builders read.
    var viewCriteria = criteria;
    if (state.revealLevels > 0) {
      viewCriteria = Object.assign({}, criteria, {
        floorOverride: Math.max(
          0,
          F.effectiveFloor(criteria) - state.revealLevels
        ),
      });
    }
    // An open pool owns the render (owner refinement,
    // 2026-12-02): its stories, judged at the reader's current
    // bar, in the reader's order. A pool the bar or a dismissal
    // has emptied closes itself and the feed renders as usual.
    if (state.poolView) {
      var poolNow = poolEvents(state.poolView);
      if (poolNow.length) {
        renderPoolView(list, status, poolNow);
        return;
      }
      state.poolView = null;
      state.poolReturn = null;
    }
    // The reader's order (iteration 13): significance or time,
    // each way, across the whole window.
    var inView = F.sortEvents(
      F.filterEvents(state.events, viewCriteria),
      state.sort
    );
    // Dismissed stories are out of the feed (iteration 12): the
    // criteria decide what the view holds, and the reader's own
    // dismissals leave it, in either reading mode.
    var visible = inView.filter(function (ev) {
      return dismissedIds.indexOf(ev.id) === -1;
    });
    // Pro subfilters (accounts task): region, subtopic, hide list,
    // well sourced only, and language, applied on top of the
    // reader's own criteria. account.js returns the list unchanged
    // for free readers and when nothing is set.
    if (window.EssentialistAccount) {
      visible = window.EssentialistAccount.applyFeedFilters(visible);
    }
    // Outlet controls and subject ordering (iteration 21): a
    // muted outlet's led stories leave the view, and the visible
    // list is grouped by the reader's pinned subjects and, when
    // the personal front page is on, by their own read weights.
    // Inside a subject view there is one subject, so the ordering
    // has nothing to group and is skipped.
    var persNow = personalization();
    if (persNow && window.PersonalLogic) {
      visible = window.PersonalLogic.applyOutletControls(visible, persNow);
      if (!state.subject) {
        visible = window.PersonalLogic.orderEvents(
          visible, persNow, readCounts());
      }
    }
    // Side feed items in the main feed (2026-12-01): a Pro reader
    // who turned a lane on (Settings, Side feeds) gets its live
    // items here, badged, joining the reader's order by their
    // lane score. They merge after the main transforms on
    // purpose: the account subfilters and outlet controls speak
    // about main lane events (regions, subtopics, led outlets),
    // and a lane item must not be silently removed by a system
    // that was never about it; its toggle is its whole gate.
    // Inside a subject view there are no side items: a subject
    // view is one subject, and the lanes are not subjects.
    // Counts below are computed from state.events alone, so the
    // status line and the funnel keep describing the main
    // filter's work, never the lanes'.
    if (!state.subject && state.sideEvents && state.sideEvents.length) {
      var laneVisible = state.sideEvents.filter(function (ev) {
        return dismissedIds.indexOf(ev.id) === -1;
      });
      if (laneVisible.length) {
        visible = F.sortEvents(visible.concat(laneVisible), state.sort);
      }
    }
    // A story arrived by link (Dec 2, 2026): the link names one
    // story, and the feed opens on it even when this reader's
    // own view would have filtered it out (the sender's bar is
    // not the recipient's). It takes the head of the view for
    // this render, the way lane items join; the flag clears as
    // it is seated, so from the next render on the view is the
    // reader's own again.
    if (linkedStoryId && state.events.length) {
      var linkedId = linkedStoryId;
      linkedStoryId = null;
      var linkedEv = null;
      state.events.forEach(function (ev) {
        if (ev.id === linkedId) linkedEv = ev;
      });
      if (
        linkedEv &&
        dismissedIds.indexOf(linkedId) === -1 &&
        !visible.some(function (ev) {
          return ev.id === linkedId;
        })
      ) {
        visible = [linkedEv].concat(visible);
      }
    }
    // The below your bar count (iteration 13, owner ruling):
    // only stories inside this view's own criteria, the saved
    // bar (never the reveal's lowered floor), and not stories
    // the reader has dismissed out of the view. The completion
    // block, the status line, and the visible feed then all
    // describe the same set.
    var pool = state.events.filter(function (ev) {
      return dismissedIds.indexOf(ev.id) === -1;
    });
    var belowCount = F.belowBarCount(pool, criteria);
    // The subject view's below bar set (iteration 15): the
    // stories inside this subject view's own criteria (subject,
    // timeframe, the bias control) under the reader's bar, in the
    // reader's order, with the same account subfilters the
    // visible set carries. Stories the band reveal already let
    // into the visible set are not repeated here. Outside a
    // subject view the set stays empty and nothing below changes.
    var belowList = [];
    belowIdSet = {};
    if (state.subject) {
      var barFloorNow = F.effectiveFloor(criteria);
      var visibleIds = {};
      visible.forEach(function (ev) {
        visibleIds[ev.id] = true;
      });
      belowList = F.sortEvents(
        F.filterEvents(
          pool,
          Object.assign({}, criteria, { floorOverride: 0 })
        ).filter(function (ev) {
          return ev.composite < F.floorForEvent(criteria, ev) &&
            !visibleIds[ev.id];
        }),
        state.sort
      );
      if (window.EssentialistAccount) {
        belowList = window.EssentialistAccount.applyFeedFilters(belowList);
      }
      belowList.forEach(function (ev) {
        belowIdSet[ev.id] = true;
      });
    }
    // What the reader actually gets: the visible set, with the
    // below bar stories appended at its foot while the subject
    // reveal is open. Every count above (the status line, the
    // below bar count) is computed on the visible set and the
    // reader's bar, never on this combined list.
    var displayVisible =
      state.subject && state.subjectReveal && belowList.length
        ? visible.concat(belowList)
        : visible;
    // The completion block's volume line (iteration 14): the
    // articles read inside this window and how many stories were
    // scored, the read population the status line no longer
    // mixes into its own comparison. Null when the window's
    // read total is not honestly knowable, and the block then
    // leaves the line out.
    var volumeLine = F.windowVolumeLine(
      F.windowStoryTotal(pool, viewCriteria),
      F.scoredInScope(pool, viewCriteria)
    );
    // The read review (Dec 2, 2026): while it is on, the view
    // is only what the reader already read that meets their
    // bar, computed with the same floor logic as the feed.
    // Every count above still describes the reader's own view;
    // the review is a reading of it, not a new filter.
    if (state.readReview) {
      displayVisible = displayVisible.filter(function (ev) {
        return (
          readIdSet[ev.id] &&
          ev.composite >= F.floorForEvent(criteria, ev)
        );
      });
    }
    lastVisible = displayVisible;
    openCard = null;
    // The view on screen is the view that gets kept: saving here,
    // on every render, is what makes a change survive a refresh
    // whether or not any new story was marked seen on the way.
    // (Before iteration 11 the stored view was written only as a
    // side effect of load and of seen marking, so a settings
    // change could sit unsaved for a whole session.)
    saveSeenState();

    list.textContent = "";
    list.classList.toggle("card-mode", state.viewMode === "cards");
    closingBlock = null;
    if (seenObserver) seenObserver.disconnect();

    if (displayVisible.length === 0) {
      status.textContent = "";
      if (state.viewMode === "cards") {
        // The empty view is still card view (Dec 2): the top
        // block hides here too, and the information sheet
        // carries the counts, with nothing above the bar.
        var emptyFunnel = document.getElementById("feed-funnel");
        if (emptyFunnel) {
          var emptyFunnelText = F.windowFunnelLine(
            F.windowStoryTotal(pool, viewCriteria),
            F.scoredInScope(pool, criteria),
            0
          );
          emptyFunnel.textContent = emptyFunnelText || "";
          emptyFunnel.hidden = !emptyFunnelText;
        }
        hideTopMeta();
        syncFeedInfo();
      }
      if (inView.length > 0) {
        // The view held stories and the reader dismissed every
        // one of them: that is a finish, not an empty result, and
        // it reads as the completion state.
        closingBlock = completionBlock(belowCount, viewCriteria, volumeLine);
        closingBlock.hidden = false;
        list.appendChild(closingBlock);
      } else if (
        F.silenceKind(state.events, cfg.DEFAULT_MIN_SCORE) === "quiet-day"
      ) {
        list.appendChild(quietDayBlock());
      } else {
        list.appendChild(
          noMatchesBlock(
            belowCount,
            F.scopeCount(state.events, viewCriteria)
          )
        );
        var emptyReveal = revealBlock(viewCriteria);
        if (emptyReveal) list.appendChild(emptyReveal);
      }
      // In a subject view the below bar reveal rides at the foot
      // of even an empty view: it is exactly the case it exists
      // for, a subject whose stories all sit under the bar.
      var emptySubjectReveal = subjectRevealBlock(belowList.length);
      if (emptySubjectReveal) list.appendChild(emptySubjectReveal);
      return;
    }

    // The status line counts what cleared the reader's own bar,
    // never what the reveal let in under it, and its denominator
    // is the scored stories inside the view (iteration 14, owner
    // ruling): like compared with like, so a bar of 0.0 shows
    // every scored story in the window. The articles read to
    // build them are a different population and are stated in
    // the completion block's volume line, never here.
    var barFloor = F.effectiveFloor(criteria);
    var atBar = visible.filter(function (ev) {
      return ev.composite >= F.floorForEvent(criteria, ev);
    });
    var minutes = F.readingMinutes(atBar);
    status.textContent = F.statusLine(
      atBar.length,
      minutes,
      F.statusWindowWord(state.timeframe),
      F.scoredInScope(pool, criteria)
    );
    // The funnel (iteration 21, owner ruling): the scale of
    // what was filtered, in this window, beside the status line
    // in list view and with it in the information sheet in
    // card view. The cleared count is the status line's own
    // number.
    var funnelEl = document.getElementById("feed-funnel");
    if (funnelEl) {
      var funnelText = F.windowFunnelLine(
        F.windowStoryTotal(pool, viewCriteria),
        F.scoredInScope(pool, criteria),
        atBar.length
      );
      funnelEl.textContent = funnelText || "";
      funnelEl.hidden = !funnelText;
    }

    if (state.viewMode === "cards") {
      renderCardView(list, displayVisible, belowCount, viewCriteria, volumeLine);
      return;
    }
    restoreTopMeta();

    // Split new since last visit from earlier, but only when the
    // split says something: a first visit, or a view that is all new
    // or all earlier, reads as one plain list. The split is
    // labeling only (iteration 11): every story renders either
    // way, and the ones already read carry the muted treatment in
    // their place.
    var groups = F.partitionBySeen(visible, priorSeenIds);
    var split =
      priorSeenIds.length > 0 &&
      groups.fresh.length > 0 &&
      groups.earlier.length > 0;

    var cards = [];
    function addCard(ev) {
      var arc = ev.story_arc_id ? state.arcs[ev.story_arc_id] : null;
      var node = C.eventCard(ev, {
        onArcClick: openArc,
        arcStatus: arc ? arc.status : null,
        // The card's relative time is judged against the frozen
        // briefing clock, like everything else in the view.
        now: state.now,
        // Grey is read's now (Dec 2, 2026): a card the reader
        // engaged with carries the muted treatment; a card
        // merely passed in an earlier session does not.
        read: isRead(ev.id),
        simple: state.simpleMode,
        biasIndex: state.biasIndex,
        belowBar: !!belowIdSet[ev.id],
        onSubjectClick: setSubject,
        onToggleExpand: trackOpenCard,
        saved: isSaved(ev.id),
        onSave: function (e) {
          flashSaveOutcome(node, toggleSave(e, node));
        },
        onShare: shareStoryLink,
        onDismiss: dismissStory,
      });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
      attachCardGestures(node, ev);
      cards.push(node);
    }
    if (split) {
      list.appendChild(groupLabel("New since your last visit"));
      groups.fresh.forEach(addCard);
      list.appendChild(groupLabel("Earlier"));
      groups.earlier.forEach(addCard);
    } else {
      visible.forEach(addCard);
    }
    // The subject reveal's stories (iteration 15): under the
    // stories that cleared the bar, under their own plain label,
    // in the quieter below bar treatment.
    if (state.subject && state.subjectReveal && belowList.length) {
      list.appendChild(groupLabel("Below your bar"));
      belowList.forEach(addCard);
    }

    closingBlock = completionBlock(belowCount, viewCriteria, volumeLine);
    closingBlock.hidden = true;
    list.appendChild(closingBlock);

    var listSubjectReveal = subjectRevealBlock(belowList.length);
    if (listSubjectReveal) list.appendChild(listSubjectReveal);

    watchCards(cards, displayVisible);
    refreshCompletion(displayVisible);
  }

  // --- Story arc drawer -----------------------------------------------------

  var lastFocus = null;

  function openArc(arcId, currentEventId) {
    var arc = state.arcs[arcId] || { id: arcId, title: "This story so far" };
    var drawer = document.getElementById("arc-drawer");
    var title = document.getElementById("arc-title");
    var body = document.getElementById("arc-body");
    lastFocus = document.activeElement;

    title.textContent = arc.title;
    body.textContent = "";

    if (arc.summary) body.appendChild(C.el("p", "arc-summary", arc.summary));

    // Arcs beyond the free ones are Pro (2026-12-05, owner). The reader still
    // sees what the story is; the timeline, what is unknown and what would
    // resolve it open with Pro. One quiet note and one link, nothing more.
    if (
      window.ProLogic &&
      window.EssentialistAccount &&
      !window.EssentialistAccount.canUse("arcs") &&
      window.ProLogic.freeArcIds(state.arcs, state.events).indexOf(arcId) === -1
    ) {
      var lockNote = C.el("div", "arc-locked");
      lockNote.appendChild(C.el("p", null,
        "The full timeline of this story is part of Pro. The two most significant arcs are free for everyone."));
      var proLink = C.el("a", "arc-locked-link", "See what Pro includes");
      proLink.href = "pro.html";
      lockNote.appendChild(proLink);
      body.appendChild(lockNote);
      drawer.hidden = false;
      var closeBtn = document.getElementById("arc-close");
      if (closeBtn) closeBtn.focus();
      return;
    }

    // The arc's lifecycle status, in one contained block whatever the
    // status is: the status word, its plain sentence, and, for a
    // resolved arc, what resolved it and the look back. A stalled arc
    // carries a fact instead of a restatement: when the last report
    // arrived. A resolved arc needs no generic sentence at all; what
    // resolved it is the sentence.
    var STATUS_BLOCKS = {
      developing: {
        word: "Still developing",
        sentence: "This story is still developing.",
      },
      stalled: {
        word: "Gone quiet",
        sentence: "This story has gone quiet for now.",
      },
      resolved: {
        word: "Resolved",
        sentence: null,
      },
      faded: {
        word: "Faded",
        sentence: "Coverage of this story faded without a resolution.",
      },
    };
    if (arc.status && STATUS_BLOCKS[arc.status]) {
      var info = STATUS_BLOCKS[arc.status];
      var block = C.el("div", "arc-status-block");
      block.appendChild(C.el("h3", null, info.word));
      var sentence = info.sentence;
      if (arc.status === "stalled") {
        var lastReport = arc.updated_at;
        if (!lastReport) {
          var arcEvs = F.arcEvents(state.events, arcId);
          if (arcEvs.length)
            lastReport = arcEvs[arcEvs.length - 1].event_date;
        }
        if (lastReport)
          sentence =
            "No new reports since " + C.formatDate(lastReport) + ".";
      }
      if (sentence) block.appendChild(C.el("p", null, sentence));
      if (arc.status === "resolved") {
        if (arc.resolution_summary)
          block.appendChild(
            C.el(
              "p",
              "arc-resolved-what",
              "What resolved this: " + arc.resolution_summary
            )
          );
        if (arc.resolution_note)
          block.appendChild(
            C.el(
              "p",
              "arc-resolution-note",
              "Looking back: " + arc.resolution_note
            )
          );
        if (arc.resolved_at)
          block.appendChild(
            C.el("p", "arc-resolved-date", C.formatDate(arc.resolved_at))
          );
      }
      body.appendChild(block);
    }

    if (Array.isArray(arc.still_unknown) && arc.still_unknown.length) {
      // On a resolved arc these are the questions that stayed open,
      // set below a quiet divider so they do not read as contradicting
      // the resolution above them.
      var unknownWrap =
        arc.status === "resolved"
          ? C.el("div", "arc-open-questions")
          : body;
      unknownWrap.appendChild(
        C.el(
          "h3",
          null,
          arc.status === "resolved"
            ? "Questions that stayed open"
            : "What we still do not know"
        )
      );
      var unknownList = C.el("ul", "arc-unknown");
      arc.still_unknown.forEach(function (question) {
        unknownList.appendChild(C.el("li", null, question));
      });
      unknownWrap.appendChild(unknownList);
      if (unknownWrap !== body) body.appendChild(unknownWrap);
    }

    if (arc.what_would_resolve && arc.status !== "resolved") {
      body.appendChild(C.el("h3", null, "What would resolve this"));
      body.appendChild(C.el("p", "arc-resolve-when", arc.what_would_resolve));
    }

    body.appendChild(C.el("h3", null, "Previously on this story"));
    var timeline = C.el("ol", "timeline");
    F.arcEvents(state.events, arcId).forEach(function (ev) {
      var item = C.el("li", "timeline-item");
      if (ev.id === currentEventId)
        item.classList.add("timeline-current");
      item.appendChild(
        C.el("p", "timeline-date", C.formatDateTime(ev.event_date))
      );
      item.appendChild(C.el("p", "timeline-headline", ev.headline));
      item.appendChild(
        C.el(
          "p",
          "timeline-score",
          "Significance " + ev.composite.toFixed(1)
        )
      );
      timeline.appendChild(item);
    });
    body.appendChild(timeline);

    if (arc.status !== "resolved") {
      var followBtn = C.el(
        "button",
        "follow-button",
        isFollowing(arcId)
          ? "You will be told when this resolves — tap to stop"
          : "Tell me when this resolves"
      );
      followBtn.type = "button";
      followBtn.setAttribute(
        "aria-pressed",
        isFollowing(arcId) ? "true" : "false"
      );
      followBtn.addEventListener("click", function () {
        toggleFollow(arcId);
        openArc(arcId, currentEventId);
        document.getElementById("arc-close").focus();
      });
      body.appendChild(followBtn);
      body.appendChild(
        C.el(
          "p",
          "follow-note",
          isFollowing(arcId)
            ? "Saved on this device, and on your account when you " +
              "are signed in. When this story resolves, signed in " +
              "readers with push alerts on are told; nothing is emailed."
            : "Following is saved on this device, and on your " +
              "account when you are signed in. A resolution sends a " +
              "push alert to signed in readers who have push on."
        )
      );
    }

    drawer.hidden = false;
    document.getElementById("arc-close").focus();
  }

  function closeArc() {
    document.getElementById("arc-drawer").hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function init() {
    // A view or a story can arrive by link (Dec 2, 2026): the
    // hash spells it (share.js owns the spelling), and the view
    // parts land before the filter bar is built from the state,
    // so the controls and the view agree. Each part validates on
    // its own; a part the link got wrong names nothing. The
    // subject part keeps its own older handling below.
    if (window.EssentialistShare) {
      var linkParts = window.EssentialistShare.parseHash(location.hash);
      if (linkParts.minScore != null) state.minScore = linkParts.minScore;
      if (
        linkParts.timeframe &&
        ["24h", "7d", "30d", "major", "all"].indexOf(linkParts.timeframe) !== -1
      ) {
        state.timeframe = linkParts.timeframe;
      }
      if (
        linkParts.sort &&
        ["significance-desc", "significance-asc", "time-desc", "time-asc"].indexOf(
          linkParts.sort
        ) !== -1
      ) {
        state.sort = linkParts.sort;
      }
      if (linkParts.domains && linkParts.domains.length) {
        var namedDomains = linkParts.domains.filter(function (name) {
          return cfg.DOMAINS.indexOf(name) !== -1;
        });
        if (namedDomains.length) state.domains = namedDomains;
      }
      if (linkParts.storyId) linkedStoryId = linkParts.storyId;
    }
    buildFilterBar();
    // The full screen card refits when the screen changes size
    // or turns (iteration 13).
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", function () {
        if (stageWrap && stageWrap._fit) stageWrap._fit();
      });
    }
    if (window.MutationObserver) {
      new MutationObserver(function () {
        if (stageWrap && stageWrap._fit) stageWrap._fit();
      }).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-layout"]
      });
    }
    window.addEventListener("resize", function () {
      if (stageWrap && stageWrap._fit) stageWrap._fit();
    });
    // The view control (iteration 22): the one toggle button in
    // the bottom bar. The choice is the reader's and persists
    // like the rest of their state.
    var viewToggle = document.getElementById("view-toggle-btn");
    if (viewToggle)
      viewToggle.addEventListener("click", function () {
        setViewMode(state.viewMode === "cards" ? "list" : "cards");
      });
    updateViewControl();
    // The Simple toggle (Dec 2, 2026): the bottom bar's plain
    // language switch, restored before the feed lands so the
    // first cards already read the reader's way.
    var simpleToggle = document.getElementById("simple-toggle");
    if (simpleToggle)
      simpleToggle.addEventListener("click", function () {
        setSimpleMode(!state.simpleMode);
      });
    updateSimpleControl();
    // Reset (iteration 21, owner ruling; iteration 22 moves it
    // to the bottom bar as an icon, a circular arrow):
    // It returns the current view to the defaults: the default
    // bar, every domain included, the default timeframe and
    // sort, and no temporary state (no reveal steps, no subject
    // narrowing, the deck back at the first story). It touches
    // nothing else: saved stories stay saved, dismissed stories
    // stay dismissed (Settings holds their restore), and the
    // account's stored preferences are not the view and are not
    // rewritten; only the view state this page keeps is reset,
    // through the same save path every view change uses.
    var viewReset = document.getElementById("view-reset");
    if (viewReset) {
      viewReset.addEventListener("click", function () {
        var defaults = F.restoreView(null, {
          minScore: cfg.DEFAULT_MIN_SCORE,
          timeframe: F.DEFAULT_TIMEFRAME,
          allDomains: cfg.DOMAINS,
        });
        state.minScore = defaults.minScore;
        state.domains = defaults.domains;
        state.timeframe = defaults.timeframe;
        state.sort = defaults.sort;
        state.bias = "any";
        state.revealLevels = 0;
        state.readReview = false;
        state.subjectReveal = false;
        state.cardIndex = 0;
        if (state.subject) state.subject = null;
        // The controls follow the state they now describe: the
        // slider, the domain chips, and the timeframe and sort
        // radios are set from the defaults just restored.
        var slider = document.getElementById("min-score");
        var out = document.getElementById("min-score-value");
        if (slider) slider.value = String(state.minScore);
        if (out) out.textContent = state.minScore.toFixed(1);
        document
          .querySelectorAll("#domain-chips .chip, #domain-chips button")
          .forEach(function (chip) {
            var domain = chip.textContent.replace("✓", "").trim();
            chip.setAttribute(
              "aria-pressed",
              state.domains.indexOf(domain) !== -1 ? "true" : "false"
            );
          });
        document
          .querySelectorAll('input[name="timeframe"]')
          .forEach(function (radio) {
            radio.checked = radio.value === state.timeframe;
          });
        document
          .querySelectorAll('input[name="sort"]')
          .forEach(function (radio) {
            radio.checked = radio.value === state.sort;
          });
        render();
      });
    }
    // The subject view's way back: one clear control to all
    // subjects again.
    var subjectAll = document.getElementById("subject-all");
    if (subjectAll)
      subjectAll.addEventListener("click", function () {
        clearSubject(false);
      });
    // Back, given its in app meanings back (iteration 21): the
    // filter sheet closes first, then a subject view returns to
    // the main feed; with neither open, Back leaves as normal.
    window.addEventListener("popstate", function () {
      suppressHistory = true;
      if (filterOpen) setFilterOpen(false);
      else if (state.poolView) exitPool(true);
      else if (state.subject) clearSubject(true);
      suppressHistory = false;
    });
    // The view tour can be asked for from Settings (iteration
    // 21): the ask rides localStorage across the navigation.
    try {
      if (localStorage.getItem("view_tour_request") === "1") {
        localStorage.removeItem("view_tour_request");
        showViewTour();
      }
    } catch (e) { /* storage unavailable */ }
    // A subject can arrive by link: the Scoring page names each
    // subject with a link to read just it (index.html#subject=...).
    var hashMatch = /(?:^#|&)subject=([^&]+)/.exec(location.hash || "");
    if (hashMatch) {
      try {
        var named = decodeURIComponent(hashMatch[1]);
        if (cfg.DOMAINS.indexOf(named) !== -1) state.subject = named;
      } catch (e) {
        /* a malformed link names nothing; the feed opens whole */
      }
    }
    // The dismiss bar's way back (iteration 12).
    var dismissUndo = document.getElementById("dismiss-undo");
    if (dismissUndo) dismissUndo.addEventListener("click", undoDismiss);
    // The card view's keys: arrows move through the deck, and
    // "s" saves or unsaves the story on screen, the keyboard twin
    // of the swipe right (iteration 12). The deck's own swipes are
    // the card gestures now (right saves, left dismisses), wired
    // where each card is built; the iteration 11 document swipe
    // that turned the deck is gone, so a swipe means the same
    // thing in both views.
    document.addEventListener("keydown", function (e) {
      if (state.viewMode !== "cards") return;
      var drawer = document.getElementById("arc-drawer");
      if (drawer && !drawer.hidden) return;
      var target = e.target;
      var tag = target && target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT")
        return;
      if (e.key === "ArrowRight") goCard(1);
      else if (e.key === "ArrowLeft") goCard(-1);
      else if (e.key === "s" || e.key === "S") {
        var ev = lastVisible[state.cardIndex];
        if (ev) {
          var node = document.querySelector("#feed-list .card");
          flashSaveOutcome(node, saveFromGesture(ev, node));
        }
      }
    });
    document
      .getElementById("arc-close")
      .addEventListener("click", closeArc);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeArc();
    });

    // The panel bias ratings (iteration 15): a static file beside
    // the feed, loaded on its own path so a missing or slow file
    // never holds the feed up. When it lands, the feed re renders
    // once and the bias surfaces appear; until then, and if it
    // never lands, the feed is exactly what it was.
    if (window.BiasLogic && cfg.BIAS_RATINGS_URL) {
      fetch(cfg.BIAS_RATINGS_URL)
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (data) {
          if (!data) return;
          state.biasIndex = window.BiasLogic.buildIndex(data);
          if (state.events.length) render();
        })
        .catch(function () {
          /* no ratings file, no bias surfaces; the feed stands */
        });
    }

    fetch(cfg.FEED_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("feed fetch failed");
        return r.json();
      })
      .then(function (feed) {
        state.events = feed.events || [];
        // A story named by a link: the card deck opens on it
        // (render() seats it in the view; this aims the deck).
        if (
          linkedStoryId &&
          state.events.some(function (ev) {
            return ev.id === linkedStoryId;
          })
        ) {
          pendingCardId = linkedStoryId;
        }
        state.now = Date.now(); // freeze the briefing at page open
        saveSeenState(); // record this visit for the next one
        (feed.story_arcs || []).forEach(function (arc) {
          state.arcs[arc.id] = arc;
        });
        // The read set resolves against this edition before
        // anything renders (Dec 2, 2026): a stored set from an
        // older edition starts empty, this edition's stands.
        resolveReadState(feed.generated_at);
        // The one quiet line the opening keeps about the run
        // (iteration 13, owner ruling): how long ago the feed
        // was made, in the same relative voice as the cards'
        // own timestamps. No counts, no stamp, no labels. Its
        // text now feeds the information sheet alone (Dec 2,
        // 2026: the top of the feed carries none of these
        // lines); the bar's own times are set just below.
        var updated = document.getElementById("feed-updated");
        if (updated && feed.generated_at) {
          updated.textContent =
            "Updated " + C.formatRelative(feed.generated_at, Date.now());
        }
        updateFeedTimes(feed);
        render();
        loadSideEvents();
      })
      .catch(function () {
        document.getElementById("feed-status").textContent =
          "The feed could not be loaded. If you are offline, reopen the " +
          "app after visiting once while connected.";
      });
  }

  // --- The tutorial's practice card -----------------------------------
  //
  // Iteration 13 (owner ruling): the introduction's lessons run
  // on a meta practice story, inserted into the real feed by
  // this hook and removed when the tutorial ends. The card is
  // wired like a real one (subject path, swipe, expansion), with
  // two honest differences: its save is local to the tutorial
  // (the story is not real, so nothing is written to the Saved
  // store), and it never enters state.events, so no count the
  // feed prints (the status line, the below bar count, the
  // completion block) ever includes it. On removal it is marked
  // seen, like any story practiced on.
  var practiceNode = null;
  var practiceSaved = false;

  function insertPracticeCard(ev) {
    removePracticeCard();
    var list = document.getElementById("feed-list");
    if (!list) return null;
    practiceSaved = false;
    var node = C.eventCard(ev, {
      stage: state.viewMode === "cards",
      biasIndex: state.biasIndex,
      now: Date.now(),
      onSubjectClick: setSubject,
      saved: false,
      onSave: function () {
        practiceSaved = !practiceSaved;
        C.setSavedState(node, practiceSaved);
        flashSaveOutcome(node, practiceSaved ? "saved" : "unsaved");
      },
      onDismiss: function () {
        removePracticeCard();
      },
    });
    node.setAttribute("data-event-id", ev.id);
    node.classList.add("practice-card");
    if (state.viewMode === "cards") {
      // The practice card teaches the deck's own gestures
      // (iteration 21): sideways ends the practice (the deck
      // has nowhere to go), double tap saves, down dismisses,
      // up opens the story.
      C.attachDeckGestures(node, {
        isExpanded: function () {
          var region = node.querySelector(".card-more");
          return !!(region && !region.hidden);
        },
        onNav: function () {
          removePracticeCard();
        },
        onDoubleTap: function () {
          practiceSaved = !practiceSaved;
          C.setSavedState(node, practiceSaved);
          flashSaveOutcome(node, practiceSaved ? "saved" : "unsaved");
        },
        onDismiss: function () {
          removePracticeCard();
        },
        onToggleExpand: function () {
          if (node._toggleExpand) node._toggleExpand();
        },
      });
    } else {
      C.attachSwipe(node, {
        isSaved: function () {
          return practiceSaved;
        },
        onSwipeSave: function () {
          practiceSaved = !practiceSaved;
          C.setSavedState(node, practiceSaved);
          return practiceSaved ? "saved" : "unsaved";
        },
        onSwipeDismiss: function () {
          removePracticeCard();
        },
      });
    }
    if (state.viewMode === "cards") {
      var wrap = C.el("div", "card-stage-wrap");
      wrap.appendChild(node);
      list.textContent = "";
      closingBlock = null;
      list.appendChild(wrap);
      fitStage(wrap);
    } else {
      list.insertBefore(node, list.firstChild);
      node.scrollIntoView({ block: "center" });
    }
    practiceNode = node;
    return node;
  }

  function removePracticeCard() {
    if (!practiceNode) return;
    var node = practiceNode;
    practiceNode = null;
    markSeen(node.getAttribute("data-event-id"));
    if (state.viewMode === "cards") {
      render(); // hand the deck back to the real stories
    } else if (node.isConnected) {
      node.remove();
    }
  }

  window.EssentialistFeed = {
    insertPracticeCard: insertPracticeCard,
    removePracticeCard: removePracticeCard,
  };

  // --- Side feeds in the main feed (2026-12-01) -------------------
  //
  // Pro readers may fold the Local and Ideas lanes into this feed
  // (Settings, Side feeds). The live files are fetched only when
  // the reader's own Pro state is active and a toggle is on; a
  // free reader's browser never requests them from here. The
  // items land in state.sideEvents, apart from state.events, and
  // render() merges them under the placement rule stated there.
  function sidePrefs() {
    if (!window.SideFeedLogic) return null;
    try {
      return window.SideFeedLogic.parsePrefs(
        localStorage.getItem(window.SideFeedLogic.PREFS_KEY));
    } catch (e) {
      return null;
    }
  }

  function loadSideEvents() {
    var S = window.SideFeedLogic;
    var prefs = sidePrefs();
    var A = window.EssentialistAccount;
    var pro = Boolean(A && A.state && A.state.pro && A.state.pro.active);
    if (!S || !prefs || !pro ||
        (!prefs.includeLocalInFeed && !prefs.includeIdeasInFeed)) {
      if (state.sideEvents.length) {
        state.sideEvents = [];
        state.sideKey = "";
        render();
      }
      return;
    }
    var key = [
      prefs.includeLocalInFeed ? "L" : "",
      prefs.includeIdeasInFeed ? "I" : "",
      prefs.regionId || "",
    ].join("|");
    if (key === state.sideKey) return;
    state.sideKey = key;
    var jobs = [];
    function grab(url, lane) {
      jobs.push(
        fetch(url)
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (doc) {
            if (!doc || !Array.isArray(doc.items)) return [];
            return doc.items
              .map(function (item) { return S.toFeedEvent(item); })
              .filter(Boolean);
          })
          .catch(function () { return []; })
      );
    }
    if (prefs.includeLocalInFeed && prefs.regionId) {
      grab("data/side/local/" + prefs.regionId + ".live.json", "local");
    }
    if (prefs.includeIdeasInFeed) {
      grab("data/side/ideas-live.json", "ideas");
    }
    Promise.all(jobs).then(function (sets) {
      if (state.sideKey !== key) return; // the toggles moved on
      state.sideEvents = sets.reduce(function (all, set) {
        return all.concat(set);
      }, []);
      render();
    });
  }

  // Account state changes (sign in, Pro granted, subfilters set)
  // re-render the feed through the same path as any filter change.
  document.addEventListener("essentialist-state-changed", function () {
    loadSideEvents();
    if (state.events) render();
  });

  document.addEventListener("DOMContentLoaded", init);
})();
