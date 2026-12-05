/* The Pro page (2026-12-05). Everything here is read from ProLogic.PLAN, the
 * same list the gates and the tests use, so the page cannot promise what the
 * app does not do. The upgrade button needs a Stripe Payment Link in config.js;
 * until the owner adds one the page says Pro is not open yet instead of
 * pretending. No countdowns, no pressure, no pop-ups anywhere. */
(function () {
  "use strict";
  var cfg = window.AppConfig || {};
  var P = window.ProLogic;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fill(id, items, render) {
    var host = document.getElementById(id);
    if (!host) return;
    host.textContent = "";
    items.forEach(function (item) { host.appendChild(render(item)); });
  }

  function checkoutHref(base) {
    if (!base) return "";
    var acct = window.EssentialistAccount;
    var user = acct && acct.state && acct.state.user;
    var q = [];
    if (user && user.id) q.push("client_reference_id=" + encodeURIComponent(user.id));
    if (user && user.email) q.push("prefilled_email=" + encodeURIComponent(user.email));
    return base + (q.length ? (base.indexOf("?") === -1 ? "?" : "&") + q.join("&") : "");
  }

  function paintCta() {
    var cta = document.getElementById("plan-cta");
    var note = document.getElementById("plan-note");
    if (!cta) return;
    cta.textContent = "";
    var acct = window.EssentialistAccount;
    var state = acct && acct.state;
    var plan = state && P ? P.accountPlan(state.pro, state.supporter) : "free";
    if (plan !== "free") {
      cta.appendChild(el("p", "plan-have", "You have Pro. Thank you."));
      if (note) note.textContent = "";
      return;
    }
    var month = cfg.CHECKOUT_URL_MONTH, year = cfg.CHECKOUT_URL_YEAR;
    if (!month && !year) {
      cta.appendChild(el("p", "plan-have", "Pro is not open for purchase yet."));
      if (note) note.textContent = "Everything marked Pro is built and waiting. Nothing is charged until it opens.";
      return;
    }
    if (!state || !state.user) {
      var signIn = el("a", "filters-button", "Sign in to upgrade");
      signIn.href = "account.html";
      cta.appendChild(signIn);
      if (note) note.textContent = "Pro belongs to your account, so it follows you to every device.";
      return;
    }
    [[year, "Per year", cfg.PRO_PRICE_YEAR + " dollars a year"], [month, "Per month", cfg.PRO_PRICE_MONTH + " dollars a month"]].forEach(function (opt) {
      if (!opt[0]) return;
      var a = el("a", "filters-button plan-buy", opt[1]);
      a.href = checkoutHref(opt[0]);
      a.setAttribute("aria-label", "Upgrade to Pro, " + opt[2]);
      cta.appendChild(a);
    });
    if (note) note.textContent = "Payment is handled by Stripe. It can take a minute for Pro to appear on your account.";
  }

  function init() {
    if (!P) return;
    var price = document.getElementById("plan-price");
    if (price) {
      price.textContent = "$" + cfg.PRO_PRICE_MONTH + " a month, or $" + cfg.PRO_PRICE_YEAR + " a year";
    }
    fill("plan-free-list", P.PLAN.free, function (t) { return el("li", null, t); });
    fill("plan-pro-list", P.PLAN.pro, function (perk) {
      var li = el("li");
      li.appendChild(el("strong", null, perk.name));
      li.appendChild(document.createTextNode(". " + perk.text));
      return li;
    });
    fill("plan-never-list", P.PLAN.never, function (t) { return el("li", null, t); });
    paintCta();
    document.addEventListener("essentialist-state-changed", paintCta);
    setTimeout(paintCta, 1200); // account state arrives after the page paints
  }
  document.addEventListener("DOMContentLoaded", init);
})();
