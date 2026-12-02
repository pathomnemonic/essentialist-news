// The Digest page: the reader's digest preferences, in the exact
// shape of the slow_news.user_preferences row, kept in
// localStorage under the "user_preferences" key. Signed in,
// account.js syncs the same store to the account row, and the
// digest sender (app/src/pipeline/digest_send.py) reads it there.
//
// Signed out, localStorage is the whole story, and the page says
// so (owner found defect, 2026-12-01): the mailer reads account
// rows only, so a signed out save enrolls nothing and no digest
// would ever be emailed. The email controls (cadence, the email
// channel) are gated behind a plain sign in notice, the save
// status never claims a digest is set, and choices saved signed
// out are also stashed under DEVICE_CHOICES_KEY. The stash matters
// because account.js, on sign in, writes the account row down over
// the local store; the stash survives that, and the page then
// offers to apply the device choices to the account (an explicit
// offer, chosen over silently overwriting the account's settings).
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
  var DEVICE_CHOICES_KEY = "user_preferences_device_choices";

  var DEFAULT_PREFS = {
    domains: cfg.DOMAINS.slice(),
    noise_floor: cfg.DEFAULT_MIN_SCORE,
    digest_cadence: "threshold",
    min_stories_per_digest: 5,
    email_enabled: true,
    push_enabled: false,
    digest_length: "essentials",
    digest_format: "list",
    digest_background: "dusk",
    // Side feed sections in the digest (2026-12-01, Pro): the
    // reader's Local lane (their region's live stories) and Ideas
    // lane ride at the foot of the email, badged as their lanes.
    digest_include_local: false,
    digest_include_ideas: false,
  };

  // Digest backgrounds (iteration 21, owner addition): the
  // candidates the email template can render, mirrored from
  // app/src/pipeline/email_template.py's BACKGROUNDS, where the
  // full token set for each lives. Only the four values a sample
  // block needs are repeated here; the two must stay in step.
  var DIGEST_BACKGROUNDS = [
    { id: "dusk", name: "Dusk", bg: "#edf3fa", surface: "#ffffff", ink: "#1c2b3a", muted: "#52687f" },
    { id: "porcelain", name: "Porcelain", bg: "#ffffff", surface: "#f7f9fc", ink: "#1c2b3a", muted: "#4d6076" },
    { id: "paper", name: "Paper", bg: "#f7f1e3", surface: "#fffdf6", ink: "#33302a", muted: "#6b6353" },
    { id: "sage", name: "Sage", bg: "#e9f1e7", surface: "#fbfdfb", ink: "#22301f", muted: "#50624c" },
    { id: "midnight", name: "Midnight", bg: "#0b1e3f", surface: "#12294f", ink: "#e8eef7", muted: "#a9bcd6" },
  ];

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

  function signedIn() {
    return Boolean(A && A.state && A.state.user);
  }

  function loadDeviceChoices() {
    try {
      var raw = localStorage.getItem(DEVICE_CHOICES_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function stashDeviceChoices(prefs) {
    try {
      localStorage.setItem(DEVICE_CHOICES_KEY, JSON.stringify(prefs));
    } catch (e) { /* the save itself already reported storage state */ }
  }

  function clearDeviceChoices() {
    try {
      localStorage.removeItem(DEVICE_CHOICES_KEY);
    } catch (e) { /* nothing to clear */ }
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

  function fillForm(form, prefs) {
    var floor = document.getElementById("noise-floor");
    var floorValue = document.getElementById("noise-floor-value");
    floor.value = String(prefs.noise_floor);
    floorValue.textContent = Number(prefs.noise_floor).toFixed(1);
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
    var incLocal = document.getElementById("digest-include-local");
    if (incLocal) incLocal.checked = Boolean(prefs.digest_include_local);
    var incIdeas = document.getElementById("digest-include-ideas");
    if (incIdeas) incIdeas.checked = Boolean(prefs.digest_include_ideas);
    return initialDigestDomains(prefs, cfg.DOMAINS);
  }

  // The signed out gate: the email delivery controls (the cadence
  // radios, the email channel) do not present as active while
  // there is no account to send to, the gate copy says where the
  // digest has to go, and the apply offer appears once a signed in
  // reader has device choices stashed from before sign in.
  function refreshGate(form) {
    var inNow = signedIn();
    var gate = document.getElementById("digest-signin-gate");
    if (gate) gate.hidden = inNow;
    form.querySelectorAll('input[name="cadence"]').forEach(function (radio) {
      radio.disabled = !inNow;
    });
    var emailBox = document.getElementById("channel-email");
    if (emailBox) emailBox.disabled = !inNow;
    // The side feed sections are Pro: visible and greyed by the
    // gate decoration, and disabled while the reader cannot use
    // them, like every other gated control.
    var sideLocked = !(A && A.canUse("side-feeds"));
    ["digest-include-local", "digest-include-ideas"].forEach(function (id) {
      var box = document.getElementById(id);
      if (box) box.disabled = sideLocked;
    });
    var offer = document.getElementById("digest-apply-offer");
    if (offer) offer.hidden = !(inNow && loadDeviceChoices());
  }

  // One sample story block per candidate background, in the
  // digest's real type: a score tile in its heat color, a subject
  // line in its subject color, the headline in full, and one
  // summary line in the candidate's muted ink. Clicking a sample
  // chooses it (Pro; locked for Free under the section's gate).
  var chosenBackground = "dusk";

  function renderBackgrounds() {
    var host = document.getElementById("digest-backgrounds");
    if (!host) return;
    var locked = A ? !A.canUse("personalization") : true;
    host.textContent = "";
    DIGEST_BACKGROUNDS.forEach(function (cand) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "digest-bg-option" +
        (cand.id === chosenBackground ? " is-selected" : "");
      btn.setAttribute("aria-pressed",
        cand.id === chosenBackground ? "true" : "false");
      btn.disabled = locked;
      btn.style.background = cand.bg;
      btn.style.color = cand.ink;
      var card = document.createElement("span");
      card.className = "digest-bg-card";
      card.style.background = cand.surface;
      card.style.color = cand.ink;
      var meta = document.createElement("span");
      meta.className = "digest-bg-meta";
      var tile = document.createElement("span");
      tile.className = "digest-bg-tile heat-amber";
      tile.textContent = "6.5";
      meta.appendChild(tile);
      var subject = document.createElement("span");
      subject.style.color = cand.muted;
      subject.textContent = "Climate & Energy";
      meta.appendChild(subject);
      card.appendChild(meta);
      var head = document.createElement("span");
      head.className = "digest-bg-headline";
      head.textContent =
        "A sample story, so you can judge the reading on " + cand.name;
      card.appendChild(head);
      var sum = document.createElement("span");
      sum.className = "digest-bg-summary";
      sum.style.color = cand.muted;
      sum.textContent =
        "The short telling of the story, in the quieter ink this background pairs with its text.";
      card.appendChild(sum);
      btn.appendChild(card);
      var name = document.createElement("span");
      name.className = "digest-bg-name";
      name.style.color = cand.ink;
      name.textContent = cand.name +
        (cand.id === chosenBackground ? " · chosen" : "");
      btn.appendChild(name);
      btn.addEventListener("click", function () {
        chosenBackground = cand.id;
        var note = document.getElementById("digest-background-note");
        if (note) {
          note.textContent = "Digest background: " + cand.name +
            ". Save settings to keep it.";
        }
        renderBackgrounds();
      });
      host.appendChild(btn);
    });
  }

  function init() {
    var form = document.getElementById("prefs-form");
    if (!form) return;
    var prefs = loadPrefs();
    chosenBackground = DIGEST_BACKGROUNDS.some(function (c) {
      return c.id === prefs.digest_background;
    }) ? prefs.digest_background : "dusk";
    renderBackgrounds();
    document.addEventListener("essentialist-state-changed", renderBackgrounds);
    var selected = fillForm(form, prefs);

    var floor = document.getElementById("noise-floor");
    var floorValue = document.getElementById("noise-floor-value");
    floor.addEventListener("input", function () {
      floorValue.textContent = Number(floor.value).toFixed(1);
    });
    renderDomainChips(selected);
    renderRss();
    refreshGate(form);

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
      refreshGate(form);
    });

    // The apply offer: the reader decides whether the choices they
    // made signed out replace the account's digest settings.
    var applyBtn = document.getElementById("digest-apply-local");
    if (applyBtn) {
      applyBtn.addEventListener("click", function () {
        var choices = loadDeviceChoices();
        if (!choices) { refreshGate(form); return; }
        savePrefs(Object.assign({}, DEFAULT_PREFS, choices));
        clearDeviceChoices();
        selected = fillForm(form, loadPrefs());
        renderDomainChips(selected);
        refreshGate(form);
        var note = document.getElementById("digest-apply-status");
        if (note) {
          note.textContent =
            "Applied to your account. Your email digest follows " +
            "these settings from the next send.";
        }
      });
    }
    var keepBtn = document.getElementById("digest-keep-account");
    if (keepBtn) {
      keepBtn.addEventListener("click", function () {
        clearDeviceChoices();
        selected = fillForm(form, loadPrefs());
        renderDomainChips(selected);
        refreshGate(form);
        var note = document.getElementById("digest-apply-status");
        if (note) {
          note.textContent =
            "Kept your account settings. The choices saved on this " +
            "device were discarded.";
        }
      });
    }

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
        digest_background: chosenBackground,
        digest_include_local: Boolean(
          (document.getElementById("digest-include-local") || {}).checked),
        digest_include_ideas: Boolean(
          (document.getElementById("digest-include-ideas") || {}).checked),
      };
      var ok = savePrefs(next);
      var status = document.getElementById("save-status");
      if (status) {
        if (!ok) {
          status.textContent =
            "This browser would not save the settings; they hold for this visit only.";
        } else if (signedIn()) {
          // An explicit account save supersedes any stashed
          // device choices from before sign in.
          clearDeviceChoices();
          refreshGate(form);
          status.textContent =
            "Saved. Your digest follows these settings from the next send.";
        } else {
          // Signed out: kept on this device as feed preferences,
          // stashed for the apply offer after sign in, and never
          // reported as an email digest being set.
          stashDeviceChoices(next);
          status.textContent =
            "Saved on this device only. These choices shape your " +
            "feed here, but no email digest is set: sign in and " +
            "apply them to your account, and the digest starts " +
            "from there.";
        }
      }
      if (!pushOn && A && A.unsubscribePush) {
        // Turning push off takes the device back out (Dec 2,
        // 2026): the stored subscription goes with the
        // preference, so nothing can arrive later by accident.
        A.unsubscribePush();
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
