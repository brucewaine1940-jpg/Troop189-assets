// Hike Master: save a trip on this phone for places with no signal.
// Saves the trip pages and the USGS topo map tiles along the route (zoom 11–16, plus a margin at close zooms),
// and keeps a list of saved trips in this browser. Nothing goes to a server.
(function () {
  const TOPO = (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${z}/${y}/${x}`;
  const KEY = "hm-saved-trips";
  const ok = "serviceWorker" in navigator && "caches" in window;
  function register() {
    if (!ok) return Promise.resolve(null);
    return navigator.serviceWorker.register("sw.js").then(r => r).catch(() => null);
  }
  const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
  const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
  const hav = (a, b) => { const R = 6371008.8, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dn = (b[1] - a[1]) * t, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  // tiles along the route: every ~150 m, each zoom; a ring of neighbours from zoom 14 so a short detour stays on the map
  function tilesFor(path, extra) {
    const pts = []; for (let i = 0; i < path.length; i++) { pts.push(path[i]); if (i) { const a = path[i - 1], b = path[i], n = Math.floor(hav(a, b) / 150); for (let k = 1; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } }
    (extra || []).forEach(p => pts.push(p));
    const set = new Set(), out = [];
    for (let z = 11; z <= 16; z++) {
      const ring = z >= 14 ? 1 : 0;
      for (const p of pts) { const x = tx(p[1], z), y = ty(p[0], z);
        for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) { const k = `${z}/${x + dx}/${y + dy}`; if (!set.has(k)) { set.add(k); out.push([z, x + dx, y + dy]); } } }
    }
    return out;
  }
  const list = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
  const keep = l => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, 30))); } catch (e) { } };
  async function save(o, onProgress) {
    // o: {name, date, path:[[lat,lon]...], stops:[[lat,lon]...], family:url, go:url}
    if (!ok) throw new Error("This browser can't save pages for offline use.");
    await register(); await navigator.serviceWorker.ready;
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { }
    const tiles = tilesFor(o.path, o.stops).slice(0, 3000);
    // terrain for "Name the peaks" at the far point: 40 km around it at zoom 11, 3.6 km at zoom 13 (about 50 small tiles)
    const dem = [];
    for (const p of (o.peakSpots || [])) for (const [z, r] of [[11, 42000], [13, 3600]]) {
      const dLat = r / 111320, dLon = r / (111320 * Math.cos(p[0] * Math.PI / 180));
      for (let x = tx(p[1] - dLon, z); x <= tx(p[1] + dLon, z); x++) for (let y = ty(p[0] + dLat, z); y <= ty(p[0] - dLat, z); y++) dem.push(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
    }
    const pages = [o.go, o.family, "hike-master-go.html", "hike-master-family.html", "hike-master-peaks.html", "hikes/peaks.json", "hike-offline.js", "hike-alerts.js", "hike-forecast.js", "hike-night.js",
      "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css", "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"].filter(Boolean);
    const shell = await caches.open("hm-shell-hm-v1"), tc = await caches.open("hm-tiles");
    for (const u of pages) { try { const r = await fetch(u.split("#")[0], { cache: "reload" }); if (r.ok) await shell.put(u.split("#")[0], r); } catch (e) { } }
    let done = 0, failed = 0, bytes = 0; const q = tiles.slice();
    async function worker() {
      while (q.length) {
        const [z, x, y] = q.shift(), u = TOPO(z, x, y);
        try {
          if (!(await tc.match(u))) { const r = await fetch(u, { mode: "cors" }); if (!r.ok) throw new Error(r.status); await tc.put(u, r.clone()); const b = await r.blob().catch(() => null); bytes += b ? b.size : 20000; }
        } catch (e) { failed++; }
        done++; if (onProgress) onProgress(done, tiles.length);
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker));
    for (const u of dem) { try { if (!(await tc.match(u))) { const r = await fetch(u, { mode: "cors" }); if (r.ok) await tc.put(u, r); } } catch (e) { } }
    let est = null; try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { }
    const rec = { n: o.name || "Trip", date: o.date || "", go: o.go, family: o.family, saved: new Date().toISOString(), tiles: tiles.length, failed };
    keep([rec, ...list().filter(t => t.go !== o.go)]);
    return { tiles: tiles.length, failed, mb: est && est.usage ? Math.round(est.usage / 1e6) : Math.round(bytes / 1e6) };
  }
  async function forget(go) { keep(list().filter(t => t.go !== go)); }
  window.HMOffline = { register, save, list, forget, tilesFor, supported: ok };
})();
