// Personalization logic (iteration 21, gap G9): the cheap
// personalization roadmap from monetization-comparison-2026-11-30.md,
// built over the one central scoring pass. Pure logic, no DOM, no
// network, so the same file runs in the browser and under
// `node --test`; the storage and wiring live in settings.js,
// app.js, cards.js, and chrome.js.
//
// Everything here rides on data the app already has: scores are
// compared per subject instead of once, watch words and outlet
// names match text and source lists the events already carry,
// ordering is one more comparator over the domain field, and the
// personal front page weighs subjects by the reader's own seen
// state on this device. Nothing is rescored, nothing is sent
// anywhere, and there are no engagement mechanics: the weights
// are the reader's own habit shown back to them, and the reader
// can turn the front page off and return to the plain order.
//
// The whole set is Pro (the roadmap's basis, owner ruling
// 2026-11-30): account.js's gate list carries "personalization",
// and the feed applies these settings only for Pro readers. The
// settings themselves live on this device (localStorage under
// the config's PERSONAL_KEY) until the account columns in
// app/migrations/2026-12-01-personalization.sql are applied.
(function (global) {
  "use strict";

  var DENSITIES = ["compact", "standard", "roomy"];
  var READING_FONTS = ["sans", "serif"];
  var DIGEST_LENGTHS = ["essentials", "everything"];
  var DIGEST_FORMATS = ["list", "grouped"];
  // The essentials length of a digest: the top stories only.
  var ESSENTIALS_COUNT = 5;

  function defaultPersonalization() {
    return {
      subjectBars: {},
      watchWords: [],
      mutedOutlets: [],
      boostedOutlets: [],
      pinnedSubjects: [],
      density: "standard",
      readingFont: "sans",
      frontPage: false,
    };
  }

  function cleanList(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (v) {
      if (typeof v !== "string") return;
      var s = v.trim();
      if (s && out.indexOf(s) === -1) out.push(s);
    });
    return out;
  }

  function parsePersonalization(raw) {
    var out = defaultPersonalization();
    if (!raw) return out;
    var parsed;
    try {
      parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e) {
      return out;
    }
    if (!parsed || typeof parsed !== "object") return out;
    if (parsed.subjectBars && typeof parsed.subjectBars === "object") {
      Object.keys(parsed.subjectBars).forEach(function (domain) {
        var v = parsed.subjectBars[domain];
        if (typeof v === "number" && isFinite(v)) {
          out.subjectBars[domain] = Math.min(10, Math.max(0, v));
        }
      });
    }
    out.watchWords = cleanList(parsed.watchWords);
    out.mutedOutlets = cleanList(parsed.mutedOutlets);
    out.boostedOutlets = cleanList(parsed.boostedOutlets);
    out.pinnedSubjects = cleanList(parsed.pinnedSubjects);
    if (DENSITIES.indexOf(parsed.density) !== -1) out.density = parsed.density;
    if (READING_FONTS.indexOf(parsed.readingFont) !== -1) {
      out.readingFont = parsed.readingFont;
    }
    out.frontPage = parsed.frontPage === true;
    return out;
  }

  function personalizationActive(pers) {
    if (!pers) return false;
    return (
      Object.keys(pers.subjectBars || {}).length > 0 ||
      (pers.watchWords || []).length > 0 ||
      (pers.mutedOutlets || []).length > 0 ||
      (pers.boostedOutlets || []).length > 0 ||
      (pers.pinnedSubjects || []).length > 0 ||
      pers.density !== "standard" ||
      pers.readingFont !== "sans" ||
      pers.frontPage === true
    );
  }

  // An event's subject: the first of its domains, the same one
  // the card's subject tile names.
  function eventDomain(ev) {
    return (ev.domains && ev.domains[0]) || null;
  }

  // The bar one event is judged against: its subject's own bar
  // when the reader set one, the view's bar otherwise.
  function barFor(pers, domain, globalBar) {
    if (pers && pers.subjectBars &&
        typeof pers.subjectBars[domain] === "number") {
      return pers.subjectBars[domain];
    }
    return globalBar;
  }

  // The outlets behind one event, by name, in the order the
  // event lists them: the first is the lead outlet.
  function eventOutlets(ev) {
    var names = [];
    (ev.links || []).forEach(function (link) {
      if (link && link.source && names.indexOf(link.source) === -1) {
        names.push(link.source);
      }
    });
    return names;
  }

  function leadOutlet(ev) {
    var names = eventOutlets(ev);
    return names.length ? names[0] : null;
  }

  // Muting an outlet stops stories it leads from appearing.
  // A story other outlets also carried still shows when a
  // different outlet leads it: the mute is on the outlet's own
  // front page treatment, not on the event itself.
  function isMuted(ev, pers) {
    if (!pers || !(pers.mutedOutlets || []).length) return false;
    var lead = leadOutlet(ev);
    return lead !== null && pers.mutedOutlets.indexOf(lead) !== -1;
  }

  function isBoosted(ev, pers) {
    if (!pers || !(pers.boostedOutlets || []).length) return false;
    return eventOutlets(ev).some(function (name) {
      return pers.boostedOutlets.indexOf(name) !== -1;
    });
  }

  function applyOutletControls(events, pers) {
    if (!pers) return events.slice();
    return events.filter(function (ev) { return !isMuted(ev, pers); });
  }

  // Watch words match the headline and the summaries, the same
  // fields the hide list matches, in the other direction: a hit
  // never changes whether a story clears the bar, it only marks
  // the story as one the reader asked to notice.
  function watchWordHit(ev, pers) {
    if (!pers || !(pers.watchWords || []).length) return null;
    var text = (
      (ev.headline || "") + " " +
      (ev.consensus_summary || "") + " " +
      (ev.summary_long || "")
    ).toLowerCase();
    for (var i = 0; i < pers.watchWords.length; i++) {
      var word = pers.watchWords[i];
      if (word && text.indexOf(word.toLowerCase()) !== -1) return word;
    }
    return null;
  }

  // Subject weights for the personal front page: how many stories
  // the reader has actually read in each subject, counted on this
  // device from the seen state. Plain counts, no decay, no score:
  // the reader's own habit, shown back.
  function subjectWeights(readCounts) {
    var out = {};
    if (!readCounts || typeof readCounts !== "object") return out;
    Object.keys(readCounts).forEach(function (domain) {
      var v = readCounts[domain];
      if (typeof v === "number" && v > 0) out[domain] = v;
    });
    return out;
  }

  // One ordering pass over an already sorted list: pinned
  // subjects first (in the reader's pin order), then, when the
  // personal front page is on, subjects by the reader's own read
  // weight, heaviest first; boosted outlets float to the front of
  // their own subject stretch. The order inside each stretch is
  // the order the list arrived in (the reader's chosen sort), so
  // this never overrides the sort, it only groups by subject.
  function orderEvents(events, pers, readCounts) {
    if (!pers) return events.slice();
    var pinned = pers.pinnedSubjects || [];
    var weights = pers.frontPage ? subjectWeights(readCounts) : {};
    if (!pinned.length && !Object.keys(weights).length &&
        !(pers.boostedOutlets || []).length) {
      return events.slice();
    }
    function groupRank(ev) {
      var domain = eventDomain(ev);
      var pin = pinned.indexOf(domain);
      if (pin !== -1) return [0, pin, 0];
      var w = weights[domain] || 0;
      return [1, 0, -w];
    }
    return events
      .map(function (ev, i) { return { ev: ev, i: i }; })
      .sort(function (a, b) {
        var ra = groupRank(a.ev), rb = groupRank(b.ev);
        for (var k = 0; k < 3; k++) {
          if (ra[k] !== rb[k]) return ra[k] - rb[k];
        }
        var ba = isBoosted(a.ev, pers) ? 0 : 1;
        var bb = isBoosted(b.ev, pers) ? 0 : 1;
        if (ba !== bb) return ba - bb;
        return a.i - b.i;
      })
      .map(function (row) { return row.ev; });
  }

  // Digest styling, the reader's half: the length choice caps a
  // digest at the essentials (the top ESSENTIALS_COUNT stories,
  // which arrive score sorted) or lets everything that cleared
  // through. The format choice is applied by the email template
  // (grouped inserts a subject heading before each subject's
  // first story); here it is only validated and carried.
  function styledDigestEvents(events, length) {
    if (length === "everything") return events.slice();
    return events.slice(0, ESSENTIALS_COUNT);
  }

  var PersonalLogic = {
    DENSITIES: DENSITIES,
    READING_FONTS: READING_FONTS,
    DIGEST_LENGTHS: DIGEST_LENGTHS,
    DIGEST_FORMATS: DIGEST_FORMATS,
    ESSENTIALS_COUNT: ESSENTIALS_COUNT,
    defaultPersonalization: defaultPersonalization,
    parsePersonalization: parsePersonalization,
    personalizationActive: personalizationActive,
    eventDomain: eventDomain,
    barFor: barFor,
    eventOutlets: eventOutlets,
    leadOutlet: leadOutlet,
    isMuted: isMuted,
    isBoosted: isBoosted,
    applyOutletControls: applyOutletControls,
    watchWordHit: watchWordHit,
    subjectWeights: subjectWeights,
    orderEvents: orderEvents,
    styledDigestEvents: styledDigestEvents,
  };

  global.PersonalLogic = PersonalLogic;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = PersonalLogic;
  }
})(typeof window !== "undefined" ? window : globalThis);
