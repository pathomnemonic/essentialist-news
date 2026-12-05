/* Service worker: cache the app shell cache-first, and the feed and
 * archive data network-first with a cache fallback, so the last feed you
 * loaded stays readable offline. Data fetches revalidate (no-cache), so
 * the browser's own HTTP cache never serves a stale feed over a fresh
 * one. Bump VERSION when the shell changes. */
var VERSION = "shell-v55";
var SHELL = [
  "./",
  "index.html",
  "archive.html",
  "settings.html",
  "about.html",
  "saved.html",
  "bias.html",
  "digest.html",
  "account.html",
  "pro.html",
  "local.html",
  "ideas.html",
  "css/styles.css",
  "css/schemes-extra.css",
  "css/refresh.css",
  "css/field.css",
  "css/pro.css",
  "css/account.css",
  "js/config.js",
  "js/filters.js",
  "js/cards.js",
  "js/bias.js",
  "js/bias-breakdown.js",
  "js/chrome.js",
  "js/stats.js",
  "js/field.js",
  "js/field-coach.js",
  "js/app.js",
  "js/archive.js",
  "js/settings.js",
  "js/digest.js",
  "js/saved.js",
  "js/intro.js",
  "js/pro.js",
  "js/personalize.js",
  "js/sidefeeds.js",
  "js/sidefeeds-page.js",
  "js/supabase.js",
  "js/share.js",
  "js/account.js",
  "js/account-page.js",
  "js/pro-page.js",
  "favicon.svg",
  "favicon.ico",
  "assets/logo.svg",
  "assets/logo-light.svg",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(VERSION)
      .then(function (cache) {
        return cache.addAll(SHELL);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) {
              return k !== VERSION;
            })
            .map(function (k) {
              return caches.delete(k);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

/* Web push alerts: arc resolutions and followed topic surfaces,
 * sent by app/src/pipeline/push_send.py. The payload is
 * { title, body, url }: the story's headline and its sources,
 * and the story's deep link. Tapping the notification lands on
 * that story: an open feed window is navigated to the link, and
 * otherwise a new window opens on it. */
self.addEventListener("push", function (event) {
  var data = { title: "Essentialist News", body: "", url: "index.html" };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch (e) {
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "icons/icon-192.png",
      data: { url: data.url },
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target =
    (event.notification.data && event.notification.data.url) || "index.html";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(function (windows) {
        for (var i = 0; i < windows.length; i++) {
          if ("focus" in windows[i]) {
            var win = windows[i];
            return win.focus().then(function (focused) {
              var client = focused || win;
              if ("navigate" in client) return client.navigate(target);
              return client;
            });
          }
        }
        return self.clients.openWindow(target);
      })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  var isData = url.pathname.indexOf("/data/") !== -1;
  if (isData) {
    // Network first: fresh news when online, last copy when not.
    // The fetch revalidates against the origin (cache: "no-cache"),
    // so the HTTP cache's own freshness window cannot hand back a
    // stale feed while the network is right there.
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then(function (response) {
          var copy = response.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(request, copy);
          });
          return response;
        })
        .catch(function () {
          // This version's cache only: a cache-wide match
          // could serve a shell file another version stored
          // under the same URL (Dec 2, 2026).
          return caches.open(VERSION).then(function (cache) {
            return cache.match(request);
          });
        })
    );
    return;
  }

  // Shell requests match within this version's cache only.
  // A cache-wide match could assemble a mixed shell (one
  // version's page, another's scripts) in the window before
  // the old cache is deleted (Dec 2, 2026).
  event.respondWith(
    caches
      .open(VERSION)
      .then(function (cache) {
        return cache.match(request);
      })
      .then(function (cached) {
      return (
        cached ||
        fetch(request).then(function (response) {
          var copy = response.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(request, copy);
          });
          return response;
        })
      );
    })
  );
});
