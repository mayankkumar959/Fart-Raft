// Only cache the offline notice and its icon: never cache rooms, voice, leaderboard,
// game scripts or HTML from a previous release. Online play always uses the network.
const CACHE = "fart-raft-offline-v1";
const OFFLINE = "/offline.html";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([OFFLINE, "/icons/raft-192.png"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("fart-raft-offline-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/icons/raft-192.png") {
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(event.request)) || Response.error()));
    return;
  }
  if (event.request.mode !== "navigate" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/")) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
});
