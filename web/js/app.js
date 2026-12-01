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
          },
        })
      );
    } catch (e) {
      /* storage unavailable; the feed still works */
    }
  }

  function markSeen(id) {
    if (sessionSeenIds.indexOf(id) !== -1) return;
    sessionSeenIds = F.mergeSeenIds(sessionSeenIds, [id]);
    saveSeenState();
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
  var pendingCardId = viewState.eventId;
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

  function toggleSave(ev, node) {
    if (isSaved(ev.id)) {
      savedStories = F.removeSavedStory(savedStories, ev.id);
    } else {
      savedStories = F.upsertSavedStory(savedStories, ev);
    }
    storeSavedStories();
    if (node) C.setSavedState(node, isSaved(ev.id));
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
  // the no matches state's own Adjust control. While the panel is
  // open the control reads Close, the idiom the old bar's toggle
  // used; closed, it names the filters and marks a non default
  // view, so the reader's settings are never invisible.
  var filterOpen = false;

  function updateFilterControl() {
    var toggle = document.getElementById("filter-toggle");
    var text = document.getElementById("filter-toggle-text");
    if (!toggle || !text) return;
    toggle.setAttribute("aria-expanded", filterOpen ? "true" : "false");
    if (filterOpen) {
      text.textContent = "Close";
      return;
    }
    var label = F.filtersControlText(
      {
        minScore: state.minScore,
        domains: state.domains,
        timeframe: state.timeframe,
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
  }

  function setFilterOpen(open) {
    filterOpen = open;
    var bar = document.querySelector(".filter-bar");
    if (bar) bar.hidden = !open;
    updateFilterControl();
  }

  function buildFilterBar() {
    var toggle = document.getElementById("filter-toggle");
    if (toggle) {
      toggle.addEventListener("click", function () {
        setFilterOpen(!filterOpen);
      });
    }
    setFilterOpen(false);

    var chips = document.getElementById("domain-chips");
    cfg.DOMAINS.forEach(function (domain) {
      var chip = C.el("button", "chip");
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
        state.domains = F.toggleDomain(state.domains, domain);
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
      out.textContent = state.minScore.toFixed(1);
      render();
    });

    document
      .querySelectorAll('input[name="timeframe"]')
      .forEach(function (radio) {
        // The checked radio is the reader's restored window, not
        // always the markup's default: the week is where a first
        // visit starts, and where a returning reader left it is
        // where they resume.
        radio.checked = radio.value === state.timeframe;
        radio.addEventListener("change", function () {
          var was = state.timeframe;
          state.timeframe = radio.value;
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
          noDomains: state.subject ? false : state.domains.length === 0,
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

  // The completion state, and under its line the run's scale: how
  // much the latest run read to find these stories (owner ruling,
  // 2026-11-30: the bare below bar count made the filtering look
  // thinner than it is). The run line is built from the run
  // statistics when they have loaded; until then, and when the
  // file carries no such numbers, the line simply is not there.
  var runStats = null;

  function completionBlock(belowCount) {
    var wrap = C.el("div", "completion-state");
    wrap.appendChild(
      C.el("p", "completion-title", F.SILENCE_TITLES["caught-up"])
    );
    wrap.appendChild(
      C.el("p", "completion-line", F.completionLine(belowCount))
    );
    var runLine = C.el("p", "completion-line completion-run-line");
    var runText = F.completionRunLine(runStats);
    runLine.hidden = !runText;
    if (runText) runLine.textContent = runText;
    wrap.appendChild(runLine);
    return wrap;
  }

  // Fill the completion state's run line from the statistics, in
  // place: the statistics load on their own schedule, usually
  // after the feed has already rendered its closing block.
  function refreshCompletionRunLine() {
    var node = document.querySelector(".completion-run-line");
    if (!node) return;
    var text = F.completionRunLine(runStats);
    node.hidden = !text;
    if (text) node.textContent = text;
  }

  // Show the closing block once every visible event has been seen.
  function refreshCompletion(visible) {
    if (!closingBlock) return;
    closingBlock.hidden = !F.allSeen(visible, sessionSeenIds);
  }

  // A card counts as seen when a real share of it has been on screen.
  // Seen no longer removes or moves anything (iteration 11): the
  // card takes the muted treatment in its place, as it is passed.
  // Without IntersectionObserver, fall back to counting rendered cards
  // as seen so the completion state still works.
  function watchCards(cards, visible) {
    if (seenObserver) seenObserver.disconnect();
    seenObserver = null;
    if (!("IntersectionObserver" in window)) {
      cards.forEach(function (node) {
        markSeen(node.getAttribute("data-event-id"));
        C.applySeen(node);
      });
      refreshCompletion(visible);
      return;
    }
    seenObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          markSeen(entry.target.getAttribute("data-event-id"));
          C.applySeen(entry.target);
          seenObserver.unobserve(entry.target);
        });
        refreshCompletion(visible);
      },
      { threshold: 0.2 }
    );
    cards.forEach(function (node) {
      seenObserver.observe(node);
    });
  }

  // One card open at a time in the list: when a card's expand
  // control opens it, the one that was open closes. Calm is one
  // full story at a time; the rest stay one arrow away.
  var openCard = null;

  // The swipe model, wired the same in both views (iteration 12):
  // right saves the story, left dismisses it. The card's own Save
  // and Dismiss buttons, wired where the card is built, are the
  // non touch equivalents.
  function attachCardGestures(node, ev) {
    C.attachSwipe(node, {
      onSwipeSave: function () {
        toggleSave(ev, node);
      },
      onSwipeDismiss: function () {
        dismissStory(ev);
      },
    });
  }

  function trackOpenCard(node, open) {
    if (open) {
      if (openCard && openCard !== node) C.setCardExpanded(openCard, false);
      openCard = node;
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
    document.getElementById("subject-name").textContent = state.subject;
    var note = document.getElementById("subject-note");
    var text = F.subjectExcludedNote(state.subject, state.domains);
    note.hidden = !text;
    if (text) note.textContent = text;
  }

  function setSubject(domain) {
    if (cfg.DOMAINS.indexOf(domain) === -1) return;
    state.subject = domain;
    state.cardIndex = 0;
    render();
    var bar = document.getElementById("subject-bar");
    if (bar) bar.scrollIntoView({ block: "start" });
  }

  function clearSubject() {
    if (!state.subject) return;
    state.subject = null;
    state.cardIndex = 0;
    // A subject arrived by link (the Scoring page) should not
    // re-enter itself on the next load once the reader has left it.
    if (/(^#|&)subject=/.test(location.hash)) {
      history.replaceState(null, "", location.pathname + location.search);
    }
    render();
  }

  function updateViewControl() {
    var text = document.getElementById("view-toggle-text");
    if (text)
      text.textContent = state.viewMode === "cards" ? "List" : "Cards";
    var btn = document.getElementById("view-toggle");
    if (btn)
      btn.setAttribute(
        "aria-pressed",
        state.viewMode === "cards" ? "true" : "false"
      );
  }

  function setViewMode(mode) {
    if (state.viewMode === mode) return;
    state.viewMode = mode;
    saveViewState();
    render();
    window.scrollTo(0, 0);
  }

  // The card view: one story, in its expanded form, with the way
  // through the deck kept quiet: a Previous and a Next at the
  // ends, the position in words between them. Swipe and the arrow
  // keys move the same way (wired in init).
  function renderCardView(list, visible, belowCount) {
    if (pendingCardId != null) {
      state.cardIndex = F.cardIndexForId(visible, pendingCardId);
      pendingCardId = null;
    }
    state.cardIndex = F.clampCardIndex(state.cardIndex, visible.length);
    var ev = visible[state.cardIndex];
    var arc = ev.story_arc_id ? state.arcs[ev.story_arc_id] : null;
    var node = C.eventCard(ev, {
      full: true,
      onArcClick: openArc,
      arcStatus: arc ? arc.status : null,
      now: state.now,
      onSubjectClick: setSubject,
      saved: isSaved(ev.id),
      onSave: function (e) {
        toggleSave(e, node);
      },
      onDismiss: dismissStory,
    });
    node.setAttribute("data-event-id", ev.id);
    list.appendChild(node);
    attachCardGestures(node, ev);
    // The story on the screen counts as read, for the list's
    // muted treatment and for the completion state; the deck
    // itself never grays the story being read.
    markSeen(ev.id);

    var nav = C.el("div", "card-nav");
    var prev = C.el("button", "arc-button", "Previous");
    prev.type = "button";
    prev.disabled = state.cardIndex <= 0;
    prev.addEventListener("click", function () {
      goCard(-1);
    });
    nav.appendChild(prev);
    nav.appendChild(
      C.el(
        "span",
        "card-pos",
        F.cardPositionText(state.cardIndex, visible.length)
      )
    );
    var next = C.el("button", "arc-button", "Next");
    next.type = "button";
    next.disabled = state.cardIndex >= visible.length - 1;
    next.addEventListener("click", function () {
      goCard(1);
    });
    nav.appendChild(next);
    list.appendChild(nav);

    closingBlock = completionBlock(belowCount);
    closingBlock.hidden = !F.allSeen(visible, sessionSeenIds);
    list.appendChild(closingBlock);
    saveViewState();
  }

  function goCard(delta) {
    var target = F.clampCardIndex(
      state.cardIndex + delta,
      lastVisible.length
    );
    if (target === state.cardIndex) return;
    state.cardIndex = target;
    render();
    var list = document.getElementById("feed-list");
    if (list) list.scrollIntoView({ block: "start" });
  }

  function render() {
    var list = document.getElementById("feed-list");
    var status = document.getElementById("feed-status");
    updateFilterControl();
    renderSubjectBar();
    updateViewControl();
    var criteria = currentCriteria();
    var inView = F.sortForFeed(F.filterEvents(state.events, criteria));
    // Dismissed stories are out of the feed (iteration 12): the
    // criteria decide what the view holds, and the reader's own
    // dismissals leave it, in either reading mode.
    var visible = inView.filter(function (ev) {
      return dismissedIds.indexOf(ev.id) === -1;
    });
    var belowCount = F.belowBarCount(state.events, criteria);
    lastVisible = visible;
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

    if (visible.length === 0) {
      status.textContent = "";
      if (inView.length > 0) {
        // The view held stories and the reader dismissed every
        // one of them: that is a finish, not an empty result, and
        // it reads as the completion state.
        closingBlock = completionBlock(belowCount);
        closingBlock.hidden = false;
        list.appendChild(closingBlock);
      } else if (
        F.silenceKind(state.events, cfg.DEFAULT_MIN_SCORE) === "quiet-day"
      ) {
        list.appendChild(quietDayBlock());
      } else {
        list.appendChild(
          noMatchesBlock(belowCount, F.scopeCount(state.events, criteria))
        );
      }
      return;
    }

    var minutes = F.readingMinutes(visible);
    status.textContent = F.statusLine(
      visible.length,
      minutes,
      F.statusWindowWord(state.timeframe)
    );

    if (state.viewMode === "cards") {
      renderCardView(list, visible, belowCount);
      return;
    }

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
        seen: sessionSeenIds.indexOf(ev.id) !== -1,
        onSubjectClick: setSubject,
        onToggleExpand: trackOpenCard,
        saved: isSaved(ev.id),
        onSave: function (e) {
          toggleSave(e, node);
        },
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

    closingBlock = completionBlock(belowCount);
    closingBlock.hidden = true;
    list.appendChild(closingBlock);

    watchCards(cards, visible);
    refreshCompletion(visible);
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
            ? "Saved on this device only. When accounts launch, this " +
              "follow moves to your account and the story's resolution " +
              "will trigger a notification. Nothing can be sent yet."
            : "Following is saved on this device only for now. When " +
              "accounts launch, the story's resolution will trigger an " +
              "email or push notification; no notification can be sent yet."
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

  // The run line: one quiet line under the status row carrying
  // the opening's two facts about the run, the funnel and the
  // updated stamp. Iteration 9 gave each its own line; iteration
  // 10 merged them at the owner's density ruling, so the numbers
  // and the stamp survive in a single line. The funnel half reads
  // data/stats.json, the same file the Scoring page's run section
  // reads, built by a pure builder from the numbers that file
  // carries; the stamp half comes from the feed itself, in the
  // date's short form (the full timestamp lives in the data). The
  // two halves load independently and the line renders whichever
  // have arrived; when neither has, the line stays hidden.
  var funnelText = null;
  var updatedText = null;

  function renderRunLine() {
    var node = document.getElementById("feed-funnel");
    if (!node) return;
    var parts = [];
    if (funnelText) parts.push(funnelText);
    if (updatedText) parts.push(updatedText);
    if (!parts.length) {
      node.hidden = true;
      return;
    }
    node.textContent = parts.join(" ");
    node.hidden = false;
  }

  function loadFunnelLine() {
    fetch(cfg.STATS_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("stats fetch failed");
        return r.json();
      })
      .then(function (stats) {
        runStats = stats;
        funnelText = F.funnelLine(stats);
        renderRunLine();
        refreshCompletionRunLine();
      })
      .catch(function () {
        /* No stats file: the funnel half simply never appears. */
      });
  }

  function init() {
    buildFilterBar();
    loadFunnelLine();
    // The view control: one quiet word on the status row, naming
    // the mode a tap brings. The list is the default; the choice
    // is the reader's and persists like the rest of their state.
    var viewToggle = document.getElementById("view-toggle");
    if (viewToggle) {
      viewToggle.addEventListener("click", function () {
        setViewMode(state.viewMode === "cards" ? "list" : "cards");
      });
    }
    updateViewControl();
    // The subject view's way back: one clear control to all
    // subjects again.
    var subjectAll = document.getElementById("subject-all");
    if (subjectAll) subjectAll.addEventListener("click", clearSubject);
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
          toggleSave(ev, node);
        }
      }
    });
    document
      .getElementById("arc-close")
      .addEventListener("click", closeArc);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeArc();
    });

    fetch(cfg.FEED_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("feed fetch failed");
        return r.json();
      })
      .then(function (feed) {
        state.events = feed.events || [];
        state.now = Date.now(); // freeze the briefing at page open
        saveSeenState(); // record this visit for the next one
        (feed.story_arcs || []).forEach(function (arc) {
          state.arcs[arc.id] = arc;
        });
        // The updated stamp joins the run line under the status
        // row, after the funnel half when that has loaded.
        if (feed.generated_at) {
          updatedText = "Updated " + C.formatDate(feed.generated_at);
          if (feed.fixture) updatedText += " · Fixture";
          renderRunLine();
        }
        render();
      })
      .catch(function () {
        document.getElementById("feed-status").textContent =
          "The feed could not be loaded. If you are offline, reopen the " +
          "app after visiting once while connected.";
      });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
