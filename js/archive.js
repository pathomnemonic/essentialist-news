// Archive view: browse past digests by date from the static archive
// index, then read that day's events (same cards as the feed).
//
// The archive is free, all of it (owner ruling, 2026-11-30,
// 10:49 PM): depth based monetization was rejected, so every day
// opens for everyone and the search box is never locked, signed in
// or not.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var C = window.Cards;

  // The panel bias ratings (iteration 15): the archive's cards
  // are the feed's cards, so they carry the same rating surfaces.
  // Loaded on its own path at startup; a day opened before the
  // ratings land simply shows none, and later days show them.
  var biasIndex = null;

  function loadBias() {
    if (!window.BiasLogic || !cfg.BIAS_RATINGS_URL) return;
    fetch(cfg.BIAS_RATINGS_URL)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (data) biasIndex = window.BiasLogic.buildIndex(data);
      })
      .catch(function () {
        /* no ratings file, no bias surfaces; the archive stands */
      });
  }

  function renderDay(day) {
    var main = document.getElementById("archive-day");
    main.textContent = "";
    main.appendChild(C.el("h2", null, C.formatDate(day.date)));
    if (day.fixture)
      main.appendChild(
        C.el("p", "fixture-note", "Demonstration data (fixture).")
      );
    if (day.funnel)
      // The day's full judged record, in one plain line (owner's
      // archive definition, 2026-11-30): everything scored that day,
      // with the day's funnel counts and the neutral reference bar.
      main.appendChild(
        C.el(
          "p",
          "archive-funnel-note",
          "Everything the pipeline scored this day: " +
            day.funnel.items_read.toLocaleString("en-US") +
            " items read, " +
            day.funnel.events_scored +
            " events scored, " +
            day.funnel.above_bar +
            " cleared a " +
            day.funnel.bar.toFixed(1) +
            " bar."
        )
      );
    window.Filters.sortForFeed(day.events || []).forEach(function (ev) {
      // The same relative time as the feed: inside a day it reads
      // naturally (the day heading already carries the date), and
      // older days fall back to the date on their own.
      main.appendChild(
        C.eventCard(ev, { now: Date.now(), biasIndex: biasIndex })
      );
    });
    main.scrollIntoView();
  }

  function renderSearchResults(query, events) {
    var main = document.getElementById("archive-day");
    main.textContent = "";
    main.appendChild(
      C.el("h2", null, events.length + " matching " +
        (events.length === 1 ? "story" : "stories"))
    );
    if (!events.length) {
      main.appendChild(
        C.el("p", "fixture-note", "Nothing in the archive matches that search.")
      );
      return;
    }
    window.Filters.sortForFeed(events).forEach(function (ev) {
      main.appendChild(
        C.eventCard(ev, { now: Date.now(), biasIndex: biasIndex })
      );
    });
  }

  var indexCache = null;

  function searchArchive(query) {
    var q = query.trim().toLowerCase();
    if (!q || !indexCache) return;
    Promise.all(
      indexCache.map(function (entry) {
        return fetch(entry.file)
          .then(function (r) { return r.json(); })
          .catch(function () { return null; });
      })
    ).then(function (days) {
      var found = [];
      days.forEach(function (day) {
        if (!day) return;
        (day.events || []).forEach(function (ev) {
          var text = (ev.headline + " " + (ev.consensus_summary || "")).toLowerCase();
          if (text.indexOf(q) !== -1) found.push(ev);
        });
      });
      renderSearchResults(query, found);
    });
  }

  function buildList() {
    var list = document.getElementById("archive-list");
    if (!list) return;
    list.textContent = "";
    fetch(cfg.ARCHIVE_INDEX_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("archive index fetch failed");
        return r.json();
      })
      .then(function (index) {
        indexCache = index;
        var minDays = cfg.ARCHIVE_MIN_DAYS || 0;
        if (index.length < minDays && !/[?&]all\b/.test(location.search)) {
          var search = document.querySelector(".archive-search");
          if (search) search.hidden = true;
          list.appendChild(
            C.el(
              "li",
              "archive-funnel-note",
              "The archive opens when it holds " + minDays +
                " days of record. It holds " + index.length +
                " so far. Until then, today's stories are on the main page."
            )
          );
          return;
        }
        if (!index.length) {
          list.appendChild(
            C.el("li", null, "No days in the archive yet.")
          );
          return;
        }
        // What the archive is, in one plain line (owner's archive
        // definition, 2026-11-30): the full judged record, not a
        // highlights reel.
        list.appendChild(
          C.el(
            "li",
            "archive-funnel-note",
            "Every event the pipeline scored, day by day, at every " +
              "score: the full judged record."
          )
        );
        index.forEach(function (entry) {
          var li = C.el("li");
          var btn = C.el(
            "button",
            "archive-day-button",
            C.formatDate(entry.date) +
              " — " +
              entry.story_count +
              (entry.story_count === 1 ? " story" : " stories")
          );
          btn.type = "button";
          btn.addEventListener("click", function () {
            fetch(entry.file)
              .then(function (r) {
                return r.json();
              })
              .then(renderDay);
          });
          li.appendChild(btn);
          list.appendChild(li);
        });
      })
      .catch(function () {
        list.appendChild(
          C.el("li", null, "The archive could not be loaded.")
        );
      });
  }

  function init() {
    loadBias();
    buildList();
    var input = document.getElementById("archive-search-input");
    if (input) {
      var timer = null;
      input.addEventListener("input", function () {
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () { searchArchive(input.value); }, 300);
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
