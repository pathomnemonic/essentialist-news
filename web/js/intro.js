// The introduction (iteration 12; reworked in iteration 13,
// owner rulings): a first run opens here, on a zen screen,
// before the feed. The word Welcome arrives slowly; a short
// spiel says what the app is, in the developer's own voice, few
// words; then an orientation step points at the real controls
// in the real header, the menu and the filter symbol, before
// any reading starts. Then the overlay steps aside and the
// lessons run in the real feed, on a practice story the feed
// lends the tutorial: a playful meta news story about the
// app's own promise, a real card in every way that shows, which
// never enters the feed's data or any count and is gone when
// the lessons end. The highlights land on its real elements in
// place: the score tile, the subject tile, the title, the
// More line, and a practice swipe. After the first run the
// introduction stays reachable from the menu and from Settings.
// The seen state lives in the same on device store as the rest
// of the reader's state.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var C = window.Cards;
  var INTRO_KEY = "intro_seen";

  function introSeen() {
    try {
      return !!localStorage.getItem(INTRO_KEY);
    } catch (e) {
      return true; // storage unavailable: never nag
    }
  }

  function markIntroSeen() {
    try {
      localStorage.setItem(INTRO_KEY, "1");
    } catch (e) {
      /* ignore */
    }
  }

  function el(tag, className, text) {
    return C.el(tag, className, text);
  }

  // --- The shelves step's data (2026-12-01) ----------------------
  //
  // Snapshot files only, loaded the first time the step shows.
  // The Ideas list is the free yearly top ten; the Local list is
  // the entered region's yearly snapshot. Nothing here can reach
  // a live side file: the introduction must not be a backdoor.
  var shelvesLoaded = false;
  var shelvesRegionsDoc = null;
  var shelvesIdeasList = null;
  var shelvesLocalList = null;
  var shelvesLocalNote = null;
  var shelvesZipInput = null;

  function shelfTitles(listEl, doc) {
    listEl.textContent = "";
    ((doc && doc.items) || []).slice(0, 10).forEach(function (item) {
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = item.headline;
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  function loadShelves() {
    if (shelvesLoaded || !window.SideFeedLogic) return;
    shelvesLoaded = true;
    fetch("data/side/ideas-snapshot.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        if (shelvesIdeasList) shelfTitles(shelvesIdeasList, doc);
      })
      .catch(function () { /* the copy alone still introduces it */ });
    fetch("data/side/regions.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) { shelvesRegionsDoc = doc; })
      .catch(function () { /* the ZIP can be set later instead */ });
    // A reader who already set their region sees it named here.
    try {
      var prefs = window.SideFeedLogic.parsePrefs(
        localStorage.getItem(window.SideFeedLogic.PREFS_KEY));
      if (prefs.zip && shelvesZipInput) shelvesZipInput.value = prefs.zip;
      if (prefs.regionId) showShelvesRegion();
    } catch (e) { /* storage unavailable */ }
  }

  function showShelvesRegion() {
    var S = window.SideFeedLogic;
    if (!S || !shelvesZipInput) return;
    var zip = (shelvesZipInput.value || "").trim();
    var region = S.regionForZip(shelvesRegionsDoc, zip);
    if (!region) {
      if (shelvesLocalNote) {
        shelvesLocalNote.textContent = shelvesRegionsDoc
          ? "That does not look like a US ZIP code."
          : "The region table is still loading; try again in a moment.";
      }
      return;
    }
    try {
      var prefs = S.parsePrefs(localStorage.getItem(S.PREFS_KEY));
      prefs.zip = zip;
      prefs.regionId = region.id;
      localStorage.setItem(S.PREFS_KEY, JSON.stringify(prefs));
    } catch (e) { /* storage unavailable */ }
    if (shelvesLocalNote) {
      shelvesLocalNote.textContent =
        "Your region: " + region.name + ", " + region.state +
        ". Its top stories of the year:";
    }
    fetch("data/side/local/" + region.id + ".snapshot.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        if (shelvesLocalList) shelfTitles(shelvesLocalList, doc);
      })
      .catch(function () { /* the tab will show it later */ });
  }

  // --- The overlay steps: welcome, spiel, orientation -----------

  var overlay = null;
  var lastFocus = null;
  var step = "welcome";
  var orientNext = null;

  // The orientation captions (iteration 13; the filter symbol,
  // iteration 14): the chrome lesson comes before the reading
  // lessons, pointing at the real controls in the real header.
  // Only the feed carries the filter symbol, so the caption
  // comes in two honest forms.
  var ORIENT_WITH_FILTERS =
    "First, the two controls that run everything. Top left, the " +
    "menu: the sections of the app. Top right, the filter " +
    "symbol: your bar and your subjects. Tap it any time to " +
    "change what reaches you.";
  var ORIENT_MENU_ONLY =
    "First, the control that runs everything here: the menu, top " +
    "left, holds the sections of the app. On the feed, the " +
    "filter symbol sits top right: your bar and your subjects, " +
    "one tap away.";

  function showStep() {
    overlay.querySelectorAll(".intro-step").forEach(function (s) {
      s.hidden = s.getAttribute("data-step") !== step;
    });
    if (step === "orient") enterOrient();
    else leaveOrient();
    if (step === "shelves") loadShelves();
  }

  // The orientation step: the overlay turns clear and the real
  // header shows through, its menu and filter symbol ringed,
  // while the caption rides in a panel at the foot of the
  // screen. Leaving the step, by any path, puts the chrome back
  // exactly as it was.
  var orientSpots = [];

  function enterOrient() {
    overlay.classList.add("intro-clear");
    leaveOrientSpots();
    var menuBtn = document.querySelector("[data-menu-toggle]");
    if (menuBtn) {
      menuBtn.classList.add("intro-spot");
      orientSpots.push(menuBtn);
    }
    var filtersBtn = document.getElementById("filter-toggle");
    if (filtersBtn) {
      filtersBtn.classList.add("intro-spot");
      orientSpots.push(filtersBtn);
    }
    var caption = overlay.querySelector(".intro-orient-caption");
    if (caption)
      caption.textContent = filtersBtn
        ? ORIENT_WITH_FILTERS
        : ORIENT_MENU_ONLY;
    // The way forward runs the lessons where the feed lives;
    // anywhere else, this is the whole tour and the button says
    // so.
    if (orientNext)
      orientNext.textContent = document.getElementById("feed-list")
        ? "Now a story"
        : "Done";
  }

  function leaveOrientSpots() {
    orientSpots.forEach(function (n) {
      n.classList.remove("intro-spot");
    });
    orientSpots = [];
  }

  function leaveOrient() {
    if (overlay) overlay.classList.remove("intro-clear");
    leaveOrientSpots();
  }

  function build() {
    overlay = el("div", "intro");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Introduction");

    var skip = el("button", "intro-skip", "Skip");
    skip.type = "button";
    skip.addEventListener("click", close);
    overlay.appendChild(skip);

    var stage = el("div", "intro-stage");

    // Welcome: the word alone, arriving slowly, then the way in.
    var welcome = el("section", "intro-step intro-welcome");
    welcome.setAttribute("data-step", "welcome");
    welcome.appendChild(el("p", "intro-word", "Welcome"));
    welcome.appendChild(el("p", "intro-sub", "to " + cfg.PRODUCT_NAME));
    var begin = el("button", "intro-primary", "Begin");
    begin.type = "button";
    begin.addEventListener("click", function () {
      step = "spiel";
      showStep();
    });
    welcome.appendChild(begin);
    stage.appendChild(welcome);

    // The spiel: three short lines, no more.
    var spiel = el("section", "intro-step intro-spiel");
    spiel.setAttribute("data-step", "spiel");
    spiel.hidden = true;
    spiel.appendChild(
      el(
        "p",
        "intro-line",
        "Most news is noise. Thousands of stories a day, and " +
          "almost none of it matters a month from now."
      )
    );
    spiel.appendChild(
      el(
        "p",
        "intro-line",
        "I built this to read it for you: every event's reports " +
          "gathered, scored for what matters, and only what clears " +
          "your bar ever reaches you."
      )
    );
    spiel.appendChild(
      el(
        "p",
        "intro-line",
        "And when nothing clears it, that's the news too. A quiet " +
          "day here is an honest one. Take the time back."
      )
    );
    var spielNav = el("div", "intro-nav");
    var spielBack = el("button", "intro-quiet", "Back");
    spielBack.type = "button";
    spielBack.addEventListener("click", function () {
      step = "welcome";
      showStep();
    });
    spielNav.appendChild(spielBack);
    var toOrient = el("button", "intro-primary", "Two more shelves");
    toOrient.type = "button";
    toOrient.addEventListener("click", function () {
      step = "shelves";
      showStep();
    });
    spielNav.appendChild(toOrient);
    spiel.appendChild(spielNav);
    stage.appendChild(spiel);

    // The shelves (2026-12-01): the two side feeds, introduced
    // with their free taste and nothing else. Ideas shows the
    // year's top ten, the same fixed set everyone gets; Local
    // offers the optional ZIP and answers with that region's
    // yearly snapshot. Both lists come from the baked snapshot
    // files alone, so the tour can never become a way to fetch
    // fresh side content. Skipping the ZIP leaves Local
    // unconfigured, which the tab itself explains later.
    var shelves = el("section", "intro-step intro-shelves");
    shelves.setAttribute("data-step", "shelves");
    shelves.hidden = true;
    shelves.appendChild(
      el("p", "intro-line",
         "Two more shelves live in the menu, each with its own bar.")
    );
    shelves.appendChild(el("h3", "intro-shelf-head", "Ideas"));
    shelves.appendChild(
      el("p", "intro-line",
         "Essays ranked by breakout, not fame: a post far beyond " +
         "its own blog's usual reach. This year's ten best, free " +
         "for everyone, refreshed once a year. Pro refreshes daily.")
    );
    shelves.appendChild(
      el("p", "intro-line",
         "On an Ideas card, the numbers along the top can be " +
         "tapped to learn what they mean.")
    );
    shelvesIdeasList = el("ul", "intro-shelf-list");
    shelves.appendChild(shelvesIdeasList);
    shelves.appendChild(el("h3", "intro-shelf-head", "Local"));
    shelves.appendChild(
      el("p", "intro-line",
         "The news of your own place, judged by the coverage " +
         "around it. Enter a ZIP to see your region's top stories " +
         "of the year, or skip it and set it later. Pro refreshes " +
         "Local every six hours.")
    );
    var zipRow = el("div", "zip-row");
    shelvesZipInput = el("input", "intro-zip");
    shelvesZipInput.type = "text";
    shelvesZipInput.setAttribute("inputmode", "numeric");
    shelvesZipInput.setAttribute("autocomplete", "postal-code");
    shelvesZipInput.setAttribute("placeholder", "ZIP code");
    shelvesZipInput.setAttribute("maxlength", "10");
    zipRow.appendChild(shelvesZipInput);
    var zipGo = el("button", "intro-quiet", "Show my region");
    zipGo.type = "button";
    zipGo.addEventListener("click", showShelvesRegion);
    zipRow.appendChild(zipGo);
    shelves.appendChild(zipRow);
    shelvesLocalNote = el("p", "intro-line");
    shelves.appendChild(shelvesLocalNote);
    shelvesLocalList = el("ul", "intro-shelf-list");
    shelves.appendChild(shelvesLocalList);
    var shelvesNav = el("div", "intro-nav");
    var shelvesBack = el("button", "intro-quiet", "Back");
    shelvesBack.type = "button";
    shelvesBack.addEventListener("click", function () {
      step = "spiel";
      showStep();
    });
    shelvesNav.appendChild(shelvesBack);
    var shelvesNext = el("button", "intro-primary", "See how it works");
    shelvesNext.type = "button";
    shelvesNext.addEventListener("click", function () {
      step = "orient";
      showStep();
    });
    shelvesNav.appendChild(shelvesNext);
    shelves.appendChild(shelvesNav);
    stage.appendChild(shelves);

    // The orientation: before the reading lessons, the chrome
    // itself. The overlay turns clear for this step, the real
    // header shows through with its controls ringed, and this
    // panel rides at the foot.
    var orient = el("section", "intro-step intro-orient");
    orient.setAttribute("data-step", "orient");
    orient.hidden = true;
    var orientPanel = el("div", "intro-orient-panel");
    orientPanel.appendChild(el("p", "intro-orient-caption"));
    var orientNav = el("div", "intro-nav");
    var orientBack = el("button", "intro-quiet", "Back");
    orientBack.type = "button";
    orientBack.addEventListener("click", function () {
      step = "spiel";
      showStep();
    });
    orientNav.appendChild(orientBack);
    orientNext = el("button", "intro-primary", "Now a story");
    orientNext.type = "button";
    orientNext.addEventListener("click", function () {
      if (document.getElementById("feed-list")) startFeedLessons();
      else close();
    });
    orientNav.appendChild(orientNext);
    orientPanel.appendChild(orientNav);
    orient.appendChild(orientPanel);
    stage.appendChild(orient);

    overlay.appendChild(stage);
    overlay.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });
    return overlay;
  }

  function open() {
    if (!overlay) build();
    if (!overlay.isConnected) document.body.appendChild(overlay);
    lastFocus = document.activeElement;
    step = "welcome";
    overlay.hidden = false;
    document.body.classList.add("intro-open");
    showStep();
    var begin = overlay.querySelector(".intro-welcome .intro-primary");
    if (begin) begin.focus();
  }

  function hideOverlay() {
    if (!overlay) return;
    leaveOrient();
    overlay.hidden = true;
    document.body.classList.remove("intro-open");
  }

  function close() {
    hideOverlay();
    markIntroSeen();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // --- The feed lessons ------------------------------------------
  //
  // The overlay steps aside and a caption bar rides at the foot
  // of the real feed while the highlights land on the practice
  // card's real elements, one lesson at a time.

  // The practice story (iteration 13, owner ruling): a playful
  // fake news article about the app's own promise, built here,
  // on the client, only for the lessons. It reads like a real
  // story and carries a real card's full treatment; its links
  // point at the app's own pages, so nothing it offers is dead.
  function practiceEvent() {
    var now = Date.now();
    var base =
      location.origin + location.pathname.replace(/[^/]*$/, "");
    var headline =
      "Local reader gets her mornings back after reading only " +
      "the essential headlines";
    return {
      id: "practice-story",
      headline: headline,
      consensus_summary:
        "A local reader who cut her news diet to a handful of " +
        "essential headlines says she now finishes the news with " +
        "her coffee, and the rest of the morning is hers again. " +
        "Researchers who study attention call the effect small, " +
        "obvious, and strangely rare.",
      summary_long:
        "The change took a week. Where the morning once went to " +
        "an endless scroll, it now goes to a short list of " +
        "stories that cleared a significance bar she set herself, " +
        "each one gathered from every outlet reporting it, so " +
        "nothing needs reading twice. By the time the coffee is " +
        "done, so is the news. What she does with the reclaimed " +
        "hour is the subject of some dispute among those who know " +
        "her: one account has a novel in progress, another a very " +
        "competitive garden. She declines to settle it, saying " +
        "only that the time is hers again, and that the quiet " +
        "days, when nothing clears the bar, are the best ones " +
        "of all.",
      domains: ["AI & Technology"],
      event_date: new Date(now).toISOString(),
      composite: 9.1,
      scale: 9.0,
      permanence: 9.2,
      source_count: 3,
      outlet_count: 3,
      lineage_count: 3,
      single_source: false,
      early_developing: false,
      summary_kind: "ai",
      score_history: [
        { at: new Date(now - 86400e3).toISOString(), composite: 8.7 },
        { at: new Date(now).toISOString(), composite: 9.1 },
      ],
      sources_differ: [
        {
          type: "fact",
          text:
            "Reports differ on what fills the hour: a novel in " +
            "progress, or a very competitive garden.",
        },
        {
          type: "framing",
          text:
            "Some coverage frames the change as discipline. Hers " +
            "frames it as subtraction: the noise went, so the " +
            "morning stayed.",
        },
      ],
      links: [
        {
          source: "The Morning Gazette",
          url: base + "index.html",
          title: headline,
          tier: 1,
        },
        {
          source: "Attention Weekly",
          url: base + "about.html",
          title: headline,
          tier: 2,
        },
        {
          source: "The Time Back Review",
          url: base + "saved.html",
          title: headline,
          tier: 2,
        },
      ],
      primary_link: base + "about.html",
      story_arc_id: null,
    };
  }

  var LESSONS = [
    {
      caption:
        "See the small tile in the top line? That number is this " +
        "story's significance score: how much of the world it " +
        "touches, and how long it lasts. Its color runs with the " +
        "score, green for small, red for the biggest. Your bar " +
        "decides what reaches you, and this story cleared it.",
      spot: ".score-tile",
    },
    {
      caption:
        "The colored tile beside it is the story's subject. Tap " +
        "a subject tile, any time, and the feed reads only that " +
        "subject.",
      spot: ".tag",
    },
    {
      caption:
        "The title is the way in: tap it, and the article itself " +
        "opens in a new tab.",
      spot: ".headline-link",
    },
    {
      caption:
        "Open a story up (the More line in list view, a swipe up " +
        "in card view) and the telling continues from where the " +
        "preview stopped: no sentence appears twice, and the " +
        "continuation reads in the brighter text. Where the " +
        "sources disagree is in there too, and the Save and " +
        "Dismiss buttons. Every source sits behind the Sources " +
        "button, in one pop up, never a long list inside the card.",
      spot: ".sources-button",
    },
    {
      caption:
        "At the bottom of every story, a thin spectrum bar sums " +
        "up its rated sources: how many lean left, center, and " +
        "right. In the Sources pop up, each rated source wears a " +
        "pill colored by its lean, blue to the left and red to " +
        "the right, deeper the stronger the lean; tap a pill to " +
        "see how that rating was reached. An exclamation mark in " +
        "a story's top line means its reporting is still thin; " +
        "well sourced stories carry no mark.",
      spot: ".lean-bar",
    },
    {
      caption:
        "Good to know. Reading a story never removes it: a story " +
        "leaves only when you dismiss it, and Settings holds " +
        "Restore dismissed stories, with the count, when you " +
        "want them back. Reset, at the top left of the feed, " +
        "returns the view to its defaults and touches nothing " +
        "saved. Anything marked Pro shows greyed and locked " +
        "until your plan includes it; nothing Pro is hidden. " +
        "Your digest arrives on the cadence you chose; when too " +
        "few stories clear your bar it fills from just below it, " +
        "and signed out readers receive no digest, because there " +
        "is no address to send it to.",
      spot: null,
    },
    {
      caption:
        "Last thing, and it is the whole habit. In list view, " +
        "swipe right to save a story, right again to let it go, " +
        "and left to dismiss. In card view, sideways only moves " +
        "between stories: double tap saves, swipe down " +
        "dismisses, swipe up opens the story, and the deck's " +
        "last card offers stories below your bar. Try a gesture " +
        "on this one. It counts as read, like any story you " +
        "practice on.",
      spot: null,
    },
  ];

  var bar = null;
  var lesson = 0;
  var practiceCard = null;
  var watchTimer = null;

  function buildBar() {
    bar = el("div", "intro-bar");
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", "Tutorial");
    bar.appendChild(el("p", "intro-bar-caption"));
    var dots = el("div", "intro-dots");
    LESSONS.forEach(function () {
      var d = el("span", "intro-dot");
      d.setAttribute("aria-hidden", "true");
      dots.appendChild(d);
    });
    bar.appendChild(dots);
    var nav = el("div", "intro-nav");
    var back = el("button", "intro-quiet", "Back");
    back.type = "button";
    back.addEventListener("click", function () {
      if (lesson === 0) backToOrient();
      else {
        lesson -= 1;
        showLesson();
      }
    });
    nav.appendChild(back);
    var skip = el("button", "intro-quiet", "Skip");
    skip.type = "button";
    skip.addEventListener("click", finishLessons);
    nav.appendChild(skip);
    var next = el("button", "intro-primary", "Next");
    next.type = "button";
    next.setAttribute("data-lesson-next", "");
    next.addEventListener("click", function () {
      if (lesson === LESSONS.length - 1) finishLessons();
      else {
        lesson += 1;
        showLesson();
      }
    });
    nav.appendChild(next);
    bar.appendChild(nav);
  }

  function clearFeedSpots() {
    if (!practiceCard) return;
    practiceCard.classList.remove("intro-spot");
    practiceCard.querySelectorAll(".intro-spot").forEach(function (n) {
      n.classList.remove("intro-spot");
    });
  }

  function startWatch() {
    stopWatch();
    watchTimer = setInterval(function () {
      if (practiceCard && !practiceCard.isConnected) finishLessons();
    }, 350);
  }

  function stopWatch() {
    if (watchTimer) clearInterval(watchTimer);
    watchTimer = null;
  }

  function showLesson() {
    if (!practiceCard || !practiceCard.isConnected) {
      finishLessons();
      return;
    }
    var info = LESSONS[lesson];
    bar.querySelector(".intro-bar-caption").textContent = info.caption;
    clearFeedSpots();
    var target = info.spot
      ? practiceCard.querySelector(info.spot)
      : practiceCard;
    if (target) target.classList.add("intro-spot");
    bar.querySelectorAll(".intro-dot").forEach(function (d, i) {
      d.classList.toggle("intro-dot-on", i === lesson);
    });
    bar.querySelector("[data-lesson-next]").textContent =
      lesson === LESSONS.length - 1 ? "Start reading" : "Next";
    practiceCard.scrollIntoView({ block: "center" });
    // On the practice lesson the swipe itself is the teacher:
    // when the card leaves, by swipe, button, or subject tap,
    // the lessons are done.
    if (lesson === LESSONS.length - 1) startWatch();
    else stopWatch();
  }

  function startFeedLessons() {
    var feed = window.EssentialistFeed;
    if (!feed || !document.getElementById("feed-list")) {
      close();
      return;
    }
    hideOverlay();
    var tries = 0;
    var attempt = function () {
      // Wait for the feed's own first render, so the practice
      // card is not wiped by it; a genuinely empty feed settles
      // after a few tries and the card goes in anyway.
      var settled =
        document.querySelector("#feed-list .card") || tries >= 8;
      if (!settled) {
        tries += 1;
        setTimeout(attempt, 300);
        return;
      }
      practiceCard = feed.insertPracticeCard(practiceEvent());
      if (!practiceCard) {
        markIntroSeen(); // nowhere to teach; never nag
        return;
      }
      if (!bar) buildBar();
      if (!bar.isConnected) document.body.appendChild(bar);
      bar.hidden = false;
      lesson = 0;
      showLesson();
    };
    attempt();
  }

  function backToOrient() {
    stopWatch();
    clearFeedSpots();
    if (bar) bar.hidden = true;
    if (window.EssentialistFeed)
      window.EssentialistFeed.removePracticeCard();
    practiceCard = null;
    if (!overlay) build();
    if (!overlay.isConnected) document.body.appendChild(overlay);
    overlay.hidden = false;
    document.body.classList.add("intro-open");
    step = "orient";
    showStep();
  }

  function finishLessons() {
    stopWatch();
    clearFeedSpots();
    if (bar) bar.hidden = true;
    if (window.EssentialistFeed)
      window.EssentialistFeed.removePracticeCard();
    practiceCard = null;
    markIntroSeen();
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-intro-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        // The introduction runs where its steps live (iteration
        // 21, owner found defect): its lessons point at the
        // feed's own controls, so launching it from any other
        // page goes to the feed first and starts it there. The
        // overlay never describes a control that is not on the
        // screen in front of the reader.
        if (!document.getElementById("feed-list")) {
          try {
            sessionStorage.setItem("intro_autostart", "1");
          } catch (e) { /* storage unavailable */ }
          window.location.href = "index.html";
          return;
        }
        open();
      });
    });
    // Arriving from another page's launch: start the tour here,
    // on the feed it describes.
    var autostart = false;
    try {
      autostart = sessionStorage.getItem("intro_autostart") === "1";
      if (autostart) sessionStorage.removeItem("intro_autostart");
    } catch (e) { /* storage unavailable */ }
    if (autostart && document.getElementById("feed-list")) {
      open();
      return;
    }
    // A first run opens on the introduction, on the feed, before
    // anything else asks for the reader's attention.
    if (!introSeen() && document.getElementById("feed-list")) open();
  });

  window.Intro = { open: open, close: close };
})();
