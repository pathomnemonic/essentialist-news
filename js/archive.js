// Archive view: browse past digests by date from the static archive
// index, then read that day's events (same cards as the feed).
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var C = window.Cards;

  function renderDay(day) {
    var main = document.getElementById("archive-day");
    main.textContent = "";
    main.appendChild(C.el("h2", null, C.formatDate(day.date)));
    if (day.fixture)
      main.appendChild(
        C.el("p", "fixture-note", "Demonstration data (fixture).")
      );
    window.Filters.sortForFeed(day.events || []).forEach(function (ev) {
      // The same relative time as the feed: inside a day it reads
      // naturally (the day heading already carries the date), and
      // older days fall back to the date on their own.
      main.appendChild(C.eventCard(ev, { now: Date.now() }));
    });
    main.scrollIntoView();
  }

  function init() {
    var list = document.getElementById("archive-list");
    fetch(cfg.ARCHIVE_INDEX_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("archive index fetch failed");
        return r.json();
      })
      .then(function (index) {
        if (!index.length) {
          list.appendChild(
            C.el("li", null, "No past digests yet.")
          );
          return;
        }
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

  document.addEventListener("DOMContentLoaded", init);
})();
