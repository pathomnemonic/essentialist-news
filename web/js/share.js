// Sharing (Dec 2, 2026, owner ask): a reader can hand a story, or
// the view in front of them, to someone else as a link. The link is
// the whole feature: no counts, no names, no social proof, nothing
// that asks for attention back. A story link names the story in the
// feed's own hash scheme (#story=<event id>); the feed opens on
// that story when the link is followed, the way a subject already
// arrives by link (#subject=). A view link carries the view's own
// state in the same hash (subject, the bar, the window, the order,
// the subjects switched on), each part optional, so the recipient
// sees the view the sender saw.
//
// The share itself uses the Web Share API where the browser
// offers it and falls back to copying the link, with one quiet
// note that the link was copied. Headlines ride whole in the
// share text, never truncated.
(function (global) {
  "use strict";

  var cfg = global.AppConfig || {};

  function encode(value) {
    return encodeURIComponent(String(value));
  }

  function decode(value) {
    try {
      return decodeURIComponent(value);
    } catch (e) {
      return null;
    }
  }

  // The feed page a story link points at: the directory the
  // reader is standing in, plus index.html. Built from parts so
  // the helper stays testable away from a live location.
  function feedBase(href) {
    var clean = String(href || "").split("#")[0].split("?")[0];
    if (/\.html?$/i.test(clean)) {
      return clean.slice(0, clean.lastIndexOf("/") + 1) + "index.html";
    }
    return clean.replace(/\/?$/, "/") + "index.html";
  }

  function storyUrl(href, eventId) {
    return feedBase(href) + "#story=" + encode(eventId);
  }

  // The view in the hash: only the parts that differ from the
  // feed's own defaults ride along, so a plain view shares as the
  // bare page. `view` carries { subject, minScore, timeframe,
  // sort, domains } in the feed's own spellings; `defaults`
  // carries the same shape for comparison.
  function viewHash(view, defaults) {
    view = view || {};
    defaults = defaults || {};
    var parts = [];
    if (view.subject) parts.push("subject=" + encode(view.subject));
    if (
      view.minScore != null &&
      defaults.minScore != null &&
      Number(view.minScore) !== Number(defaults.minScore)
    ) {
      parts.push("min=" + encode(Number(view.minScore).toFixed(1)));
    }
    if (view.timeframe && view.timeframe !== defaults.timeframe) {
      parts.push("tf=" + encode(view.timeframe));
    }
    if (view.sort && view.sort !== defaults.sort) {
      parts.push("sort=" + encode(view.sort));
    }
    if (
      Array.isArray(view.domains) &&
      Array.isArray(defaults.domains) &&
      view.domains.slice().sort().join(",") !==
        defaults.domains.slice().sort().join(",")
    ) {
      parts.push("dom=" + view.domains.map(encode).join(","));
    }
    return parts.length ? "#" + parts.join("&") : "";
  }

  function viewUrl(href, view, defaults) {
    return feedBase(href) + viewHash(view, defaults);
  }

  // Read the hash the way the feed reads a subject link: each
  // part validated on its own, a malformed part naming nothing.
  // Returns { storyId, subject, minScore, timeframe, sort,
  // domains } with nulls for what the link did not say.
  function parseHash(hash) {
    var out = {
      storyId: null,
      subject: null,
      minScore: null,
      timeframe: null,
      sort: null,
      domains: null,
    };
    var text = String(hash || "").replace(/^#/, "");
    if (!text) return out;
    text.split("&").forEach(function (pair) {
      var eq = pair.indexOf("=");
      if (eq === -1) return;
      var key = pair.slice(0, eq);
      var value = decode(pair.slice(eq + 1));
      if (value == null) return;
      if (key === "story") out.storyId = value || null;
      else if (key === "subject") out.subject = value || null;
      else if (key === "min") {
        var n = parseFloat(value);
        if (isFinite(n) && n >= 0 && n <= 10) out.minScore = n;
      } else if (key === "tf") out.timeframe = value || null;
      else if (key === "sort") out.sort = value || null;
      else if (key === "dom") {
        out.domains = value
          .split(",")
          .map(function (name) {
            return name.trim();
          })
          .filter(Boolean);
      }
    });
    return out;
  }

  // The share text for a story: the headline, whole, and the
  // product name as the only framing. Sources stay on the card;
  // the link is the invitation, not a pitch.
  function storyShareText(ev) {
    return ev && ev.headline ? String(ev.headline) : "";
  }

  var noteTimer = null;

  function showNote(text) {
    var doc = global.document;
    if (!doc || !doc.body) return;
    var prior = doc.querySelector(".share-note");
    if (prior) prior.remove();
    if (noteTimer) {
      clearTimeout(noteTimer);
      noteTimer = null;
    }
    var note = doc.createElement("div");
    note.className = "share-note";
    note.textContent = text;
    doc.body.appendChild(note);
    noteTimer = setTimeout(function () {
      note.remove();
      noteTimer = null;
    }, 2200);
  }

  function copyLink(url) {
    var nav = global.navigator;
    if (nav && nav.clipboard && nav.clipboard.writeText) {
      return nav.clipboard.writeText(url).then(
        function () {
          return true;
        },
        function () {
          return false;
        }
      );
    }
    return Promise.resolve(false);
  }

  // One share path for every surface: the system share sheet
  // where it exists (a reader cancelling it is a quiet no), the
  // clipboard where it does not, and a plain note when neither
  // works, so the reader can copy the link by hand from the
  // address bar after following it. Resolves to how it went:
  // "shared", "copied", or "shown".
  function shareLink(data) {
    var nav = global.navigator;
    if (nav && typeof nav.share === "function") {
      return nav
        .share({ title: data.title || "", text: data.text || "", url: data.url })
        .then(function () {
          return "shared";
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return "shared";
          return copyLink(data.url).then(function (ok) {
            if (ok) {
              showNote("Link copied");
              return "copied";
            }
            showNote(data.url);
            return "shown";
          });
        });
    }
    return copyLink(data.url).then(function (ok) {
      if (ok) {
        showNote("Link copied");
        return "copied";
      }
      showNote(data.url);
      return "shown";
    });
  }

  function shareStory(ev) {
    var url = storyUrl(global.location ? global.location.href : "", ev.id);
    return shareLink({
      title: cfg.PRODUCT_NAME || "Essentialist News",
      text: storyShareText(ev),
      url: url,
    });
  }

  function shareView(view, defaults) {
    var url = viewUrl(global.location ? global.location.href : "", view, defaults);
    return shareLink({
      title: cfg.PRODUCT_NAME || "Essentialist News",
      text: "Essentialist News",
      url: url,
    });
  }

  function shareUrl(url, text) {
    return shareLink({
      title: cfg.PRODUCT_NAME || "Essentialist News",
      text: text || "",
      url: url,
    });
  }

  var Share = {
    feedBase: feedBase,
    storyUrl: storyUrl,
    viewHash: viewHash,
    viewUrl: viewUrl,
    parseHash: parseHash,
    storyShareText: storyShareText,
    shareLink: shareLink,
    shareStory: shareStory,
    shareView: shareView,
    shareUrl: shareUrl,
  };

  global.EssentialistShare = Share;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = Share;
  }
})(typeof window !== "undefined" ? window : globalThis);
