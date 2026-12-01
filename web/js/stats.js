// "What the feed saw" on the How scoring works page: the latest run's
// counts, straight from data/stats.json, which the pipeline emits next
// to feed.json on every run: the run's funnel stages (rendered into
// the explanation's walk as well as counted here), the score
// distribution histogram, and the per domain counts. If the file
// is missing or unreadable, the sections simply never appear.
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

  function num(n) {
    return typeof n === "number" ? n.toLocaleString("en-US") : null;
  }

  // The funnel walk (owner ruling, 2026-11-30): the reduction from
  // thousands of articles to the published events, stage by stage,
  // with the latest run's own count at each stage. The labels name
  // exactly the set each count counts, the same stages the prose
  // above walks in words, so the text, this list, and the
  // histogram below can never describe different sets. Renders
  // only where the page carries the walk's home and the run's
  // stats carry the funnel; older stats files simply leave the
  // prose standing on its own.
  function renderFunnelWalk(data) {
    var host = document.getElementById("funnel-walk");
    if (!host || !data.funnel) return;
    var f = data.funnel;
    var stages = [
      ["Articles read from " + num(f.feeds_read) + " feeds",
        f.items_read],
      ["After duplicate copies were taken out", f.items_after_dedup],
      ["Grouped into events, one per story", f.events_grouped],
      ["Passed the candidate test", f.candidates_eligible],
      ["Taken for the full scoring", f.candidates_taken],
      ["Published to the feed and the archive", f.events_published],
    ];
    var list = el("ul");
    list.className = "funnel-walk";
    stages.forEach(function (stage) {
      var value = num(stage[1]);
      if (value === null) return;
      var item = el("li");
      var count = el("strong", value);
      item.appendChild(count);
      item.appendChild(
        document.createTextNode(" — " + stage[0].toLowerCase())
      );
      list.appendChild(item);
    });
    if (list.children.length) host.appendChild(list);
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

  // The reader's own bar, for the histogram's mark: the stored
  // view inside the seen state is the same record the feed
  // restores (the one the settings persistence keeps true), so
  // the mark sits where their feed actually cuts. Falls back to
  // the run's default bar.
  function readerBar(data) {
    var fallback =
      typeof data.default_bar === "number" ? data.default_bar : 5.5;
    try {
      var F = window.Filters;
      if (!F || !F.restoreView || !F.parseSeenState) return fallback;
      var seen = F.parseSeenState(localStorage.getItem("feed_seen_state"));
      var view = F.restoreView(seen && seen.view, {
        minScore: fallback,
        timeframe: null,
        allDomains: (window.AppConfig || {}).DOMAINS || [],
      });
      return view && typeof view.minScore === "number"
        ? view.minScore
        : fallback;
    } catch (e) {
      return fallback;
    }
  }

  // The honest picture of the filter (iteration 12): a histogram
  // of every event the run scored, by score band, from the run's
  // own band counts, with the reader's bar marked on it and the
  // real counts labeled. Nothing is fitted or smoothed; a curve
  // over a few dozen events would claim a precision the data does
  // not have. Renders nothing when the run carried no band counts.
  function renderHistogram(host, data) {
    var F = window.Filters;
    if (!F || !F.scoreHistogram) return;
    var hist = F.scoreHistogram(data, readerBar(data));
    if (!hist) return;
    var caption =
      "Every event the latest run scored, by score band: " +
      hist.total +
      " in all. Your bar, " +
      hist.bar.toFixed(1) +
      ", is the marked line; the bands at and above it are the " +
      "ones your feed can draw from.";
    var wrap = el("div");
    wrap.className = "histogram-wrap";
    wrap.setAttribute("role", "img");
    wrap.setAttribute("aria-label", caption);
    var chart = el("div");
    chart.className = "histogram";
    hist.bands.forEach(function (band) {
      var col = el("div");
      col.className = "histogram-col";
      var count = el("span", String(band.count));
      count.className = "histogram-count";
      col.appendChild(count);
      var barEl = el("div");
      barEl.className = "histogram-bar";
      barEl.style.height = band.heightPct + "%";
      col.appendChild(barEl);
      var label = el("span", String(Math.round(band.min)));
      label.className = "histogram-band";
      col.appendChild(label);
      chart.appendChild(col);
    });
    var mark = el("div");
    mark.className = "histogram-mark";
    mark.style.left = hist.barPct + "%";
    var markLabel = el("span", "Your bar " + hist.bar.toFixed(1));
    markLabel.className = "histogram-mark-label";
    markLabel.style.textAlign = hist.barAlign;
    mark.appendChild(markLabel);
    chart.appendChild(mark);
    wrap.appendChild(chart);
    var captionEl = el("p", caption);
    captionEl.className = "histogram-caption";
    wrap.appendChild(captionEl);
    host.appendChild(wrap);
  }

  function render(data) {
    var section = document.getElementById("feed-stats");
    var host = document.getElementById("stats-content");
    if (!section || !host) return;
    if (!Array.isArray(data.domains) || !Array.isArray(data.feeds)) return;

    renderFunnelWalk(data);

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
    // the copy says so, so the two never read as contradicting.
    var runDay = data.generated_at ? formatDay(data.generated_at) : null;
    if (typeof bar === "number") {
      // One short line directly under the heading, before anything
      // else: these counts are measured against the default bar, not
      // the reader's own, and a reader landing mid page should not
      // have to carry that down from the intro.
      var barNote = el(
        "p",
        "The counts below use the default bar of " + bar.toFixed(1) + "."
      );
      barNote.className = "stats-bar-note";
      host.appendChild(barNote);
    }
    // The run's facts. When the run carries its funnel, the walk
    // above already states the read and published counts stage by
    // stage, so this section adds only the one count the walk does
    // not carry: how many of the published events cleared the
    // default bar. Without a funnel (older stats), the facts state
    // all three stages of the filter in one breath (owner ruling
    // 2026-11-30): how many items the run read, how many events
    // they covered, and how many of those cleared the bar. The
    // items stage appears only where stats.json carries the count.
    var itemsTotal =
      typeof totals.raw_items === "number" ? totals.raw_items : null;
    if (data.funnel) {
      if (typeof bar === "number") {
        host.appendChild(
          el(
            "p",
            "Of the events the latest run published, " +
              aboveTotal +
              " cleared the default bar of " +
              bar.toFixed(1) +
              "."
          )
        );
      }
    } else {
      var facts =
        "In the most recent run" + (runDay ? ", on " + runDay : "") + ", ";
      if (itemsTotal !== null) {
        facts +=
          itemsTotal.toLocaleString("en-US") +
          (itemsTotal === 1 ? " item was" : " items were") +
          " read, covering " +
          stories(publishedTotal) +
          ".";
      } else {
        facts += "the feed published " + stories(publishedTotal) + ".";
      }
      if (typeof bar === "number") {
        facts +=
          " " +
          aboveTotal +
          " of them cleared the default bar of " +
          bar.toFixed(1) +
          ".";
      }
      host.appendChild(el("p", facts));
    }
    if (typeof bar === "number") {
      // The counting notes ride apart from the facts: which run the
      // counts describe, why the feed's own count differs, how an
      // event in several domains counts, and where the method lives.
      host.appendChild(
        el(
          "p",
          "These counts describe the latest run only. They cover the " +
            "whole run; the feed itself shows only the window you " +
            "choose there, so its count is usually smaller. An event " +
            "counts once in each domain it carries, so the domain " +
            "lines below can add up to more than the total. The method " +
            "behind the scores is explained above, in plain words."
        )
      );
    }

    renderHistogram(host, data);

    // One section per domain, carrying everything the page says
    // about that domain: its story counts in its header, and its
    // sources inside, collapsed until opened, one name per line.
    // The page used to list every domain twice (counts first, then
    // sources by domain) and ran the names together as comma prose;
    // both are gone. The header keeps the domain name on its own
    // line and the counts on the line below, so nothing wraps mid
    // phrase at phone width.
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
      // The subject's name is also a way into reading it: it opens
      // the feed on just this subject (iteration 11, subject
      // reading). The name keeps its strong treatment; the link
      // only answers on hover.
      var strong = el("strong");
      var nameLink = document.createElement("a");
      nameLink.className = "stats-domain-link";
      nameLink.href = "index.html#subject=" + encodeURIComponent(d.domain);
      nameLink.textContent = d.domain;
      strong.appendChild(nameLink);
      sum.appendChild(strong);
      var cleared = d.above_bar || 0;
      var counts =
        stories(d.events_published || 0) +
        " published · " +
        cleared +
        (cleared === 1 ? " clears" : " clear") +
        " the bar";
      if (names.length) {
        counts +=
          " · " +
          names.length +
          (names.length === 1 ? " source followed" : " sources followed");
      }
      var countsEl = document.createElement("span");
      countsEl.className = "stats-domain-counts";
      countsEl.textContent = counts;
      sum.appendChild(countsEl);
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
