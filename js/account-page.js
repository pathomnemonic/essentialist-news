// The Account page: the fleet's sign in methods, the reader's Pro
// status, and their personal RSS link. All account mechanics live
// in account.js; this file only binds the form and reports results
// plainly, in place, without ceremony.
(function () {
  "use strict";

  var A = window.EssentialistAccount;
  var cfg = window.AppConfig;

  function el(id) { return document.getElementById(id); }

  function note(text) {
    ["auth-note", "account-note"].forEach(function (id) {
      var node = el(id);
      if (node) node.textContent = text;
    });
  }

  function describe(result, okText) {
    if (!result) { note("Something went wrong. Try again."); return; }
    if (result.error) { note(result.error.message || "Something went wrong."); return; }
    note(okText);
  }

  function render() {
    var signedIn = Boolean(A.state.user);
    el("account-signed-out").hidden = signedIn;
    el("account-signed-in").hidden = !signedIn;
    if (!signedIn) return;
    el("account-email").textContent = A.state.email || "";
    var plan = el("account-plan");
    var planName = window.ProLogic.accountPlan(A.state.pro, A.state.supporter);
    if (planName === "supporter") {
      plan.textContent = "Supporter" + (A.state.supporter.until ? " (until " +
        String(A.state.supporter.until).slice(0, 10) + ")" : "") +
        " — Pro included. Thank you for keeping the feed free for everyone.";
    } else if (planName === "pro") {
      plan.textContent = "Pro" + (A.state.pro.until ? " (until " +
        String(A.state.pro.until).slice(0, 10) + ")" : "");
    } else {
      plan.textContent = "Free";
    }
    var profile = A.state.profile;
    var rssLine = el("account-rss-line");
    if (profile && profile.rss_token) {
      var link = el("account-rss-link");
      link.href = cfg.RSS_URL_TEMPLATE.replace("{token}", profile.rss_token);
      link.textContent = link.href;
      rssLine.hidden = false;
    } else {
      rssLine.hidden = true;
    }
  }

  function init() {
    var form = el("auth-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        A.signInPassword(el("auth-email").value.trim(), el("auth-password").value)
          .then(function (res) { describe(res, "Signed in."); });
      });
    }
    var signup = el("auth-signup");
    if (signup) {
      signup.addEventListener("click", function () {
        A.signUp(el("auth-email").value.trim(), el("auth-password").value)
          .then(function (res) {
            describe(res, "Account created. Check your email to confirm, then sign in.");
          });
      });
    }
    var magic = el("auth-magic");
    if (magic) {
      magic.addEventListener("click", function () {
        A.signInMagic(el("auth-email").value.trim()).then(function (res) {
          describe(res, "Sign in link sent. Check your email.");
        });
      });
    }
    var google = el("auth-google");
    if (google) {
      google.addEventListener("click", function () {
        A.signInOAuth("google").then(function (res) {
          if (res && res.error) note(res.error.message);
        });
      });
    }
    var apple = el("auth-apple");
    if (apple) {
      apple.addEventListener("click", function () {
        A.signInOAuth("apple").then(function (res) {
          if (res && res.error) note(res.error.message);
        });
      });
    }
    var signout = el("account-signout");
    if (signout) {
      signout.addEventListener("click", function () {
        A.signOut().then(function () { note("Signed out."); });
      });
    }
    document.addEventListener("essentialist-state-changed", render);
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
