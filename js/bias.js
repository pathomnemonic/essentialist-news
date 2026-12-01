// Pure logic for the panel bias ratings (iteration 15). No DOM, no
// network: every function takes plain data and returns plain data,
// so the same file runs in the browser and under `node --test`.
// The DOM wiring lives in cards.js (the labels and the coverage
// bar) and app.js (loading the ratings file, the Filters control).
//
// The ratings themselves are our own panel's work (owner ruling,
// 2026-11-30, 10:53 PM MST): three AI models rated each outlet
// independently from the same evidence pack, on a nine point scale
// from Strong Left (position -4) to Strong Right (position +4);
// the published rating is the panel median, and every rating
// carries its agreement state (Agreed, Near, or Split). The data
// file is web/data/bias-ratings.json, hand refreshed on the
// quarterly cycle; it is keyed by feed id, and each record names
// the outlet in the form the feed data uses. No outside ratings
// source is named anywhere a reader can see (the no outside names
// ruling, 2026-11-30, 10:59 PM MST): the ratings read as our own
// work because they are.
//
// An outlet the panel has not rated shows nothing: no placeholder,
// no guess, no inherited rating from a parent brand.
(function (global) {
  "use strict";

  // Outlet names arrive in two shapes: the ratings file's display
  // names ("The Guardian", "BBC News") and the feed data's source
  // names, which are the same words in almost every case but are
  // matched loosely on purpose: case, a leading "The", and
  // punctuation never decide a match, so "the guardian" and
  // "The Guardian" are one outlet, while "Guardian Australia"
  // stays a different, unrated outlet.
  function normalizeOutletName(name) {
    var text = String(name == null ? "" : name).toLowerCase();
    text = text.replace(/[^a-z0-9]+/g, " ").trim();
    if (text.indexOf("the ") === 0) text = text.slice(4);
    return text.replace(/\s+/g, " ");
  }

  // The lookup the surfaces read: normalized outlet name to the
  // rating record, carrying only what a reader facing surface
  // needs (the word, the position, the agreement state, the
  // outlet's own name). Malformed records are dropped whole: a
  // rating without its word, its position, or its agreement state
  // is not a rating a surface may show.
  function buildIndex(data) {
    var byName = {};
    var ratings = (data && data.ratings) || {};
    Object.keys(ratings).forEach(function (feedId) {
      var rec = ratings[feedId];
      if (!rec || typeof rec !== "object") return;
      if (typeof rec.outlet !== "string" || !rec.outlet) return;
      if (typeof rec.rating !== "string" || !rec.rating) return;
      if (typeof rec.position !== "number" || !isFinite(rec.position)) return;
      if (typeof rec.agreement !== "string" || !rec.agreement) return;
      byName[normalizeOutletName(rec.outlet)] = {
        feedId: feedId,
        outlet: rec.outlet,
        rating: rec.rating,
        position: rec.position,
        agreement: rec.agreement,
      };
    });
    return { byName: byName };
  }

  function ratingFor(index, outletName) {
    if (!index || !index.byName) return null;
    return index.byName[normalizeOutletName(outletName)] || null;
  }

  // The story's lead outlet: the source of the pipeline's primary
  // link (the representative item, the same link the headline
  // opens and the sources list orders first). Without a primary
  // link, the first named source stands in; without any source at
  // all there is no lead outlet and the card shows nothing.
  function primaryOutletName(ev) {
    if (!ev) return null;
    var links = ev.links || [];
    for (var i = 0; i < links.length; i++) {
      if (links[i] && links[i].url === ev.primary_link && links[i].source) {
        return links[i].source;
      }
    }
    if (Array.isArray(ev.sources) && ev.sources.length) return ev.sources[0];
    if (links.length && links[0] && links[0].source) return links[0].source;
    return null;
  }

  function primaryRating(index, ev) {
    var name = primaryOutletName(ev);
    return name ? ratingFor(index, name) : null;
  }

  // The three bands the Filters control and the coverage bar fold
  // the nine points into: every negative position is the left,
  // zero is the center, every positive position is the right.
  function bandOf(position) {
    if (typeof position !== "number" || !isFinite(position)) return null;
    if (position < 0) return "left";
    if (position > 0) return "right";
    return "center";
  }

  function primaryBand(index, ev) {
    var entry = primaryRating(index, ev);
    return entry ? bandOf(entry.position) : null;
  }

  // The card face's line for the lead outlet, quiet and factual:
  // the outlet, its rating word, and how much the panel agreed.
  // "Lead source Reuters · Center · Agreed". Null when the lead
  // outlet is unrated: the face then carries nothing.
  function faceBiasText(entry) {
    if (!entry) return null;
    return (
      "Lead source " + entry.outlet + " · " + entry.rating + " · " + entry.agreement
    );
  }

  // The label beside one outlet's name in the expansion's Sources
  // list: the rating word, with the agreement state where it is
  // not Agreed (the settled design: agreement rides along only
  // when it says something beyond the plain case).
  function sourceBiasLabel(entry) {
    if (!entry) return null;
    if (entry.agreement === "Agreed") return entry.rating;
    return entry.rating + " · " + entry.agreement;
  }

  // The story's rated outlets, one per outlet, in the order the
  // card's own source list shows them (the caller passes the
  // names in that order). Unrated names are skipped whole.
  function ratedSources(index, outletNames) {
    var seen = {};
    var out = [];
    (outletNames || []).forEach(function (name) {
      var key = normalizeOutletName(name);
      if (!key || seen[key]) return;
      seen[key] = true;
      var entry = ratingFor(index, name);
      if (entry) out.push(entry);
    });
    return out;
  }

  // The coverage model for the slim bar at the top of the Sources
  // section (the settled design): the Left, Center, and Right
  // shares of the story's rated sources, per outlet, unweighted.
  // Shown only when at least 3 rated sources cover the story;
  // below that the shares would pretend to a pattern two outlets
  // cannot make. One sided when one side holds at least 70
  // percent of the rated coverage and the opposite side at most
  // 10 percent. Returns null when the bar should not appear.
  var COVERAGE_MIN_RATED = 3;
  var ONE_SIDED_SHARE = 0.7;
  var ONE_SIDED_OPPOSITE = 0.1;

  function coverage(index, outletNames) {
    var rated = ratedSources(index, outletNames);
    if (rated.length < COVERAGE_MIN_RATED) return null;
    var counts = { left: 0, center: 0, right: 0 };
    rated.forEach(function (entry) {
      counts[bandOf(entry.position)] += 1;
    });
    var total = rated.length;
    var shares = {
      left: counts.left / total,
      center: counts.center / total,
      right: counts.right / total,
    };
    var oneSided = null;
    if (shares.left >= ONE_SIDED_SHARE && shares.right <= ONE_SIDED_OPPOSITE) {
      oneSided = "left";
    } else if (
      shares.right >= ONE_SIDED_SHARE &&
      shares.left <= ONE_SIDED_OPPOSITE
    ) {
      oneSided = "right";
    }
    return { counts: counts, shares: shares, rated: total, oneSided: oneSided };
  }

  // The bar's shares in words, so the pattern is stated and not
  // only drawn: "Rated coverage · 2 left · 1 center · 0 right".
  // Zero shares are named too: an absent side is part of the fact.
  function coverageText(cov) {
    if (!cov) return null;
    return (
      "Rated coverage · " +
      cov.counts.left +
      " left · " +
      cov.counts.center +
      " center · " +
      cov.counts.right +
      " right"
    );
  }

  // The one sided note, in plain words, when the coverage leans
  // hard one way. Null in the ordinary case.
  function coverageNote(cov) {
    if (!cov || !cov.oneSided) return null;
    return cov.oneSided === "left"
      ? "Coverage of this story leans left: the rated sources sit mostly on one side."
      : "Coverage of this story leans right: the rated sources sit mostly on one side.";
  }

  // The Filters control's values: any lead outlet, or a lead
  // outlet whose rating falls in one band.
  var BIAS_FILTERS = { any: true, left: true, center: true, right: true };

  function biasFilterName(value) {
    return typeof value === "string" && BIAS_FILTERS[value] ? value : "any";
  }

  var BiasLogic = {
    normalizeOutletName: normalizeOutletName,
    buildIndex: buildIndex,
    ratingFor: ratingFor,
    primaryOutletName: primaryOutletName,
    primaryRating: primaryRating,
    bandOf: bandOf,
    primaryBand: primaryBand,
    faceBiasText: faceBiasText,
    sourceBiasLabel: sourceBiasLabel,
    ratedSources: ratedSources,
    coverage: coverage,
    coverageText: coverageText,
    coverageNote: coverageNote,
    biasFilterName: biasFilterName,
    COVERAGE_MIN_RATED: COVERAGE_MIN_RATED,
  };

  global.BiasLogic = BiasLogic;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = BiasLogic;
  }
})(typeof window !== "undefined" ? window : globalThis);
