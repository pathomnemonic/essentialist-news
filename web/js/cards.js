// Event card rendering, shared by the feed and the archive pages.
// DOM-building only; all decision logic lives in filters.js.
(function (global) {
  "use strict";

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
    facts.textContent =
      reported +
      "The significance score is the average of Scale (how many " +
      "people and systems an event touches) and Permanence (how long " +
      "its effects last). Scores " +
      "are assigned by an AI model against a fixed rubric; see " +
      "“How scoring works”.";
    body.appendChild(facts);
    if (ev.summary_kind === "extractive") {
      body.appendChild(
        el(
          "p",
          "why-facts",
          "The summary below is extractive: it is the lead of the primary " +
            "source, shown because no AI summary was available. It is not " +
            "an AI-written consensus summary."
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

  function sourceListItem(link, ev) {
    var li = el("li");
    var a = el("a", null, link.source);
    a.href = link.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    li.appendChild(a);
    linkLabels(link).forEach(function (label) {
      li.appendChild(el("span", "source-badge", label));
    });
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

  function sourcesBlock(ev) {
    var wrap = el("div", "sources");
    wrap.appendChild(el("h3", "sources-title", "Sources"));
    var entries = sourceEntries(ev);
    var list = el("ul", "source-list");
    entries.forEach(function (link) {
      list.appendChild(sourceListItem(link, ev));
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

  // The longer version of the story: the pipeline's summary_long,
  // a fuller consensus telling of several sentences, carried in
  // the expanded state under its own quiet heading (iteration 11,
  // owner ruling). An event without one simply has no block; the
  // blurb on the face is the whole telling.
  function extendedBlock(ev) {
    var text = ev.summary_long;
    if (typeof text !== "string" || !text.trim()) return null;
    var wrap = el("div", "extended");
    wrap.appendChild(el("h3", "extended-title", "More of the story"));
    wrap.appendChild(el("p", "extended-text", text));
    return wrap;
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
    if (ev.lineage_count != null && ev.lineage_count >= 3)
      return "Well sourced";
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

  // The seen treatment, applied to a card already on the page (the
  // feed calls this as a story scrolls past): the card takes the
  // muted class and its meta gains the quiet Read marker, once.
  // Building a card with opts.seen lands in exactly this state.
  function applySeen(node) {
    if (!node) return;
    if ((" " + (node.className || "") + " ").indexOf(" card-seen ") === -1) {
      node.className = ((node.className || "") + " card-seen").trim();
    }
    var meta = null;
    var marked = false;
    for (var i = 0; i < node.children.length; i++) {
      var child = node.children[i];
      if ((" " + (child.className || "") + " ").indexOf(" card-meta ") !== -1)
        meta = child;
    }
    if (!meta) return;
    for (var j = 0; j < meta.children.length; j++) {
      if (
        (" " + (meta.children[j].className || "") + " ").indexOf(
          " seen-marker "
        ) !== -1
      )
        marked = true;
    }
    if (!marked) meta.appendChild(el("span", "seen-marker", "Read"));
  }

  // The card's gesture actions row (iteration 12): the non touch
  // equivalents of the swipe model, present wherever the page
  // wires them (the feed wires both; the Saved view wires the
  // save toggle as its way back out). Save is a toggle: at rest it
  // reads Save, saved it reads Saved and carries the pressed
  // state. Dismiss takes the story out of the feed. Quiet text
  // buttons in the register of the Filters control; the row adds
  // no chrome to cards whose page wires no actions (the archive).
  function actionsRow(ev, opts) {
    var row = el("div", "card-actions");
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

  // Bring a rendered card's save control in line with the store,
  // in place, the way applySeen brings the seen treatment: the
  // feed calls this when a swipe or a button changes the state,
  // so the card never has to rebuild to say it is saved.
  function setSavedState(node, saved) {
    if (!node) return;
    for (var i = 0; i < node.children.length; i++) {
      var row = node.children[i];
      if (
        (" " + (row.className || "") + " ").indexOf(" card-actions ") === -1
      )
        continue;
      for (var j = 0; j < row.children.length; j++) {
        var btn = row.children[j];
        if (
          (" " + (btn.className || "") + " ").indexOf(
            " card-action-save "
          ) !== -1
        ) {
          btn.textContent = saved ? "Saved" : "Save";
          btn.setAttribute("aria-pressed", saved ? "true" : "false");
          btn.setAttribute(
            "aria-label",
            saved ? "Remove from saved" : "Save for later"
          );
        }
      }
    }
  }

  // The swipe model (iteration 12), shared by every card that
  // carries the actions: a horizontal drag moves the card with
  // the finger; past the threshold, right saves and left
  // dismisses. The card carries its hint at its edges while it
  // moves (the stylesheet's swipe-save and swipe-dismiss states).
  // A drag that starts on anything interactive (a link, a button,
  // a disclosure) is never a swipe, and a mostly vertical drag is
  // the page's scroll, untouched: the card claims only clearly
  // horizontal movement. Dismissal animates the card out before
  // the handler hears about it; under reduced motion the handler
  // hears at once. Returns a detach function.
  var SWIPE_THRESHOLD = 72;

  function attachSwipe(node, handlers) {
    if (!node || !handlers || !node.addEventListener) return function () {};
    var startX = null;
    var startY = null;
    var dx = 0;
    var dragging = false;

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

    function clearGesture() {
      node.classList.remove("swiping", "swipe-save", "swipe-dismiss");
      node.style.transform = "";
    }

    function onDown(e) {
      if (e.button != null && e.button !== 0) return;
      if (interactive(e.target)) return;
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
      node.style.transform = "translateX(" + dx + "px)";
      node.classList.toggle("swipe-save", dx > 24);
      node.classList.toggle("swipe-dismiss", dx < -24);
    }

    function onUp() {
      if (startX == null) return;
      var wasDragging = dragging;
      var finalDx = dx;
      startX = null;
      dragging = false;
      clearGesture();
      if (!wasDragging) return;
      if (finalDx >= SWIPE_THRESHOLD) {
        if (handlers.onSwipeSave) handlers.onSwipeSave();
      } else if (finalDx <= -SWIPE_THRESHOLD) {
        var reduced =
          window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced) {
          if (handlers.onSwipeDismiss) handlers.onSwipeDismiss();
        } else {
          node.classList.add("card-leaving");
          setTimeout(function () {
            if (handlers.onSwipeDismiss) handlers.onSwipeDismiss();
          }, 190);
        }
      }
    }

    node.addEventListener("pointerdown", onDown);
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onUp);
    return function () {
      node.removeEventListener("pointerdown", onDown);
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onUp);
    };
  }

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
    card.setAttribute("aria-labelledby", "h-" + ev.id);

    var meta = el("p", "card-meta");
    (ev.domains || []).forEach(function (d) {
      if (opts.onSubjectClick) {
        var tag = el("button", "tag tag-link", d);
        tag.type = "button";
        tag.addEventListener("click", function () {
          opts.onSubjectClick(d);
        });
        meta.appendChild(tag);
      } else {
        meta.appendChild(el("span", "tag", d));
      }
    });
    meta.appendChild(
      el("span", "card-date", formatRelative(ev.event_date, opts.now))
    );
    if (opts.seen) meta.appendChild(el("span", "seen-marker", "Read"));
    card.appendChild(meta);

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
    card.appendChild(el("p", "summary", ev.consensus_summary));

    // The assessment block: the significance line and the trust and
    // arc line, grouped as one quieter unit under the summary, the
    // two lines close together inside it.
    var assess = el("div", "card-assess");

    // The score on the face is quiet text beside a small dot:
    // "Significance 6.0 of 10", no pill, no fill. Every part of it
    // sits at the same weight and color: the number is a fact in the
    // sentence, not a badge shouting over the word. The mark's label
    // states the scale for assistive tech, and the full explanation
    // lives in the why this score section.
    var scoreLine = el("p", "score-line");
    var mark = el("span", "score-mark");
    mark.setAttribute("role", "img");
    mark.setAttribute(
      "aria-label",
      "Significance score " + ev.composite.toFixed(1) + " of 10"
    );
    var dot = el("span", "score-dot");
    dot.setAttribute("aria-hidden", "true");
    mark.appendChild(dot);
    mark.appendChild(el("span", "score-word", "Significance"));
    mark.appendChild(
      el("span", "score-num", ev.composite.toFixed(1))
    );
    mark.appendChild(el("span", "score-of", "of 10"));
    scoreLine.appendChild(mark);
    assess.appendChild(scoreLine);

    // Everything past the face, in the order the card has always
    // carried it: the longer version of the story first (it is the
    // story, continued), then the scoring disclosure, the differ
    // section, the sources, and the arc button. The trust and arc
    // line rides with this set in the list view (withMetaLine);
    // in the full view it sits in the assessment block instead,
    // where it has always been.
    var metaText = metaLineText(ev, opts.arcStatus);
    function appendRest(parent, withMetaLine) {
      var extended = extendedBlock(ev);
      if (extended) parent.appendChild(extended);
      if (withMetaLine && metaText)
        parent.appendChild(el("p", "meta-line", metaText));
      parent.appendChild(scoreBreakdown(ev));
      var differ = differBlock(ev);
      if (differ) parent.appendChild(differ);
      parent.appendChild(sourcesBlock(ev));
      if (ev.story_arc_id && opts.onArcClick) {
        var arcBtn = el("button", "arc-button", "Previously on this story");
        arcBtn.type = "button";
        arcBtn.addEventListener("click", function () {
          opts.onArcClick(ev.story_arc_id, ev.id);
        });
        parent.appendChild(arcBtn);
      }
    }

    if (full) {
      // The card view opens on the expanded form: the assessment
      // block carries the trust and arc line, and the rest follows
      // on the card itself. No expand control; it is all here.
      if (metaText) assess.appendChild(el("p", "meta-line", metaText));
      card.appendChild(assess);
      appendRest(card, false);
      if (opts.onSave || opts.onDismiss)
        card.appendChild(actionsRow(ev, opts));
      return card;
    }

    // The list form (iteration 11, owner ruling): the face is the
    // subject and date line, the headline, the blurb, and the
    // significance line, and nothing else. The rest waits in a
    // region the card's own down arrow opens in place.
    card.appendChild(assess);
    var region = el("div", "card-more");
    region.hidden = true;
    appendRest(region, true);
    card.appendChild(region);
    if (opts.onSave || opts.onDismiss)
      card.appendChild(actionsRow(ev, opts));
    var expandBtn = el("button", "card-expand");
    expandBtn.type = "button";
    expandBtn.setAttribute("aria-expanded", "false");
    expandBtn.setAttribute("aria-label", "Show the full story");
    var arrow = el("span", "expand-arrow", "▾");
    arrow.setAttribute("aria-hidden", "true");
    expandBtn.appendChild(arrow);
    expandBtn.addEventListener("click", function () {
      var nowOpen = setCardExpanded(card, region.hidden === true);
      if (opts.onToggleExpand) opts.onToggleExpand(card, nowOpen);
    });
    card.appendChild(expandBtn);
    return card;
  }

  // Open or close a list card's expanded region, keeping the
  // control's state and arrow in step. Returns the state it set.
  // The feed uses this to hold one card open at a time; the card's
  // own control uses it to toggle.
  function setCardExpanded(node, open) {
    if (!node) return false;
    var region = null;
    var btn = null;
    for (var i = 0; i < node.children.length; i++) {
      var child = node.children[i];
      var cls = " " + (child.className || "") + " ";
      if (cls.indexOf(" card-more ") !== -1) region = child;
      if (cls.indexOf(" card-expand ") !== -1) btn = child;
    }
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
          (" " + (part.className || "") + " ").indexOf(" expand-arrow ") !== -1
        )
          part.textContent = open ? "▴" : "▾";
      }
    }
    return open;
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
    scoreHistoryText: scoreHistoryText,
    sourceEntries: sourceEntries,
    moreSourcesLabel: moreSourcesLabel,
    applySeen: applySeen,
    setCardExpanded: setCardExpanded,
    setSavedState: setSavedState,
    attachSwipe: attachSwipe,
    SWIPE_THRESHOLD: SWIPE_THRESHOLD,
    extendedBlock: extendedBlock,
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
