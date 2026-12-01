// "What the feed saw" on the How scoring works page: the latest run's
// counts, straight from data/stats.json, which the pipeline emits next
// to feed.json on every run. Plain text and numbers only. If the file
// is missing or unreadable, the section simply never appears.
(function () {
  "use strict";

  var cfg = window.AppConfig || {};
  var STATS_URL = cfg.STATS_URL || "data/stats.json";

  function el(tag, text) {
    var node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  }

  function stories(count) {
    return count === 1 ? "1 story" : count + " stories";
  }

  function formatDay(iso) {
    var d = new Date(Date.parse(iso));
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function render(data) {
    var section = document.getElementById("feed-stats");
    var host = document.getElementById("stats-content");
    if (!section || !host) return;
    if (!Array.isArray(data.domains) || !Array.isArray(data.feeds)) return;

    var bar = data.default_bar;
    var totals = data.totals || {};
    var publishedTotal =
      typeof totals.events_published === "number"
        ? totals.events_published
        : data.domains.reduce(function (sum, d) {
            return sum + (d.events_published || 0);
          }, 0);
    var aboveTotal =
      typeof totals.above_bar === "number"
        ? totals.above_bar
        : data.domains.reduce(function (sum, d) {
            return sum + (d.above_bar || 0);
          }, 0);

    // The counts below describe one pipeline run: everything it
    // published, whatever the age of the stories. The feed view counts
    // only the window chosen there, so its number is usually smaller;
    // the copy says so, so the two never read as contradicting. The
    // raw items the run read stay out of the reader facing lines: that
    // is machinery, not reassurance.
    var runDay = data.generated_at ? formatDay(data.generated_at) : null;
    var intro =
      "In the most recent run" +
      (runDay ? ", on " + runDay : "") +
      ", the feed published " +
      stories(publishedTotal) +
      ".";
    if (typeof bar === "number") {
      intro +=
        " " +
        aboveTotal +
        " of them cleared the default bar of " +
        bar.toFixed(1) +
        ". These counts cover the whole run; the feed itself shows " +
        "only the window you choose there, so its count is usually " +
        "smaller. An event counts once in each domain it carries, so " +
        "the domain lines below can add up to more than the total.";
    }
    host.appendChild(el("p", intro));

    // One section per domain, carrying everything the page says
    // about that domain: the story counts in its header, and its
    // sources inside, collapsed until opened, one name per line.
    // The page used to list every domain twice (counts first, then
    // sources by domain) and ran the names together as comma prose;
    // both are gone.
    data.domains.forEach(function (d) {
      var names = data.feeds
        .filter(function (f) {
          return f.domain === d.domain;
        })
        .map(function (f) {
          return f.name;
        });
      var det = document.createElement("details");
      det.className = "stats-domain";
      var sum = document.createElement("summary");
      var name = el("strong", d.domain);
      sum.appendChild(name);
      sum.appendChild(
        document.createTextNode(
          " — " +
            stories(d.events_published || 0) +
            " published · " +
            (d.above_bar || 0) +
            " above the bar" +
            (names.length
              ? " · " + names.length + (names.length === 1 ? " source" : " sources")
              : "")
        )
      );
      det.appendChild(sum);
      if (names.length) {
        var listEl = el("ul");
        listEl.className = "stats-source-list";
        names.forEach(function (n) {
          listEl.appendChild(el("li", n));
        });
        det.appendChild(listEl);
      }
      host.appendChild(det);
    });

    section.hidden = false;
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.getElementById("feed-stats")) return;
    fetch(STATS_URL)
      .then(function (response) {
        if (!response.ok) throw new Error("stats unavailable");
        return response.json();
      })
      .then(render)
      .catch(function () {
        /* No stats file: the section does not render. */
      });
  });
})();
