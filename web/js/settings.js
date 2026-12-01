// Settings view: digest preferences.
//
// The saved object is shaped EXACTLY like the slow_news.user_preferences
// table (see app/schema.sql): same keys, same value domains, so when
// accounts arrive the localStorage blob becomes a single upsert. Today it
// lives only in this browser, and the page says so.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var C = window.Cards;
  var F = window.Filters;
  var STORAGE_KEY = "user_preferences";

  function defaults() {
    return {
      user_id: null, // set by Supabase Auth once accounts exist
      noise_floor: cfg.DEFAULT_MIN_SCORE,
      min_stories_per_digest: 5,
      // The digest's domains, as the explicit list the reader
      // chose. The form starts from every domain (owner ruling,
      // 2026-11-30) and never saves an empty list: a submit with
      // none checked is an error, not a meaning.
      domains: cfg.DOMAINS.slice(),
      email_enabled: true,
      push_enabled: false,
      digest_cadence: "threshold", // 'threshold' (daily check) | 'weekly'
      last_digest_at: null,
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      var parsed = JSON.parse(raw);
      var d = defaults();
      Object.keys(d).forEach(function (k) {
        if (k in parsed) d[k] = parsed[k];
      });
      return d;
    } catch (e) {
      return defaults();
    }
  }

  function init() {
    var prefs = load();
    var form = document.getElementById("prefs-form");

    var floor = document.getElementById("noise-floor");
    var floorOut = document.getElementById("noise-floor-value");
    floor.value = String(prefs.noise_floor);
    floorOut.textContent = prefs.noise_floor.toFixed(1);
    floor.addEventListener("input", function () {
      floorOut.textContent = parseFloat(floor.value).toFixed(1);
    });

    document.getElementById("min-stories").value = String(
      prefs.min_stories_per_digest
    );

    form.querySelectorAll('input[name="cadence"]').forEach(function (r) {
      r.checked = r.value === prefs.digest_cadence;
    });
    document.getElementById("channel-email").checked = prefs.email_enabled;
    document.getElementById("channel-push").checked = prefs.push_enabled;

    var domainBox = document.getElementById("pref-domains");
    // The boxes start from the reader's saved choice, or from
    // every domain when there is none worth the name: a fresh
    // form, and any save from before the none means all reading
    // was retired, start with all six checked.
    var initialDomains = F.initialDigestDomains(prefs.domains, cfg.DOMAINS);
    cfg.DOMAINS.forEach(function (domain) {
      var label = C.el("label", "check-row");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.name = "pref-domain";
      box.value = domain;
      box.checked = initialDomains.indexOf(domain) !== -1;
      label.appendChild(box);
      label.appendChild(document.createTextNode(" " + domain));
      domainBox.appendChild(label);
    });

    var rss = document.getElementById("rss-link");
    rss.textContent =
      location.origin +
      cfg.RSS_URL_TEMPLATE.replace("{token}", cfg.RSS_TOKEN_PLACEHOLDER);
    rss.href = "#rss"; // display only until a real token exists

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var domains = Array.prototype.map.call(
        form.querySelectorAll('input[name="pref-domain"]:checked'),
        function (b) {
          return b.value;
        }
      );
      // An empty choice is an error, not a meaning (owner ruling,
      // 2026-11-30): the form says so in the status line and saves
      // nothing, so the reader's last good settings stand.
      var domainError = F.digestDomainsError(domains.length);
      if (domainError) {
        document.getElementById("save-status").textContent = domainError;
        return;
      }
      var next = {
        user_id: null,
        noise_floor: parseFloat(floor.value),
        min_stories_per_digest: Math.max(
          1,
          parseInt(document.getElementById("min-stories").value, 10) || 5
        ),
        domains: domains,
        email_enabled: document.getElementById("channel-email").checked,
        push_enabled: document.getElementById("channel-push").checked,
        digest_cadence: form.querySelector(
          'input[name="cadence"]:checked'
        ).value,
        last_digest_at: prefs.last_digest_at,
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        document.getElementById("save-status").textContent =
          "Saved on this device. When accounts launch, these settings " +
          "sync to your account unchanged.";
      } catch (err) {
        document.getElementById("save-status").textContent =
          "Could not save: browser storage is unavailable.";
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
