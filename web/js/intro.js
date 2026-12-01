// The introduction (iteration 12, owner direction 2026-11-30): a
// first run opens here, on a zen screen, before the feed. The word
// Welcome arrives slowly; a short spiel says what the app is; then
// a hands on tutorial on one real story: the significance score,
// expanding the card to its sources and where they differ, and the
// gestures, swipe right to save, swipe left to dismiss. After the
// first run it stays reachable from the menu and from Settings.
// The seen state lives in the same on device store as the rest of
// the reader's state.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var F = window.Filters;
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

  // The tutorial's save is a real save: it writes the same store
  // the feed writes, so a story saved in the tutorial is waiting
  // in the Saved view afterward, as the caption promises.
  function toggleSavedStory(ev) {
    var stories = [];
    try {
      stories = F.parseSavedStories(localStorage.getItem(cfg.SAVED_KEY));
    } catch (e) {
      stories = [];
    }
    var isSaved = F.savedIds(stories).indexOf(ev.id) !== -1;
    stories = isSaved
      ? F.removeSavedStory(stories, ev.id)
      : F.upsertSavedStory(stories, ev);
    try {
      localStorage.setItem(cfg.SAVED_KEY, JSON.stringify(stories));
    } catch (e) {
      /* ignore */
    }
    return !isSaved;
  }

  var overlay = null;
  var lastFocus = null;
  var step = "welcome";
  var substep = 0; // tutorial: 0 score, 1 expand, 2 gestures
  var demoEvent = null;
  var demoCard = null;

  var SUBSTEPS = [
    {
      caption:
        "Every story carries a significance score, judged against a " +
        "fixed rubric: how much of the world it touches, and how long " +
        "its effects last. Your bar decides what reaches you; this " +
        "story cleared it.",
      spot: ".score-line",
    },
    {
      caption:
        "Tap the arrow at the foot of the card. The story opens: a " +
        "longer telling, every source behind it, and, where the " +
        "sources disagree, a plain note of where they differ.",
      spot: ".card-expand",
    },
    {
      caption:
        "Swipe right on a story to save it for later; it waits under " +
        "Saved in the menu. Swipe left to dismiss it from your feed. " +
        "The Save and Dismiss buttons do the same, and on this card " +
        "both are live: try them.",
      spot: ".card-actions",
    },
  ];

  function el(tag, className, text) {
    return C.el(tag, className, text);
  }

  function showStep() {
    overlay.querySelectorAll(".intro-step").forEach(function (s) {
      s.hidden = s.getAttribute("data-step") !== step;
    });
    if (step === "tutorial") showSubstep();
  }

  function clearSpots() {
    if (!demoCard) return;
    demoCard.querySelectorAll(".intro-spot").forEach(function (n) {
      n.classList.remove("intro-spot");
    });
  }

  function showSubstep() {
    var info = SUBSTEPS[substep];
    var caption = overlay.querySelector(".intro-caption");
    if (caption) caption.textContent = info.caption;
    clearSpots();
    if (demoCard) {
      var target = demoCard.querySelector(info.spot);
      if (target) target.classList.add("intro-spot");
    }
    overlay.querySelectorAll(".intro-dot").forEach(function (d, i) {
      d.classList.toggle("intro-dot-on", i === substep);
    });
    var next = overlay.querySelector("[data-intro-next]");
    if (next)
      next.textContent =
        substep === SUBSTEPS.length - 1 ? "Start reading" : "Next";
    var back = overlay.querySelector("[data-intro-back]");
    if (back) back.textContent = substep === 0 ? "Back" : "Back";
  }

  function buildDemo() {
    var host = overlay.querySelector(".intro-demo");
    if (!host || demoCard) return;
    fetch(cfg.FEED_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("feed fetch failed");
        return r.json();
      })
      .then(function (feed) {
        var events = feed.events || [];
        if (!events.length) throw new Error("empty feed");
        // The score caption says this story cleared the bar, so
        // the stage holds one that did: the first event at or
        // above the default bar, else the feed's first event.
        demoEvent =
          events.filter(function (e) {
            return e.composite >= cfg.DEFAULT_MIN_SCORE;
          })[0] || events[0];
        demoCard = C.eventCard(demoEvent, {
          now: Date.now(),
          onSave: function (ev) {
            var saved = toggleSavedStory(ev);
            C.setSavedState(demoCard, saved);
            var caption = overlay.querySelector(".intro-caption");
            if (caption && substep === 2) {
              caption.textContent = saved
                ? "Saved. It waits for you under Saved in the menu. " +
                  "Swipe left, or tap Dismiss, and the story leaves " +
                  "the feed instead."
                : SUBSTEPS[2].caption;
            }
          },
          onDismiss: function () {
            // A dismissal in the tutorial is rehearsed, not real:
            // the story steps off the stage and comes back, so the
            // gesture can be practiced without losing the feed's
            // lead story to a first run experiment.
            var caption = overlay.querySelector(".intro-caption");
            if (caption)
              caption.textContent =
                "In the feed, that story is gone. Here it comes " +
                "back, so you can keep practicing.";
            demoCard.classList.add("intro-gone");
            setTimeout(function () {
              demoCard.classList.remove("intro-gone");
            }, 1100);
          },
        });
        host.appendChild(demoCard);
        C.attachSwipe(demoCard, {
          onSwipeSave: function () {
            var saved = toggleSavedStory(demoEvent);
            C.setSavedState(demoCard, saved);
          },
          onSwipeDismiss: function () {
            var caption = overlay.querySelector(".intro-caption");
            if (caption)
              caption.textContent =
                "In the feed, that story is gone. Here it stays " +
                "on the stage, so you can keep practicing.";
          },
        });
        showSubstep();
      })
      .catch(function () {
        host.appendChild(
          el(
            "p",
            "intro-nofeed",
            "The tutorial practices on a real story from the feed; " +
              "it will be here when the feed can load."
          )
        );
      });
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
    welcome.appendChild(
      el("p", "intro-sub", "to " + cfg.PRODUCT_NAME)
    );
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
        "Most news is noise: thousands of items a day, and almost " +
          "none of it will matter in a month."
      )
    );
    spiel.appendChild(
      el(
        "p",
        "intro-line",
        "This app reads them so you do not have to. It groups the " +
          "reports of each event, scores the event for significance, " +
          "and shows you only what clears your bar."
      )
    );
    spiel.appendChild(
      el(
        "p",
        "intro-line",
        "A quiet day here is a true one: when nothing significant " +
          "happened, the feed says so, and gives you the time back."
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
    var toTutorial = el("button", "intro-primary", "See how it works");
    toTutorial.type = "button";
    toTutorial.addEventListener("click", function () {
      step = "tutorial";
      substep = 0;
      showStep();
      buildDemo();
    });
    spielNav.appendChild(toTutorial);
    spiel.appendChild(spielNav);
    stage.appendChild(spiel);

    // The tutorial: one real story on a stage, three captions.
    var tutorial = el("section", "intro-step intro-tutorial");
    tutorial.setAttribute("data-step", "tutorial");
    tutorial.hidden = true;
    tutorial.appendChild(el("p", "intro-caption"));
    tutorial.appendChild(el("div", "intro-demo"));
    var dots = el("div", "intro-dots");
    SUBSTEPS.forEach(function () {
      var d = el("span", "intro-dot");
      d.setAttribute("aria-hidden", "true");
      dots.appendChild(d);
    });
    tutorial.appendChild(dots);
    var tutNav = el("div", "intro-nav");
    var tutBack = el("button", "intro-quiet", "Back");
    tutBack.type = "button";
    tutBack.setAttribute("data-intro-back", "");
    tutBack.addEventListener("click", function () {
      if (substep === 0) {
        step = "spiel";
        showStep();
      } else {
        substep -= 1;
        showSubstep();
      }
    });
    tutNav.appendChild(tutBack);
    var tutNext = el("button", "intro-primary", "Next");
    tutNext.type = "button";
    tutNext.setAttribute("data-intro-next", "");
    tutNext.addEventListener("click", function () {
      if (substep === SUBSTEPS.length - 1) {
        close();
      } else {
        substep += 1;
        showSubstep();
      }
    });
    tutNav.appendChild(tutNext);
    tutorial.appendChild(tutNav);
    stage.appendChild(tutorial);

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
    substep = 0;
    overlay.hidden = false;
    document.body.classList.add("intro-open");
    showStep();
    var begin = overlay.querySelector(".intro-welcome .intro-primary");
    if (begin) begin.focus();
  }

  function close() {
    if (!overlay) return;
    overlay.hidden = true;
    document.body.classList.remove("intro-open");
    markIntroSeen();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("[data-intro-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        open();
      });
    });
    // A first run opens on the introduction, on the feed, before
    // anything else asks for the reader's attention.
    if (!introSeen() && document.getElementById("feed-list")) open();
  });

  window.Intro = { open: open, close: close };
})();
