// Hike Master offline helper (service worker).
// Keeps the trip pages, their scripts and the map tiles a leader saved, so a trip opens at a trailhead with no signal.
// Pages: network first, the saved copy when offline. Map tiles: the saved copy first (they rarely change).
// Weather and alert answers: network first, the last answer when offline (the page says when it was checked).
const V = "hm-v3";
const SHELL = "hm-shell-" + V, TILES = "hm-tiles", DATA = "hm-data";
const PAGES = ["hike-master-go.html", "hike-master-family.html", "hike-master-peaks.html", "hikes/peaks.json", "hike-offline.js", "hike-alerts.js", "hike-forecast.js", "hike-night.js", "hike-manifest.webmanifest", "hm-icon-192.png", "hm-icon-512.png",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css", "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"];
const TILE_HOSTS = /(basemap\.nationalmap\.gov|tile\.openstreetmap\.org|server\.arcgisonline\.com|imagery\.nationalmap\.gov)/;
const DATA_HOSTS = /(api\.weather\.gov|air-quality-api\.open-meteo\.com|services3\.arcgis\.com|nifc|wfigs)/;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(PAGES.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("hm-shell-") && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function networkFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  try {
    const r = await fetch(req);
    if (r && r.ok) c.put(req, r.clone());
    return r;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: req.mode === "navigate" }) || await caches.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    throw e;
  }
}
async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r && r.ok) (await caches.open(TILES)).put(req, r.clone()); // never opaque copies: browsers count each as megabytes
  return r;
}
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (TILE_HOSTS.test(u.host) || /elevation-tiles-prod/.test(u.pathname)) { e.respondWith(cacheFirst(req)); return; }
  if (DATA_HOSTS.test(u.host)) { e.respondWith(networkFirst(req, DATA)); return; }
  if (u.origin === location.origin || /cdnjs\.cloudflare\.com/.test(u.host)) {
    // only the trip pages and what they use; the rest of the site behaves as before
    const name = u.pathname.split("/").pop();
    if (req.mode === "navigate" ? /^hike-master-(go|family|peaks)\.html$/.test(name) : PAGES.some(p => p.endsWith(name)) || /cdnjs/.test(u.host)) e.respondWith(networkFirst(req, SHELL));
  }
});
