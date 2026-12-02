// Saved view (iteration 12): the stories the reader kept, by a
// swipe right or the Save button, reviewable here. The stories are
// the snapshots the gesture saved on this device, most recently
// saved first, each in its full form. The save control on each
// card is the way back out: tapping Saved lets the story go.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var F = window.Filters;
  var C = window.Cards;

  // The panel bias ratings (iteration 15): the saved stories are
  // the same cards as the feed, so they carry the same rating
  // surfaces. Loaded on its own path, like the feed loads it; the
  // view re renders when the index lands.
  var biasIndex = null;

  function loadBias() {
    if (!window.BiasLogic || !cfg.BIAS_RATINGS_URL) return;
    fetch(cfg.BIAS_RATINGS_URL)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (!data) return;
        biasIndex = window.BiasLogic.buildIndex(data);
        render();
      })
      .catch(function () {
        /* no ratings file, no bias surfaces; the view stands */
      });
  }

  function loadStories() {
    try {
      return F.parseSavedStories(localStorage.getItem(cfg.SAVED_KEY));
    } catch (e) {
      return [];
    }
  }

  function storeStories(stories) {
    try {
      localStorage.setItem(cfg.SAVED_KEY, JSON.stringify(stories));
    } catch (e) {
      /* storage unavailable; the view still renders */
    }
    if (window.EssentialistAccount) {
      window.EssentialistAccount.syncSavedStories(stories);
    }
  }

  function download(filename, text) {
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  // A shared list arrives as ?list=<token> (Dec 2, 2026): the
  // snapshots behind someone's read only link. In that mode this
  // page is a window, not a workspace: no save controls, no
  // export, no share button of its own, and nothing on it names
  // or counts the list's owner.
  var sharedToken = null;
  try {
    sharedToken = new URLSearchParams(window.location.search).get("list");
  } catch (e) {
    sharedToken = null;
  }
  var sharedStories = null;

  function renderShared() {
    var list = document.getElementById("saved-list");
    var empty = document.getElementById("saved-empty");
    if (!list) return;
    list.textContent = "";
    if (!sharedStories) {
      if (empty) {
        empty.hidden = false;
        empty.textContent = "Loading the shared list…";
      }
      return;
    }
    if (empty) {
      empty.hidden = sharedStories.length > 0;
      empty.textContent = "This shared list is empty.";
    }
    sharedStories.forEach(function (ev) {
      var node = C.eventCard(ev, {
        full: true,
        now: Date.now(),
        biasIndex: biasIndex,
      });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
    });
  }

  function loadShared() {
    var A = window.EssentialistAccount;
    if (!A || !A.fetchSharedSavedList) {
      sharedStories = [];
      renderShared();
      return;
    }
    A.fetchSharedSavedList(sharedToken).then(function (stories) {
      sharedStories = stories || [];
      renderShared();
    });
  }

  // The owner's way to hand the list over: one quiet button
  // under the stories, present only when signed in (the token
  // lives on the account), sharing the read only link through
  // the same share path as every story.
  function renderShareButton() {
    var host = document.getElementById("saved-share");
    if (!host) return;
    host.textContent = "";
    var A = window.EssentialistAccount;
    if (!A || !A.state || !A.state.user || !A.savedShareUrl) return;
    var btn = C.el("button", "filters-button", "Share this list");
    btn.type = "button";
    btn.addEventListener("click", function () {
      A.savedShareUrl().then(function (url) {
        if (url && window.EssentialistShare) {
          window.EssentialistShare.shareUrl(url, "My saved stories");
        }
      });
    });
    host.appendChild(btn);
    var note = C.el(
      "p",
      "saved-share-note",
      "The link shows these stories, read only. It names no one and counts nothing."
    );
    host.appendChild(note);
  }

  function render() {
    if (sharedToken) {
      renderShared();
      return;
    }
    var list = document.getElementById("saved-list");
    var empty = document.getElementById("saved-empty");
    if (!list) return;
    renderShareButton();
    var stories = loadStories();
    list.textContent = "";
    if (empty) empty.hidden = stories.length > 0;
    stories.forEach(function (ev) {
      var node = C.eventCard(ev, {
        full: true,
        saved: true,
        now: Date.now(),
        biasIndex: biasIndex,
        onSave: function (target) {
          storeStories(F.removeSavedStory(loadStories(), target.id));
          render();
        },
        onShare: function (target) {
          if (window.EssentialistShare) {
            window.EssentialistShare.shareStory(target);
          }
        },
      });
      node.setAttribute("data-event-id", ev.id);
      // Export of a single story (Pro feature list, 2026-11-30):
      // the story as plain text, score and sources included. The
      // button carries the lock and the word Pro (iteration 14)
      // and stays disabled for free readers, like every gated
      // control.
      var A = window.EssentialistAccount;
      var canExport = A ? A.canUse("export") : false;
      var exportBtn = C.el("button", "filters-button", "Export this story");
      exportBtn.type = "button";
      exportBtn.disabled = !canExport;
      if (!canExport) {
        var lock = C.el("span", "pro-lock", " 🔒 Pro");
        lock.setAttribute("role", "img");
        lock.setAttribute("aria-label", "Pro");
        exportBtn.appendChild(lock);
      }
      exportBtn.addEventListener("click", function () {
        download(
          "essentialist-story-" + ev.id + ".txt",
          window.ProLogic.exportStoryText(ev)
        );
      });
      node.appendChild(exportBtn);
      list.appendChild(node);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (sharedToken) loadShared();
    render();
    loadBias();
  });
  // Account state can change what this view may do (export unlocks
  // with Pro; synced saves arrive from another device).
  document.addEventListener("essentialist-state-changed", render);
})();
