// The per outlet breakdown view (iteration 16): "Why this
// rating?", the settled design's section 7 surface. Two hosts:
//
//   bias.html carries #bias-breakdown and renders one outlet's
//   breakdown, addressed by feed id (?outlet=reuters): the
//   verdict, each rater's own call with its cited reasons, how
//   the aggregate was reached, and the underlying evidence. With
//   no outlet named, it renders the rated outlets list instead,
//   so the page still answers a bare link honestly.
//
//   about.html (the Scoring page) carries #bias-outlets and
//   renders the same list there, so a reader can browse any
//   outlet's breakdown without finding a story it covered first.
//
// All decision logic lives in bias.js (breakdownView,
// ratedOutlets); this file only fetches and builds DOM. The
// breakdown files are static, published beside the ratings file;
// a missing or malformed file leaves a plain message, never a
// guess. The ratings are our own panel's work and the copy here
// names no outside ratings source (the no outside names ruling).
(function () {
  "use strict";

  var cfg = window.AppConfig || {};
  var RATINGS_URL = cfg.BIAS_RATINGS_URL || "data/bias-ratings.json";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatDay(iso) {
    var d = new Date(Date.parse(iso));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  // The rated outlets list: one quiet row per outlet, its word
  // and agreement state, the whole row the link to its breakdown.
  function renderOutletsList(host, data) {
    var BL = window.BiasLogic;
    if (!BL) return;
    var outlets = BL.ratedOutlets(data);
    if (!outlets.length) return;
    var list = el("ul", "bias-outlets");
    outlets.forEach(function (o) {
      var li = el("li");
      var a = el("a", "bias-outlet-link");
      a.href = o.url;
      a.appendChild(el("span", "bias-outlet-name", o.outlet));
      // A provisional rating (owner ruling, 2026-12-03) is
      // marked in yellow and carries the word Provisional, in
      // the list as on every other surface.
      var provisional = o.status === "provisional";
      a.appendChild(
        el(
          "span",
          "bias-outlet-rating" + (provisional ? " provisional" : ""),
          provisional ? o.rating + " · Provisional" : o.rating
        )
      );
      li.appendChild(a);
      list.appendChild(li);
    });
    host.appendChild(list);
  }

  function renderBreakdown(host, view) {
    host.textContent = "";

    // 1. The verdict: the aggregate label, the agreement state,
    // the country frame, the opinion note where one exists, and
    // when the outlet was last rated.
    var verdict = el("p", "breakdown-verdict");
    verdict.appendChild(
      el("span", "breakdown-outlet", view.outlet)
    );
    verdict.appendChild(document.createTextNode(" · " + view.rating));
    // A provisional verdict (owner ruling, 2026-12-03) carries
    // its yellow tag in the verdict line itself, with the plain
    // language explanation under it (added below, with the
    // agreement lines).
    if (view.status === "provisional") {
      verdict.appendChild(el("span", "provisional-tag", "Provisional"));
    }
    host.appendChild(verdict);
    // The agreement, in plain words with its one line
    // explanation (iteration 21, owner ruling): this page is
    // the one public surface where agreement appears at all,
    // and it never appears as the bare internal word.
    var BL2 = window.BiasLogic;
    if (BL2) {
      var phrase = BL2.agreementPhrase(view.agreement);
      if (phrase) host.appendChild(el("p", "breakdown-agreement", phrase + "."));
      var note = BL2.agreementNote(
        view.agreement,
        view.raters.map(function (r) { return r.rating; })
      );
      if (note) host.appendChild(el("p", "breakdown-agreement-note", note));
      // An Apolitical verdict carries its own explanation in
      // place of a scale position (owner ruling, 2026-12-02):
      // what the word means, stated where the rating is shown.
      if (view.rating === "Apolitical") {
        host.appendChild(
          el("p", "breakdown-agreement-note", BL2.apoliticalNote())
        );
      }
      // A provisional verdict (owner ruling, 2026-12-03)
      // carries its explanation in the same place: what the
      // mark means and why this finding is published unsettled.
      if (view.status === "provisional") {
        host.appendChild(
          el("p", "breakdown-provisional", BL2.provisionalNote(view.agreement))
        );
      }
    }
    var meta = [];
    if (view.countryFrame) meta.push("Rated in the frame of " + view.countryFrame + ".");
    if (view.dateRated) {
      meta.push(
        "Last rated " +
          formatDay(view.dateRated) +
          (view.cycle ? " (rating cycle " + view.cycle + ")" : "") +
          "."
      );
    }
    if (meta.length) host.appendChild(el("p", "breakdown-meta", meta.join(" ")));
    if (view.opinionNote) {
      host.appendChild(el("h2", null, "News and opinion"));
      host.appendChild(el("p", null, view.opinionNote));
    }

    // 2. Each rater's call: its own label and confidence, with
    // its cited reasons. Round two entries are marked as such.
    if (view.raters.length) {
      host.appendChild(el("h2", null, "What each rater found"));
      view.raters.forEach(function (r) {
        var block = el("div", "breakdown-rater");
        var head =
          r.model +
          " · " +
          r.rating +
          (r.confidence ? " · " + r.confidence + " confidence" : "") +
          (r.round && r.round > 1 ? " · second round" : "");
        block.appendChild(el("h3", "breakdown-rater-name", head));
        var ul = el("ul");
        r.reasons.forEach(function (reason) {
          ul.appendChild(el("li", null, reason));
        });
        block.appendChild(ul);
        host.appendChild(block);
      });
    }

    // 3. How the aggregate was reached, in the record's own
    // plain sentence.
    if (view.aggregation) {
      host.appendChild(el("h2", null, "How the rating was reached"));
      host.appendChild(el("p", null, view.aggregation));
    }

    // 4. The underlying data: the evidence the panel worked
    // from, in plain sections.
    if (view.evidence.length) {
      host.appendChild(el("h2", null, "The evidence behind it"));
      view.evidence.forEach(function (section) {
        host.appendChild(el("h3", null, section.title));
        host.appendChild(el("p", null, section.text));
      });
    }

    host.appendChild(
      el(
        "p",
        "breakdown-method",
        view.rating === "Apolitical"
          ? "Rated by our panel from the outlet's own recent " +
              "output. Where that output is overwhelmingly not " +
              "about politics, the finding is published as " +
              "Apolitical rather than as a position on the scale. " +
              "Ratings are re-run on a regular cycle. The method " +
              "is described on the Scoring page."
          : "Rated by our panel: AI models rated this outlet " +
              "independently from the same evidence pack, and the " +
              "published rating is the panel median. Ratings are " +
              "re-run on a regular cycle. The method is described on " +
              "the Scoring page."
      )
    );
  }

  function renderMissing(host, outletParam) {
    host.textContent = "";
    host.appendChild(
      el(
        "p",
        "breakdown-status",
        outletParam
          ? "No breakdown is published for that outlet yet. An " +
              "outlet shows a rating only once our panel has rated " +
              "it, and an unrated outlet shows nothing."
          : "The breakdown could not be loaded."
      )
    );
    var back = el("p");
    var a = el("a", null, "See every rated outlet");
    a.href = "bias.html";
    back.appendChild(a);
    host.appendChild(back);
  }

  var breakdownHost = document.getElementById("bias-breakdown");
  if (breakdownHost) {
    var param = null;
    try {
      param = new URLSearchParams(window.location.search).get("outlet");
    } catch (e) {
      param = null;
    }
    var BL = window.BiasLogic;
    var url = BL ? BL.breakdownUrl(param) : null;
    if (!url) {
      // No outlet named (or a name that cannot be a feed id):
      // the rated outlets list is this page's index.
      breakdownHost.textContent = "";
      breakdownHost.appendChild(
        el(
          "p",
          null,
          "Every outlet our panel has rated so far, with the " +
            "full breakdown of how each rating was decided. Most " +
            "outlets are not rated yet; an unrated outlet shows " +
            "nothing, here or on its stories."
        )
      );
      breakdownHost.appendChild(
        el(
          "p",
          null,
          "Ratings marked Provisional, shown in yellow, rest on " +
            "one rater's call, or on raters who disagreed: they " +
            "are published as provisional until a fuller panel " +
            "round settles them."
        )
      );
      fetchJson(RATINGS_URL)
        .then(function (data) {
          renderOutletsList(breakdownHost, data);
        })
        .catch(function () {
          renderMissing(breakdownHost, null);
        });
    } else {
      fetchJson("data/bias-breakdowns/" + param + ".json")
        .then(function (data) {
          var view = BL.breakdownView(data);
          if (!view || view.feedId !== param) {
            renderMissing(breakdownHost, param);
            return;
          }
          document.title =
            view.outlet + " · " + view.rating + " — Why this rating?";
          renderBreakdown(breakdownHost, view);
        })
        .catch(function () {
          renderMissing(breakdownHost, param);
        });
    }
  }

  var outletsHost = document.getElementById("bias-outlets");
  if (outletsHost) {
    fetchJson(RATINGS_URL)
      .then(function (data) {
        renderOutletsList(outletsHost, data);
      })
      .catch(function () {
        /* no ratings file, no list; the page stands */
      });
  }
})();
