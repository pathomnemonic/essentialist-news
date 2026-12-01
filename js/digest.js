// The Digest page: the reader's digest preferences, in the exact
// shape of the slow_news.user_preferences row, kept in
// localStorage under the "user_preferences" key. Signed out, that
// is the whole story. Signed in, account.js syncs the same store
// to the account row, and the digest sender
// (app/src/pipeline/digest_send.py) reads it there.
//
// Choosing which topics the digest carries is Pro (owner ruling,
// 2026-11-30): free readers keep every domain in their digest, and
// the chips carry the small lock. The bar, the cadence, and the
// channels are never gated.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var F = window.Filters;
  var A = window.EssentialistAccount;
  var PREFS_KEY = "user_preferences";

  var DEFAULT_PREFS = {
    domains: cfg.DOMAINS.slice(),
    noise_floor: cfg.DEFAULT_MIN_SCORE,
    digest_cadence: "threshold",
    min_stories_per_digest: 5,
    email_enabled: true,
    push_enabled: false,
    digest_length: "essentials",
    digest_format: "list",
  };

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return Object.assign({}, DEFAULT_PREFS);
      var parsed = JSON.parse(raw);
      var prefs = Object.assign({}, DEFAULT_PREFS, parsed);
      if (!Array.isArray(prefs.domains)) prefs.domains = cfg.DOMAINS.slice();
      return prefs;
    } catch (e) {
      return Object.assign({}, DEFAULT_PREFS);
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (e) {
      /* storage unavailable; the form still reports honestly below */
      return false;
    }
    if (A) A.noteViewChanged();
    return true;
  }

  // The domains the form starts with, and the empty choice error,
  // are Filters' own (filters.js owns both, tested there): a stored
  // list naming any known domain starts from it, anything else
  // starts from every domain; the form itself never saves an empty
  // list, and digestDomainsError(checkedCount) says why at submit.
  function initialDigestDomains(prefs, allDomains) {
    return F.initialDigestDomains(prefs ? prefs.domains : null, allDomains);
  }

  function digestDomainsError(selected) {
    return F.digestDomainsError(selected ? selected.length : 0) || "";
  }

  function chip(domain, selected, locked) {
    var label = document.createElement("label");
    label.className = "check-row";
    var box = document.createElement("input");
    box.type = "checkbox";
    box.value = domain;
    box.checked = selected.indexOf(domain) !== -1;
    if (locked) box.disabled = true;
    label.appendChild(box);
    label.appendChild(document.createTextNode(" " + domain));
    return label;
  }

  function renderDomainChips(selected) {
    var host = document.getElementById("pref-domains");
    if (!host) return;
    var locked = A ? !A.canUse("digest-domains") : false;
    host.textContent = "";
    cfg.DOMAINS.forEach(function (domain) {
      host.appendChild(chip(domain, selected, locked));
    });
    var err = document.getElementById("digest-domains-error");
    var message = digestDomainsError(selected);
    if (err) {
      err.textContent = message;
      err.hidden = !message;
    }
  }

  function renderRss() {
    var link = document.getElementById("rss-link");
    if (!link) return;
    // Signed out there is no token, and the placeholder address
    // is not a real feed: showing it as a link would offer the
    // reader a dead address dressed as theirs. It renders as
    // plain words until a signed in profile supplies the token.
    if (!(A && A.state.profile && A.state.profile.rss_token)) {
      link.removeAttribute("href");
      link.textContent = "Sign in to see your personal RSS address";
      return;
    }
    var url = cfg.RSS_URL_TEMPLATE.replace(
      "{token}",
      A.state.profile.rss_token
    );
    link.textContent = url;
    link.setAttribute("href", url);
  }

  function init() {
    var form = document.getElementById("prefs-form");
    if (!form) return;
    var prefs = loadPrefs();
    var selected = initialDigestDomains(prefs, cfg.DOMAINS);

    var floor = document.getElementById("noise-floor");
    var floorValue = document.getElementById("noise-floor-value");
    floor.value = String(prefs.noise_floor);
    floorValue.textContent = Number(prefs.noise_floor).toFixed(1);
    floor.addEventListener("input", function () {
      floorValue.textContent = Number(floor.value).toFixed(1);
    });

    document.getElementById("min-stories").value = String(
      prefs.min_stories_per_digest
    );
    form.querySelectorAll('input[name="cadence"]').forEach(function (radio) {
      radio.checked = radio.value === prefs.digest_cadence;
    });
    document.getElementById("channel-email").checked = prefs.email_enabled;
    document.getElementById("channel-push").checked = prefs.push_enabled;
    form.querySelectorAll('input[name="digest-length"]').forEach(function (radio) {
      radio.checked = radio.value === (prefs.digest_length || "essentials");
    });
    form.querySelectorAll('input[name="digest-format"]').forEach(function (radio) {
      radio.checked = radio.value === (prefs.digest_format || "list");
    });
    renderDomainChips(selected);
    renderRss();

    var host = document.getElementById("pref-domains");
    host.addEventListener("change", function () {
      selected = Array.prototype.slice
        .call(host.querySelectorAll("input:checked"))
        .map(function (box) { return box.value; });
      var err = document.getElementById("digest-domains-error");
      var message = digestDomainsError(selected);
      if (err) {
        err.textContent = message;
        err.hidden = !message;
      }
    });

    document.addEventListener("essentialist-state-changed", function () {
      renderDomainChips(selected);
      renderRss();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var message = digestDomainsError(selected);
      if (message) {
        var err = document.getElementById("digest-domains-error");
        if (err) { err.textContent = message; err.hidden = false; }
        return;
      }
      var pushOn = document.getElementById("channel-push").checked;
      var next = {
        domains: selected.slice(),
        noise_floor: parseFloat(floor.value),
        digest_cadence: (
          form.querySelector('input[name="cadence"]:checked') || {}
        ).value || "threshold",
        min_stories_per_digest:
          parseInt(document.getElementById("min-stories").value, 10) || 5,
        email_enabled: document.getElementById("channel-email").checked,
        push_enabled: pushOn,
        digest_length: (
          form.querySelector('input[name="digest-length"]:checked') || {}
        ).value || "essentials",
        digest_format: (
          form.querySelector('input[name="digest-format"]:checked') || {}
        ).value || "list",
      };
      var ok = savePrefs(next);
      var status = document.getElementById("save-status");
      if (status) {
        status.textContent = ok
          ? "Saved. Your digest follows these settings from the next send."
          : "This browser would not save the settings; they hold for this visit only.";
      }
      if (pushOn && A) {
        A.subscribePush().then(function (res) {
          var pushNote = document.getElementById("push-note");
          if (!pushNote) return;
          if (res.ok) {
            pushNote.hidden = true;
          } else {
            pushNote.hidden = false;
            pushNote.textContent =
              res.reason === "not-configured"
                ? "Push alerts are not switched on yet; email carries your alerts until they are."
                : res.reason === "signed-out"
                  ? "Sign in to turn on push alerts; they follow your account."
                  : "Push alerts could not be turned on in this browser.";
          }
        });
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
