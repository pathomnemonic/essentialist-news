/* Service worker: cache the app shell cache-first, and the feed and
 * archive data network-first with a cache fallback, so the last feed you
 * loaded stays readable offline. Bump VERSION when the shell changes. */
var VERSION = "shell-v14";
var SHELL = [
  "./",
  "index.html",
  "archive.html",
  "settings.html",
  "about.html",
  "saved.html",
  "css/styles.css",
  "js/config.js",
  "js/filters.js",
  "js/cards.js",
  "js/chrome.js",
  "js/stats.js",
  "js/app.js",
  "js/archive.js",
  "js/settings.js",
  "js/saved.js",
  "js/intro.js",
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

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  var isData = url.pathname.indexOf("/data/") !== -1;
  if (isData) {
    // Network first: fresh news when online, last copy when not.
    event.respondWith(
      fetch(request)
        .then(function (response) {
          var copy = response.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(request, copy);
          });
          return response;
        })
        .catch(function () {
          return caches.match(request);
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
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
