// Pure filter and grouping logic for the feed. No DOM, no network, no
// globals mutated: every function takes plain data and returns plain data,
// so the same file runs in the browser and under `node --test`.
(function (global) {
  "use strict";

  var HOUR_MS = 60 * 60 * 1000;
  var TIMEFRAME_HOURS = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30, all: Infinity };
  var MAJOR_FLOOR = 8.0; // "All-Time Major Events" means composite >= 8.0.

  // The default window is the week (owner ruling, 2026-11-30,
  // 6:14 PM MST): a significance filter is quiet by design, and a
  // day window leaves the default view too thin to read. The day
  // and the month stay in the Filters panel as choices; the week
  // is where the app starts, on a first visit and at the defaults
  // the Filters control compares against. The app state, the
  // panel's checked radio, and the tests all read this one value.
  var DEFAULT_TIMEFRAME = "7d";

  // criteria: { minScore:number, domains:string[] (empty = all),
  //             timeframe:'24h'|'7d'|'30d'|'major'|'all', now:number (ms epoch) }

  // The effective score floor for a view: the major view never drops
  // below MAJOR_FLOOR, whatever the slider says. A floorOverride
  // (iteration 13) replaces the result outright: it is how the end
  // of feed reveal lowers the floor for this one view without
  // touching the reader's bar, which lives in criteria.minScore and
  // in the stored view and is never rewritten by the reveal.
  function effectiveFloor(criteria) {
    if (criteria && typeof criteria.floorOverride === "number") {
      return Math.max(0, criteria.floorOverride);
    }
    return criteria.timeframe === "major"
      ? Math.max(criteria.minScore, MAJOR_FLOOR)
      : criteria.minScore;
  }

  // Domain and timeframe match only, with no score floor. The score
  // floor is what separates "in this view" from "below the bar".
  // criteria.noDomains was the explicit none state until the
  // owner's 2026-12-01 ruling retired it: an empty domains list
  // means all domains everywhere, and nothing produces the flag
  // anymore. The check stays so a criteria object carrying it
  // from an older stored shape still reads as it did.
  function inScope(ev, criteria) {
    if (criteria.noDomains) return false;
    // The lead source bias control (iteration 15): when the reader
    // has chosen a band, only stories whose lead outlet's panel
    // rating falls in that band are in scope. The app resolves
    // each event's band ahead of time (criteria.biasByEvent, event
    // id to band, from bias.js); an event with no resolved band
    // has an unrated lead outlet, and an unrated lead cannot be
    // shown to match a band the reader chose, so it stays out.
    // With no band chosen the check never runs and nothing here
    // changes.
    if (criteria.biasBand) {
      var band = criteria.biasByEvent
        ? criteria.biasByEvent[ev.id]
        : null;
      if (band !== criteria.biasBand) return false;
    }
    var domains = criteria.domains || [];
    var now = criteria.now;
    // The major view and the plain All time view (iteration 12)
    // carry no age limit at all; the windowed views read their
    // span from the table.
    var hours = TIMEFRAME_HOURS[criteria.timeframe];
    var maxAgeMs = hours == null ? Infinity : hours * HOUR_MS;
    if (domains.length > 0) {
      var hit = (ev.domains || []).some(function (d) {
        return domains.indexOf(d) !== -1;
      });
      if (!hit) return false;
    }
    var t = Date.parse(ev.event_date);
    if (isNaN(t)) return false;
    if (now - t > maxAgeMs) return false;
    if (t - now > HOUR_MS) return false; // tolerate 1h clock skew, no more
    return true;
  }

  // Per subject bars (iteration 21, gap G9): criteria.subjectBars
  // maps a domain to the reader's own bar for that subject, and an
  // event is judged against its first domain's bar when one is
  // set, the view's floor otherwise. The end of feed reveal
  // (floorOverride) still wins outright: it is a deliberate, view
  // only lowering of every floor at once, the reader's bars
  // included, and it never rewrites any stored bar.
  function floorForEvent(criteria, ev) {
    var floor = effectiveFloor(criteria);
    if (criteria && typeof criteria.floorOverride === "number") return floor;
    var bars = criteria ? criteria.subjectBars : null;
    var domain = ev && ev.domains ? ev.domains[0] : null;
    if (bars && domain && typeof bars[domain] === "number") {
      return criteria.timeframe === "major"
        ? Math.max(bars[domain], MAJOR_FLOOR)
        : bars[domain];
    }
    return floor;
  }

  function filterEvents(events, criteria) {
    return events.filter(function (ev) {
      // Side feed items (Local and Ideas, 2026-12-01) answer to
      // their own Pro toggle, not to the main criteria: they only
      // enter the event list at all when the reader turned their
      // lane on, and their lane score is not the main composite,
      // so the bar, the domains, and the timeframe (an essay's
      // date is its publication, not its news window) must not
      // silently remove what the toggle admitted. They join the
      // reader's chosen order by their lane score.
      if (ev.lane) return true;
      if (ev.composite < floorForEvent(criteria, ev)) return false;
      return inScope(ev, criteria);
    });
  }

  // The bar that shows about n stories (2026-12-04, owner: a reader
  // thinks in "how much do I want to read", not in scores). Counts
  // the in-scope stories at each half step bar and returns the bar
  // whose count is nearest n in ratio terms, so a cliff such as 2 at
  // 5.5 and 18 at 5.0 resolves to the nearer side rather than to an
  // overshoot. Also returns the count it will show.
  function barForCount(events, criteria, n) {
    var pool = events.filter(function (ev) {
      return !ev.lane && inScope(ev, criteria);
    });
    var best = null;
    for (var bar = 0; bar <= 10; bar += 0.5) {
      var count = pool.filter(function (ev) {
        return ev.composite >= bar;
      }).length;
      if (count < 1) continue;
      var off = Math.abs(Math.log(count / n));
      if (!best || off < best.off - 1e-9) best = { bar: bar, count: count, off: off };
    }
    return best ? { bar: best.bar, count: best.count } : { bar: 0, count: 0 };
  }

  // How many events sit in the view's scope (same domains, same
  // timeframe) but under its score floor. The completion block quotes
  // this number: the stories that happened and did not need the reader.
  function belowBarCount(events, criteria) {
    return events.filter(function (ev) {
      // Lane items are never "below the bar": they are not main
      // stories that fell short, and counting them would lie
      // about the main filter's work.
      if (ev.lane) return false;
      return ev.composite < floorForEvent(criteria, ev) && inScope(ev, criteria);
    }).length;
  }

  // How many events are in the view's scope at all, whatever their
  // score: the visible set plus the below bar set.
  function scopeCount(events, criteria) {
    return events.filter(function (ev) {
      return inScope(ev, criteria);
    }).length;
  }

  // --- The end of feed pools (owner refinement, 2026-12-02) --------
  //
  // Two pools sit at the end of the main feed, each named by the
  // owner's own label pattern with the reader's current bar in the
  // number's place: "Show widely discussed (Scale > 5.5, low
  // Permanence)" and "Show underrated (low Scale, Permanence >
  // 5.5)". Both pools hold only stories whose composite sits below
  // the bar, so nothing here is already in the feed. Widely
  // discussed is the lopsided story everyone carried: Scale above
  // the bar, Permanence below it, inside a hard 48 hour window.
  // How widely it was carried is shown on its card as information;
  // it is not a gate (the owner removed the 30 outlet threshold
  // on 2026-12-02). Underrated is the mirror:
  // Permanence above the bar, Scale below it, with no 48 hour
  // expiry; it rides the view's normal story window instead. The
  // definitions are checked here, against the reader's own bar,
  // because the bar is the reader's: the edition data carries the
  // same pools computed at the default bar, and this resolver is
  // what the button's words promise.

  var WIDELY_WINDOW_MS = 48 * HOUR_MS;

  function poolBar(criteria) {
    return criteria && typeof criteria.minScore === "number" &&
      isFinite(criteria.minScore)
      ? criteria.minScore
      : 0;
  }

  function isWidelyDiscussed(ev, bar, now) {
    if (!ev || ev.lane) return false;
    if (!(ev.scale > bar && ev.permanence < bar && ev.composite < bar))
      return false;
    var t = Date.parse(ev.event_date);
    if (isNaN(t)) return false;
    if (t - now > HOUR_MS) return false; // the usual 1h clock skew
    return now - t < WIDELY_WINDOW_MS;
  }

  function isUnderrated(ev, bar) {
    if (!ev || ev.lane) return false;
    return ev.permanence > bar && ev.scale < bar && ev.composite < bar;
  }

  // The pool's stories for this view: in the view's scope (its
  // timeframe, domains, and subject, through inScope) and matching
  // the pool's definition at the view's own bar. Dismissed stories
  // stay out, the way they stay out of the feed. Each story comes
  // back as a copy marked with its pool, so the card builder can
  // hold the composite back: neither pool shows a score.
  function resolvePoolEvents(events, criteria, kind, dismissedIds, now) {
    var bar = poolBar(criteria);
    var dismissed = idLookup(dismissedIds || []);
    var at = typeof now === "number" ? now : criteria.now;
    var out = [];
    (events || []).forEach(function (ev) {
      if (dismissed[ev.id]) return;
      if (!inScope(ev, criteria)) return;
      var hit =
        kind === "widely"
          ? isWidelyDiscussed(ev, bar, at)
          : kind === "underrated"
            ? isUnderrated(ev, bar)
            : false;
      if (!hit) return;
      var copy = {};
      Object.keys(ev).forEach(function (key) {
        copy[key] = ev[key];
      });
      copy.pool = kind;
      if (kind === "widely") copy.coverage_count = ev.outlet_count;
      out.push(copy);
    });
    return out;
  }

  // The button words, the owner's pattern with the reader's bar
  // rendered the way the app renders scores (one decimal).
  function poolButtonLabel(kind, bar, count) {
    var base =
      kind === "widely"
        ? "Show widely discussed (Scale > " + bar.toFixed(1) + ", low Permanence)"
        : "Show underrated (low Scale, Permanence > " + bar.toFixed(1) + ")";
    return base + " · " + count + (count === 1 ? " story" : " stories");
  }

  // The heading over an opened pool: the same criteria text,
  // without the button's verb.
  function poolHeading(kind, bar) {
    return kind === "widely"
      ? "Widely discussed (Scale > " + bar.toFixed(1) + ", low Permanence)"
      : "Underrated (low Scale, Permanence > " + bar.toFixed(1) + ")";
  }

  // --- One level below (iteration 13) --------------------------------
  //
  // The end of feed reveal (owner ruling, 2026-11-30): a button at
  // the end of the articles offers the next band of stories below
  // the reader's bar. One level is one score point: the band runs
  // from one point under the view's current floor up to that floor,
  // so a bar of 7.0 offers the stories scored 6.0 to 6.9. Each press
  // lowers the view's floor by one more point (the app passes the
  // lowered floor back as criteria.floorOverride); the reader's
  // saved bar is never touched. The button exists only when the
  // band actually holds stories inside the view's other criteria
  // (timeframe, domains, subject: all of inScope).

  // The band the next press would reveal: { lo, hi, count } over
  // the events in scope, or null when there is nothing below (the
  // floor already stands at the bottom of the scale, or the band
  // is empty in this view).
  function bandBelow(events, criteria) {
    var floor = effectiveFloor(criteria);
    if (!(floor > 0)) return null;
    var lo = Math.max(0, floor - 1);
    var count = 0;
    (events || []).forEach(function (ev) {
      if (ev.lane) return; // side items are never the reveal's band
      if (ev.composite >= lo && ev.composite < floor && inScope(ev, criteria))
        count += 1;
    });
    if (count === 0) return null;
    return { lo: lo, hi: floor, count: count };
  }

  // The floor after one more level down: one point lower than the
  // view's current floor, never below zero.
  function loweredFloor(criteria) {
    return Math.max(0, effectiveFloor(criteria) - 1);
  }

  // The reveal button's words: what pressing it will show, named
  // plainly. Scores carry one decimal, so a band from 6.0 up to
  // (but not including) 7.0 reads "6.0 to 6.9"; a band down to the
  // bottom of the scale reads the same way ("0.0 to 0.4").
  function revealLabel(band) {
    if (!band) return null;
    return (
      "Show stories scored " +
      band.lo.toFixed(1) +
      " to " +
      (band.hi - 0.1).toFixed(1)
    );
  }

  // Which silence an empty view is. Two different things can leave a
  // view empty, and they read differently:
  //
  //   "quiet-day"   the run itself produced nothing at or above the
  //                 app's own floor (appFloor, the default bar a new
  //                 reader starts with). No choice of the reader's
  //                 caused this; the world was simply quiet.
  //   "no-matches"  the run did produce stories above the app's
  //                 floor, but the reader's own bar, domains, or
  //                 timeframe leave none of them in this view.
  //
  // Judged on the whole loaded feed, never on the filtered view: a
  // quiet day stays a quiet day whatever the reader filters by.
  // Consulted only when the visible set is empty.
  function silenceKind(events, appFloor) {
    var anyAbove = events.some(function (ev) {
      return ev.composite >= appFloor;
    });
    return anyAbove ? "no-matches" : "quiet-day";
  }

  // The three silences have three titles, as distinct as their logic.
  // The feed renders these words and nothing warmer: no reassurance
  // lines, no claims about what the reader needed. The quiet title is
  // not in this table because it follows the window the state was
  // computed on; see quietDayTitle.
  var SILENCE_TITLES = {
    "caught-up": "You are all caught up.",
    "no-matches": "Nothing matches this view.",
  };

  // The window a timeframe covers, in words, so a state can name the
  // span it was actually computed on instead of saying "today" about
  // a seven day view.
  var WINDOW_PHRASES = {
    "24h": "the last 24 hours",
    "7d": "the last 7 days",
    "30d": "the last 30 days",
    major: "the full run",
    all: "the full run",
  };

  // The quiet state's title names the span it was judged on, the way
  // its line does: a day for the 24 hour window, a week for seven
  // days, a month for thirty. The major view has no fixed span, so
  // its title names the run itself, the word the app already uses
  // for one pass of the pipeline ("the full run", "the most recent
  // run"). Claiming a day, a week, or a month there would be false.
  var QUIET_TITLES = {
    "24h": "A quiet day.",
    "7d": "A quiet week.",
    "30d": "A quiet month.",
    major: "A quiet run.",
    all: "A quiet run.",
  };

  function quietDayTitle(timeframe) {
    return QUIET_TITLES[timeframe] || QUIET_TITLES["7d"];
  }

  // The quiet day's one line: what the state means, over the window
  // it was judged on, and nothing else. The feed speaks to the
  // reader, so the bar here is "your bar", the words every other
  // feed line uses; the scoring page's system facing lines keep
  // their own wording.
  function quietDayLine(timeframe) {
    var window = WINDOW_PHRASES[timeframe] || WINDOW_PHRASES["7d"];
    return "Nothing in " + window + " cleared your bar.";
  }

  // The no matches cause, stated plainly: the reader's bar and the
  // reader's domain choices are what emptied the view, so the copy
  // names both. view is the filter view (minScore, domains as the
  // explicit included list, domainTotal, noDomains, timeframe).
  function noMatchesCause(view) {
    var floor = effectiveFloor(view).toFixed(1);
    var domains = view.domains || [];
    var phrase;
    if (view.noDomains) {
      phrase = "this view includes no domains";
    } else if (
      domains.length === 0 ||
      (view.domainTotal && domains.length >= view.domainTotal)
    ) {
      phrase = "this view covers every domain";
    } else if (domains.length === 1) {
      phrase = "this view covers only " + domains[0];
    } else if (domains.length === 2) {
      phrase = "this view covers only " + domains[0] + " and " + domains[1];
    } else {
      phrase =
        "this view covers only the " + domains.length + " domains you chose";
    }
    return "Your bar is " + floor + ", and " + phrase + ".";
  }

  // Threshold wording. The rule in filterEvents is that a score at
  // the bar clears it (composite >= floor), so the lines that count
  // the clearing set use the clearing verb, never "above": "above"
  // would say the boundary story is shut out when it is in. The
  // lines that count the rest say they sit below the bar, which is
  // exact for the same reason (composite < floor). These builders
  // own the wording so the tests can pin it word for word.

  // The feed's status line: how many stories cleared the reader's
  // bar, out of the scored stories inside this window, and the
  // reading time the cleared ones add up to. Since iteration 12
  // this line is the feed's only line under the header, worded on
  // the owner's pattern: "6 stories cleared your bar this week ·
  // about a minute of reading." Iteration 14 (owner ruling,
  // 2026-12-01) replaces iteration 13's denominator: the line now
  // compares like with like, scored stories against scored
  // stories, "47 out of 48 scored stories cleared your bar this
  // week". The articles read to build those stories are a
  // different population (most were never scored at all) and ride
  // in the completion block's volume line instead
  // (windowVolumeLine), so at a bar of 0.0 the line truthfully
  // shows every scored story in the view. When the scored total
  // is not a number, the line falls back to the plain form rather
  // than inventing a denominator. Past tense: the run has
  // happened; the stories are what it left standing.
  function statusLine(count, minutes, windowWord, total) {
    var line;
    if (typeof total === "number" && isFinite(total)) {
      line =
        count +
        " out of " +
        formatCount(total) +
        " scored stories cleared your bar";
    } else {
      line =
        count +
        (count === 1 ? " story cleared" : " stories cleared") +
        " your bar";
    }
    if (windowWord) line += " " + windowWord;
    if (minutes > 0) {
      line +=
        minutes === 1
          ? " · about a minute of reading."
          : " · about " + minutes + " minutes of reading.";
    } else {
      line += ".";
    }
    return line;
  }

  // The denominator of the iteration 13 status line, kept as the
  // completion volume line's read count: the individual articles
  // read that clustered into the events inside this view's scope
  // (its timeframe, domains, and subject; never its bar, never the
  // reader's dismissals: the volume the filter worked on, not what
  // survived it). Each event carries its count as item_count, the
  // articles behind its one card. The total is honest or absent:
  // if any event in scope does not carry a count, the window's
  // true total is not knowable from the data, and this returns
  // null so the line that uses it leaves itself out instead of
  // printing a padded or partial number.
  function windowStoryTotal(events, criteria) {
    var total = 0;
    var any = false;
    var complete = true;
    (events || []).forEach(function (ev) {
      if (!inScope(ev, criteria)) return;
      if (typeof ev.item_count === "number" && isFinite(ev.item_count)) {
        total += ev.item_count;
        any = true;
      } else {
        complete = false;
      }
    });
    return any && complete ? total : null;
  }

  // The status line's denominator (iteration 14): the scored
  // stories inside this view's scope. A story is scored when it
  // carries a numeric significance score; a story in scope
  // without one was never scored and does not enter the count, so
  // the line compares the clearing set against exactly the
  // population it was drawn from. Scope is inScope's: timeframe,
  // domains, and subject, never the bar.
  function scoredInScope(events, criteria) {
    var count = 0;
    (events || []).forEach(function (ev) {
      if (!inScope(ev, criteria)) return;
      if (typeof ev.composite === "number" && isFinite(ev.composite)) {
        count += 1;
      }
    });
    return count;
  }

  // Which timeframe values sit behind a gate (iteration 14, owner
  // ruling, 2026-12-01): Day, Week, and Month are free for every
  // reader; only "Everything so far" (value "all") is Pro, gated
  // as its own feature. Returns the feature key a value needs, or
  // null when the value is free. The change handler in app.js
  // reverts a gated pick for a reader who cannot use it, the same
  // quiet path as every gated control.
  function timeframeGate(value) {
    return value === "all" ? "everything" : null;
  }

  // The status line's window word, on the owner's pattern: the
  // default view reads "this week". The major and all time views
  // carry no window word; their span is the whole run, and the
  // line does not pretend otherwise.
  var STATUS_WINDOW_WORDS = {
    "24h": "today",
    "7d": "this week",
    "30d": "this month",
    major: null,
    all: null,
  };

  function statusWindowWord(timeframe) {
    return Object.prototype.hasOwnProperty.call(STATUS_WINDOW_WORDS, timeframe)
      ? STATUS_WINDOW_WORDS[timeframe]
      : null;
  }

  // The line under the caught up title.
  function completionLine(belowCount) {
    if (belowCount === 0)
      return "Nothing sits below your bar in this view.";
    return (
      belowCount +
      (belowCount === 1 ? " story sits" : " stories sit") +
      " below your bar."
    );
  }

  // The below bar line inside the no matches state.
  function noMatchesBelowLine(belowCount) {
    return (
      belowCount +
      (belowCount === 1 ? " story sits" : " stories sit") +
      " below your bar in this view."
    );
  }

  // The completion state's second line: the run's scale, stated at
  // the moment the reader finishes, so the filtering is visible
  // there and not only in the funnel line at the top. All three
  // stages in one breath, like the funnel line (owner ruling,
  // 2026-11-30): the raw items the latest run read, the events
  // they covered, how many of them cleared the default bar, and
  // that bar. Returns null when the stats do not carry those
  // numbers, so the completion state simply leaves the line out,
  // the way the funnel line leaves itself out.
  function completionRunLine(stats) {
    if (!stats || typeof stats !== "object") return null;
    var totals = stats.totals || {};
    var raw = totals.raw_items;
    var scored = totals.events_published;
    var above = totals.above_bar;
    var bar = stats.default_bar;
    if (
      typeof raw !== "number" ||
      typeof scored !== "number" ||
      typeof above !== "number" ||
      typeof bar !== "number"
    )
      return null;
    return (
      "In the latest run, " +
      formatCount(raw) +
      (raw === 1 ? " item was" : " items were") +
      " read, covering " +
      scored +
      (scored === 1 ? " event" : " events") +
      "; " +
      above +
      " of them cleared the default bar of " +
      bar.toFixed(1) +
      "."
    );
  }

  // The completion block's volume line (iteration 14, owner
  // ruling): the read count the status line no longer carries,
  // stated once where the reader finishes: "1,507 articles read
  // in this window · 48 scored". The two halves are the two
  // populations, named as what they are: articles read (the
  // window's item total, windowStoryTotal) and scored stories
  // (scoredInScope). Returns null when either number is not
  // honestly known, so the block leaves the line out.
  function windowVolumeLine(articlesRead, scoredCount) {
    if (typeof articlesRead !== "number" || !isFinite(articlesRead)) {
      return null;
    }
    if (typeof scoredCount !== "number" || !isFinite(scoredCount)) {
      return null;
    }
    return (
      formatCount(articlesRead) +
      (articlesRead === 1 ? " article read" : " articles read") +
      " in this window · " +
      scoredCount +
      " scored"
    );
  }

  // The funnel line (iteration 21, owner ruling): the scale of
  // what was filtered, in the reader's current window, in the
  // owner's shape: "10,500 stories analyzed · 39 earned a
  // score · 14 above your bar". Every stage comes from the data
  // the feed already carries: the window's article total
  // (windowStoryTotal), the scored stories inside the view
  // (scoredInScope), and the stories at or above the reader's
  // own bar for the view (the status line's cleared count, the
  // same number). Returns null when any stage is not honestly
  // known, so the line is left out rather than estimated.
  function windowFunnelLine(analyzed, scored, aboveBar) {
    var nums = [analyzed, scored, aboveBar];
    for (var i = 0; i < nums.length; i++) {
      if (typeof nums[i] !== "number" || !isFinite(nums[i])) return null;
    }
    return (
      formatCount(analyzed) +
      (analyzed === 1 ? " story" : " stories") +
      " analyzed · " +
      scored +
      " earned a score · " +
      aboveBar +
      " above your bar"
    );
  }

  // Feed order: newest day first; within a day, highest composite
  // first, then newest first. A significance filter leads with what
  // matters most that day, not with whatever happened latest: the
  // panel caught a 6.0 comet leading a 7.5 drug readout purely
  // because it was newer. Days keep their order, so the day groups
  // groupByDate builds read the same way the flat feed does.
  function dayKey(ev) {
    var d = new Date(Date.parse(ev.event_date));
    return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  }

  function sortForFeed(events) {
    return events.slice().sort(function (a, b) {
      var da = dayKey(a);
      var db = dayKey(b);
      if (da !== db) return da < db ? 1 : -1;
      if (b.composite !== a.composite) return b.composite - a.composite;
      // Ties break by how many outlets carried it (2026-12-04), then time.
      if ((b.outlet_count || 0) !== (a.outlet_count || 0)) {
        return (b.outlet_count || 0) - (a.outlet_count || 0);
      }
      return Date.parse(b.event_date) - Date.parse(a.event_date);
    });
  }

  // The reader's chosen order (iteration 13, owner ruling): by
  // significance or by time, each way up or down, applied across
  // the whole selected window. The default is significance, high
  // to low. Unknown values fall back to the default, so a stored
  // view from any shape sorts sanely. Ties break by time, newest
  // first, except in the time orders themselves.
  var SORT_NAMES = {
    "significance-desc": true,
    "significance-asc": true,
    "time-desc": true,
    "time-asc": true,
  };
  var DEFAULT_SORT = "significance-desc";

  function sortEvents(events, sort) {
    var byTimeDesc = function (a, b) {
      return Date.parse(b.event_date) - Date.parse(a.event_date);
    };
    var list = events.slice();
    switch (SORT_NAMES[sort] ? sort : DEFAULT_SORT) {
      case "significance-asc":
        list.sort(function (a, b) {
          return (
            a.composite - b.composite ||
            (a.outlet_count || 0) - (b.outlet_count || 0) ||
            byTimeDesc(a, b)
          );
        });
        break;
      case "time-desc":
        list.sort(byTimeDesc);
        break;
      case "time-asc":
        list.sort(function (a, b) {
          return -byTimeDesc(a, b);
        });
        break;
      default:
        list.sort(function (a, b) {
          return (
            b.composite - a.composite ||
            (b.outlet_count || 0) - (a.outlet_count || 0) ||
            byTimeDesc(a, b)
          );
        });
    }
    return list;
  }

  // Oldest first (timeline order for "Previously on this story").
  function sortForTimeline(events) {
    return events.slice().sort(function (a, b) {
      return Date.parse(a.event_date) - Date.parse(b.event_date);
    });
  }

  // Events belonging to one arc, in timeline order.
  function arcEvents(events, arcId) {
    return sortForTimeline(
      events.filter(function (ev) {
        return ev.story_arc_id === arcId;
      })
    );
  }

  // Group events by UTC calendar date (YYYY-MM-DD), newest date first.
  // Returns [{ date, events }] with each day's events in feed order.
  function groupByDate(events) {
    var byDate = {};
    events.forEach(function (ev) {
      var d = new Date(Date.parse(ev.event_date));
      if (isNaN(d.getTime())) return;
      var key = d.toISOString().slice(0, 10);
      if (!byDate[key]) byDate[key] = [];
      byDate[key].push(ev);
    });
    return Object.keys(byDate)
      .sort()
      .reverse()
      .map(function (date) {
        return { date: date, events: sortForFeed(byDate[date]) };
      });
  }

  // --- Seen state and reading time ---------------------------------------
  //
  // Seen state is the reader's own record, kept on the device: which
  // event ids have been in front of them, and when they last visited.
  // It drives the split between new and earlier stories and the
  // completion state at the end of the feed. Since iteration 11 it
  // also drives the muted treatment on stories already read: a seen
  // story stays in the list, in its place, and turns quiet (owner
  // ruling, 2026-11-30, 6:06 PM MST). Nothing here touches the
  // network or the DOM; storage lives in app.js.

  var WORDS_PER_MINUTE = 200; // plain reading pace, stated in the UI copy
  var SEEN_CAP = 1000; // keep the stored id list bounded

  function countWords(text) {
    if (!text) return 0;
    return String(text)
      .split(/\s+/)
      .filter(function (w) {
        return w.length > 0;
      }).length;
  }

  // Estimated minutes to read a set of events, headline plus summary.
  // Zero only when there is nothing to read; any real text rounds up
  // to at least one minute.
  function readingMinutes(events, wpm) {
    var words = 0;
    events.forEach(function (ev) {
      words += countWords(ev.headline) + countWords(ev.consensus_summary);
    });
    if (words === 0) return 0;
    return Math.max(1, Math.round(words / (wpm || WORDS_PER_MINUTE)));
  }

  function idLookup(ids) {
    var map = {};
    (ids || []).forEach(function (id) {
      map[id] = true;
    });
    return map;
  }

  // Split a feed ordered list into the events the reader has not seen
  // in any earlier session (fresh) and the ones they have (earlier).
  // Order is preserved inside each group.
  function partitionBySeen(events, seenIds) {
    var seen = idLookup(seenIds);
    var fresh = [];
    var earlier = [];
    events.forEach(function (ev) {
      if (seen[ev.id]) earlier.push(ev);
      else fresh.push(ev);
    });
    return { fresh: fresh, earlier: earlier };
  }

  // True when every event in the list is in the seen set. An empty
  // list is vacuously complete; the caller decides what an empty
  // view means (the quiet state, not the completion state).
  function allSeen(events, seenIds) {
    var seen = idLookup(seenIds);
    return events.every(function (ev) {
      return !!seen[ev.id];
    });
  }

  // Merge newly seen ids into the stored list: no duplicates, first
  // seen order kept, new ids appended, and the list capped at the
  // most recent SEEN_CAP entries so storage stays small forever.
  function mergeSeenIds(priorIds, addIds, cap) {
    var limit = cap || SEEN_CAP;
    var seen = {};
    var out = [];
    (priorIds || []).concat(addIds || []).forEach(function (id) {
      if (typeof id !== "string" || seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
    return out.length > limit ? out.slice(out.length - limit) : out;
  }

  // Parse the stored seen state. Accepts the raw localStorage string
  // (or null) and always returns a clean shape:
  // { ids: string[], lastVisit: number|null, view: object|null }.
  // The view field records the filter settings in force when the
  // state was last written; since iteration 11 it is also the
  // restore source (restoreView), so a reader's bar, domains, and
  // timeframe survive a refresh. Before that it was written but
  // never read back, and the feed reset to the defaults on every
  // load: the settings loss the owner reported on 2026-11-30.
  function parseSeenState(raw) {
    var empty = { ids: [], lastVisit: null, view: null };
    if (!raw) return empty;
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return empty;
    }
    if (!data || !Array.isArray(data.ids)) return empty;
    return {
      ids: mergeSeenIds(
        data.ids.filter(function (id) {
          return typeof id === "string";
        }),
        []
      ),
      lastVisit: typeof data.lastVisit === "number" ? data.lastVisit : null,
      view: data.view && typeof data.view === "object" ? data.view : null,
    };
  }

  // True on the reader's first ever visit: no stored visit timestamp.
  // The feed uses this for the manifesto line under the heading,
  // which is shown only on that visit. (Until iteration 8 it also
  // decided whether the filter bar started open; the bar no longer
  // leads the page, and the panel starts closed on every visit.)
  function isFirstVisit(seenState) {
    return !seenState || seenState.lastVisit == null;
  }

  // Restore the reader's filter view from the stored seen state's
  // view field: their bar, their explicit included domain list,
  // their timeframe. Anything missing or malformed falls back to
  // the defaults piece by piece, so a genuine first visit (no
  // stored view at all) gets exactly the defaults, and a stored
  // view from an older shape can never produce a broken one. A
  // stored domain list is honored exactly, including an empty one
  // (the reader switched every domain off; that is a real view,
  // and the matcher reads it through criteriaDomains as none).
  // Unknown domain names are dropped. defaults is
  // { minScore, timeframe, allDomains }.
  var TIMEFRAME_NAMES = {
    "24h": true, "7d": true, "30d": true, major: true, all: true,
  };

  // The lead source bias control's values (iteration 15): any
  // lead outlet, or one whose panel rating falls in the named
  // band. The words are bias.js's BIAS_FILTERS; they are spelled
  // here too so this file stays free of a load order dependency,
  // the way TIMEFRAME_NAMES spells the timeframe words.
  var BIAS_NAMES = { any: true, left: true, center: true, right: true };

  function restoreView(view, defaults) {
    var all = (defaults.allDomains || []).slice();
    var out = {
      minScore: defaults.minScore,
      domains: all,
      timeframe: defaults.timeframe,
      sort: DEFAULT_SORT,
      bias: "any",
    };
    if (!view || typeof view !== "object") return out;
    if (typeof view.minScore === "number" && isFinite(view.minScore)) {
      out.minScore = Math.min(10, Math.max(0, view.minScore));
    }
    if (Array.isArray(view.domains)) {
      var known = {};
      all.forEach(function (d) {
        known[d] = true;
      });
      var kept = view.domains.filter(function (d) {
        return known[d];
      });
      // An empty stored list means all domains (owner ruling,
      // 2026-12-01): the defaults above already hold all, so a
      // stored list that names nothing known leaves them in
      // place instead of restoring a view with no domains.
      if (kept.length) out.domains = kept;
    }
    if (typeof view.timeframe === "string" && TIMEFRAME_NAMES[view.timeframe])
      out.timeframe = view.timeframe;
    // The All-time major preset was removed (iteration 21, owner
    // ruling): it duplicated Everything so far. A stored major
    // view restores as Everything so far, the same window without
    // the preset's forced floor.
    if (out.timeframe === "major") out.timeframe = "all";
    if (typeof view.sort === "string" && SORT_NAMES[view.sort])
      out.sort = view.sort;
    if (typeof view.bias === "string" && BIAS_NAMES[view.bias])
      out.bias = view.bias;
    return out;
  }

  // --- Digest domain choice ----------------------------------------------
  //
  // The digest settings form's domain checkboxes (owner ruling,
  // 2026-11-30, 6:28 PM MST): every domain starts checked, and a
  // submit with none checked is an error, not a meaning. The old
  // "none selected means all" reading is gone. A stored list from
  // before the ruling can still be empty (it meant all then), so
  // the load path reads an empty or missing stored list as all;
  // the form itself never saves an empty list again.

  // The domains the form starts with: the reader's saved list when
  // it names any, otherwise every domain.
  function initialDigestDomains(saved, allDomains) {
    var all = (allDomains || []).slice();
    if (!Array.isArray(saved)) return all;
    var known = {};
    all.forEach(function (d) {
      known[d] = true;
    });
    var picked = saved.filter(function (d) {
      return known[d];
    });
    return picked.length ? picked : all;
  }

  var DIGEST_DOMAINS_ERROR =
    "Choose at least one domain. The digest is drawn only from " +
    "the domains you choose.";

  // The submit guard: the error's words when the choice is empty,
  // null when it is not.
  function digestDomainsError(checkedCount) {
    return checkedCount > 0 ? null : DIGEST_DOMAINS_ERROR;
  }

  var TIMEFRAME_LABELS = {
    "24h": "Last 24 hours",
    "7d": "Last 7 days",
    "30d": "Last 30 days",
    major: "All-time major (sets your bar to 8.0)",
    all: "Everything so far",
  };

  // Shorter words for the one line summary of a view, so the line
  // stays on a single row at phone width: the panel caught "Last 7
  // days" wrapping with "days" alone on a second line.
  var SUMMARY_TIMEFRAME_LABELS = {
    "24h": "24 hours",
    "7d": "7 days",
    "30d": "30 days",
    major: "Major events",
    all: "Everything so far",
  };

  // Domain chip state. The chips are checkboxes over the full domain
  // set: the reader starts with every domain included, every chip
  // carries its check, and tapping one switches that domain off or
  // back on. state.domains in the app is this explicit included list,
  // never the empty list of the older convention.
  function toggleDomain(selected, domain) {
    var out = (selected || []).slice();
    var i = out.indexOf(domain);
    if (i === -1) out.push(domain);
    else out.splice(i, 1);
    return out;
  }

  // Translate the explicit included list into filter criteria. All
  // included becomes the empty list the matcher reads as all, and
  // an empty list means all too (owner ruling, 2026-12-01, after a
  // live dead end): there is no "no domains" state anymore. An
  // earlier design kept an explicit none state here so an empty
  // view could never be misread as all; in practice the empty
  // list arrived from stored and synced state the reader never
  // chose (a preferences row whose domains column was empty, a
  // stored view from an older build), and the feed opened on
  // "this view includes no domains" with stories above the bar
  // sitting in the data. Empty means all, everywhere it is read,
  // and no surface may save a zero domain selection (the feed's
  // chips refuse to uncheck the last domain; the digest form
  // errors on an empty submit).
  function criteriaDomains(selected, total) {
    var list = selected || [];
    if (total && list.length >= total) return { domains: [], noDomains: false };
    if (list.length === 0) return { domains: [], noDomains: false };
    return { domains: list.slice(), noDomains: false };
  }

  // The one line summary of a filter view: the effective bar (the
  // major view raises it), the domain choice in words, and the
  // timeframe label. One or two chosen domains are named; three or
  // more become a count, so the line stays short enough to scan.
  // The words must agree with the chips in every state: all included
  // reads "All" (the view carries domainTotal so a full explicit
  // list can say so), none included reads "No domains" (the view
  // carries noDomains). Until iteration 8 this line was rendered on
  // the feed as the collapsed filter bar; the bar is gone from the
  // opening stack now, and the function remains as the canonical
  // words for a view, kept honest by the tests that cross check it
  // against the chip and criteria logic.
  function summarizeFilters(view) {
    var domains = view.domains || [];
    var domainText;
    if (view.noDomains) domainText = "No domains";
    else if (domains.length === 0) domainText = "All";
    else if (view.domainTotal && domains.length >= view.domainTotal)
      domainText = "All";
    else if (domains.length <= 2) domainText = domains.join(", ");
    else domainText = domains.length + " domains";
    var label = SUMMARY_TIMEFRAME_LABELS[view.timeframe] || view.timeframe;
    return (
      "Bar " +
      effectiveFloor(view).toFixed(1) +
      " · " +
      domainText +
      " · " +
      label
    );
  }

  // The Filters control. Since iteration 8 the feed opens onto the
  // stories, and the filters live behind one quiet text control on
  // the status row. The control's closed label is plain at the
  // defaults and marked when the reader's view differs from them,
  // so a non default view is never invisible: "Filters" at the
  // defaults, "Filters · set" otherwise. Words, not a dot: a dot
  // could read as a live or unread signal (the masthead's own
  // unexplained dot was removed for exactly that reason,
  // iteration 21); a suffix says what it means. view is the app state (minScore, the explicit
  // included domain list, timeframe); defaults is
  // { minScore, timeframe, domainTotal }.
  function filtersDiffer(view, defaults) {
    if (view.minScore !== defaults.minScore) return true;
    if (view.timeframe !== defaults.timeframe) return true;
    if (view.bias && view.bias !== "any") return true;
    var domains = view.domains || [];
    if (defaults.domainTotal && domains.length !== defaults.domainTotal)
      return true;
    return false;
  }

  function filtersControlText(view, defaults) {
    return filtersDiffer(view, defaults) ? "Filters · set" : "Filters";
  }

  // --- Subject reading ---------------------------------------------------
  //
  // Reading one subject (owner ruling, 2026-11-30, 6:07 PM MST) is
  // a path through the content, not a second filter system: the
  // reader taps a story's subject label and reads just that
  // subject. It rides on the same criteria the filters produce,
  // with the domains narrowed to the one subject. Reading intent
  // wins over the saved domain switches for this view: a subject
  // the reader switched off in the panel still reads here, and the
  // view says so in one quiet line (subjectExcludedNote) rather
  // than hiding the conflict. The bar and the timeframe are the
  // reader's own, unchanged.

  function subjectCriteria(criteria, subject) {
    var out = {};
    Object.keys(criteria).forEach(function (key) {
      out[key] = criteria[key];
    });
    out.domains = [subject];
    out.noDomains = false;
    return out;
  }

  // The one line the subject view carries when the tapped subject
  // sits outside the domains the reader's filters include. Null
  // when the subject is included, or when there is no subject.
  function subjectExcludedNote(subject, includedDomains) {
    if (!subject) return null;
    if ((includedDomains || []).indexOf(subject) !== -1) return null;
    return (
      subject +
      " is not among the domains your filters include. " +
      "It is shown here because you chose to read it."
    );
  }

  // --- Reading view state ------------------------------------------------
  //
  // The reading mode (the list, or one story at a time in the card
  // view) and where the reader stopped in the card view, kept on
  // this device only. The shape is { mode, eventId }: the mode
  // word, and the id of the story the card view last showed, so
  // the deck reopens where it was left when that story is still
  // in the feed. Storage lives in app.js; this is only the parse.

  function parseViewState(raw) {
    // Card view is the default (iteration 21, owner ruling): a
    // reader with nothing stored starts in the deck. A stored
    // choice, either way, is the reader's and stands.
    var empty = { mode: "cards", eventId: null };
    if (!raw) return empty;
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return empty;
    }
    if (!data || typeof data !== "object") return empty;
    return {
      mode: data.mode === "cards" ? "cards" : "list",
      eventId: typeof data.eventId === "string" ? data.eventId : null,
    };
  }

  // Where the card view opens in a list of events: the position of
  // the remembered story, or the first story when it is gone (or
  // was never remembered).
  function cardIndexForId(events, id) {
    if (!id) return 0;
    for (var i = 0; i < events.length; i++) {
      if (events[i].id === id) return i;
    }
    return 0;
  }

  // A card index held inside its deck: no wrapping, the ends are
  // the ends.
  function clampCardIndex(index, count) {
    if (!count || count < 1) return 0;
    var n = typeof index === "number" && isFinite(index) ? Math.floor(index) : 0;
    if (n < 0) return 0;
    if (n > count - 1) return count - 1;
    return n;
  }

  // The card view's position, in the reader's terms.
  function cardPositionText(index, count) {
    return "Story " + (index + 1) + " of " + count;
  }



  // --- Read state (Dec 2, 2026, owner refinement) -------------------
  //
  // Grey means READ, not merely passed: a story counts as read
  // only on real engagement (the feed's dwell, expansion, and
  // save signals in app.js). The read set is kept per edition,
  // on this device only, as { edition, ids }: the edition is
  // the feed's own generated_at stamp, and a stored set whose
  // edition does not match the loaded feed belongs to an older
  // edition and starts empty. The seen state's family is device
  // only by the same ruling, and no account sync exists for
  // per story marks of this kind (the account syncs the view
  // and, for Pro, saved stories), so none is built here.
  // Storage lives in app.js; this is only the parse and merge.

  function parseReadState(raw) {
    var empty = { edition: null, ids: [] };
    if (!raw) return empty;
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return empty;
    }
    if (!data || !Array.isArray(data.ids)) return empty;
    return {
      edition: typeof data.edition === "string" ? data.edition : null,
      ids: mergeSeenIds(
        data.ids.filter(function (id) {
          return typeof id === "string";
        }),
        []
      ),
    };
  }

  // The read ids that belong to the loaded edition: the stored
  // set when its edition stamp matches the feed's, else none.
  function readIdsForEdition(readState, edition) {
    if (!readState || !edition || readState.edition !== edition) return [];
    return readState.ids.slice();
  }

  // The pipeline's schedule (the schedule workflow runs at 17
  // minutes past every sixth hour UTC): the next such slot
  // strictly after the given instant, as epoch milliseconds, or
  // null when the instant does not parse. The bottom bar states
  // this as the expected next update, derived from the last
  // edition's own stamp.
  function nextEditionSlot(iso) {
    var t = Date.parse(iso);
    if (!isFinite(t)) return null;
    var d = new Date(t);
    var dayStart = Date.UTC(
      d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    var hours = [0, 6, 12, 18, 24];
    for (var i = 0; i < hours.length; i++) {
      var slot = dayStart + hours[i] * 3600000 + 17 * 60000;
      if (slot > t) return slot;
    }
    return null;
  }

  // The Simple (plain language) view preference, kept on this
  // device with the reader's other view state. Stored as the
  // word "1" when on; anything else is off.
  function parseSimpleMode(raw) {
    return raw === "1";
  }

  function formatCount(n) {
    return n.toLocaleString("en-US");
  }

  // The funnel, stated where the reader lands, in all three of
  // its stages in one breath (owner ruling, 2026-11-30, 6:55 PM
  // MST): how many items the latest run read, how many events
  // they covered, and how many of those scored at or above the
  // default bar. The middle stage is the one the old wording
  // skipped, and skipping it misled: the run's items and the
  // reader's window counts never reconciled on the face of it.
  // Built only from numbers stats.json actually carries: the
  // run's raw item total, its scored event total, its count at
  // or above the default bar, and that bar. Returns null when
  // the stats do not carry those numbers, so the feed leaves the
  // line out entirely, the way the Scoring page leaves its run
  // section out when the file is missing. The reader's own
  // window counts never appear here; the status line already
  // speaks for the view.
  function funnelLine(stats) {
    if (!stats || typeof stats !== "object") return null;
    var totals = stats.totals || {};
    var raw = totals.raw_items;
    var scored = totals.events_published;
    var above = totals.above_bar;
    var bar = stats.default_bar;
    if (
      typeof raw !== "number" ||
      typeof scored !== "number" ||
      typeof above !== "number" ||
      typeof bar !== "number"
    )
      return null;
    return (
      "In the latest run, " +
      formatCount(raw) +
      (raw === 1 ? " item was" : " items were") +
      " read, covering " +
      scored +
      (scored === 1 ? " event" : " events") +
      "; " +
      above +
      " of them scored at or above " +
      bar.toFixed(1) +
      "."
    );
  }

  // --- Saved and dismissed (iteration 12) ------------------------------
  //
  // The gesture model's two marks, kept on this device only (the
  // same store the reader's settings live in, per the owner's
  // persistence ruling): a swipe right, or the Save button, keeps
  // a story for later; a swipe left, or the Dismiss button, takes
  // it out of the feed. Saved stories are kept as snapshots of the
  // event records themselves, because the feed file only carries
  // the recent run: a story saved this month must still be whole
  // when the reader comes back for it. Dismissals need only the
  // ids. Both lists are bounded, like the seen list, so storage
  // stays small forever. Storage lives in the pages; these are
  // only the shapes.

  var DISMISSED_CAP = 500;
  var SAVED_CAP = 200;

  function parseIdList(raw, cap) {
    var limit = cap || DISMISSED_CAP;
    if (!raw) return [];
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return [];
    }
    if (!Array.isArray(data)) return [];
    var seen = {};
    var out = [];
    data.forEach(function (id) {
      if (typeof id !== "string" || seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
    return out.length > limit ? out.slice(out.length - limit) : out;
  }

  function parseDismissed(raw) {
    return parseIdList(raw, DISMISSED_CAP);
  }

  function addDismissedId(ids, id) {
    var out = (ids || []).filter(function (x) {
      return x !== id;
    });
    out.push(id);
    return out.length > DISMISSED_CAP
      ? out.slice(out.length - DISMISSED_CAP)
      : out;
  }

  function removeDismissedId(ids, id) {
    return (ids || []).filter(function (x) {
      return x !== id;
    });
  }

  // The saved stories: whole event records, most recently saved
  // first. A stored entry counts only if it is an object carrying
  // a string id; anything else is dropped on the floor here rather
  // than breaking the Saved view later.
  function parseSavedStories(raw) {
    if (!raw) return [];
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return [];
    }
    if (!Array.isArray(data)) return [];
    var seen = {};
    var out = [];
    data.forEach(function (entry) {
      if (!entry || typeof entry !== "object") return;
      if (typeof entry.id !== "string" || seen[entry.id]) return;
      seen[entry.id] = true;
      out.push(entry);
    });
    return out.slice(0, SAVED_CAP);
  }

  function savedIds(stories) {
    return (stories || []).map(function (entry) {
      return entry.id;
    });
  }

  // Save (or re-save) a story: its snapshot goes to the front, any
  // older snapshot of the same story goes away, and the list stays
  // inside its cap.
  function upsertSavedStory(stories, ev) {
    if (!ev || typeof ev.id !== "string") return (stories || []).slice();
    var out = [ev].concat(
      (stories || []).filter(function (entry) {
        return entry.id !== ev.id;
      })
    );
    return out.slice(0, SAVED_CAP);
  }

  function removeSavedStory(stories, id) {
    return (stories || []).filter(function (entry) {
      return entry.id !== id;
    });
  }

  // --- Score distribution (iteration 12) -------------------------------
  //
  // The Scoring page's histogram model: the run's scored events in
  // one point bands, drawn as real counts, never a fitted curve
  // (owner direction, 2026-11-30: our unit is clustered events, so
  // a smooth curve would overstate the data). The pipeline emits
  // the bands in stats.score_bands; this builder validates them
  // and works out the drawing geometry: each band's height as a
  // percentage of the tallest band, and where the reader's bar
  // falls across the 0 to 10 scale, with its label's alignment so
  // the label never spills off either end. Returns null when the
  // stats carry no usable bands, so the page leaves the chart out.
  function scoreHistogram(stats, bar) {
    if (!stats || !Array.isArray(stats.score_bands)) return null;
    if (!stats.score_bands.length) return null;
    var bands = [];
    for (var i = 0; i < stats.score_bands.length; i++) {
      var b = stats.score_bands[i];
      if (
        !b ||
        typeof b.min !== "number" ||
        typeof b.max !== "number" ||
        typeof b.count !== "number" ||
        !isFinite(b.min) ||
        !isFinite(b.max) ||
        !isFinite(b.count)
      )
        return null;
      bands.push({ min: b.min, max: b.max, count: b.count });
    }
    var total = 0;
    var tallest = 0;
    bands.forEach(function (b) {
      total += b.count;
      if (b.count > tallest) tallest = b.count;
    });
    bands.forEach(function (b) {
      b.heightPct = tallest > 0 ? Math.round((b.count / tallest) * 1000) / 10 : 0;
    });
    var cleanBar =
      typeof bar === "number" && isFinite(bar)
        ? Math.min(10, Math.max(0, bar))
        : null;
    return {
      bands: bands,
      total: total,
      bar: cleanBar,
      barPct: cleanBar == null ? null : cleanBar * 10,
      barAlign:
        cleanBar == null
          ? null
          : cleanBar <= 1.2
            ? "start"
            : cleanBar >= 8.8
              ? "end"
              : "center",
    };
  }

  var Filters = {
    filterEvents: filterEvents,
    effectiveFloor: effectiveFloor,
    floorForEvent: floorForEvent,
    barForCount: barForCount,
    belowBarCount: belowBarCount,
    scopeCount: scopeCount,
    bandBelow: bandBelow,
    resolvePoolEvents: resolvePoolEvents,
    isWidelyDiscussed: isWidelyDiscussed,
    isUnderrated: isUnderrated,
    poolButtonLabel: poolButtonLabel,
    poolHeading: poolHeading,
    loweredFloor: loweredFloor,
    revealLabel: revealLabel,
    silenceKind: silenceKind,
    SILENCE_TITLES: SILENCE_TITLES,
    quietDayTitle: quietDayTitle,
    quietDayLine: quietDayLine,
    noMatchesCause: noMatchesCause,
    statusLine: statusLine,
    scoredInScope: scoredInScope,
    timeframeGate: timeframeGate,
    windowVolumeLine: windowVolumeLine,
    windowFunnelLine: windowFunnelLine,
    statusWindowWord: statusWindowWord,
    windowStoryTotal: windowStoryTotal,
    completionLine: completionLine,
    completionRunLine: completionRunLine,
    noMatchesBelowLine: noMatchesBelowLine,
    subjectCriteria: subjectCriteria,
    subjectExcludedNote: subjectExcludedNote,
    parseViewState: parseViewState,
    cardIndexForId: cardIndexForId,
    clampCardIndex: clampCardIndex,
    cardPositionText: cardPositionText,
    toggleDomain: toggleDomain,
    criteriaDomains: criteriaDomains,
    sortForFeed: sortForFeed,
    sortEvents: sortEvents,
    DEFAULT_SORT: DEFAULT_SORT,
    sortForTimeline: sortForTimeline,
    arcEvents: arcEvents,
    groupByDate: groupByDate,
    countWords: countWords,
    readingMinutes: readingMinutes,
    idLookup: idLookup,
    partitionBySeen: partitionBySeen,
    allSeen: allSeen,
    mergeSeenIds: mergeSeenIds,
    parseSeenState: parseSeenState,
    parseReadState: parseReadState,
    readIdsForEdition: readIdsForEdition,
    nextEditionSlot: nextEditionSlot,
    parseSimpleMode: parseSimpleMode,
    isFirstVisit: isFirstVisit,
    restoreView: restoreView,
    initialDigestDomains: initialDigestDomains,
    digestDomainsError: digestDomainsError,
    DIGEST_DOMAINS_ERROR: DIGEST_DOMAINS_ERROR,
    summarizeFilters: summarizeFilters,
    filtersDiffer: filtersDiffer,
    filtersControlText: filtersControlText,
    funnelLine: funnelLine,
    parseDismissed: parseDismissed,
    addDismissedId: addDismissedId,
    removeDismissedId: removeDismissedId,
    parseSavedStories: parseSavedStories,
    savedIds: savedIds,
    upsertSavedStory: upsertSavedStory,
    removeSavedStory: removeSavedStory,
    scoreHistogram: scoreHistogram,
    DISMISSED_CAP: DISMISSED_CAP,
    SAVED_CAP: SAVED_CAP,
    DEFAULT_TIMEFRAME: DEFAULT_TIMEFRAME,
    TIMEFRAME_LABELS: TIMEFRAME_LABELS,
    MAJOR_FLOOR: MAJOR_FLOOR,
    TIMEFRAME_HOURS: TIMEFRAME_HOURS,
    WORDS_PER_MINUTE: WORDS_PER_MINUTE,
    SEEN_CAP: SEEN_CAP,
  };

  global.Filters = Filters;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = Filters;
  }
})(typeof window !== "undefined" ? window : globalThis);
