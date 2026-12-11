// Hike Master: live safety alerts for a route, shared by the planner and the family trip page.
//   Fires:   National Interagency Fire Center, WFIGS current incident locations (public, no key)
//   Weather: National Weather Service active alerts for the start and far end of the route (public, no key)
// Shown only when something is active near the route; otherwise nothing appears.
(function () {
  const NIFC = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query";
  const NWS = "https://api.weather.gov/alerts/active?point=";
  // Which incidents to show: the national list includes many tiny dispatch calls with no size,
// so a fire counts when it is 10+ acres (within 25 mi, not fully contained), or brand new (last 24 h) within 3 mi.
const FIRE_MI = 25, BIG_ACRES = 10, NEW_MI = 3, NEW_H = 24, RX_MI = 10, RX_DAYS = 3;
  const hav = (a, b) => { const R = 6371008.8, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dn = (b[1] - a[1]) * t, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const get = async (url, ms, opt) => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms); try { const r = await fetch(url, { ...(opt || {}), signal: ac.signal }); return r.ok ? await r.json() : null; } catch (e) { return null; } finally { clearTimeout(tm); } };
  const thin = (p, n) => { if (p.length <= n) return p; const s = (p.length - 1) / (n - 1), o = []; for (let i = 0; i < n; i++) o.push(p[Math.round(i * s)]); return o; };

  async function fires(path) {
    let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180; path.forEach(([a, b]) => { la0 = Math.min(la0, a); la1 = Math.max(la1, a); lo0 = Math.min(lo0, b); lo1 = Math.max(lo1, b); });
    const pad = 0.45, env = [lo0 - pad, la0 - pad, lo1 + pad, la1 + pad].map(v => v.toFixed(3)).join(",");
    const q = new URLSearchParams({ where: "1=1", geometry: env, geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
      outFields: "IncidentName,IncidentSize,DiscoveryAcres,PercentContained,FireDiscoveryDateTime,IncidentTypeCategory,ModifiedOnDateTime_dt", outSR: "4326", f: "geojson" });
    const j = await get(NIFC + "?" + q, 12000);
    if (!j || !Array.isArray(j.features)) return null;
    const pts = thin(path, 300), now = Date.now();
    return j.features.map(f => {
      const p = f.properties || {}, c = f.geometry && f.geometry.coordinates; if (!c) return null;
      const ll = [c[1], c[0]], mi = Math.min(...pts.map(q => hav(q, ll))) / 1609.344, rx = p.IncidentTypeCategory === "RX";
      return { name: String(p.IncidentName || "Fire").replace(/^\d{4}\s+/, "").toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()), rx, acres: p.IncidentSize ?? p.DiscoveryAcres, pct: p.PercentContained, found: p.FireDiscoveryDateTime, upd: p.ModifiedOnDateTime_dt, mi, ll };
    }).filter(f => {
      if (!f) return false;
      if (f.rx) return f.mi <= RX_MI && (!f.found || now - f.found < RX_DAYS * 864e5);
      if (f.pct === 100) return false;
      if (f.acres >= BIG_ACRES) return f.mi <= FIRE_MI;
      f.small = true; return f.mi <= NEW_MI && f.found && now - f.found < NEW_H * 36e5;
    })
      .sort((a, b) => a.mi - b.mi);
  }
  async function weather(points) {
    const seen = new Map();
    for (const ll of points) {
      const j = await get(NWS + ll[0].toFixed(4) + "," + ll[1].toFixed(4), 10000, { headers: { Accept: "application/geo+json" } });
      if (!j || !Array.isArray(j.features)) continue;
      j.features.forEach(f => { const p = f.properties || {}; if (p.status === "Actual" && !seen.has(p.event + p.ends)) seen.set(p.event + p.ends, { event: p.event, sev: p.severity, headline: p.headline, ends: p.ends || p.expires, area: p.areaDesc }); });
    }
    return [...seen.values()];
  }
  const when = t => { if (!t) return ""; const d = new Date(t); return isNaN(d) ? "" : d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  function html(r) {
    if (!r) return "";
    const out = [];
    (r.wx || []).forEach(w => out.push(`<div class="hm-alert ${/Extreme|Severe/.test(w.sev) ? "hot" : ""}"><b>⚠ ${esc(w.event)}</b>${w.ends ? ` until ${esc(when(w.ends))}` : ""}<small>${esc(w.headline || w.area || "")} · National Weather Service</small></div>`));
    (r.fire || []).slice(0, 3).forEach(f => out.push(`<div class="hm-alert ${f.rx || f.small ? "" : "hot"}"><b>🔥 ${f.rx ? "Prescribed burn" : f.small ? "Fire reported nearby today" : "Active fire"}: ${esc(f.name)}</b> about ${f.mi < 1 ? "less than 1" : Math.round(f.mi)} mi from the route${f.acres ? ` · ${Math.round(f.acres).toLocaleString()} acres` : f.small ? " · size not reported yet" : ""}${f.pct != null && !f.rx ? ` · ${f.pct}% contained` : ""}<small>National Interagency Fire Center${f.upd ? ", updated " + esc(when(f.upd)) : ""}. Check the forest's alerts and closures before you go.</small></div>`));
    return out.join("");
  }
  const CSS = `.hm-alert{border-left:5px solid #b07a12;background:#fbf1dc;border-radius:8px;padding:8px 10px;margin:8px 0;font-size:14px}
.hm-alert.hot{border-color:#a33;background:#fbe5dc}.hm-alert small{display:block;color:#5d6b62;font-size:12px;margin-top:2px}`;
  // run(path, box): checks both sources and fills box (an element); returns the result
  async function run(path, box) {
    if (!path || path.length < 2 || !box) return null;
    if (!document.getElementById("hm-alert-css")) { const s = document.createElement("style"); s.id = "hm-alert-css"; s.textContent = CSS; document.head.appendChild(s); }
    const far = path.reduce((b, q) => hav(path[0], q) > hav(path[0], b) ? q : b, path[0]);
    const [fire, wx] = await Promise.all([fires(path), weather(hav(path[0], far) > 3000 ? [path[0], far] : [path[0]])]);
    const r = { fire: fire || [], wx: wx || [], checked: Date.now(), ok: fire != null && wx != null };
    box.innerHTML = html(r);
    return r;
  }
  window.HMAlerts = { run, html, fires, weather };
})();
