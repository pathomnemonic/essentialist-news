// Accounts and Pro: the wiring. Session, Pro state, preference
// sync, the gates' locks, the subfilter panel, saved story and
// follow sync, multiple bars, and push sign up.
//
// Design rules this file lives by:
//   * Signed out behavior is exactly the app as it was: everything
//     on device, nothing leaves the browser.
//   * Signing in adds sync, never a wall. The feed renders the same
//     way; the account row loads over the device state once, and
//     device changes flow up debounced from then on.
//   * Pro gates show a small lock on the gated control only. No
//     banners, no modals, no nagging (owner presentation rule).
//   * There is no payment wiring anywhere in this file. Pro is an
//     account flag the owner grants (slow_news.pro_grant); the
//     client only ever asks get_my_pro(). Supporter is the patron
//     state beside it (slow_news.supporter_grant, get_my_supporter);
//     it includes Pro and gates nothing extra.
//
// Pages include this file after pro.js and supabase.js. Every
// surface is built only where its mount point exists, so the file
// is safe on all six pages.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var P = window.ProLogic;
  var SUB_KEY = "pro_subfilters";
  var SEEN_KEY = "feed_seen_state";
  var PREFS_KEY = "user_preferences";

  var state = {
    user: null,
    email: null,
    pro: { active: false, signed_in: false },
    supporter: { active: false, signed_in: false },
    profile: null,
    ready: false,
  };
  var subfilters = P.parseSubfilters(safeGet(SUB_KEY));
  var syncTimer = null;
  var savedSyncTimer = null;

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      /* storage unavailable; the session still works */
    }
  }
  function safeJSON(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch (e) {
      return null;
    }
  }

  function client() {
    return window.EssentialistSupabase.client();
  }

  function changed() {
    document.dispatchEvent(new CustomEvent("essentialist-state-changed"));
  }

  // --- Pro gates -----------------------------------------------------------

  function canUse(feature) {
    return P.canUse(state.pro, feature);
  }

  // The lock and the word Pro, together (iteration 14, owner
  // ruling): a lock alone left readers guessing which controls
  // were gated and what the mark meant, so every gated control
  // carries both, in the same small muted treatment. It stays
  // small; it just stops being ambiguous.
  function lockSpan() {
    var span = document.createElement("span");
    span.className = "pro-lock";
    span.setAttribute("role", "img");
    span.setAttribute("aria-label", "Pro");
    span.title = "Pro";
    span.textContent = "🔒 Pro";
    return span;
  }

  // The mark rides beside the gated control's own name: inside
  // its legend where the control is a fieldset (the Domains
  // fieldset on the feed, the digest domains on the Digest
  // page), inside its heading where the control is a settings
  // section, inside the option's own label where the control is
  // a single option (Everything so far), and on the host itself
  // otherwise. It is present exactly while the reader cannot use
  // that control's feature.
  function decorateGates() {
    document
      .querySelectorAll("[data-pro-gate]")
      .forEach(function (host) {
        var locked = !canUse(host.getAttribute("data-pro-gate"));
        var mark = host.querySelector(".pro-lock");
        if (locked && !mark) {
          var label =
            host.querySelector("legend, .filter-group-label, h2, h3") ||
            host;
          label.appendChild(lockSpan());
        }
        if (!locked && mark) mark.remove();
        host.classList.toggle("is-locked", locked);
        // The unlock line (iteration 21, owner ruling): every
        // locked gate says how it opens, in one quiet line after
        // the gated block, present exactly while it is locked.
        var note = host.nextElementSibling;
        var hasNote = note && note.classList &&
          note.classList.contains("pro-unlock-note");
        if (locked && !hasNote) {
          var p = document.createElement("p");
          p.className = "pro-unlock-note";
          p.textContent =
            "Part of Pro. It unlocks with a Pro plan on your account.";
          host.parentNode.insertBefore(p, host.nextSibling);
        }
        if (!locked && hasNote) note.remove();
      });
  }

  // --- Subfilters ----------------------------------------------------------

  function getSubfilters() {
    return subfilters;
  }

  function setSubfilters(next) {
    subfilters = P.parseSubfilters(JSON.stringify(next));
    safeSet(SUB_KEY, JSON.stringify(subfilters));
    buildSubfilterUI();
    changed();
    schedulePrefsSync();
    syncTopicFollows();
  }

  function applyFeedFilters(events) {
    // Subfilters are Pro. A lapsed or free reader's stored choices
    // stay stored, and stop filtering, exactly like the gates.
    if (!state.pro.active || !P.subfiltersActive(subfilters)) return events;
    return P.applySubfilters(events, subfilters);
  }

  var LANGUAGES = [
    ["en", "English"], ["es", "Spanish"], ["fr", "French"],
    ["de", "German"], ["pt", "Portuguese"], ["it", "Italian"],
    ["nl", "Dutch"], ["ar", "Arabic"], ["hi", "Hindi"],
    ["ja", "Japanese"], ["zh", "Chinese"], ["ru", "Russian"],
    ["ko", "Korean"], ["id", "Indonesian"], ["tr", "Turkish"],
  ];

  function chipRow(values, selected, onToggle, lockedNow, familyOf) {
    var row = document.createElement("div");
    row.className = "chips";
    values.forEach(function (value) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      // A chip with a color family (the subtopics, iteration 13)
      // carries its subject's tag class, so its pressed state
      // answers in that subject's colors through the same token
      // variables the domain chips use.
      if (familyOf) {
        var slug = familyOf(value);
        if (slug) chip.classList.add("tag-domain-" + slug);
      }
      var on = selected.indexOf(value) !== -1;
      chip.setAttribute("aria-pressed", on ? "true" : "false");
      var check = document.createElement("span");
      check.className = "chip-check";
      check.setAttribute("aria-hidden", "true");
      check.textContent = "✓";
      chip.appendChild(check);
      chip.appendChild(document.createTextNode(value));
      if (lockedNow) chip.disabled = true;
      chip.addEventListener("click", function () {
        var next = selected.slice();
        var at = next.indexOf(value);
        if (at === -1) next.push(value);
        else next.splice(at, 1);
        onToggle(next);
      });
      row.appendChild(chip);
    });
    return row;
  }

  function buildSubfilterUI() {
    var host = document.getElementById("pro-subfilters");
    if (!host) return;
    var lockedNow = !state.pro.active;
    host.textContent = "";
    host.classList.toggle("is-locked", lockedNow);

    var head = document.createElement("p");
    head.className = "filter-group-label";
    head.textContent = "Narrow further";
    if (lockedNow) head.appendChild(lockSpan());
    host.appendChild(head);

    function group(label, control) {
      var wrap = document.createElement("div");
      wrap.className = "subfilter-group";
      var lab = document.createElement("p");
      lab.className = "subfilter-label";
      lab.textContent = label;
      wrap.appendChild(lab);
      wrap.appendChild(control);
      host.appendChild(wrap);
    }

    group("Regions", chipRow(cfg.REGIONS, subfilters.regions, function (next) {
      var s = Object.assign({}, subfilters, { regions: next });
      setSubfilters(s);
    }, lockedNow));

    group("Subtopics", chipRow(cfg.SUBTOPICS, subfilters.subtopics, function (next) {
      var s = Object.assign({}, subfilters, { subtopics: next });
      setSubfilters(s);
    }, lockedNow, function (value) {
      var domain = (cfg.SUBTOPIC_DOMAINS || {})[value];
      var C = window.Cards;
      return domain && C && C.domainSlug ? C.domainSlug(domain) : null;
    }));

    group("Languages of reporting", chipRow(
      LANGUAGES.map(function (l) { return l[1]; }),
      subfilters.languages.map(function (code) {
        var found = LANGUAGES.filter(function (l) { return l[0] === code; })[0];
        return found ? found[1] : code;
      }),
      function (names) {
        var codes = names.map(function (name) {
          var found = LANGUAGES.filter(function (l) { return l[1] === name; })[0];
          return found ? found[0] : name;
        });
        var s = Object.assign({}, subfilters, { languages: codes });
        setSubfilters(s);
      },
      lockedNow
    ));

    var well = document.createElement("select");
    well.className = "subfilter-select";
    [[0, "Any number of independent reports"], [2, "At least 2 independent reports"],
     [3, "At least 3 independent reports"], [5, "At least 5 independent reports"]]
      .forEach(function (pair) {
        var opt = document.createElement("option");
        opt.value = String(pair[0]);
        opt.textContent = pair[1];
        if (subfilters.minLineages === pair[0]) opt.selected = true;
        well.appendChild(opt);
      });
    if (lockedNow) well.disabled = true;
    well.addEventListener("change", function () {
      var s = Object.assign({}, subfilters, {
        minLineages: parseInt(well.value, 10) || 0,
      });
      setSubfilters(s);
    });
    group("Well sourced only", well);

    // The hide list: words or phrases; a story naming one leaves.
    var hideWrap = document.createElement("div");
    var hideRow = document.createElement("div");
    hideRow.className = "subfilter-add-row";
    var hideInput = document.createElement("input");
    hideInput.type = "text";
    hideInput.className = "subfilter-input";
    hideInput.placeholder = "Hide stories about…";
    hideInput.setAttribute("aria-label", "Hide stories about");
    var hideBtn = document.createElement("button");
    hideBtn.type = "button";
    hideBtn.className = "filters-button";
    hideBtn.textContent = "Hide";
    if (lockedNow) { hideInput.disabled = true; hideBtn.disabled = true; }
    function addHide() {
      var term = hideInput.value.trim();
      if (!term) return;
      var terms = subfilters.hiddenTerms.slice();
      if (terms.indexOf(term) === -1) terms.push(term);
      setSubfilters(Object.assign({}, subfilters, { hiddenTerms: terms }));
    }
    hideBtn.addEventListener("click", addHide);
    hideInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); addHide(); }
    });
    hideRow.appendChild(hideInput);
    hideRow.appendChild(hideBtn);
    hideWrap.appendChild(hideRow);
    if (subfilters.hiddenTerms.length > 0) {
      hideWrap.appendChild(chipRow(subfilters.hiddenTerms, subfilters.hiddenTerms,
        function (next) {
          setSubfilters(Object.assign({}, subfilters, { hiddenTerms: next }));
        }, lockedNow));
    }
    group("Hide list", hideWrap);

    // Follow a topic: subjects (the six domains) and subtopics.
    var followWrap = document.createElement("div");
    var current = subfilters.topicFollows.map(function (f) { return f.topic; });
    followWrap.appendChild(chipRow(
      cfg.DOMAINS.concat(cfg.SUBTOPICS), current,
      function (topics) {
        var follows = topics.map(function (topic) {
          return {
            topic: topic,
            kind: cfg.DOMAINS.indexOf(topic) !== -1 ? "subject" : "subtopic",
          };
        });
        setSubfilters(Object.assign({}, subfilters, { topicFollows: follows }));
      },
      lockedNow
    ));
    var note = document.createElement("p");
    note.className = "subfilter-note";
    note.textContent =
      "A followed topic surfaces the day a story on it clears your bar, " +
      "in your digest and, with push on, as an alert.";
    followWrap.appendChild(note);
    group("Follow a topic", followWrap);
  }

  // --- Preference sync -----------------------------------------------------

  function readDeviceState() {
    var seen = safeJSON(SEEN_KEY) || {};
    var view = seen.view || null;
    var digest = safeJSON(PREFS_KEY);
    var theme = safeGet("theme");
    var scheme = safeGet(cfg.SCHEME_KEY || "color_scheme");
    return { view: view, digest: digest, sub: subfilters, theme: theme, scheme: scheme };
  }

  function schedulePrefsSync() {
    if (!state.user) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(syncPrefsUp, 1200);
  }

  // Called by the feed whenever its stored view changes (app.js's
  // saveSeenState) and by the Digest page on save.
  function noteViewChanged() {
    schedulePrefsSync();
  }

  function syncPrefsUp() {
    if (!state.user) return Promise.resolve();
    var d = readDeviceState();
    // The shared domains column may never carry an empty list
    // (owner ruling, 2026-12-01): the digest form guards its own
    // submit, but this sync writes the feed view's domains into
    // the same column unguarded, and an empty list stored here
    // came back as a feed with no domains. An empty view list
    // syncs as every domain, which is what empty means.
    if (d.view && Array.isArray(d.view.domains) && d.view.domains.length === 0) {
      d.view = Object.assign({}, d.view, { domains: cfg.DOMAINS.slice() });
    }
    var row = P.prefsRowFromState(d.view, d.digest, d.sub, d.theme, d.scheme);
    row.user_id = state.user.id;
    return client().then(function (sb) {
      return sb.from("user_preferences").upsert(row, { onConflict: "user_id" });
    }).catch(function () { /* sync is best effort; device state stands */ });
  }

  function applyAccountState(row) {
    var applied = P.stateFromPrefsRow(row);
    if (!applied) return;
    var seen = safeJSON(SEEN_KEY) || { ids: [], lastVisit: 0, view: null };
    var before = JSON.stringify(seen.view || null);
    seen.view = applied.view;
    safeSet(SEEN_KEY, JSON.stringify(seen));
    safeSet(PREFS_KEY, JSON.stringify(applied.digest));
    var merged = Object.assign({}, subfilters, applied.subfilters, {
      topicFollows: subfilters.topicFollows,
    });
    subfilters = merged;
    safeSet(SUB_KEY, JSON.stringify(subfilters));
    if (applied.theme) safeSet("theme", applied.theme);
    if (applied.scheme) {
      safeSet(cfg.SCHEME_KEY || "color_scheme", applied.scheme);
      // Recolor this page now, not just the next one: chrome.js
      // applies the stored scheme at load, and the account's word
      // should not have to wait for a navigation.
      if (window.EssentialistChrome) {
        window.EssentialistChrome.applyScheme(applied.scheme);
      } else {
        document.documentElement.setAttribute("data-scheme", applied.scheme);
      }
    }
    if (before !== JSON.stringify(applied.view)) {
      // The account's view differs from this device's: reload once
      // so every surface starts from the account's state.
      if (!sessionStorage.getItem("essentialist-applied")) {
        sessionStorage.setItem("essentialist-applied", "1");
        window.location.reload();
      }
    }
  }

  // --- Saved stories and follows sync (Pro for saved; follows free) --------

  function syncSavedStories(stories) {
    if (!state.user || !state.pro.active) return;
    if (savedSyncTimer) clearTimeout(savedSyncTimer);
    savedSyncTimer = setTimeout(function () {
      client().then(function (sb) {
        return sb.from("saved_stories").select("event_id").then(function (res) {
          var remote = (res.data || []).map(function (r) { return r.event_id; });
          var localIds = stories.map(function (s) { return s.id; });
          var ops = [];
          var rows = stories.map(function (s) {
            return {
              user_id: state.user.id,
              event_id: s.id,
              snapshot: s,
              saved_at: new Date().toISOString(),
            };
          });
          if (rows.length > 0) {
            ops.push(sb.from("saved_stories").upsert(rows, {
              onConflict: "user_id,event_id",
            }));
          }
          remote.forEach(function (id) {
            if (localIds.indexOf(id) === -1) {
              ops.push(
                sb.from("saved_stories").delete()
                  .eq("user_id", state.user.id).eq("event_id", id)
              );
            }
          });
          return Promise.all(ops);
        });
      }).catch(function () { /* best effort */ });
    }, 800);
  }

  function syncArcFollows(follows) {
    if (!state.user) return;
    client().then(function (sb) {
      return sb.from("arc_follows").delete().eq("user_id", state.user.id)
        .then(function () {
          if (!follows.length) return null;
          var rows = follows.map(function (f) {
            return {
              user_id: state.user.id,
              story_arc_id: f.story_arc_id,
              created_at: f.created_at || new Date().toISOString(),
              notified_at: f.notified_at || null,
            };
          });
          return sb.from("arc_follows").insert(rows);
        });
    }).catch(function () { /* best effort */ });
  }

  function syncTopicFollows() {
    if (!state.user) return;
    var follows = subfilters.topicFollows || [];
    client().then(function (sb) {
      return sb.from("topic_follows").delete().eq("user_id", state.user.id)
        .then(function () {
          if (!follows.length) return null;
          var rows = follows.map(function (f) {
            return { user_id: state.user.id, topic: f.topic, kind: f.kind };
          });
          return sb.from("topic_follows").insert(rows);
        });
    }).catch(function () { /* best effort */ });
  }

  // --- Multiple bars --------------------------------------------------------

  function listBars() {
    if (!state.user) return Promise.resolve([]);
    return client().then(function (sb) {
      return sb.from("user_bars").select("*").order("created_at")
        .then(function (res) { return res.data || []; });
    });
  }

  function addBar(name, floor, domains) {
    if (!state.user) return Promise.resolve(null);
    return client().then(function (sb) {
      return sb.from("user_bars")
        .insert({
          user_id: state.user.id,
          name: name,
          noise_floor: floor,
          domains: domains,
        })
        .select()
        .then(function (res) { return (res.data || [])[0] || null; });
    });
  }

  function deleteBar(id) {
    if (!state.user) return Promise.resolve();
    return client().then(function (sb) {
      return sb.from("user_bars").delete().eq("id", id);
    });
  }

  function applyBar(bar) {
    var seen = safeJSON(SEEN_KEY) || { ids: [], lastVisit: 0, view: null };
    var view = seen.view || {
      minScore: cfg.DEFAULT_MIN_SCORE, domains: [], timeframe: "7d",
      sort: "significance-desc",
    };
    view.minScore = bar.noise_floor;
    view.domains = (bar.domains || []).slice();
    seen.view = view;
    safeSet(SEEN_KEY, JSON.stringify(seen));
    schedulePrefsSync();
    window.location.href = "index.html";
  }

  // --- Push ------------------------------------------------------------------

  function urlBase64ToUint8Array(base64String) {
    var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  // Ready to run; sends nothing itself. Until the owner generates
  // the VAPID key pair and sets VAPID_PUBLIC_KEY, this reports
  // "unavailable" and the surfaces stay quiet about push alerts.
  function subscribePush() {
    if (!state.user) return Promise.resolve({ ok: false, reason: "signed-out" });
    if (!cfg.VAPID_PUBLIC_KEY) {
      return Promise.resolve({ ok: false, reason: "not-configured" });
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return Promise.resolve({ ok: false, reason: "unsupported" });
    }
    return Notification.requestPermission().then(function (permission) {
      if (permission !== "granted") return { ok: false, reason: "denied" };
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager
          .subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(cfg.VAPID_PUBLIC_KEY),
          })
          .then(function (subscription) {
            var json = subscription.toJSON();
            return client().then(function (sb) {
              return sb.from("push_subscriptions").upsert(
                {
                  user_id: state.user.id,
                  endpoint: json.endpoint,
                  subscription: json,
                },
                // The endpoint is the table's unique key (an
                // endpoint belongs to one browser, whoever is
                // signed in on it), so it is the conflict target.
                { onConflict: "endpoint" }
              ).then(function () { return { ok: true }; });
            });
          });
      });
    }).catch(function () { return { ok: false, reason: "error" }; });
  }

  // Turning push off takes the device back out: the stored
  // subscription row goes and the browser subscription ends, so
  // the sender's silence is structural, not just a preference it
  // honors. Best effort throughout: a failure leaves the
  // preference off, and the sender skips the reader either way.
  function unsubscribePush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return Promise.resolve({ ok: true });
    }
    return navigator.serviceWorker.ready
      .then(function (reg) {
        return reg.pushManager.getSubscription();
      })
      .then(function (subscription) {
        if (!subscription) return { ok: true };
        var endpoint = subscription.endpoint;
        var drop = state.user
          ? client().then(function (sb) {
              return sb
                .from("push_subscriptions")
                .delete()
                .eq("endpoint", endpoint);
            })
          : Promise.resolve();
        return drop.then(function () {
          return subscription.unsubscribe();
        }).then(function () { return { ok: true }; });
      })
      .catch(function () { return { ok: false, reason: "error" }; });
  }

  // --- Shared saved list -----------------------------------------------------

  // A read only link to the reader's saved stories (Dec 2, 2026):
  // the profile carries an unguessable share token (its own, not
  // the RSS token, whose URLs sit in a public repo), and the
  // shared_saved_list function answers it with the snapshots and
  // nothing else: no name, no count, no account surface. The
  // owner's link comes from their own profile row; anyone's list
  // can be read back through the same function given the token.

  function savedShareUrl() {
    if (!state.user || !state.profile || !state.profile.saved_share_token) {
      return Promise.resolve(null);
    }
    var clean = window.location.href.split("#")[0].split("?")[0];
    var base = clean.slice(0, clean.lastIndexOf("/") + 1);
    return Promise.resolve(
      base + "saved.html?list=" + state.profile.saved_share_token
    );
  }

  function fetchSharedSavedList(token) {
    if (!token) return Promise.resolve(null);
    return client()
      .then(function (sb) {
        return sb.rpc("shared_saved_list", { token: token });
      })
      .then(function (res) {
        if (res.error || !Array.isArray(res.data)) return null;
        return res.data;
      })
      .catch(function () {
        return null;
      });
  }

  // --- Session ---------------------------------------------------------------

  function ensureProfile(sb, user) {
    return sb.from("profiles").select("id,rss_token,saved_share_token").eq("id", user.id)
      .then(function (res) {
        if (res.data && res.data.length > 0) return res.data[0];
        // The trigger normally creates the row at sign up; this is
        // the belt and braces for any account that predates it.
        // (profiles carries no email column by design; the email
        // lives on the auth user.)
        var meta = user.user_metadata || {};
        return sb.from("profiles").insert({
          id: user.id,
          display_name: meta.full_name || meta.name || null,
        }).select().then(function (ins) {
          return (ins.data || [])[0] || null;
        });
      })
      .catch(function () { return null; });
  }

  function loadAccountState() {
    return client().then(function (sb) {
      return sb.auth.getSession().then(function (res) {
        var session = res.data && res.data.session;
        var user = session ? session.user : null;
        var previousId = state.user ? state.user.id : null;
        state.user = user;
        state.email = user ? user.email : null;
        state.pro = { active: false, signed_in: Boolean(user) };
        state.supporter = { active: false, signed_in: Boolean(user) };
        if (!user) {
          state.ready = true;
          decorateGates();
          buildSubfilterUI();
          changed();
          return null;
        }
        return sb.rpc("get_my_pro").then(function (proRes) {
          if (proRes.data) state.pro = proRes.data;
          return sb.rpc("get_my_supporter");
        }).then(function (supRes) {
          if (supRes && supRes.data) state.supporter = supRes.data;
          return ensureProfile(sb, user);
        }).then(function (profile) {
          state.profile = profile;
          return sb.from("user_preferences").select("*")
            .eq("user_id", user.id);
        }).then(function (prefsRes) {
          var row = (prefsRes.data || [])[0];
          if (row && previousId !== user.id) applyAccountState(row);
          return sb.from("topic_follows").select("*").eq("user_id", user.id);
        }).then(function (tfRes) {
          var follows = (tfRes.data || []).map(function (f) {
            return { topic: f.topic, kind: f.kind };
          });
          if (follows.length > 0) {
            subfilters = Object.assign({}, subfilters, { topicFollows: follows });
            safeSet(SUB_KEY, JSON.stringify(subfilters));
          }
          if (!state.pro.active) return null;
          return sb.from("saved_stories").select("snapshot")
            .eq("user_id", user.id);
        }).then(function (savedRes) {
          if (savedRes && savedRes.data) {
            mergeRemoteSaved(savedRes.data.map(function (r) { return r.snapshot; }));
          }
          return sb.from("arc_follows").select("*").eq("user_id", user.id);
        }).then(function (afRes) {
          if (afRes && afRes.data && afRes.data.length > 0) {
            mergeRemoteFollows(afRes.data);
          }
          state.ready = true;
          decorateGates();
          buildSubfilterUI();
          changed();
          return null;
        });
      });
    }).catch(function () {
      state.ready = true;
      decorateGates();
      buildSubfilterUI();
      changed();
    });
  }

  function mergeRemoteSaved(remoteStories) {
    var local = [];
    try {
      local = JSON.parse(localStorage.getItem(cfg.SAVED_KEY) || "[]");
    } catch (e) { local = []; }
    var byId = {};
    local.forEach(function (s) { byId[s.id] = s; });
    var added = false;
    (remoteStories || []).forEach(function (s) {
      if (s && s.id && !byId[s.id]) { byId[s.id] = s; added = true; }
    });
    if (added) {
      safeSet(cfg.SAVED_KEY, JSON.stringify(Object.values(byId)));
    }
  }

  function mergeRemoteFollows(remoteFollows) {
    var local = [];
    try {
      local = JSON.parse(localStorage.getItem("arc_follows") || "[]");
    } catch (e) { local = []; }
    var have = {};
    local.forEach(function (f) { have[f.story_arc_id] = true; });
    var added = false;
    remoteFollows.forEach(function (f) {
      if (!have[f.story_arc_id]) {
        local.push({
          story_arc_id: f.story_arc_id,
          created_at: f.created_at,
          notified_at: f.notified_at,
        });
        added = true;
      }
    });
    if (added) safeSet("arc_follows", JSON.stringify(local));
  }

  // --- Auth methods (the fleet's set) ----------------------------------------

  // Every redirect bearing flow returns to this app's own account
  // page (see ProLogic.authReturnUrl for why the subpath matters).
  function authReturnUrl() {
    return P.authReturnUrl(window.location.origin, window.location.pathname);
  }

  function signUp(email, password) {
    return client().then(function (sb) {
      return sb.auth.signUp({
        email: email,
        password: password,
        options: { emailRedirectTo: authReturnUrl() },
      });
    });
  }
  function signInPassword(email, password) {
    return client().then(function (sb) {
      return sb.auth.signInWithPassword({ email: email, password: password });
    });
  }
  function signInMagic(email) {
    return client().then(function (sb) {
      return sb.auth.signInWithOtp({
        email: email,
        options: { emailRedirectTo: authReturnUrl() },
      });
    });
  }
  function signInOAuth(provider) {
    return client().then(function (sb) {
      return sb.auth.signInWithOAuth({
        provider: provider,
        options: { redirectTo: authReturnUrl() },
      });
    });
  }
  function signOut() {
    return client().then(function (sb) {
      return sb.auth.signOut();
    });
  }

  function init() {
    decorateGates();
    buildSubfilterUI();
    loadAccountState();
    client().then(function (sb) {
      sb.auth.onAuthStateChange(function (event) {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
          loadAccountState();
        }
      });
    }).catch(function () { /* offline; device state stands */ });
  }

  window.EssentialistAccount = {
    state: state,
    canUse: canUse,
    getSubfilters: getSubfilters,
    setSubfilters: setSubfilters,
    applyFeedFilters: applyFeedFilters,
    noteViewChanged: noteViewChanged,
    syncPrefsUp: syncPrefsUp,
    syncSavedStories: syncSavedStories,
    syncArcFollows: syncArcFollows,
    subscribePush: subscribePush,
    unsubscribePush: unsubscribePush,
    savedShareUrl: savedShareUrl,
    fetchSharedSavedList: fetchSharedSavedList,
    listBars: listBars,
    addBar: addBar,
    deleteBar: deleteBar,
    applyBar: applyBar,
    signUp: signUp,
    signInPassword: signInPassword,
    signInMagic: signInMagic,
    signInOAuth: signInOAuth,
    signOut: signOut,
    refresh: loadAccountState,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
