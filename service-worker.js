/**
 * service-worker.js — Four Kings Arena offline shell
 * -----------------------------------------------------------------------
 * The whole game is static, so the strategy is simple and safe:
 *
 *  · install  → pre-cache the app shell (HTML, CSS, JS, icons).
 *  · fetch    → for navigation requests: network-first with a cache
 *               fallback to index.html, so a freshly deployed build is
 *               picked up immediately but the installed app still opens
 *               with no connection.
 *               for everything else: stale-while-revalidate, so assets
 *               load instantly and refresh in the background.
 *
 * Bump CACHE_VERSION whenever the shell file list changes.
 */

const CACHE_VERSION = 'fka-v4';
const CACHE_NAME = 'four-kings-arena-' + CACHE_VERSION;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './css/board.css',
  './css/responsive.css',
  './css/game-premium.css',
  './css/screens.css',
  './css/arena-mobile.css',
  './js/storage.js',
  './js/chess-engine.js',
  './js/ai.js',
  './js/audio.js',
  './js/pieces.js',
  './js/timer.js',
  './js/board.js',
  './js/arena.js',
  './js/ui.js',
  './js/training.js',
  './js/app.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.svg',
  './assets/icons/icon-512.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-180.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // addAll rejects the whole batch if one file 404s — add individually so
      // an optional asset can never break the offline install.
      .then((cache) => Promise.all(
        APP_SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('four-kings-arena-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;   // never touch CDNs

  // Navigations: fresh when online, cached shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // Assets: instant from cache, refreshed in the background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

// Allow the page to trigger an immediate update after a deploy.
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
