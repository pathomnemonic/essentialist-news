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
    timeframe: "7d",
    now: null, // set once when the feed loads; the briefing is frozen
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
  // Decided from the state as it stood when the page opened, before
  // this visit writes its own record: a first visit shows the
  // manifesto line under the heading.
  var firstVisit = F.isFirstVisit(seenState);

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
    text.textContent = filterOpen
      ? "Close"
      : F.filtersControlText(
          {
            minScore: state.minScore,
            domains: state.domains,
            timeframe: state.timeframe,
          },
          {
            minScore: cfg.DEFAULT_MIN_SCORE,
            timeframe: "7d",
            domainTotal: cfg.DOMAINS.length,
          }
        );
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
      // state reads without relying on the tint. Every domain starts
      // included, so every chip starts checked: the chips and the
      // summary's "All" say the same thing from the first paint.
      var check = C.el("span", "chip-check", "✓");
      check.setAttribute("aria-hidden", "true");
      chip.appendChild(check);
      chip.appendChild(document.createTextNode(domain));
      chip.type = "button";
      chip.setAttribute("aria-pressed", "true");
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
        radio.addEventListener("change", function () {
          state.timeframe = radio.value;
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
    return {
      minScore: state.minScore,
      domains: translated.domains,
      noDomains: translated.noDomains,
      timeframe: state.timeframe,
      now: state.now || Date.now(),
    };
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
          domains: state.domains,
          domainTotal: cfg.DOMAINS.length,
          noDomains: state.domains.length === 0,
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

  function completionBlock(belowCount) {
    var wrap = C.el("div", "completion-state");
    wrap.appendChild(
      C.el("p", "completion-title", F.SILENCE_TITLES["caught-up"])
    );
    wrap.appendChild(
      C.el("p", "completion-line", F.completionLine(belowCount))
    );
    return wrap;
  }

  // Show the closing block once every visible event has been seen.
  function refreshCompletion(visible) {
    if (!closingBlock) return;
    closingBlock.hidden = !F.allSeen(visible, sessionSeenIds);
  }

  // A card counts as seen when a real share of it has been on screen.
  // Without IntersectionObserver, fall back to counting rendered cards
  // as seen so the completion state still works.
  function watchCards(cards, visible) {
    if (seenObserver) seenObserver.disconnect();
    seenObserver = null;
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
          if (!entry.isIntersecting) return;
          markSeen(entry.target.getAttribute("data-event-id"));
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

  function render() {
    var list = document.getElementById("feed-list");
    var status = document.getElementById("feed-status");
    updateFilterControl();
    var criteria = currentCriteria();
    var visible = F.sortForFeed(F.filterEvents(state.events, criteria));
    var belowCount = F.belowBarCount(state.events, criteria);

    list.textContent = "";
    closingBlock = null;
    if (seenObserver) seenObserver.disconnect();

    if (visible.length === 0) {
      status.textContent = "";
      if (F.silenceKind(state.events, cfg.DEFAULT_MIN_SCORE) === "quiet-day") {
        list.appendChild(quietDayBlock());
      } else {
        list.appendChild(
          noMatchesBlock(belowCount, F.scopeCount(state.events, criteria))
        );
      }
      return;
    }

    var minutes = F.readingMinutes(visible);
    status.textContent = F.statusLine(visible.length, minutes);

    // Split new since last visit from earlier, but only when the
    // split says something: a first visit, or a view that is all new
    // or all earlier, reads as one plain list.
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
      });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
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
        funnelText = F.funnelLine(stats);
        renderRunLine();
      })
      .catch(function () {
        /* No stats file: the funnel half simply never appears. */
      });
  }

  function init() {
    buildFilterBar();
    loadFunnelLine();
    // The manifesto line under the heading belongs to the first
    // visit; after that the heading stands alone.
    if (!firstVisit) {
      var lede = document.querySelector(".lede");
      if (lede) lede.hidden = true;
      // A return visit gets the slimmer title treatment: the reader
      // came for the stories, and the stack above them shrinks.
      document.body.classList.add("return-visit");
    }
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
