// Pure logic for accounts and the Pro tier. No DOM, no network:
// every function takes plain data and returns plain data, so the
// same file runs in the browser and under `node --test`. The DOM
// and Supabase wiring lives in account.js; this file only decides.
//
// The gate list (owner rulings, 2026-11-30): domain filtering and
// digest topic selection are Pro, and color schemes joined them as
// cheap personalization. The reader's bar, the score, its
// reasoning, and the source links are never gated, by the panel's
// convergence and the owner's direction. Time was narrowed the
// next night (iteration 14, owner ruling, 2026-12-01): Day, Week,
// and Month are free for every reader; only the Everything so far
// window is Pro, gated under its own key, "everything".
(function (global) {
  "use strict";

  // The archive is NOT gated (owner ruling, 2026-11-30, 10:49 PM):
  // depth based monetization was rejected, so archive access and
  // archive search are free for whatever archive exists. The gates
  // ride on personalization and delivery over the centrally scored
  // events instead. Color schemes joined the gate list the same
  // evening: personalization over the same pass, at no extra cost.
  var GATED_FEATURES = ["domains", "everything", "digest-domains", "bars", "export", "color-schemes", "personalization", "side-feeds", "split-bars", "arcs"];

  // pro: { active:boolean } as get_my_pro() returns it (plus the
  // signed_in flag). Anything not clearly active is free.
  function canUse(pro, feature) {
    if (GATED_FEATURES.indexOf(feature) === -1) return true;
    return Boolean(pro && pro.active);
  }

  // The reader's plan name. Supporter sits beside Pro in the data
  // model (get_my_supporter(), same shape as get_my_pro()), includes
  // Pro, and gates nothing extra: it is the patron state. Supporter
  // wins the label when both are active.
  function accountPlan(pro, supporter) {
    if (supporter && supporter.active) return "supporter";
    if (pro && pro.active) return "pro";
    return "free";
  }

  function defaultSubfilters() {
    return {
      regions: [],
      subtopics: [],
      hiddenTerms: [],
      minLineages: 0,
      languages: [],
      topicFollows: [],
    };
  }

  function parseSubfilters(raw) {
    var out = defaultSubfilters();
    if (!raw) return out;
    var parsed;
    try {
      parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e) {
      return out;
    }
    if (!parsed || typeof parsed !== "object") return out;
    ["regions", "subtopics", "hiddenTerms", "languages", "topicFollows"].forEach(
      function (key) {
        if (Array.isArray(parsed[key])) {
          out[key] = parsed[key].filter(function (v) {
            return typeof v === "string" && v.length > 0;
          });
        }
      }
    );
    if (typeof parsed.minLineages === "number" && parsed.minLineages > 0) {
      out.minLineages = Math.floor(parsed.minLineages);
    }
    return out;
  }

  // One event against the reader's subfilters. Missing tag fields
  // are read plainly: an event with no regions does not match a
  // region choice; an event with no languages field is English
  // language reporting (the fixture's shape; live records carry
  // the list).
  function matchesSubfilters(ev, sub) {
    if (!sub) return true;
    if (sub.regions && sub.regions.length > 0) {
      var regions = ev.regions || [];
      if (!regions.some(function (r) { return sub.regions.indexOf(r) !== -1; })) {
        return false;
      }
    }
    if (sub.subtopics && sub.subtopics.length > 0) {
      var subs = ev.subtopics || [];
      if (!subs.some(function (s) { return sub.subtopics.indexOf(s) !== -1; })) {
        return false;
      }
    }
    if (sub.minLineages && sub.minLineages > 0) {
      if ((ev.lineage_count || 0) < sub.minLineages) return false;
    }
    if (sub.languages && sub.languages.length > 0) {
      var langs = ev.languages && ev.languages.length > 0 ? ev.languages : ["en"];
      if (!langs.some(function (l) { return sub.languages.indexOf(l) !== -1; })) {
        return false;
      }
    }
    if (sub.hiddenTerms && sub.hiddenTerms.length > 0) {
      var text = (ev.headline + " " + (ev.consensus_summary || "")).toLowerCase();
      var hidden = sub.hiddenTerms.some(function (term) {
        return term && text.indexOf(term.toLowerCase()) !== -1;
      });
      if (hidden) return false;
    }
    return true;
  }

  function applySubfilters(events, sub) {
    return events.filter(function (ev) { return matchesSubfilters(ev, sub); });
  }

  function subfiltersActive(sub) {
    if (!sub) return false;
    return (
      (sub.regions || []).length > 0 ||
      (sub.subtopics || []).length > 0 ||
      (sub.hiddenTerms || []).length > 0 ||
      (sub.languages || []).length > 0 ||
      (sub.minLineages || 0) > 0
    );
  }

  // The preferences row <-> the reader's on device state. The row
  // is slow_news.user_preferences (see app/schema.sql and the
  // accounts migration); the device state is the union of the
  // feed's stored view, the digest form's stored preferences, and
  // the subfilter store. Mapping lives here so both directions are
  // tested once.
  function prefsRowFromState(view, digest, sub, theme, scheme) {
    var d = digest || {};
    return {
      noise_floor: view && typeof view.minScore === "number" ? view.minScore : 5.5,
      domains: view && Array.isArray(view.domains) ? view.domains.slice() : [],
      timeframe: view && view.timeframe ? view.timeframe : "7d",
      sort_mode: view && view.sort ? view.sort : "significance-desc",
      theme: theme || null,
      color_scheme: scheme || null,
      digest_cadence: d.digest_cadence || "threshold",
      min_stories_per_digest:
        typeof d.min_stories_per_digest === "number" ? d.min_stories_per_digest : 5,
      email_enabled: d.email_enabled !== false,
      push_enabled: Boolean(d.push_enabled),
      regions: sub ? sub.regions.slice() : [],
      subtopics: sub ? sub.subtopics.slice() : [],
      hidden_terms: sub ? sub.hiddenTerms.slice() : [],
      languages: sub ? sub.languages.slice() : [],
      min_lineages: sub ? sub.minLineages : 0,
    };
  }

  function stateFromPrefsRow(row) {
    if (!row) return null;
    return {
      view: {
        minScore: typeof row.noise_floor === "number" ? row.noise_floor : 5.5,
        domains: Array.isArray(row.domains) ? row.domains.slice() : [],
        timeframe: row.timeframe || "7d",
        sort: row.sort_mode || "significance-desc",
      },
      digest: {
        domains: Array.isArray(row.domains) ? row.domains.slice() : [],
        noise_floor: typeof row.noise_floor === "number" ? row.noise_floor : 5.5,
        digest_cadence: row.digest_cadence || "threshold",
        min_stories_per_digest:
          typeof row.min_stories_per_digest === "number"
            ? row.min_stories_per_digest
            : 5,
        email_enabled: row.email_enabled !== false,
        push_enabled: Boolean(row.push_enabled),
      },
      subfilters: {
        regions: (row.regions || []).slice(),
        subtopics: (row.subtopics || []).slice(),
        hiddenTerms: (row.hidden_terms || []).slice(),
        languages: (row.languages || []).slice(),
        minLineages: row.min_lineages || 0,
        topicFollows: [],
      },
      theme: row.theme || null,
      scheme: row.color_scheme || null,
    };
  }

  // Export: one story, or a week of stories, as a plain text file
  // the reader keeps. The score and its reasoning travel with the
  // story; nothing is stripped for export.
  function exportStoryText(ev) {
    var lines = [
      ev.headline,
      "Significance " + Number(ev.composite).toFixed(1) + " of 10" +
        " (scale " + Number(ev.scale).toFixed(1) +
        ", permanence " + Number(ev.permanence).toFixed(1) + ")",
      ev.event_date ? "Date: " + String(ev.event_date).slice(0, 10) : "",
      "",
      ev.consensus_summary || "",
    ];
    if (ev.summary_long) lines.push("", ev.summary_long);
    if (ev.sources_differ) lines.push("", "Where sources differ: " + ev.sources_differ);
    var links = ev.links && ev.links.length > 0
      ? ev.links
      : [{ source: "", url: ev.primary_link || "" }];
    lines.push("", "Sources:");
    links.forEach(function (link) {
      lines.push("- " + (link.source ? link.source + ": " : "") + (link.url || ""));
    });
    return lines.filter(function (l) { return l !== ""; }).join("\n") + "\n";
  }

  function exportWeekText(events, weekLabel) {
    var parts = ["Stories that cleared the bar — " + weekLabel, ""];
    events.forEach(function (ev) {
      parts.push(exportStoryText(ev), "---", "");
    });
    return parts.join("\n");
  }

  function weekEvents(events, nowMs) {
    var weekMs = 7 * 24 * 60 * 60 * 1000;
    return events.filter(function (ev) {
      var at = new Date(ev.event_date || 0).getTime();
      return !isNaN(at) && nowMs - at <= weekMs && at <= nowMs;
    });
  }

  // The address every sign in flow returns to: this app's own
  // account page, built from the origin AND the directory the
  // reader is actually in. The fleet's shape (Dx Dash and Language
  // Dash return to origin + pathname). Building from the origin
  // alone drops the /essentialist-news subpath: the return then
  // lands on a GitHub 404 at the domain root, and because that
  // address is not on the shared project's uri_allow_list,
  // Supabase falls back to the project Site URL, which is another
  // app's home. Every app on the shared project names its own
  // return address; none may rely on the shared default.
  function authReturnUrl(origin, pathname) {
    var dir = String(pathname || "/").replace(/[^/]*$/, "");
    return String(origin || "") + dir + "account.html";
  }

  // Story arcs (2026-12-05, owner): a couple are free for everyone, the
  // rest are Pro. The free ones are the most significant arcs right now
  // (highest score of any story in the arc, newest first on a tie), so
  // the free taste is the best of the product, not a leftover. The story
  // cards themselves, their scores and sources are never gated; only the
  // arc timeline beyond the free ones is.
  var FREE_ARC_COUNT = 2;

  function freeArcIds(arcs, events, count) {
    var n = typeof count === "number" ? count : FREE_ARC_COUNT;
    var best = {};
    (events || []).forEach(function (ev) {
      if (!ev.story_arc_id) return;
      var cur = best[ev.story_arc_id] || { score: -1, at: 0 };
      var at = Date.parse(ev.event_date) || 0;
      best[ev.story_arc_id] = {
        score: Math.max(cur.score, Number(ev.composite) || 0),
        at: Math.max(cur.at, at),
      };
    });
    var ids = Object.keys(arcs || {}).filter(function (id) {
      return best[id];
    });
    ids.sort(function (a, b) {
      return best[b].score - best[a].score || best[b].at - best[a].at || (a < b ? -1 : 1);
    });
    return ids.slice(0, Math.max(0, n));
  }

  // Whether this reader may open this arc's timeline.
  function canOpenArc(pro, arcId, arcs, events) {
    if (canUse(pro, "arcs")) return true;
    return freeArcIds(arcs, events).indexOf(arcId) !== -1;
  }

  // What each plan includes, in one place: the Pro page, the tests and the
  // gate list all read it, so a promise on the page can never drift from
  // what the app does. Free is never a trial: it is the whole judgment.
  var PLAN = {
    free: [
      "Every story that clears your bar, with its score and the reasons for it",
      "Short and long summaries, and every source link",
      "Your bar, set the way you like (one shared bar for Scale and Permanence)",
      "The card deck, the list and the Field view",
      "A day, a week or a month of stories",
      "The public archive and its search",
      "The two most significant story arcs, in full",
      "Light and dark, and the default colors",
    ],
    pro: [
      { gate: "arcs", name: "Every story arc", text: "Follow any story from its first report to its resolution, with what is still unknown and what would settle it." },
      { gate: "split-bars", name: "Two separate bars", text: "Set Scale and Permanence apart: care more about reach, or about staying power." },
      { gate: "digest-domains", name: "A digest that fits you", text: "An email or push on your schedule, only for the subjects you pick, never sent empty." },
      { gate: "domains", name: "Subject filters", text: "Read only the subjects you choose." },
      { gate: "bars", name: "Saved bars", text: "More than one bar, each with its own subjects: one for work, one for the weekend." },
      { gate: "personalization", name: "Your front page", text: "Pin subjects, set a bar for each subject, mute outlets and let your reading shape the order." },
      { gate: "everything", name: "Everything so far", text: "Read back beyond a month." },
      { gate: "color-schemes", name: "Color schemes", text: "Twelve calm palettes in light and dark." },
      { gate: "export", name: "Export", text: "Take a story or a week of stories with you as plain text." },
      { gate: "side-feeds", name: "Local and Ideas", text: "Your own region, and long reads worth the time." },
    ],
    never: [
      "Summaries, scores, reasons and source links are never locked",
      "No ads, no tracking, no streaks, no notifications to bring you back",
      "A quiet day stays quiet",
    ],
  };

  // The profile claim (C1 fix, 2026-12-21). The auth pool is shared with
  // other apps, so a profile row alone no longer means "Essentialist
  // reader": a profile counts only when is_active is true, and this is
  // the one place that sets it, when a person actually opens the app.
  // Insert-if-missing became claim: insert active, or flip an existing
  // inactive row to active and refresh the display name from the user's
  // metadata. Returns the profile row, or null on any failure (the app
  // works without it). If the is_active column does not exist yet (the
  // web shipped before the migration), it falls back to reading the row
  // and claims nothing, so shipping order cannot break sign in.
  var PROFILE_COLS = "id,rss_token,saved_share_token,is_active";
  function claimProfile(sb, user) {
    var meta = (user && user.user_metadata) || {};
    var name = meta.full_name || meta.name || null;
    var first;
    try {
      first = sb.from("profiles").select(PROFILE_COLS).eq("id", user.id);
    } catch (e) {
      return Promise.resolve(null);
    }
    return first
      .then(function (res) {
        if (res.error) {
          return sb.from("profiles").select("id,rss_token,saved_share_token")
            .eq("id", user.id).then(function (old) {
              return (old.data || [])[0] || null;
            });
        }
        var row = (res.data || [])[0];
        if (row && row.is_active) return row;
        if (row) {
          var patch = { is_active: true };
          if (name) patch.display_name = name;
          return sb.from("profiles").update(patch).eq("id", user.id)
            .select(PROFILE_COLS).then(function (up) {
              return (up.data || [])[0] || row;
            });
        }
        return sb.from("profiles").insert({
          id: user.id, display_name: name, is_active: true,
        }).select(PROFILE_COLS).then(function (ins) {
          return (ins.data || [])[0] || null;
        });
      })
      .catch(function () { return null; });
  }

  var ProLogic = {
    claimProfile: claimProfile,
    GATED_FEATURES: GATED_FEATURES,
    FREE_ARC_COUNT: FREE_ARC_COUNT,
    freeArcIds: freeArcIds,
    canOpenArc: canOpenArc,
    PLAN: PLAN,
    canUse: canUse,
    accountPlan: accountPlan,
    defaultSubfilters: defaultSubfilters,
    parseSubfilters: parseSubfilters,
    matchesSubfilters: matchesSubfilters,
    applySubfilters: applySubfilters,
    subfiltersActive: subfiltersActive,
    prefsRowFromState: prefsRowFromState,
    stateFromPrefsRow: stateFromPrefsRow,
    exportStoryText: exportStoryText,
    exportWeekText: exportWeekText,
    weekEvents: weekEvents,
    authReturnUrl: authReturnUrl,
  };

  global.ProLogic = ProLogic;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = ProLogic;
  }
})(typeof window !== "undefined" ? window : globalThis);
