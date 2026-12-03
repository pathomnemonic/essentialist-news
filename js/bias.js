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
//
// Provisional ratings (owner ruling, 2026-12-03): a finding the
// panel could not settle — OneSided, where only one rater could
// rate the outlet, or Split, where the raters disagreed — is
// published rather than held, and marked provisional everywhere
// it shows: a yellow pill, the word Provisional beside the
// label, and an explanation on the Why this rating page. A
// provisional record carries status "provisional"; every settled
// record (Agreed, Near, and the settled Apolitical findings)
// carries status "settled" and renders exactly as before. A
// Split record's position is the midpoint of the two raters'
// calls, halves rounded toward Center; both calls stay in the
// record's panel, and the breakdown page shows the spread.
//
// One rating sits off the scale entirely (owner ruling,
// 2026-12-02): Apolitical. Where an outlet's own output is
// overwhelmingly not about politics (weather, sports, community
// news, crime), a left or right position does not apply, and the
// outlet is published as Apolitical rather than as Center or not
// at all. Its record carries the word with a null position: no
// step of the nine point scale is claimed for it, it belongs to
// no band, and the coverage counts never include it, but the
// outlet still shows its label everywhere a rated outlet does.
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
      // A scale rating needs its numeric position; an Apolitical
      // record needs exactly the opposite, a null position, so
      // neither shape can borrow the other's claim.
      if (rec.rating === "Apolitical") {
        if (rec.position !== null) return;
      } else if (typeof rec.position !== "number" || !isFinite(rec.position)) {
        return;
      }
      if (typeof rec.agreement !== "string" || !rec.agreement) return;
      byName[normalizeOutletName(rec.outlet)] = {
        feedId: feedId,
        outlet: rec.outlet,
        rating: rec.rating,
        position: rec.position,
        agreement: rec.agreement,
        // The publication status (owner ruling, 2026-12-03):
        // only an explicit "provisional" marks a record as
        // provisional; anything else is a settled rating and
        // renders exactly as it always has.
        status: rec.status === "provisional" ? "provisional" : "settled",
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

  // The pill's colors (iteration 21, owner ruling): the lead
  // outlet's name on a ground colored by its lean, blue for the
  // left and red for the right on the United States convention
  // the coverage bar already uses, at an intensity that grows
  // with the distance from center. Center is purple (owner
  // ruling, 2026-12-02: pale lavender, deep purple ink), and
  // Apolitical is green (the same ruling: pale sage, deep green
  // ink), the one color no step of the scale uses, because the
  // rating is not on the scale. Lightness runs from pale at one
  // step out to deep at four, and the ink flips to white once
  // the ground is deep enough that white reads better (contrast
  // at least 4.5:1 at every step).
  function pillColors(position, rating, status) {
    // A provisional rating (owner ruling, 2026-12-03) is yellow
    // wherever its pill shows, whatever its position: the yellow
    // is the mark that the finding is not settled. The ink is
    // the same dark navy the pale scale steps use, which reads
    // on yellow well past the contrast floor.
    if (status === "provisional") {
      return { background: "#f2c230", color: "#1c2b3a" };
    }
    if (rating === "Apolitical") {
      return { background: "#e2efe3", color: "#2f4d34" };
    }
    if (typeof position !== "number" || !isFinite(position) || position === 0) {
      return { background: "#e9e4f2", color: "#463663" };
    }
    var t = Math.min(1, Math.abs(position) / 4);
    var light = 88 - 43 * t;
    var hue = position < 0 ? 217 : 4;
    var background = "hsl(" + hue + " 65% " + light + "%)";
    var color = light <= 62 ? "#ffffff" : "#1c2b3a";
    return { background: background, color: color };
  }

  // How the panel's agreement reads, in plain words (iteration
  // 21, owner ruling): the bare states (Agreed, Near, Split) are
  // internal jargon and appear on no public surface as words.
  // Plain language for them lives here, and by the owner's
  // ruling it is used ONLY on the Why this rating page: article
  // surfaces show a source's lean and nothing about agreement.
  // For Split the note says by how much, from the raters' own
  // calls: the ends of the range they covered on the scale.
  var SCALE_WORDS = [
    "Strong Left", "Left", "Lean Left", "Slight Left", "Center",
    "Slight Right", "Lean Right", "Right", "Strong Right",
  ];

  function agreementPhrase(agreement) {
    if (agreement === "Agreed") return "The raters agreed";
    if (agreement === "Near") return "The raters nearly agreed";
    if (agreement === "Split") return "The raters disagreed";
    return "";
  }

  function agreementNote(agreement, raterWords) {
    if (agreement === "Agreed") {
      return "All three raters landed on the same step of the scale.";
    }
    if (agreement === "Near") {
      return "The raters' calls landed within one step of each other on the scale, and the published rating is the middle call.";
    }
    if (agreement === "Split") {
      var words = (raterWords || []).filter(function (w, i, all) {
        return typeof w === "string" && all.indexOf(w) === i;
      });
      words.sort(function (a, b) {
        return SCALE_WORDS.indexOf(a) - SCALE_WORDS.indexOf(b);
      });
      var range =
        words.length > 1
          ? " Their calls ran from " + words[0] + " to " +
            words[words.length - 1] + " on the scale."
          : "";
      return (
        "The raters disagreed by two steps or more, even after a " +
        "second round with shared evidence, so the spread is " +
        "published rather than hidden." + range
      );
    }
    return "";
  }

  // What Apolitical means, in plain words, for the Why this
  // rating page (owner ruling, 2026-12-02): the one place the
  // category is explained, in the same voice as the agreement
  // notes. It is a description of what the outlet covers, never
  // a midpoint claim.
  function apoliticalNote() {
    return (
      "Apolitical means this outlet's own coverage is overwhelmingly " +
      "not about politics: weather, sports, community news and crime " +
      "make up nearly all of it, so a left or right position does " +
      "not apply. It is a description of what the outlet covers, " +
      "not a midpoint between left and right, and the outlet sits " +
      "off the scale rather than at its center."
    );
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
    // The rating word alone (iteration 21, owner ruling): the
    // panel's agreement state appears only on the Why this
    // rating page, never on an article surface. The one addition
    // (owner ruling, 2026-12-03): a provisional rating carries
    // the word Provisional beside its word, on every surface, so
    // an unsettled finding never reads as a settled one.
    if (!entry) return null;
    if (entry.status === "provisional") return entry.rating + " · Provisional";
    return entry.rating;
  }

  // What Provisional means, in plain words, for the surfaces
  // that explain a rating (the Why this rating page and the
  // rating pop up), in the same voice as the agreement notes.
  // The two shapes are explained differently because they are
  // different facts: one rater's call alone, or two calls that
  // disagreed, with the midpoint shown.
  function provisionalNote(agreement) {
    if (agreement === "Split") {
      return (
        "Provisional rating: the panel's raters disagreed by two " +
        "steps or more, so the panel has no settled position for " +
        "this outlet. The position shown is the midpoint of their " +
        "calls. It is published as provisional, marked in yellow, " +
        "until a later round settles it."
      );
    }
    if (agreement === "OneSided") {
      return (
        "Provisional rating: only one of the panel's raters was " +
        "able to rate this outlet from the evidence available; " +
        "the other could not. The position shown is that one " +
        "rater's call. It is published as provisional, marked in " +
        "yellow, until a fuller panel round settles it."
      );
    }
    return "";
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

  // The rated sources that sit on the scale: an Apolitical
  // outlet is rated, and shows its label, but it has no band, so
  // the coverage of the scale (its shares, its threshold, its
  // counts) never includes it.
  function scaledSources(index, outletNames) {
    return ratedSources(index, outletNames).filter(function (entry) {
      return bandOf(entry.position) !== null;
    });
  }

  function coverage(index, outletNames) {
    var rated = scaledSources(index, outletNames);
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

  // The rated counts with no threshold (iteration 22, owner
  // ruling): the card's lean slot now renders on every card, so
  // the foot needs the counts even when fewer than
  // COVERAGE_MIN_RATED rated sources cover the story. The bar
  // itself still waits for the threshold (coverage above); this
  // only reports what is there: how many rated sources sit on
  // the scale, and how they split. rated is 0 when no on scale
  // rated source covers the story (an Apolitical source, rated
  // but off the scale, never counts here).
  function coverageCounts(index, outletNames) {
    var rated = scaledSources(index, outletNames);
    var counts = { left: 0, center: 0, right: 0 };
    rated.forEach(function (entry) {
      counts[bandOf(entry.position)] += 1;
    });
    return { counts: counts, rated: rated.length };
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

  // The breakdown view (iteration 16, the settled design's
  // section 7): tapping a rating opens how it was decided. The
  // view is its own page, bias.html, addressed by feed id
  // ("bias.html?outlet=reuters"), because the breakdown files are
  // keyed by feed id and a reader may also arrive from the
  // Scoring page's rated outlets list with no story in hand.
  function breakdownUrl(feedId) {
    if (typeof feedId !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(feedId))
      return null;
    return "bias.html?outlet=" + feedId;
  }

  function breakdownUrlFor(entry) {
    return entry ? breakdownUrl(entry.feedId) : null;
  }

  // The evidence sections the breakdown shows, in the design's
  // order, with their reader facing titles. The breakdown file's
  // evidence keys map onto these; a section the file does not
  // carry is simply absent from the view, never padded.
  var EVIDENCE_SECTIONS = [
    ["ownership_and_funding", "Ownership and funding"],
    ["endorsement_history", "Endorsement history"],
    ["story_selection_and_language", "Story selection and language"],
    ["corrections_and_standards", "Corrections and standards"],
    // The summary form: outlets rated after the pilot carry
    // their evidence as one summary paragraph in the ratings
    // record, and their breakdown files (built by
    // tools/build_breakdowns.py) carry it under this key.
    ["evidence_basis", "Evidence summary"],
  ];

  // Normalize one per outlet breakdown file into the view model
  // the page renders. The aggregate half is validated the same
  // way buildIndex validates a ratings record: a breakdown
  // missing its outlet, its word, its position, or its agreement
  // state is not a breakdown a surface may show, and the whole
  // thing is dropped (null). Raters are kept only with a model
  // name, a rating word, and at least one cited reason; round two
  // entries keep their round mark. Evidence sections come out in
  // the design's order, carrying only non empty text.
  function breakdownView(data) {
    if (!data || typeof data !== "object") return null;
    if (typeof data.outlet !== "string" || !data.outlet) return null;
    if (typeof data.rating !== "string" || !data.rating) return null;
    // Same schema rule as the ratings index: a scale breakdown
    // needs its numeric position, an Apolitical breakdown needs
    // its null one.
    if (data.rating === "Apolitical") {
      if (data.position !== null) return null;
    } else if (typeof data.position !== "number" || !isFinite(data.position)) {
      return null;
    }
    if (typeof data.agreement !== "string" || !data.agreement) return null;
    if (typeof data.feed_id !== "string" || !data.feed_id) return null;
    var raters = [];
    (Array.isArray(data.raters) ? data.raters : []).forEach(function (r) {
      if (!r || typeof r !== "object") return;
      if (typeof r.model !== "string" || !r.model) return;
      if (typeof r.rating !== "string" || !r.rating) return;
      var reasons = (Array.isArray(r.reasons) ? r.reasons : []).filter(
        function (s) {
          return typeof s === "string" && s.trim();
        }
      );
      if (!reasons.length) return;
      raters.push({
        model: r.model,
        rating: r.rating,
        confidence:
          typeof r.confidence === "string" && r.confidence
            ? r.confidence
            : null,
        reasons: reasons,
        round: typeof r.round === "number" ? r.round : null,
        condensed: r.condensed === true,
      });
    });
    var evidence = [];
    var rawEvidence =
      data.evidence && typeof data.evidence === "object" ? data.evidence : {};
    EVIDENCE_SECTIONS.forEach(function (pair) {
      var text = rawEvidence[pair[0]];
      if (typeof text === "string" && text.trim()) {
        evidence.push({ key: pair[0], title: pair[1], text: text });
      }
    });
    return {
      feedId: data.feed_id,
      outlet: data.outlet,
      rating: data.rating,
      position: data.position,
      agreement: data.agreement,
      status: data.status === "provisional" ? "provisional" : "settled",
      countryFrame:
        typeof data.country_frame === "string" && data.country_frame
          ? data.country_frame
          : null,
      dateRated:
        typeof data.date_rated === "string" && data.date_rated
          ? data.date_rated
          : null,
      cycle: typeof data.cycle === "number" ? data.cycle : null,
      opinionNote:
        typeof data.opinion_note === "string" && data.opinion_note
          ? data.opinion_note
          : null,
      aggregation:
        typeof data.aggregation === "string" && data.aggregation
          ? data.aggregation
          : null,
      raters: raters,
      evidence: evidence,
    };
  }

  // The rated outlets list for the Scoring page: every rated
  // outlet with its word, its agreement state, and its breakdown
  // address, in the ratings file's own order (the pilot's order,
  // most seen first). Built from the same validated index the
  // cards read, so the list can never name an outlet the cards
  // would not label.
  function ratedOutlets(data) {
    var index = buildIndex(data);
    var out = [];
    var ratings = (data && data.ratings) || {};
    Object.keys(ratings).forEach(function (feedId) {
      var rec = ratings[feedId];
      if (!rec || typeof rec.outlet !== "string") return;
      var entry = index.byName[normalizeOutletName(rec.outlet)];
      if (!entry) return;
      out.push({
        feedId: entry.feedId,
        outlet: entry.outlet,
        rating: entry.rating,
        agreement: entry.agreement,
        status: entry.status,
        url: breakdownUrl(entry.feedId),
      });
    });
    return out;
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
    pillColors: pillColors,
    agreementPhrase: agreementPhrase,
    agreementNote: agreementNote,
    provisionalNote: provisionalNote,
    apoliticalNote: apoliticalNote,
    sourceBiasLabel: sourceBiasLabel,
    ratedSources: ratedSources,
    coverage: coverage,
    coverageCounts: coverageCounts,
    coverageText: coverageText,
    coverageNote: coverageNote,
    breakdownUrl: breakdownUrl,
    breakdownUrlFor: breakdownUrlFor,
    breakdownView: breakdownView,
    ratedOutlets: ratedOutlets,
    EVIDENCE_SECTIONS: EVIDENCE_SECTIONS,
    biasFilterName: biasFilterName,
    COVERAGE_MIN_RATED: COVERAGE_MIN_RATED,
  };

  global.BiasLogic = BiasLogic;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = BiasLogic;
  }
})(typeof window !== "undefined" ? window : globalThis);
