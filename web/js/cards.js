// Event card rendering, shared by the feed and the archive pages.
// DOM-building only; all decision logic lives in filters.js.
(function (global) {
  "use strict";

  // The panel bias ratings module (bias.js): resolved lazily,
  // because this file can load before it. Every bias surface
  // below is built only from an index the caller passes in, and
  // stays absent without one.
  function BL() {
    return global.BiasLogic || null;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatDate(iso) {
    var d = new Date(Date.parse(iso));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function formatDateTime(iso) {
    var d = new Date(Date.parse(iso));
    if (isNaN(d.getTime())) return iso;
    return (
      formatDate(iso) +
      ", " +
      d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    );
  }

  // "Nov 28" style, for the compact score history line.
  function formatShortDate(iso) {
    var d = new Date(Date.parse(iso));
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  }

  var MINUTE_MS = 60 * 1000;
  var HOUR_MS = 60 * MINUTE_MS;
  var DAY_MS = 24 * HOUR_MS;

  // The card's time, in the reader's terms: an age while the event
  // is fresh ("40 minutes ago", "3 hours ago"), the short date
  // inside the first week ("Nov 28"), and the full date only beyond
  // that. A full date and time on every card read like a records
  // system; an age reads like news. now is milliseconds since the
  // epoch: the feed passes the clock it froze when the page opened,
  // so the words agree with the briefing on screen. Display only:
  // nothing here feeds the filters, the grouping, or the seen
  // state, and an unparseable date falls back to the full form.
  function formatRelative(iso, now) {
    var t = Date.parse(iso);
    if (isNaN(t)) return formatDateTime(iso);
    var ageMs = (typeof now === "number" ? now : Date.now()) - t;
    if (ageMs < MINUTE_MS) return "just now";
    if (ageMs < HOUR_MS) {
      var minutes = Math.floor(ageMs / MINUTE_MS);
      return minutes + (minutes === 1 ? " minute ago" : " minutes ago");
    }
    if (ageMs < DAY_MS) {
      var hours = Math.floor(ageMs / HOUR_MS);
      return hours + (hours === 1 ? " hour ago" : " hours ago");
    }
    if (ageMs < 7 * DAY_MS) return formatShortDate(iso);
    return formatDate(iso);
  }

  // Order links so the pipeline's primary link (the representative
  // item: highest tier source, earliest first) comes first, as the
  // product promises primary sources first.
  function orderedLinks(ev) {
    var links = (ev.links || []).slice();
    links.sort(function (a, b) {
      var ap = a.url === ev.primary_link ? 0 : 1;
      var bp = b.url === ev.primary_link ? 0 : 1;
      return ap - bp;
    });
    return links;
  }

  function scoreMeter(label, value) {
    var row = el("div", "meter-row");
    row.appendChild(el("span", "meter-label", label));
    // The track carries its scale with it: a quiet 0 and 10 at the
    // ends, so the fill's length means something without the rubric.
    var mid = el("span", "meter-mid");
    var track = el("span", "meter-track");
    var fill = el("span", "meter-fill");
    fill.style.width = Math.max(0, Math.min(10, value)) * 10 + "%";
    track.appendChild(fill);
    mid.appendChild(track);
    var ends = el("span", "meter-ends");
    ends.appendChild(el("span", null, "0"));
    ends.appendChild(el("span", null, "10"));
    mid.appendChild(ends);
    row.appendChild(mid);
    row.appendChild(el("span", "meter-value", value.toFixed(1)));
    return row;
  }

  // The "why this score" breakdown: both axes with their bars, and the
  // corroboration behind the event (outlets and independent reports).
  // The composite itself rides on the mark above, so it gets no bar
  // here. Honest about machine scoring.
  function scoreBreakdown(ev) {
    var details = el("details", "why-score");
    // The closed control is the question alone. The Scale and
    // Permanence values live inside, on the meters, where a reader
    // who opens the section can weigh them; repeating them in the
    // label made the card read as a scoring interface before it read
    // as a story.
    var summary = el("summary", null, "Why this score?");
    details.appendChild(summary);
    var body = el("div", "why-body");
    body.appendChild(scoreMeter("Scale", ev.scale));
    body.appendChild(scoreMeter("Permanence", ev.permanence));
    var facts = el("p", "why-facts");
    var reported;
    if (ev.lineage_count != null) {
      var outlets = ev.outlet_count != null ? ev.outlet_count : ev.source_count;
      reported =
        "Reported by " +
        outlets +
        (outlets === 1 ? " outlet" : " outlets") +
        " in " +
        ev.lineage_count +
        (ev.lineage_count === 1
          ? " independent report"
          : " independent reports") +
        " (wire copies of one report count once). ";
    } else {
      reported =
        "Reported by " +
        ev.source_count +
        (ev.source_count === 1 ? " source" : " sources") +
        ". ";
    }
    // The closing words name the Scoring page, so they are a
    // link to it: naming a page the reader cannot tap to would
    // read as a dead reference.
    facts.textContent =
      reported +
      "The significance score is the average of Scale (how many " +
      "people and systems an event touches) and Permanence (how long " +
      "its effects last). Scores " +
      "are assigned by an AI model against a fixed rubric; see ";
    var scoringLink = el("a", null, "How scoring works");
    scoringLink.href = "about.html";
    facts.appendChild(scoringLink);
    facts.appendChild(document.createTextNode("."));
    body.appendChild(facts);
    if (ev.summary_kind === "extractive") {
      body.appendChild(
        el(
          "p",
          "why-facts",
          "The summary on this card is extractive: it is the lead of the primary " +
            "source, shown because no AI summary was available. It is not " +
            "an AI-written consensus summary. Its Scale and Permanence are " +
            "a rough estimate from how widely it was reported, not an AI " +
            "judgment, so treat the scores as provisional."
        )
      );
    }
    if (Array.isArray(ev.score_history) && ev.score_history.length > 1) {
      // How this judgment has moved as the story developed. Only shown
      // when there is movement to show: a single entry is just the score.
      body.appendChild(el("p", "why-facts score-history", scoreHistoryText(ev)));
    }
    details.appendChild(body);
    return details;
  }

  // The score history line. Dates and scores are joined by arrows,
  // which say what the line means (the judgment moved) and keep
  // colons out of it entirely: "Score history: Nov 25: 6.0" stacked
  // two colons against each other and read as a typo.
  function scoreHistoryText(ev) {
    return (
      "Score history · " +
      (ev.score_history || [])
        .map(function (entry) {
          return (
            formatShortDate(entry.at) +
            " · " +
            Number(entry.composite).toFixed(1)
          );
        })
        .join(" → ")
    );
  }

  // The labels a source link has honestly earned, from the metadata
  // the pipeline actually emits. One label is backed today:
  //
  //   "Primary document" — the link's source is a tier 1 feed in the
  //   curated list: an institution publishing its own material (a
  //   central bank's release, a statistics office's figures, a
  //   journal's paper, an agency's announcement). The tier rides on
  //   every emitted link as link.tier.
  //
  // Two labels the panel suggested have no data behind them anywhere,
  // so they are never rendered: "Original reporting" (nothing in the
  // pipeline says which link reported first hand; lineage counts are
  // per event, not per link) and "Free to read" (no paywall or access
  // field exists in ingest, clustering, or the emitted JSON). The old
  // single badge claimed both halves of "Primary / open access" on
  // the strength of neither; it is gone.
  function linkLabels(link) {
    if (link && link.tier === 1) return ["Primary document"];
    return [];
  }

  // The card's sources, one entry per outlet: the outlet's first link
  // in pipeline order, its earned labels, and its own headline where
  // that says something the consensus headline does not.
  function sourceEntries(ev) {
    var seenOutlets = {};
    var entries = [];
    orderedLinks(ev).forEach(function (link) {
      // Each outlet appears once, however many links it contributed.
      if (seenOutlets[link.source]) return;
      seenOutlets[link.source] = true;
      entries.push(link);
    });
    return entries;
  }

  function sourceListItem(link, ev, biasIndex) {
    var li = el("li");
    var a = el("a", null, link.source);
    a.href = link.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    li.appendChild(a);
    linkLabels(link).forEach(function (label) {
      li.appendChild(el("span", "source-badge", label));
    });
    // The outlet's panel bias rating (iteration 15): its word in
    // small muted text beside its name, with the agreement state
    // where it is not Agreed (the settled design). An outlet the
    // panel has not rated shows nothing: no placeholder, no guess.
    // The label is a link (iteration 16): tapping it opens the
    // outlet's breakdown, the "Why this rating?" view, per the
    // settled design's breakdown ruling. Its text is unchanged.
    var bl = BL();
    var biasEntry =
      biasIndex && bl ? bl.ratingFor(biasIndex, link.source) : null;
    var biasLabel = bl ? bl.sourceBiasLabel(biasEntry) : null;
    if (biasLabel) {
      // A provisional rating (owner ruling, 2026-12-03) carries
      // the provisional class beside its word: the stylesheet
      // marks it in yellow, so an unsettled finding never reads
      // as a settled one.
      var biasClass =
        "source-bias" +
        (biasEntry.status === "provisional" ? " provisional" : "");
      var biasUrl = bl.breakdownUrlFor(biasEntry);
      if (biasUrl) {
        var biasLink = el("a", biasClass, biasLabel);
        biasLink.href = biasUrl;
        biasLink.setAttribute(
          "aria-label",
          "Why this rating? " + biasEntry.outlet + ": " + biasLabel
        );
        li.appendChild(biasLink);
      } else {
        li.appendChild(el("span", biasClass, biasLabel));
      }
    }
    // The outlet's own headline shows only when it says something
    // the consensus headline does not; when every outlet ran the
    // same headline, repeating it under each name is just stacking.
    if (
      link.title &&
      link.title !== link.source &&
      link.title !== ev.headline
    ) {
      li.appendChild(el("span", "source-headline", link.title));
    }
    return li;
  }

  // How many outlet names the card face names before the rest fold
  // behind the "Show N more sources" control.
  var FACE_SOURCE_NAMES = 2;

  // The expansion control's words, with the count in them. The noun
  // agrees with the count: one hidden source is "1 more source",
  // never "1 more sources". A pure builder, so the tests can pin
  // both forms without a DOM.
  function moreSourcesLabel(rest) {
    return "Show " + rest + (rest === 1 ? " more source" : " more sources");
  }

  // The slim coverage bar at the top of the Sources section
  // (iteration 15, the settled design): the Left, Center, and
  // Right shares of the story's rated sources drawn as one quiet
  // bar, the shares stated in words under it, and the one sided
  // note when the rated coverage leans hard one way. Shown only
  // when at least 3 rated sources cover the story (bias.js owns
  // the thresholds); null otherwise, and the section then starts
  // with its list as it always has.
  function coverageBlock(ev, biasIndex) {
    var bl = BL();
    if (!biasIndex || !bl) return null;
    var names = sourceEntries(ev).map(function (link) {
      return link.source;
    });
    var cov = bl.coverage(biasIndex, names);
    if (!cov) return null;
    var wrap = el("div", "coverage");
    var bar = el("div", "coverage-bar");
    bar.setAttribute("aria-hidden", "true");
    ["left", "center", "right"].forEach(function (band) {
      if (!cov.counts[band]) return;
      var seg = el("span", "coverage-seg coverage-" + band);
      seg.style.width = cov.shares[band] * 100 + "%";
      bar.appendChild(seg);
    });
    wrap.appendChild(bar);
    wrap.appendChild(el("p", "coverage-text", bl.coverageText(cov)));
    var note = bl.coverageNote(cov);
    if (note) wrap.appendChild(el("p", "coverage-note", note));
    return wrap;
  }

  function sourcesBlock(ev, biasIndex) {
    var wrap = el("div", "sources");
    wrap.appendChild(el("h3", "sources-title", "Sources"));
    var coverage = coverageBlock(ev, biasIndex);
    if (coverage) wrap.appendChild(coverage);
    var entries = sourceEntries(ev);
    var list = el("ul", "source-list");
    entries.forEach(function (link) {
      list.appendChild(sourceListItem(link, ev, biasIndex));
    });
    if (entries.length <= FACE_SOURCE_NAMES) {
      // Few enough to read at a glance: the list itself is the face.
      wrap.appendChild(list);
      return wrap;
    }
    // The face stays compact: the first names as links, and one
    // quiet button that opens the full list in place. The button
    // says what it does, with the count in it ("Show 2 more
    // sources"), and it is styled as a button rather than a link
    // because it expands in place instead of navigating. The
    // sources stay on the face, as the product promises; the wall
    // of names is one tap away, not stacked under every card.
    var compact = el("p", "sources-compact");
    entries.slice(0, FACE_SOURCE_NAMES).forEach(function (link, i) {
      if (i > 0) compact.appendChild(document.createTextNode(", "));
      var a = el("a", null, link.source);
      a.href = link.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      compact.appendChild(a);
    });
    var rest = entries.length - FACE_SOURCE_NAMES;
    var moreLabel = moreSourcesLabel(rest);
    var more = el("button", "sources-more", moreLabel);
    more.type = "button";
    more.setAttribute("aria-expanded", "false");
    compact.appendChild(more);
    wrap.appendChild(compact);
    list.hidden = true;
    more.addEventListener("click", function () {
      var open = list.hidden;
      list.hidden = !open;
      more.setAttribute("aria-expanded", open ? "true" : "false");
      more.textContent = open ? "Show fewer" : moreLabel;
    });
    wrap.appendChild(list);
    return wrap;
  }

  // The expansion's sources list for the stage form: the heading
  // and the full linked list, already open. The card's own
  // expansion is the reveal here, so there is no second toggle.
  function sourcesList(ev, biasIndex) {
    var wrap = el("div", "sources");
    wrap.appendChild(el("h3", "sources-title", "Sources"));
    var coverage = coverageBlock(ev, biasIndex);
    if (coverage) wrap.appendChild(coverage);
    var list = el("ul", "source-list");
    sourceEntries(ev).forEach(function (link) {
      list.appendChild(sourceListItem(link, ev, biasIndex));
    });
    wrap.appendChild(list);
    return wrap;
  }

  // Plain-word labels for the typed difference entries the pipeline emits.
  var DIFFER_LABELS = {
    fact: "Facts differ",
    framing: "Framing differs",
    interpretation: "Interpretation differs",
    forecast: "Forecasts differ",
  };

  // The event's difference entries, normalized: the typed list the
  // pipeline emits, or, for older data that carried the note as one
  // plain string, unlabeled entries split by line. Null when the
  // event carries nothing worth a section.
  function differEntries(ev) {
    var differ = ev.sources_differ;
    if (!differ) return null;
    var entries;
    if (Array.isArray(differ)) {
      entries = differ.filter(function (entry) {
        return entry && entry.text;
      });
    } else {
      // Older data carried the note as one plain string; show it unlabeled.
      entries = String(differ)
        .split(/\n+/)
        .map(function (s) {
          return s.replace(/^[-•*]\s*/, "").trim();
        })
        .filter(Boolean)
        .map(function (text) {
          return { type: null, text: text };
        });
    }
    return entries.length ? entries : null;
  }

  function differList(entries) {
    var ul = el("ul");
    entries.forEach(function (entry) {
      var li = el("li");
      var label = entry.type && DIFFER_LABELS[entry.type];
      if (label) {
        li.appendChild(el("span", "differ-kind", label + ": "));
      }
      li.appendChild(document.createTextNode(entry.text));
      ul.appendChild(li);
    });
    return ul;
  }

  // The full view's differ section: open on the face, under its
  // heading, the way the expanded card (iteration 11) carries it.
  function differBlock(ev) {
    var entries = differEntries(ev);
    if (!entries) return null;
    var wrap = el("aside", "differ");
    wrap.appendChild(el("h3", "differ-title", "Where sources differ"));
    wrap.appendChild(differList(entries));
    return wrap;
  }

  // The bias pill's pop up (iteration 21): one shared dialog for
  // every card on the page. It names the outlet, its rating in
  // words, and how the rating was reached, in plain language and
  // naming no outside organization (the standing rule for public
  // surfaces). The full breakdown stays one tap further, on the
  // outlet's own page.
  var biasPop = null;

  function closeBiasPop() {
    if (biasPop) {
      biasPop.remove();
      biasPop = null;
      document.removeEventListener("keydown", biasPopKey);
    }
  }

  function biasPopKey(e) {
    if (e.key === "Escape") closeBiasPop();
  }

  function openBiasPop(entry) {
    var bl = BL();
    if (!bl || !entry) return;
    closeBiasPop();
    var overlay = el("div", "bias-pop-overlay");
    var pop = el("div", "bias-pop");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-modal", "true");
    pop.setAttribute("aria-label", "How " + entry.outlet + " was rated");
    pop.appendChild(el("h3", "bias-pop-title", entry.outlet));
    pop.appendChild(el(
      "p", "bias-pop-rating",
      "Rated " + entry.rating +
        (entry.status === "provisional" ? " · Provisional" : "")
    ));
    if (entry.status === "provisional") {
      // The provisional explanation (owner ruling, 2026-12-03),
      // in place of the settled panel text below: this rating
      // did not come from a settled panel, and the pop up says
      // so in plain words.
      pop.appendChild(el(
        "p", "bias-pop-text",
        bl.provisionalNote(entry.agreement)
      ));
    } else {
      pop.appendChild(el(
        "p", "bias-pop-text",
        "This is our own rating. A panel of three AI reviewers rated " +
          "this outlet independently, each working from an evidence pack " +
          "covering its ownership, funding and sponsorships, endorsement " +
          "history, and corrections practice. The published rating is " +
          "the panel's middle rating."
      ));
    }
    var url = bl.breakdownUrlFor(entry);
    if (url) {
      var link = el("a", "bias-pop-link", "The full breakdown");
      link.href = url;
      pop.appendChild(link);
    }
    var close = el("button", "bias-pop-close", "Close");
    close.type = "button";
    close.addEventListener("click", closeBiasPop);
    pop.appendChild(close);
    overlay.appendChild(pop);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeBiasPop();
    });
    document.body.appendChild(overlay);
    biasPop = overlay;
    document.addEventListener("keydown", biasPopKey);
    close.focus();
  }

  // A small shared pop up for one plain explanation (the not
  // well sourced flag uses it): a title, one paragraph, a close
  // button, the bias pop up's shell and manners.
  function openInfoPop(title, text) {
    closeBiasPop();
    var overlay = el("div", "bias-pop-overlay");
    var pop = el("div", "bias-pop");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-modal", "true");
    pop.setAttribute("aria-label", title);
    pop.appendChild(el("h3", "bias-pop-title", title));
    pop.appendChild(el("p", "bias-pop-text", text));
    var close = el("button", "bias-pop-close", "Close");
    close.type = "button";
    close.addEventListener("click", closeBiasPop);
    pop.appendChild(close);
    overlay.appendChild(pop);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeBiasPop();
    });
    document.body.appendChild(overlay);
    biasPop = overlay;
    document.addEventListener("keydown", biasPopKey);
    close.focus();
  }

  // The Sources pop up (iteration 21, owner ruling): every
  // source of the story in one place, in a modal that scrolls
  // internally and closes cleanly, from either view. Each source
  // shows its name (the link), its own headline where it adds
  // something, its earned labels, and, where the panel rated it,
  // its lean colored pill, tappable through to its Why this
  // rating page. No agreement wording anywhere (owner ruling:
  // agreement lives only on the Why page).
  function openSourcesPop(ev, biasIndex) {
    closeBiasPop();
    var bl = BL();
    var overlay = el("div", "bias-pop-overlay");
    var pop = el("div", "bias-pop sources-pop");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-modal", "true");
    pop.setAttribute("aria-label", "Sources for this story");
    pop.appendChild(el("h3", "bias-pop-title", "Sources"));
    var coverage = coverageBlock(ev, biasIndex);
    if (coverage) pop.appendChild(coverage);
    var list = el("ul", "source-list sources-pop-list");
    sourceEntries(ev).forEach(function (link) {
      var li = el("li");
      var a = el("a", null, link.source);
      a.href = link.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      li.appendChild(a);
      linkLabels(link).forEach(function (label) {
        li.appendChild(el("span", "source-badge", label));
      });
      if (
        link.title &&
        link.title !== link.source &&
        link.title !== ev.headline
      ) {
        li.appendChild(el("span", "source-headline", link.title));
      }
      var entry =
        biasIndex && bl ? bl.ratingFor(biasIndex, link.source) : null;
      if (entry) {
        // A provisional rating (owner ruling, 2026-12-03):
        // pillColors returns the yellow ground for it, and the
        // word Provisional rides beside the pill, so the mark
        // is carried in words as well as in color.
        var provisional = entry.status === "provisional";
        var colors = bl.pillColors(entry.position, entry.rating, entry.status);
        var url = bl.breakdownUrlFor(entry);
        var pill = el(
          url ? "a" : "span",
          "bias-pill source-pill" + (provisional ? " provisional" : ""),
          entry.outlet
        );
        pill.style.background = colors.background;
        pill.style.color = colors.color;
        if (url) {
          pill.href = url;
          pill.setAttribute(
            "aria-label",
            "Why this rating? " + entry.outlet + ": " + entry.rating +
              (provisional ? " (provisional)" : "")
          );
        }
        li.appendChild(pill);
        if (provisional) {
          li.appendChild(el("span", "provisional-tag", "Provisional"));
        }
      }
      list.appendChild(li);
    });
    pop.appendChild(list);
    var close = el("button", "bias-pop-close", "Close");
    close.type = "button";
    close.addEventListener("click", closeBiasPop);
    pop.appendChild(close);
    overlay.appendChild(pop);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeBiasPop();
    });
    document.body.appendChild(overlay);
    biasPop = overlay;
    document.addEventListener("keydown", biasPopKey);
    close.focus();
  }

  // The reader's own marks on a story (iteration 21, gap G9): a
  // watch word they named appears in this story, or an outlet
  // they boosted is among its sources. One quiet line in the
  // expansion, never on the face (the face is exactly three
  // things). Pro only: the marks exist only where the
  // personalization gate is open, and the logic is
  // personalize.js's, read from the same device store the feed
  // reads. Any failure to read it means no line, never an error.
  function personalNote(ev) {
    try {
      var PL = typeof window !== "undefined" ? window.PersonalLogic : null;
      var A = typeof window !== "undefined" ? window.EssentialistAccount : null;
      if (!PL || !A || !A.canUse("personalization")) return null;
      var cfg = window.AppConfig || {};
      var pers = PL.parsePersonalization(
        localStorage.getItem(cfg.PERSONAL_KEY || "personalization"));
      var parts = [];
      var hit = PL.watchWordHit(ev, pers);
      if (hit) parts.push("Matches your watch word \u201C" + hit + "\u201D");
      if (PL.isBoosted(ev, pers)) parts.push("An outlet you boosted reported this");
      if (!parts.length) return null;
      return el("p", "trust-line", parts.join(" · "));
    } catch (e) {
      return null;
    }
  }

  // The longer version of the story, continued (iteration 21,
  // owner ruling): the preview on the face is the opening of the
  // pipeline's summary_long, and the expansion used to start the
  // story over from the beginning, so the reader had to hunt for
  // where the new text started. The expansion now carries only
  // the continuation: the part of summary_long past the preview,
  // with no sentence appearing twice. The split is a pure
  // builder: an exact prefix match wins first; failing that,
  // leading sentences that already appear in the preview are
  // dropped one by one. When nothing is left, there is no block.
  function continuationText(preview, full) {
    if (typeof full !== "string" || !full.trim()) return "";
    if (typeof preview !== "string" || !preview.trim()) return full.trim();
    var norm = function (s) {
      return s.replace(/\s+/g, " ").trim();
    };
    var p = norm(preview);
    var f = norm(full);
    if (f.indexOf(p) === 0) return f.slice(p.length).trim();
    var sentences = splitSentences(f);
    // The model restates the preview in new words ("joined ... a joint
    // statement" against "have joined ... an urgent call"), so an exact
    // match is not enough: a sentence that mostly repeats a preview
    // sentence's content words is a repeat too (2026-12-05).
    var previewSentences = splitSentences(p).map(contentWords);
    var kept = sentences.filter(function (sent) {
      var n = norm(sent);
      if (p.indexOf(n) !== -1) return false;
      var words = contentWords(n);
      return !previewSentences.some(function (ps) {
        return mostlyRepeats(words, ps);
      });
    });
    return kept
      .map(function (s) {
        return s.trim();
      })
      .join(" ")
      .trim();
  }

  // A sentence ends at a stop followed by a capital or a quote, but not at an
  // initial or title ("U.S. Senate", "Mr. Lee") and never inside a number
  // ("1.79 billion"). Splitting on every full stop cut "U.S." in two.
  var ABBREV_END = /(?:\b[A-Za-z]\.|\b(?:Mr|Mrs|Ms|Dr|St|Sen|Rep|Gov|Gen|Col|Lt|Sgt|Prof|No|vs|Inc|Ltd|Co|Corp)\.)$/;
  function splitSentences(text) {
    var raw = text.split(/(?<=[.!?]["\u201d']?)\s+(?=[A-Z0-9"\u201c\u2018])/);
    var out = [];
    raw.forEach(function (piece) {
      if (out.length && ABBREV_END.test(out[out.length - 1])) {
        out[out.length - 1] += " " + piece;
      } else {
        out.push(piece);
      }
    });
    return out.filter(function (x) { return x.trim(); });
  }

  var REPEAT_STOP = {
    the: 1, and: 1, for: 1, with: 1, that: 1, this: 1, from: 1, have: 1, has: 1,
    had: 1, were: 1, was: 1, been: 1, into: 1, over: 1, also: 1, their: 1,
    which: 1, will: 1, are: 1, but: 1, its: 1, who: 1, after: 1, amid: 1,
  };
  function contentWords(text) {
    var out = {};
    (text.toLowerCase().match(/[a-z0-9\u00c0-\u024f]{3,}/g) || []).forEach(function (w) {
      if (!REPEAT_STOP[w]) out[w] = true;
    });
    return out;
  }
  // Share of the smaller sentence's content words found in the other.
  function mostlyRepeats(a, b) {
    var ak = Object.keys(a), bk = Object.keys(b);
    var small = ak.length <= bk.length ? ak : bk;
    var big = ak.length <= bk.length ? b : a;
    if (small.length < 5) return false;
    var hit = small.filter(function (w) { return big[w]; }).length;
    return hit / small.length >= 0.5;
  }

  function extendedBlock(ev) {
    var text = continuationText(ev.consensus_summary, ev.summary_long);
    if (!text) return null;
    var wrap = el("div", "extended");
    wrap.appendChild(el("h3", "extended-title", "More of the story"));
    wrap.appendChild(el("p", "extended-text", text));
    return wrap;
  }

  // Whether the story is NOT well sourced, from the signals the
  // scoring already records (iteration 21, owner ruling): a
  // single source story, or one backed by fewer than three
  // independent reports (lineage_count, the same count the old
  // Well sourced line was built from). Well sourced stories
  // carry no mark at all; an unknown count claims nothing.
  function notWellSourced(ev) {
    if (ev.single_source) return true;
    return ev.lineage_count != null && ev.lineage_count < 3;
  }

  function sourcingNote(ev) {
    var parts = [];
    if (ev.single_source) {
      parts.push("This story rests on a single source so far.");
    }
    if (ev.lineage_count != null && ev.lineage_count < 3) {
      parts.push(
        "It is backed by " + ev.lineage_count +
          (ev.lineage_count === 1
            ? " independent report"
            : " independent reports") +
          "; a story counts as well sourced here at three or more."
      );
    }
    parts.push(
      "Everything in the feed cleared the same bar; this mark " +
        "only says the reporting behind this one is still thin."
    );
    return parts.join(" ");
  }

  // The quiet trust line under the score, in two tiers. The card face
  // carries only what should give the reader pause: the caution flags,
  // when they apply. When neither flag applies and the reporting behind
  // the card is broad (three or more independent reports), it carries
  // one short conclusion instead. The counts themselves live in the
  // why this score section, not here. Returns the line's text, or null
  // when the face should carry nothing.
  function trustLineText(ev) {
    var parts = [];
    if (ev.single_source) parts.push("Single source");
    if (ev.early_developing) parts.push("Still developing");
    if (parts.length) return parts.join(" · ");
    // No "Well sourced" line (iteration 21, owner ruling):
    // everything that clears the filter is expected to be well
    // sourced, so saying so is noise. The exception is flagged
    // instead, by the mark in the card's top row (notWellSourced).
    return null;
  }

  function trustLine(ev) {
    var text = trustLineText(ev);
    if (text == null) return null;
    return el("p", "trust-line", text);
  }

  // The words the card face carries for the score: the cue a new
  // reader needs, as quiet text, with the scale stated. "Significance
  // 6.0 of 10", never a pill.
  function scoreFaceText(ev) {
    return "Significance " + ev.composite.toFixed(1) + " of 10";
  }

  // The score tile's heat (iteration 13, owner ruling): the tile
  // keeps just the number, and its color runs green to yellow to
  // red as significance rises, in steps honest to the bands:
  // under 4 green, the 4s yellow green, the 5s yellow, the 6s
  // amber, the 7s orange, 8 and above red. A pure builder, so
  // the mapping is pinned by tests, and the stylesheet owns the
  // colors themselves (both themes).
  function scoreHeatClass(composite) {
    if (composite >= 8) return "heat-red";
    if (composite >= 7) return "heat-orange";
    if (composite >= 6) return "heat-amber";
    if (composite >= 5) return "heat-yellow";
    if (composite >= 4) return "heat-lime";
    return "heat-green";
  }

  // A domain's color family key (iteration 13, owner ruling):
  // each subject has its own color, defined once in the design
  // tokens; this slug is how a tag names its family, here and
  // everywhere the subject tag appears. Pure and total: any
  // string slugs deterministically.
  function domainSlug(domain) {
    return String(domain || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  // The card face marker for a story arc that has reached an end:
  // resolved, or gone quiet. Developing and faded arcs carry nothing;
  // the face stays clean while a story is simply in motion. The
  // wording is plain and small, a status, not a headline.
  var ARC_FACE_LABELS = {
    resolved: "Arc resolved",
    stalled: "Story gone quiet",
  };

  function arcStatusText(status) {
    return ARC_FACE_LABELS[status] || null;
  }

  // The card face's one metadata line: the trust words and the arc's
  // end, joined on a single row ("Well sourced · Arc resolved"). Two
  // stacked lines cost vertical space on every card that carried
  // both, for no gain in clarity. The caution flags still lead: when
  // the trust words are a caution, they come first on the line, and
  // the arc's status follows. Returns null when the face should
  // carry no line at all.
  function metaLineText(ev, arcStatus) {
    var parts = [];
    var trust = trustLineText(ev);
    if (trust) parts.push(trust);
    var arc = arcStatus ? arcStatusText(arcStatus) : null;
    if (arc) parts.push(arc);
    return parts.length ? parts.join(" · ") : null;
  }

  // The headline's target: the article itself. The event carries
  // the pipeline's primary link (primary_link: the representative
  // item's URL, the highest tier source's earliest piece, the same
  // link the sources list orders first), and the headline opens
  // it. Without a primary link, the first source in the card's own
  // order stands in. Without any links at all there is nowhere to
  // go, and the headline stays plain text. A pure builder, so the
  // tests can pin the choice without a DOM.
  function headlineHref(ev) {
    if (ev.primary_link) return ev.primary_link;
    var links = orderedLinks(ev);
    return links.length ? links[0].url : null;
  }

  // A recursive class search over a card's subtree: the actions
  // and the expand control no longer sit at fixed depths (the
  // actions ride in the meta row, the expand control in the
  // assessment row), so the state setters find them by class,
  // the way the tests do.
  function findByClass(node, cls) {
    if (!node) return null;
    if ((" " + (node.className || "") + " ").indexOf(" " + cls + " ") !== -1)
      return node;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      var hit = findByClass(kids[i], cls);
      if (hit) return hit;
    }
    return null;
  }

  // The seen treatment, applied to a card already on the page (the
  // feed calls this as a story scrolls past): the card takes the
  // muted class, and that is all (iteration 13, owner ruling: the
  // word Read came off the face; it read as a broken control, and
  // the quiet treatment carries the meaning on its own).
  // Building a card with opts.seen lands in exactly this state.
  function applySeen(node) {
    if (!node) return;
    if ((" " + (node.className || "") + " ").indexOf(" card-seen ") === -1) {
      node.className = ((node.className || "") + " card-seen").trim();
    }
  }

  // The read treatment (Dec 2, 2026, owner refinement): grey
  // means READ, not merely passed. A story the reader actually
  // engaged with (the feed's dwell, expansion, and save signals)
  // takes the same muted treatment the seen class carries, under
  // its own class, so the two states never blur: seen is the
  // feed's bookkeeping, read is the reader's engagement, and
  // only read paints. Building a card with opts.read lands in
  // exactly this state.
  function applyRead(node) {
    if (!node) return;
    if ((" " + (node.className || "") + " ").indexOf(" card-read ") === -1) {
      node.className = ((node.className || "") + " card-read").trim();
    }
  }

  function findAllByClass(node, cls, out) {
    out = out || [];
    if (!node) return out;
    if ((" " + (node.className || "") + " ").indexOf(" " + cls + " ") !== -1) {
      out.push(node);
    }
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      findAllByClass(kids[i], cls, out);
    }
    return out;
  }

  // The card's actions (iteration 12; moved in iteration 13,
  // owner ruling): the non touch equivalents of the swipe model.
  // They live in the expanded set now, never on the face: the
  // face is three things only, and swiping covers the gestures
  // there. In the expansion the words are plain text buttons.
  // Save is a toggle: at rest it reads Save, saved it reads
  // Saved and carries the pressed state. Dismiss takes the story
  // out of the feed. Share (Dec 2, 2026) hands the story to
  // someone else as a link; it is a reader tool, carries no
  // counts and no names, and asks for nothing back. Cards whose
  // page wires no actions (the archive) carry none.
  function actionsRow(ev, opts) {
    var row = el("div", "card-actions");
    if (opts.onShare) {
      var share = el("button", "card-action card-action-share", "Share");
      share.type = "button";
      share.setAttribute("aria-label", "Share this story");
      share.addEventListener("click", function () {
        opts.onShare(ev);
      });
      row.appendChild(share);
    }
    if (opts.onSave) {
      var save = el(
        "button",
        "card-action card-action-save",
        opts.saved ? "Saved" : "Save"
      );
      save.type = "button";
      save.setAttribute("aria-pressed", opts.saved ? "true" : "false");
      save.setAttribute(
        "aria-label",
        opts.saved ? "Remove from saved" : "Save for later"
      );
      save.addEventListener("click", function () {
        opts.onSave(ev);
      });
      row.appendChild(save);
    }
    if (opts.onDismiss) {
      var dismiss = el("button", "card-action card-action-dismiss", "Dismiss");
      dismiss.type = "button";
      dismiss.setAttribute("aria-label", "Dismiss from the feed");
      dismiss.addEventListener("click", function () {
        opts.onDismiss(ev);
      });
      row.appendChild(dismiss);
    }
    return row;
  }

  // The face's quick actions (Dec 2, 2026, owner ruling): on a
  // stage card, Share and Save stand on the card itself, always
  // visible with no scrolling and no expansion. The owner
  // accepts that this breaks the one top line rule on purpose:
  // the two tools a reader reaches for mid story do not hide
  // behind the expansion. They are icon buttons in the app's
  // icon style, they run the same handlers the expansion's text
  // actions run (the share behavior and the save toggle), and
  // the double tap save keeps working beside them; the button
  // is an addition, not a replacement. The list form keeps its
  // actions in the expansion, as before.
  var QUICK_SHARE_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><circle cx="6" cy="12" r="2.6"/>' +
    '<circle cx="17.5" cy="5.5" r="2.6"/>' +
    '<circle cx="17.5" cy="18.5" r="2.6"/>' +
    '<path d="M8.3 10.8l6.9-4M8.3 13.2l6.9 4"/></svg>';
  var QUICK_SAVE_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><path d="M6.5 4h11v16l-5.5-4-5.5 4z"/></svg>';

  function quickActionsRow(ev, opts) {
    var row = el("div", "card-quick");
    if (opts.onShare) {
      var share = el("button", "card-quick-btn card-quick-share");
      share.type = "button";
      share.setAttribute("aria-label", "Share this story");
      share.title = "Share";
      share.innerHTML = QUICK_SHARE_SVG;
      share.addEventListener("click", function (e) {
        e.stopPropagation();
        opts.onShare(ev);
      });
      row.appendChild(share);
    }
    if (opts.onSave) {
      var save = el("button", "card-quick-btn card-quick-save");
      save.type = "button";
      save.setAttribute("aria-pressed", opts.saved ? "true" : "false");
      save.setAttribute(
        "aria-label",
        opts.saved ? "Remove from saved" : "Save for later"
      );
      save.title = opts.saved ? "Saved" : "Save";
      save.innerHTML = QUICK_SAVE_SVG;
      save.addEventListener("click", function (e) {
        e.stopPropagation();
        opts.onSave(ev);
      });
      row.appendChild(save);
    }
    return row;
  }

  // Bring a rendered card's save control in line with the store,
  // in place, the way applySeen brings the seen treatment: the
  // feed calls this when a swipe or a button changes the state,
  // so the card never has to rebuild to say it is saved.
  function setSavedState(node, saved) {
    if (!node) return;
    // Every save control on the card follows the store: the
    // expansion's text button and, on a stage card, the face's
    // quick save button (Dec 2, 2026), which carries the state
    // in its pressed state and its filled bookmark alone.
    findAllByClass(node, "card-action-save").forEach(function (btn) {
      btn.textContent = saved ? "Saved" : "Save";
      btn.setAttribute("aria-pressed", saved ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        saved ? "Remove from saved" : "Save for later"
      );
    });
    findAllByClass(node, "card-quick-save").forEach(function (btn) {
      btn.setAttribute("aria-pressed", saved ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        saved ? "Remove from saved" : "Save for later"
      );
    });
  }

  // The swipe model (iteration 12; the motion itself reworked in
  // iteration 13, owner ruling): a horizontal drag moves the card
  // with the finger, the way the dating apps do it, tilting a
  // little as it travels. No words ride the gesture. While the
  // card moves, a small stamp fades in at the edge it travels
  // toward, a bookmark for the save on the right, an X for the
  // dismiss on the left, growing clearer the further the card
  // goes. Past the threshold the stamp lands: on a save it stays
  // a moment on the settled card while the card springs back,
  // telling the reader the story was saved; on a dismiss the
  // card slides the rest of the way off with the X riding it,
  // and only then does the handler hear about it. A drag that
  // starts on anything interactive (a link, a button, a
  // disclosure) is never a swipe, and a mostly vertical drag is
  // the page's scroll, untouched: the card claims only clearly
  // horizontal movement. Under reduced motion nothing slides or
  // springs (the stylesheet stills transitions), the stamps
  // still land, and a dismiss is handed over at once. Returns a
  // detach function.
  var SWIPE_THRESHOLD = 72;

  var STAMP_SAVE_SVG =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M7 4.5h10V20l-5-3.6L7 20z"/></svg>';
  var STAMP_DISMISS_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.6" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M6 6l12 12M18 6L6 18"/></svg>';

  function makeStamp(kind) {
    var s = document.createElement("span");
    s.className = "swipe-stamp swipe-stamp-" + kind;
    s.setAttribute("aria-hidden", "true");
    if (kind === "unsave") {
      // The unsave answer (iteration 14): not a symbol but the
      // word itself, a small pill in the save stamp's place.
      s.textContent = "Unsaved";
    } else {
      s.innerHTML = kind === "save" ? STAMP_SAVE_SVG : STAMP_DISMISS_SVG;
    }
    return s;
  }

  // Flash a stamp on a card from outside the gesture layer: the
  // Save button's answer (iteration 14). The save stamp lands on
  // a save; the Unsaved pill lands on an unsave, in the same
  // place, with the same brief stay. Finds the gesture layer's
  // stamps when they exist, builds its own when they do not.
  // The centered save confirmation (iteration 23, owner
  // ruling): a double tap save, or the Save button, answers
  // with one large mark in the middle of the visible screen,
  // never in a corner of a card the reader may have scrolled
  // away from. It is fixed to the viewport, takes no input,
  // stays about a second, and replaces itself rather than
  // stacking. The unsaved state gets the same treatment, its
  // mark struck through.
  var saveConfirmation = null;
  var saveConfirmationTimer = null;

  function showSaveConfirmation(saved) {
    if (saveConfirmationTimer) {
      clearTimeout(saveConfirmationTimer);
      saveConfirmationTimer = null;
    }
    if (saveConfirmation) {
      saveConfirmation.remove();
      saveConfirmation = null;
    }
    var overlay = el("div", "save-confirmation");
    overlay.setAttribute("aria-hidden", "true");
    var mark = el("span", "save-confirmation-mark");
    mark.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true">' +
      '<path d="M6 4.5h12V21l-6-4.2L6 21z"/>' +
      (saved ? "" : '<path d="M4 4l16 16"/>') +
      "</svg>";
    overlay.appendChild(mark);
    overlay.appendChild(
      el("span", "save-confirmation-label", saved ? "Saved" : "Unsaved")
    );
    document.body.appendChild(overlay);
    saveConfirmation = overlay;
    saveConfirmationTimer = setTimeout(function () {
      if (saveConfirmation === overlay) {
        overlay.remove();
        saveConfirmation = null;
      }
      saveConfirmationTimer = null;
    }, 950);
  }

  // The deck's progress, Kindle style (iteration 23): small
  // text in the stage card's foot, the position in the deck
  // and the reading time the rest of the deck still holds,
  // estimated the same way the status line estimates it. The
  // feed computes both and hands them over; this only writes.
  function setStageProgress(node, position, total, readingTime) {
    if (!node) return;
    var progress = findByClass(node, "card-progress");
    if (!progress) return;
    var text = position + " of " + total;
    if (readingTime) text += " \u00b7 " + readingTime + " left";
    progress.textContent = text;
    progress.setAttribute("aria-label", text);
  }

  // The Zen ripple (iteration 23): one soft ripple from the
  // exact tap point on a stage card, expanding and fading in
  // under a second. A second tap replaces it; it never stacks,
  // never delays the tap it rides on, and reduced motion
  // removes it whole.
  function attachStageRipple(node) {
    if (!node || !node.addEventListener) return function () {};
    var activeRipple = null;

    function removeRipple() {
      if (activeRipple) {
        activeRipple.remove();
        activeRipple = null;
      }
    }
    function onDown(e) {
      if (e.button != null && e.button !== 0) return;
      if (isInteractiveWithin(node, e.target)) return;
      node._rippleStartX = e.clientX;
      node._rippleStartY = e.clientY;
    }
    function onUp(e) {
      if (node._rippleStartX == null) return;
      var dx = e.clientX - node._rippleStartX;
      var dy = e.clientY - node._rippleStartY;
      var x = e.clientX;
      var y = e.clientY;
      node._rippleStartX = null;
      node._rippleStartY = null;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return;
      if (
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      var rect = node.getBoundingClientRect();
      removeRipple();
      var ripple = el("span", "card-ripple");
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.left = x - rect.left + node.scrollLeft + "px";
      ripple.style.top = y - rect.top + node.scrollTop + "px";
      node.appendChild(ripple);
      activeRipple = ripple;
      ripple.addEventListener("animationend", function () {
        if (activeRipple === ripple) {
          ripple.remove();
          activeRipple = null;
        }
      });
      window.setTimeout(function () {
        if (activeRipple === ripple) {
          ripple.remove();
          activeRipple = null;
        }
      }, 850);
    }
    function onCancel() {
      node._rippleStartX = null;
      node._rippleStartY = null;
    }
    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onCancel);
    return function () {
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onCancel);
      removeRipple();
    };
  }

  // Flash a stamp on a card from outside the gesture layer: the
  // Save button's answer (iteration 14). Save and unsave now
  // answer with the centered confirmation above (iteration
  // 23); any other kind keeps the card stamp it always had.
  function flashStamp(node, kind) {
    if (kind === "save" || kind === "unsave") {
      showSaveConfirmation(kind === "save");
      return;
    }
    if (!node) return;
    var stamp = findByClass(node, "swipe-stamp-" + kind);
    if (!stamp) {
      stamp = makeStamp(kind);
      node.appendChild(stamp);
    }
    stamp.style.opacity = "1";
    node.classList.add("stamp-" + kind);
    setTimeout(function () {
      node.classList.remove("stamp-" + kind);
      stamp.style.opacity = "";
    }, 950);
  }

  function attachSwipe(node, handlers) {
    if (!node || !handlers || !node.addEventListener) return function () {};
    var startX = null;
    var startY = null;
    var dx = 0;
    var dragging = false;
    var stampSave = null;
    var stampDismiss = null;
    var stampUnsave = null;
    var flashTimer = null;

    function stamps() {
      if (stampSave) return;
      stampSave = makeStamp("save");
      stampDismiss = makeStamp("dismiss");
      stampUnsave = makeStamp("unsave");
      node.appendChild(stampSave);
      node.appendChild(stampDismiss);
      node.appendChild(stampUnsave);
    }

    function interactive(target) {
      var n = target;
      while (n && n !== node) {
        var tag = n.tagName;
        if (
          tag === "A" ||
          tag === "BUTTON" ||
          tag === "INPUT" ||
          tag === "SELECT" ||
          tag === "TEXTAREA" ||
          tag === "SUMMARY" ||
          tag === "LABEL"
        )
          return true;
        n = n.parentNode;
      }
      return false;
    }

    function reducedMotion() {
      return !!(
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    }

    function clearGesture() {
      node.classList.remove("swiping");
      node.style.transform = "";
      if (stampSave) stampSave.style.opacity = "";
      if (stampDismiss) stampDismiss.style.opacity = "";
      if (stampUnsave) stampUnsave.style.opacity = "";
    }

    // The landed stamp: it stays on the settled card a moment,
    // long enough to be read as the gesture's answer. A right
    // swipe on an already saved story unsaves it (iteration 14),
    // and its answer is the Unsaved pill, not the bookmark.
    function flashStamp(kind) {
      stamps();
      var stamp =
        kind === "save"
          ? stampSave
          : kind === "unsave"
            ? stampUnsave
            : stampDismiss;
      stamp.style.opacity = "1";
      node.classList.add("stamp-" + kind);
      if (flashTimer) clearTimeout(flashTimer);
      flashTimer = setTimeout(function () {
        node.classList.remove("stamp-save", "stamp-dismiss", "stamp-unsave");
        stamp.style.opacity = "";
      }, 950);
    }

    function onDown(e) {
      if (e.button != null && e.button !== 0) return;
      if (interactive(e.target)) return;
      if (flashTimer) {
        clearTimeout(flashTimer);
        node.classList.remove("stamp-save", "stamp-dismiss", "stamp-unsave");
        if (stampSave) stampSave.style.opacity = "";
        if (stampDismiss) stampDismiss.style.opacity = "";
        if (stampUnsave) stampUnsave.style.opacity = "";
      }
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dragging = false;
    }

    function onMove(e) {
      if (startX == null) return;
      var mx = e.clientX - startX;
      var my = e.clientY - startY;
      if (!dragging) {
        if (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.4) return;
        dragging = true;
        dx = mx;
        stamps();
        node.classList.add("swiping");
        if (node.setPointerCapture && e.pointerId != null) {
          try {
            node.setPointerCapture(e.pointerId);
          } catch (err) {
            /* capture is an enhancement */
          }
        }
      }
      dx = mx;
      var tilt = Math.max(-3, Math.min(3, dx * 0.03));
      node.style.transform =
        "translateX(" + dx + "px) rotate(" + tilt + "deg)";
      var p = Math.min(1, Math.abs(dx) / SWIPE_THRESHOLD);
      // Dragging right on a saved story is an unsave in the
      // making: its pill fades in where the bookmark would.
      var rightStamp =
        handlers.isSaved && handlers.isSaved() ? stampUnsave : stampSave;
      var otherStamp = rightStamp === stampSave ? stampUnsave : stampSave;
      if (rightStamp) rightStamp.style.opacity = dx > 8 ? String(p) : "";
      if (otherStamp) otherStamp.style.opacity = "";
      if (stampDismiss)
        stampDismiss.style.opacity = dx < -8 ? String(p) : "";
    }

    function onUp() {
      if (startX == null) return;
      var wasDragging = dragging;
      var finalDx = dx;
      startX = null;
      dragging = false;
      if (!wasDragging) {
        clearGesture();
        return;
      }
      if (finalDx >= SWIPE_THRESHOLD) {
        clearGesture();
        // The handler answers what the gesture did: "unsaved"
        // when the story was already saved and the swipe let it
        // go, anything else (including no answer) reads as a save.
        var outcome = handlers.onSwipeSave
          ? handlers.onSwipeSave()
          : undefined;
        flashStamp(outcome === "unsaved" ? "unsave" : "save");
      } else if (finalDx <= -SWIPE_THRESHOLD) {
        if (reducedMotion()) {
          clearGesture();
          if (handlers.onSwipeDismiss) handlers.onSwipeDismiss();
        } else {
          // The card finishes the journey the finger started,
          // the X riding it off the screen.
          if (stampDismiss) stampDismiss.style.opacity = "1";
          if (stampSave) stampSave.style.opacity = "";
          if (stampUnsave) stampUnsave.style.opacity = "";
          node.classList.remove("swiping");
          node.classList.add("card-leaving");
          requestAnimationFrame(function () {
            node.style.transform = "translateX(-110%)";
            node.style.opacity = "0";
          });
          setTimeout(function () {
            if (handlers.onSwipeDismiss) handlers.onSwipeDismiss();
          }, 210);
        }
      } else {
        clearGesture();
      }
    }

    // A pointercancel is the browser taking the gesture back,
    // most often to scroll the page (iteration 21, owner found
    // defect): it must cancel the swipe, never complete it. It
    // was wired to onUp, so a diagonal scroll that the browser
    // claimed mid drag could land past the dismiss threshold and
    // dismiss a story the reader had only viewed; the dismissal
    // persisted, so the story was simply gone on the next visit.
    // Cancel clears the gesture and fires nothing.
    function onCancel() {
      startX = null;
      dragging = false;
      dx = 0;
      clearGesture();
    }

    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onCancel);
    return function () {
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onCancel);
    };
  }

  // The card view's gesture model (iteration 21, owner ruling;
  // iteration 22 makes it physical again): sideways moves
  // between stories and nothing else; a double tap saves or
  // unsaves; swipe down dismisses; swipe up expands or
  // collapses. The four never overlap: direction is decided by
  // the dominant axis past a threshold, a tap is a press with
  // almost no travel, and a cancelled gesture fires nothing.
  //
  // Iteration 22, from the owner's live use: the card is a
  // genuinely movable element again. It follows the finger as
  // the swipe builds (the list view's swipe never lost this;
  // the deck's first gesture pass dropped it, and paging read
  // as a jump cut), and on release past the threshold it is
  // thrown the rest of the way off with the finger's own
  // momentum; the incoming card is pulled in from the side it
  // enters (the feed marks the direction on the new card). A
  // short swipe settles back. While the card is expanded,
  // vertical drags scroll the card's own content instead (the
  // feed reports the state through isExpanded), so reading a
  // long story never dismisses it; and a reader who keeps
  // scrolling down on an unexpanded card, by wheel or by the
  // upward drag that already expands, flows into the full
  // story (onWheel below). The card carries touch-action: none
  // and overscroll-behavior: none (the stylesheet), and an
  // active drag preventDefaults its moves, so the browser
  // never claims a card gesture for page scroll or pull to
  // refresh. Text selection is suppressed on the card's own
  // surface (the stylesheet's user-select, and preventDefault
  // on the press and the double tap here), so a double tap
  // saves without also painting the story's words; links and
  // buttons are never part of a gesture and stay tappable.
  function attachDeckGestures(node, handlers) {
    if (!node || !handlers || !node.addEventListener) return function () {};
    var startX = null;
    var startY = null;
    var lastY = null;
    var lastTapAt = 0;
    var axis = null; // "x" or "y", once the drag declares itself
    var samples = []; // recent [time, x, y] for the throw's momentum
    var thrown = false;
    var expandFired = false;
    // Collapse on scroll back (Dec 2, 2026, owner ruling): a
    // drag that starts with an expanded card already at its top
    // and pulls down past the throw threshold collapses the
    // card mid gesture, the mirror of the read further drag
    // that opens it; collapseFired then holds the rest of the
    // gesture to a settle, so the release can never dismiss
    // the card it just closed.
    var collapseFired = false;
    var startAtTop = false;
    // The dismissal's X (Dec 2, 2026, owner ruling): as the
    // reader swipes down, the same dismiss stamp the list's
    // swipe uses fades in with the drag's progress, the pair to
    // the save symbol's treatment, and rides the card off on a
    // completed dismissal. Built lazily, and only where the
    // node and the document support it.
    var stampDismiss = null;

    function dismissStamp() {
      if (stampDismiss) return stampDismiss;
      if (!node.appendChild || typeof document === "undefined") return null;
      stampDismiss = makeStamp("dismiss");
      node.appendChild(stampDismiss);
      return stampDismiss;
    }

    function clearDismissStamp() {
      if (stampDismiss) stampDismiss.style.opacity = "";
    }

    function interactive(target) {
      var n = target;
      while (n && n !== node) {
        var tag = n.tagName;
        if (
          tag === "A" || tag === "BUTTON" || tag === "INPUT" ||
          tag === "SELECT" || tag === "TEXTAREA" || tag === "SUMMARY" ||
          tag === "LABEL"
        )
          return true;
        n = n.parentNode;
      }
      return false;
    }

    function reducedMotion() {
      return !!(
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    }

    function expanded() {
      if (node._noExpand) return true;
      return !!(handlers.isExpanded && handlers.isExpanded());
    }

    function settle() {
      node.classList.remove("deck-throwing");
      node.classList.add("deck-settling");
      node.style.transform = "";
      node.style.opacity = "";
      clearDismissStamp();
      setTimeout(function () {
        node.classList.remove("deck-settling");
      }, 320);
    }

    // Finish the journey the finger started, then hand the
    // gesture's meaning to the feed once the card is gone.
    function throwOut(transform, done) {
      if (reducedMotion()) {
        if (done) done();
        return;
      }
      thrown = true;
      node.classList.add("deck-throwing");
      requestAnimationFrame(function () {
        node.style.transform = transform;
        node.style.opacity = "0";
      });
      setTimeout(function () {
        if (done) done();
      }, 215);
    }

    // The dismissal's breath out (iteration 23): the card
    // sinks and dissolves on the house ease, slower than a
    // paging throw, while the next card rises into its place.
    function throwOutSlow(transform, done) {
      if (reducedMotion()) {
        if (done) done();
        return;
      }
      thrown = true;
      node.classList.add("deck-dismissing");
      requestAnimationFrame(function () {
        node.style.transform = transform;
        node.style.opacity = "0";
      });
      setTimeout(function () {
        if (done) done();
      }, 430);
    }

    function velocity() {
      if (samples.length < 2) return { x: 0, y: 0 };
      var first = samples[0];
      var last = samples[samples.length - 1];
      var dt = Math.max(1, last[0] - first[0]);
      return {
        x: (last[1] - first[1]) / dt,
        y: (last[2] - first[2]) / dt,
      };
    }

    function onDown(e) {
      if (e.button != null && e.button !== 0) return;
      if (interactive(e.target)) return;
      // The press itself never starts a text selection on the
      // card's surface (iteration 22): a double tap is two of
      // these, and the second one's default is what painted
      // the words. Interactive children returned above, so
      // links and buttons keep their own behavior whole.
      if (e.cancelable) e.preventDefault();
      startX = e.clientX;
      startY = e.clientY;
      lastY = e.clientY;
      axis = null;
      thrown = false;
      expandFired = false;
      collapseFired = false;
      startAtTop = node.scrollTop <= 0;
      clearDismissStamp();
      samples = [[Date.now(), e.clientX, e.clientY]];
      node.classList.remove("deck-settling", "deck-throwing");
      node.style.transform = "";
      node.style.opacity = "";
    }

    function onMove(e) {
      if (startX == null || thrown) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      samples.push([Date.now(), e.clientX, e.clientY]);
      if (samples.length > 6) samples.shift();
      if (!axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
        if (node.setPointerCapture && e.pointerId != null) {
          try {
            node.setPointerCapture(e.pointerId);
          } catch (err) {
            /* capture is an enhancement */
          }
        }
      }
      // An active card drag is the card's alone: the browser
      // must not turn it into a page scroll or a pull to
      // refresh midway (iteration 22, owner found defect).
      if (e.cancelable) e.preventDefault();
      // A young sideways lock can still be a downward swipe
      // arriving by the thumb's arc: while the drag is young,
      // a strongly dominant vertical travel reclaims it. This
      // misread is what made swipe down unreliable (iteration
      // 23 diagnosis): the release then read as a failed
      // sideways swipe and the dismissal never registered.
      if (
        axis === "x" &&
        Math.abs(dy) > Math.abs(dx) * 1.3 &&
        Math.abs(dy) > 24
      ) {
        axis = "y";
        node.style.transform = "";
      }
      if (axis === "y" && collapseFired) {
        // The drag already closed the story mid gesture; the
        // rest of it is a hand coming to rest, moving nothing.
        lastY = e.clientY;
        return;
      }
      if (axis === "y" && expanded()) {
        // Collapse on scroll back (Dec 2, 2026): the reader has
        // scrolled the open story back to its top (this drag
        // started there) and keeps pulling down; past the same
        // threshold the opening drag uses, the card collapses
        // under the finger, symmetric with the drag that opened
        // it. A drag that started mid scroll only scrolls.
        if (
          !node._noExpand &&
          startAtTop &&
          dy >= 56 &&
          handlers.onToggleExpand
        ) {
          collapseFired = true;
          node.style.transform = "";
          handlers.onToggleExpand();
          lastY = e.clientY;
          return;
        }
        node.scrollTop -= e.clientY - lastY;
        lastY = e.clientY;
        return;
      }
      // The read further drag opens the story under the finger
      // (iteration 23): once the upward travel passes the
      // throw's own threshold, the expansion fires mid
      // gesture, and the rest of the same drag scrolls the
      // opened story through the branch above.
      if (
        axis === "y" &&
        !node._noExpand &&
        !expanded() &&
        !expandFired &&
        dy <= -56 &&
        handlers.onToggleExpand
      ) {
        expandFired = true;
        node.style.transform = "";
        handlers.onToggleExpand();
        lastY = e.clientY;
        return;
      }
      lastY = e.clientY;
      if (reducedMotion()) return;
      if (axis === "x") {
        var navDir = dx < 0 ? 1 : -1;
        if (handlers.atBoundary && handlers.atBoundary(navDir)) {
          // The deck's edge pushes back (iteration 23): the
          // card moves a short damped distance and will
          // settle home on release; it never leaves.
          var damp = Math.round(dx * 0.3);
          node.style.transform =
            "translateX(" + damp + "px) rotate(" + damp * 0.01 + "deg)";
          return;
        }
        var tilt = Math.max(-3, Math.min(3, dx * 0.025));
        node.style.transform =
          "translateX(" + dx + "px) rotate(" + tilt + "deg)";
      } else if (dy > 0) {
        node.style.transform = "translateY(" + dy + "px)";
        // The dismissal's X fades in with the swipe's progress,
        // full at the threshold the release will judge by.
        var stamp = dismissStamp();
        if (stamp) {
          stamp.style.opacity = String(Math.min(1, dy / 56));
        }
      } else {
        clearDismissStamp();
        // Upward drags lean against the expansion rather than
        // travelling with it: a third of the travel, so the
        // card strains toward opening without leaving its place.
        node.style.transform = "translateY(" + Math.round(dy * 0.32) + "px)";
      }
    }

    function onUp(e) {
      if (startX == null) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      startX = null;
      if (thrown) return;
      var adx = Math.abs(dx);
      var ady = Math.abs(dy);
      var v = velocity();
      if (adx < 12 && ady < 12) {
        var now = Date.now();
        if (now - lastTapAt < 320) {
          lastTapAt = 0;
          if (e.cancelable) e.preventDefault();
          if (handlers.onDoubleTap) handlers.onDoubleTap();
        } else {
          lastTapAt = now;
        }
        return;
      }
      if (collapseFired) {
        // The drag already collapsed the story; its release is
        // a settle, never the dismissal the same downward
        // travel would mean on a closed card.
        settle();
        return;
      }
      var verticalRelease = ady > adx * 1.3;
      if (!verticalRelease && (axis === "x" || (adx >= 56 && adx > ady * 1.3))) {
        var flick = Math.abs(v.x) > 0.45 && adx >= 24;
        if (adx >= 56 || flick) {
          var dir = dx < 0 ? 1 : -1;
          if (handlers.atBoundary && handlers.atBoundary(dir)) {
            settle();
            if (handlers.onBoundary) handlers.onBoundary(dir);
            return;
          }
          var out =
            "translateX(" +
            (dir === 1 ? -1 : 1) * (node.offsetWidth + 90) +
            "px) rotate(" + (dir === 1 ? -3 : 3) + "deg)";
          throwOut(out, function () {
            if (handlers.onNav) handlers.onNav(dir);
          });
        } else {
          settle();
        }
        return;
      }
      if (ady >= 56 || (Math.abs(v.y) > 0.45 && ady >= 24)) {
        if (expandFired) {
          // The drag already opened the story mid gesture;
          // its release is a scroll coming to rest, never a
          // second toggle that would shut what it opened.
          settle();
          return;
        }
        if (expanded() && !node._noExpand) {
          settle();
          return;
        }
        if (dy < 0) {
          settle();
          if (handlers.onToggleExpand) handlers.onToggleExpand();
        } else {
          // The X rides the card off at full strength, the way
          // the list's dismiss stamp rides its card.
          if (stampDismiss) stampDismiss.style.opacity = "1";
          throwOutSlow("translateY(105%)", function () {
            if (handlers.onDismiss) handlers.onDismiss();
          });
        }
        return;
      }
      settle();
    }

    function onCancel() {
      startX = null;
      axis = null;
      if (!thrown) settle();
    }

    // Keeping scrolling on an unexpanded card flows into the
    // full story (iteration 22): a downward wheel over the card
    // opens it instead of moving the page past it. Once open,
    // the wheel scrolls the card's own content natively and
    // this stands aside. Scrolling back collapses it (Dec 2,
    // 2026, owner ruling): a wheel up on an open card whose
    // content is already at its top closes the card, the exact
    // mirror of the wheel down that opened it; a wheel up with
    // content still scrolled just scrolls, natively.
    function onWheel(e) {
      if (expanded()) {
        if (
          !node._noExpand &&
          handlers.isExpanded &&
          handlers.isExpanded() &&
          e.deltaY < -2 &&
          node.scrollTop <= 0 &&
          handlers.onToggleExpand
        ) {
          if (e.cancelable) e.preventDefault();
          handlers.onToggleExpand();
        }
        return;
      }
      if (e.deltaY > 2) {
        if (e.cancelable) e.preventDefault();
        if (handlers.onToggleExpand) handlers.onToggleExpand();
      }
    }

    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onCancel);
    node.addEventListener("wheel", onWheel, { passive: false });
    return function () {
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onCancel);
      node.removeEventListener("wheel", onWheel);
    };
  }

  // The Ideas numbers (iteration 23, owner rulings): along the
  // top of an Ideas card sit up to three numbers, each tappable.
  // The score opens the why this score words for the lane (the
  // Ideas score is Permanence and breakout, never the main
  // lane's Scale average); the multiplier and the Hacker News
  // points each open one plain sentence with the card's real
  // figure. A number the item does not carry is never rendered.
  function formatReach(x) {
    var r = Math.round(Number(x) * 10) / 10;
    return r % 1 === 0 ? String(r) : r.toFixed(1);
  }

  function ideasScoreNote(ev) {
    var text =
      "The Ideas score mixes two things: how long the essay " +
      "will still matter counts for 60 percent, and how far it " +
      "broke out beyond its own blog's usual reach counts for " +
      "40 percent.";
    if (ev.permanence != null) {
      text +=
        " This essay's Permanence is " +
        Number(ev.permanence).toFixed(1) +
        " of 10.";
    }
    return text;
  }

  // The deck's edges answer back (iteration 23): a brief
  // centered message naming the edge, fixed to the viewport,
  // one at a time, shared by every deck in the app.
  var boundaryMessage = null;
  var boundaryMessageTimer = null;

  function showDeckBoundary(message) {
    if (boundaryMessage) {
      boundaryMessage.textContent = message;
      return;
    }
    boundaryMessage = el("div", "deck-boundary-message", message);
    boundaryMessage.setAttribute("role", "status");
    boundaryMessage.setAttribute("aria-live", "polite");
    document.body.appendChild(boundaryMessage);
    boundaryMessageTimer = window.setTimeout(function () {
      if (boundaryMessage) boundaryMessage.remove();
      boundaryMessage = null;
      boundaryMessageTimer = null;
    }, 1100);
  }

  // Language names for the translated tag: the codes the feed
  // actually carries, in the reader's words.
  var LANGUAGE_NAMES = {
    es: "Spanish", de: "German", fr: "French", pt: "Portuguese",
    it: "Italian", nl: "Dutch", ar: "Arabic", he: "Hebrew",
    hi: "Hindi", zh: "Chinese", ja: "Japanese", ko: "Korean",
    ru: "Russian", uk: "Ukrainian", pl: "Polish", tr: "Turkish",
    fa: "Persian", ur: "Urdu", bn: "Bengali", ta: "Tamil",
    te: "Telugu", ml: "Malayalam", id: "Indonesian",
    vi: "Vietnamese", th: "Thai", sv: "Swedish", no: "Norwegian",
    da: "Danish", fi: "Finnish", el: "Greek", cs: "Czech",
    ro: "Romanian", hu: "Hungarian", ca: "Catalan"
  };

  // Build one event card. opts.onArcClick(arcId), when given, is wired to
  // the "Previously on this story" button for events that belong to an arc.
  // opts.arcStatus, when given, is the arc's lifecycle status; a resolved
  // or gone quiet arc names itself on the face (see arcStatusText).
  // opts.now, when given, is the clock the card's relative time is
  // judged against (the feed's frozen briefing clock).
  // opts.seen marks a story the reader has already read: it stays in
  // its place in the list and turns quiet (iteration 11).
  // opts.full builds the expanded form (the card view's one
  // story, which opens expanded): everything on the card, the
  // trust and arc line in the assessment block. Without it the
  // card is the list form (iteration 11, owner ruling): the face
  // is the subject and date line, the headline, the blurb, and
  // the significance line, plus the card's down arrow; the arrow
  // expands the card in place to everything it carries, the
  // longer version of the story included.
  // opts.onToggleExpand(node, open), when given, hears about the
  // list form's expand control, so the feed can hold one card
  // open at a time.
  // opts.onSubjectClick(domain), when given, makes each subject
  // label a button that reads just that subject (the feed passes
  // it; the archive does not, and its labels stay labels).
  // opts.onSave(ev) and opts.onDismiss(ev), when given, add the
  // gesture actions row (iteration 12): the Save toggle and the
  // Dismiss button, the swipe model's non touch equivalents.
  // opts.saved marks the story as one the reader has saved.
  function eventCard(ev, opts) {
    opts = opts || {};
    var full = !!opts.full;
    var card = el("article", opts.seen ? "card card-seen" : "card");
    // Read (Dec 2, 2026): a story the reader engaged with takes
    // the muted read treatment from the start.
    if (opts.read) card.className += " card-read";
    // Below the bar (iteration 15): a story the subject view's
    // reveal let in under the reader's bar carries the quieter
    // treatment, so it never reads as the equal of the stories
    // that cleared the bar. Its score tile still shows its score.
    if (opts.belowBar) card.className += " card-below-bar";
    // An end of feed pool story (widely discussed, underrated):
    // it never cleared the bar, so it carries no score anywhere
    // on the card: no tile in the top line, no breakdown in the
    // expansion. The pool mark rides in on the event copy the
    // feed's resolver built (ev.pool); ordinary feed cards have
    // no mark and render exactly as before.
    var inPool = !!ev.pool;
    if (inPool) card.className += " card-pool card-pool-" + ev.pool;
    card.setAttribute("aria-labelledby", "h-" + ev.id);

    var meta = el("p", "card-meta");
    // Side feed items (2026-12-01) carry their lane as a badge in
    // the same row: a Local story in the main feed (or on its own
    // tab) is never mistaken for a main lane story, and its score
    // is read as its lane's score.
    if (ev.lane) {
      meta.appendChild(el(
        "span", "tag tag-lane tag-lane-" + ev.lane,
        ev.lane === "local" ? "Local" : "Ideas"
      ));
    }
    // The translated tag (iteration 23, owner ruling): a story
    // whose reporting arrived in no English at all was read and
    // translated by us, and the card says so in its top row.
    if (
      ev.languages &&
      ev.languages.length &&
      ev.languages.indexOf("en") === -1
    ) {
      var langName = LANGUAGE_NAMES[ev.languages[0]] || ev.languages[0];
      meta.appendChild(
        el("span", "tag tag-translated", "Translated from " + langName)
      );
    }
    (ev.domains || []).forEach(function (d) {
      if (opts.onSubjectClick) {
        var tag = el("button", "tag tag-link tag-domain-" + domainSlug(d), d);
        tag.type = "button";
        tag.addEventListener("click", function () {
          opts.onSubjectClick(d);
        });
        meta.appendChild(tag);
      } else {
        meta.appendChild(el("span", "tag tag-domain-" + domainSlug(d), d));
      }
    });
    meta.appendChild(
      el("span", "card-date", formatRelative(ev.event_date, opts.now))
    );
    // The score rides the same line as a small tile (iteration
    // 13, owner ruling): just the number, nothing else. The full
    // sentence form lives in the expanded set. Pool stories skip
    // the tile entirely: their composite is the one number this
    // card must never show.
    var tile;
    if (inPool) {
      // no tile
    } else if (ev.lane === "ideas") {
      tile = el(
        "button",
        "score-tile ideas-num " + scoreHeatClass(ev.composite),
        ev.composite.toFixed(1)
      );
      tile.type = "button";
      tile.setAttribute(
        "aria-label",
        "Score " + ev.composite.toFixed(1) + " of 10. Why this score"
      );
      tile.addEventListener("click", function (e) {
        e.stopPropagation();
        openInfoPop("Why this score", ideasScoreNote(ev));
      });
    } else {
      tile = el(
        "span",
        "score-tile " + scoreHeatClass(ev.composite),
        ev.composite.toFixed(1)
      );
      tile.setAttribute("role", "img");
      tile.setAttribute(
        "aria-label",
        "Significance score " + ev.composite.toFixed(1) + " of 10"
      );
    }
    if (tile) meta.appendChild(tile);
    if (ev.lane === "ideas" && ev.reach_multiplier != null) {
      var reachChip = el(
        "button",
        "score-tile ideas-num ideas-chip",
        formatReach(ev.reach_multiplier) + "x"
      );
      reachChip.type = "button";
      reachChip.setAttribute(
        "aria-label",
        "Reach multiplier. What this means"
      );
      (function (event_) {
        reachChip.addEventListener("click", function (e) {
          e.stopPropagation();
          openInfoPop(
            "Reach",
            "This reached " +
              formatReach(event_.reach_multiplier) +
              " times the impact this blog normally gets."
          );
        });
      })(ev);
      meta.appendChild(reachChip);
    }
    if (ev.lane === "ideas" && ev.hn_points) {
      var ptsChip = el(
        "button",
        "score-tile ideas-num ideas-chip",
        ev.hn_points + " PTS"
      );
      ptsChip.type = "button";
      ptsChip.setAttribute(
        "aria-label",
        "Hacker News points. What this means"
      );
      (function (event_) {
        ptsChip.addEventListener("click", function (e) {
          e.stopPropagation();
          openInfoPop(
            "Hacker News points",
            "This reached " +
              event_.hn_points +
              " points on Hacker News."
          );
        });
      })(ev);
      meta.appendChild(ptsChip);
    }
    // The not well sourced flag (iteration 21, owner ruling):
    // only the exception is marked, an exclamation in the top
    // row; tapping it explains plainly. Well sourced stories
    // show nothing here.
    if (ev.lane !== "ideas" && notWellSourced(ev)) {
      var flag = el("button", "sourcing-flag", "!");
      flag.type = "button";
      flag.setAttribute(
        "aria-label",
        "Not well sourced. What this means"
      );
      flag.title = "Not well sourced";
      (function (event_) {
        flag.addEventListener("click", function (e) {
          e.stopPropagation();
          openInfoPop("Not well sourced", sourcingNote(event_));
        });
      })(ev);
      meta.appendChild(flag);
    }
    card.appendChild(meta);

    // The lead outlet's pill is built after the summary, below.

    // The headline opens the article (owner ruling, iteration 10):
    // the event's primary link, in a new tab, with the source
    // links' own rel. The anchor keeps the headline's treatment at
    // rest; the link styling lives in the stylesheet's hover rule.
    var headline = el("h2", "card-headline");
    headline.id = "h-" + ev.id;
    var href = headlineHref(ev);
    if (href) {
      var headlineLink = el("a", "headline-link", ev.headline);
      headlineLink.href = href;
      headlineLink.target = "_blank";
      headlineLink.rel = "noopener noreferrer";
      headline.appendChild(headlineLink);
    } else {
      headline.textContent = ev.headline;
    }
    card.appendChild(headline);

    // The story reads first: the summary sits directly under the
    // headline, before any assessment. What happened, then why it
    // matters and how it was assessed, then the supporting evidence.
    // Simple mode (Dec 2, 2026): the face shows the story's plain
    // language version when the feed carries one (the pipeline's
    // simple_summary, written by the same pass that writes the
    // summaries); editions without the field fall back to the
    // consensus summary, so the mode works on every edition. The
    // headline always shows whole, and nothing about the score,
    // the ratings, or the bar changes with the wording.
    var faceSummary =
      opts.simple && ev.simple_summary
        ? ev.simple_summary
        : ev.consensus_summary;
    card.appendChild(el("p", "summary", faceSummary));

    // The story's lean spectrum rides at the bottom of the card
    // (built at the end of this function, after the expansion
    // region, so it is the last thing on the card in every form).

    // The assessment block: the significance line and the trust
    // and arc line, grouped as one quieter unit. Since iteration
    // 13 it lives in the expanded set (the full form carries it
    // on the card): the face's score is the tile in the top line.
    // The score line itself is quiet text beside a small dot:
    // "Significance 6.0 of 10", no pill, no fill. Every part of
    // it sits at the same weight and color: the number is a fact
    // in the sentence, not a badge shouting over the word. The
    // mark's label states the scale for assistive tech, and the
    // full explanation lives in the why this score section.
    var metaText = metaLineText(ev, opts.arcStatus);
    function buildAssess() {
      // The repeated score line is gone (iteration 21, owner
      // ruling): the score tile in the card's top row already
      // carries the number, and the expansion no longer restates
      // it as "Significance 7.0 of 10". The assessment block
      // keeps the caution and arc line only.
      var assess = el("div", "card-assess");
      if (metaText) assess.appendChild(el("p", "meta-line", metaText));
      // A side item says why its lane surfaced it, in the same
      // quiet register: "Covered by 6 outlets around Tucson",
      // "Broke out at 12 times its blog's usual reach".
      if (ev.lane && ev.lane_why) {
        assess.appendChild(el("p", "meta-line lane-why", ev.lane_why));
      }
      // A widely discussed story states its coverage plainly,
      // in the same quiet register: the count is the reason it
      // is here, and it is a count of outlets, never a score.
      if (ev.pool === "widely") {
        var covered = ev.coverage_count != null ? ev.coverage_count : ev.outlet_count;
        if (covered != null) {
          assess.appendChild(
            el("p", "meta-line pool-coverage", "Covered by " + covered + " outlets")
          );
        }
      }
      return assess;
    }

    // Everything past the face, in the order the card has always
    // carried it: the longer version of the story first (it is
    // the story, continued), then the scoring disclosure, the
    // differ section, the sources, the actions, and the arc
    // button.
    function appendRest(parent, stageSources) {
      var extended = extendedBlock(ev);
      if (extended) parent.appendChild(extended);
      var note = personalNote(ev);
      if (note) parent.appendChild(note);
      if (ev.lane !== "ideas" && !inPool)
        parent.appendChild(scoreBreakdown(ev));
      var differ = differBlock(ev);
      if (differ) parent.appendChild(differ);
      // The inline sources list is gone (iteration 21, owner
      // ruling): sources live behind the card's Sources button,
      // in a pop up that lists them all in one place. Nothing
      // scrolls a long list inside a card any more.
      if (opts.onSave || opts.onDismiss)
        parent.appendChild(actionsRow(ev, opts));
      if (ev.story_arc_id && opts.onArcClick) {
        var arcBtn = el("button", "arc-button", "Previously on this story");
        arcBtn.type = "button";
        arcBtn.addEventListener("click", function () {
          opts.onArcClick(ev.story_arc_id, ev.id);
        });
        parent.appendChild(arcBtn);
      }
    }

    // The card's foot (iteration 21, owner ruling; iteration 22
    // consistency fix): the lean spectrum of the story's rated
    // sources, always visible at the bottom of the card, and the
    // Sources button beside it. The spectrum is the at a glance
    // bias read: the rated sources' Left, Center, and Right
    // shares as one bar, the counts stated in words. Tapping
    // either opens the Sources pop up with every source and its
    // pill. The slot itself now renders on EVERY card
    // (iteration 22): below the coverage threshold it carries
    // one plain line in the same space, so the foot's shape
    // never changes between stories and its absence never reads
    // as breakage.
    function buildCardFoot() {
      var foot = el("div", "card-foot");
      if (opts.stage) {
        var progress = el("span", "card-progress");
        progress.setAttribute("aria-live", "off");
        foot.appendChild(progress);
      }
      if (ev.lane === "ideas") {
        // The Ideas foot (iteration 23, owner ruling): no
        // spectrum slot and no Sources button; in their place,
        // at the same weight, a direct link to the essay itself
        // on its blog.
        var blogName =
          (ev.links && ev.links[0] && ev.links[0].source) ||
          ev.lane_source ||
          "the blog";
        var blogLink = el(
          "a",
          "sources-button ideas-blog-link",
          "Read at " + blogName
        );
        if (ev.primary_link) {
          blogLink.href = ev.primary_link;
          blogLink.target = "_blank";
          blogLink.rel = "noopener noreferrer";
        }
        foot.appendChild(blogLink);
        return foot;
      }
      var bl = BL();
      if (bl && opts.biasIndex) {
        var names = sourceEntries(ev).map(function (link) {
          return link.source;
        });
        var cov = bl.coverage(opts.biasIndex, names);
        if (!cov) {
          var empty = el("span", "lean-bar lean-bar-empty");
          empty.appendChild(
            el("span", "lean-text", "Not enough rated sources yet")
          );
          foot.appendChild(empty);
        }
        if (cov) {
          var lean = el("button", "lean-bar");
          lean.type = "button";
          lean.setAttribute(
            "aria-label",
            "Story sources by lean: " + bl.coverageText(cov) +
              ". Open the sources"
          );
          var track = el("span", "coverage-bar lean-track");
          track.setAttribute("aria-hidden", "true");
          ["left", "center", "right"].forEach(function (band) {
            if (!cov.counts[band]) return;
            var seg = el("span", "coverage-seg coverage-" + band);
            seg.style.width = cov.shares[band] * 100 + "%";
            track.appendChild(seg);
          });
          lean.appendChild(track);
          lean.appendChild(
            el("span", "lean-text", bl.coverageText(cov))
          );
          lean.addEventListener("click", function (e) {
            e.stopPropagation();
            openSourcesPop(ev, opts.biasIndex);
          });
          foot.appendChild(lean);
        }
      }
      var sourcesBtn = el("button", "sources-button", "Sources");
      sourcesBtn.type = "button";
      sourcesBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        openSourcesPop(ev, opts.biasIndex);
      });
      foot.appendChild(sourcesBtn);
      return foot;
    }

    if (full) {
      // The full form (the archive, the Saved view): everything
      // on the card, in the settled order. No expand control; it
      // is all here.
      card.appendChild(buildAssess());
      appendRest(card, false);
      card.appendChild(buildCardFoot());
      return card;
    }

    // The expandable forms share one skeleton (iteration 13,
    // owner ruling): the face is exactly three things, the one
    // small top line (subject, how long ago, the score tile),
    // the title, and the short description. Everything else
    // waits in a region the card opens in place. Iteration 14
    // makes the opening unmissable (owner ruling): the whole
    // card face is the tap target, and the cue is a More line
    // centered at the foot of the card, chevron and word, at
    // least 40px tall, styled as part of the card. In card view
    // the line sits in the card's flow, above the stage's
    // navigation overlay, so no other control can cover it (the
    // iteration 13 corner arrow sat under the Next button there,
    // and no stage card could be opened by tap at all). The list
    // form is the feed's density form; the stage form is the
    // full screen card view's card, the same face at that size.
    var stage = !!opts.stage;
    if (stage) card.className += " card-stage";
    else card.className += " card-list";
    if (ev.lane === "ideas") {
      // No More and no expansion (iteration 23, owner ruling):
      // the full preview is already the card. The assessment,
      // with the lane's why line, sits on the face, and the
      // gesture layer reads _noExpand: vertical drags scroll
      // the card's content, and nothing opens.
      card._noExpand = true;
      card.appendChild(buildAssess());
      card.appendChild(buildCardFoot());
      return card;
    }
    // The stage form's quick actions (Dec 2, 2026, owner
    // ruling): Share and Save on the face, under the summary,
    // before everything that waits in the expansion, so both
    // are visible with no scrolling at all.
    if (stage && (opts.onShare || opts.onSave)) {
      card.appendChild(quickActionsRow(ev, opts));
    }
    var region = el("div", "card-more");
    region.hidden = true;
    region.appendChild(buildAssess());
    appendRest(region, stage);
    card.appendChild(region);
    function toggleExpand() {
      var nowOpen = setCardExpanded(card, region.hidden === true);
      if (opts.onToggleExpand) opts.onToggleExpand(card, nowOpen);
    }
    if (stage) {
      // Card view has no More button (iteration 21, owner
      // ruling): expansion is the swipe up gesture, wired by the
      // feed's deck gestures through setCardExpanded. The toggle
      // still rides the card for that wiring.
      card._toggleExpand = toggleExpand;
    } else {
      var expandBtn = el("button", "card-expand");
      expandBtn.type = "button";
      expandBtn.setAttribute("aria-expanded", "false");
      expandBtn.setAttribute("aria-label", "Show the full story");
      var chevron = el("span", "expand-chevron");
      chevron.setAttribute("aria-hidden", "true");
      chevron.innerHTML = EXPAND_CHEVRON_SVG;
      expandBtn.appendChild(chevron);
      expandBtn.appendChild(el("span", "expand-word", "More"));
      expandBtn.addEventListener("click", toggleExpand);
      card.appendChild(expandBtn);
      attachFaceTap(card, toggleExpand);
    }
    card.appendChild(buildCardFoot());
    return card;
  }

  // Open or close a list card's expanded region, keeping the
  // control's state and word in step: the More line reads Less
  // while the story is open, and its chevron flips (the flip is
  // the stylesheet's, keyed on aria-expanded). Returns the state
  // it set. The feed uses this to hold one card open at a time;
  // the card's own control and face use it to toggle.
  function setCardExpanded(node, open) {
    if (!node) return false;
    var region = findByClass(node, "card-more");
    var btn = findByClass(node, "card-expand");
    if (region) region.hidden = !open;
    if (btn) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        open ? "Show less of this story" : "Show the full story"
      );
      for (var j = 0; j < btn.children.length; j++) {
        var part = btn.children[j];
        if (
          (" " + (part.className || "") + " ").indexOf(" expand-word ") !== -1
        )
          part.textContent = open ? "Less" : "More";
      }
    }
    return open;
  }

  // Collapsed only when it must be (Dec 2, owner ruling): a
  // stage card whose expanded form fits the stage opens
  // expanded, so a story that fits never asks for a read
  // further step. The measure is the card's own full height
  // with its region shown, read against the stage height the
  // deck's fit produced (the caller passes the wrap's fitted
  // height, the same number the fit decisions use). The card
  // opens through its own toggle, so the state the gesture
  // layer reads (through onToggleExpand) is the state a tap
  // or a swipe would have set. Returns whether it opened.
  function autoExpandIfFits(node, availableHeight) {
    if (!node || node._noExpand) return false;
    if (typeof node._toggleExpand !== "function") return false;
    var region = findByClass(node, "card-more");
    if (!region || !region.hidden) return false;
    region.hidden = false;
    var fits = node.scrollHeight <= availableHeight + 1;
    region.hidden = true;
    if (!fits) return false;
    node._toggleExpand();
    return true;
  }

  var EXPAND_CHEVRON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><path d="M5 9.5l7 7 7-7"/></svg>';

  // Whether a tap target is one of the card's own interactive
  // pieces (a link, the subject tile, a button, the More line
  // itself): those keep their own behavior, and the face tap
  // below never doubles them.
  function isInteractiveWithin(root, target) {
    var n = target;
    while (n && n !== root) {
      var tag = n.tagName;
      if (
        tag === "A" ||
        tag === "BUTTON" ||
        tag === "INPUT" ||
        tag === "SELECT" ||
        tag === "TEXTAREA" ||
        tag === "SUMMARY" ||
        tag === "LABEL"
      )
        return true;
      n = n.parentNode;
    }
    return false;
  }

  // The whole card face as the expand tap target (iteration 14).
  // A tap anywhere on the card that is not on an interactive
  // piece toggles the story open or closed. A press that moves
  // is not a tap: a swipe, a scroll of the page, or a scroll
  // inside an expanded stage card all travel, and the click that
  // trails a drag is swallowed by the drag guard, so gesturing
  // never opens or closes a story by accident.
  function attachFaceTap(card, toggle) {
    var downX = null;
    var downY = null;
    var dragged = false;
    var dragEndAt = 0;
    card.addEventListener("pointerdown", function (e) {
      downX = e.clientX;
      downY = e.clientY;
      dragged = false;
    });
    card.addEventListener("pointermove", function (e) {
      if (downX == null) return;
      if (
        Math.abs(e.clientX - downX) > 10 ||
        Math.abs(e.clientY - downY) > 10
      )
        dragged = true;
    });
    function endPress() {
      if (dragged) dragEndAt = Date.now();
      downX = null;
      dragged = false;
    }
    card.addEventListener("pointerup", endPress);
    card.addEventListener("pointercancel", endPress);
    card.addEventListener("click", function (e) {
      if (Date.now() - dragEndAt < 500) return;
      if (isInteractiveWithin(card, e.target)) return;
      toggle();
    });
  }

  var Cards = {
    el: el,
    eventCard: eventCard,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    formatShortDate: formatShortDate,
    formatRelative: formatRelative,
    orderedLinks: orderedLinks,
    trustLine: trustLine,
    trustLineText: trustLineText,
    headlineHref: headlineHref,
    metaLineText: metaLineText,
    scoreFaceText: scoreFaceText,
    scoreHeatClass: scoreHeatClass,
    domainSlug: domainSlug,
    scoreHistoryText: scoreHistoryText,
    sourceEntries: sourceEntries,
    moreSourcesLabel: moreSourcesLabel,
    sourcesList: sourcesList,
    applySeen: applySeen,
    applyRead: applyRead,
    setCardExpanded: setCardExpanded,
    autoExpandIfFits: autoExpandIfFits,
    flashStamp: flashStamp,
    showSaveConfirmation: showSaveConfirmation,
    setStageProgress: setStageProgress,
    attachStageRipple: attachStageRipple,
    showDeckBoundary: showDeckBoundary,
    setSavedState: setSavedState,
    attachSwipe: attachSwipe,
    attachDeckGestures: attachDeckGestures,
    SWIPE_THRESHOLD: SWIPE_THRESHOLD,
    extendedBlock: extendedBlock,
    continuationText: continuationText,
    notWellSourced: notWellSourced,
    sourcingNote: sourcingNote,
    openSourcesPop: openSourcesPop,
    openInfoPop: openInfoPop,
    FACE_SOURCE_NAMES: FACE_SOURCE_NAMES,
    linkLabels: linkLabels,
    arcStatusText: arcStatusText,
    ARC_FACE_LABELS: ARC_FACE_LABELS,
    differBlock: differBlock,
    differEntries: differEntries,
    DIFFER_LABELS: DIFFER_LABELS,
  };

  global.Cards = Cards;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = Cards;
  }
})(typeof window !== "undefined" ? window : globalThis);
