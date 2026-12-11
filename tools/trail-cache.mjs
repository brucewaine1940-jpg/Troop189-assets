// Nightly trail data for Hike Master.
//
// For every Trailbook hike, backpacking trip and peak with a start point, this saves what the planner
// would otherwise download from the free (and often slow) public servers:
//   t  trails + places (camps, peaks, water, trailheads)   from OpenStreetMap (Overpass)
//   r  roads + parking near the start                       from OpenStreetMap (Overpass)
//   u  official Forest Service trails (purple lines)        from the USFS National Forest System Trails layer
// into trail-cache/<lat>_<lon>.json, plus trail-cache/index.json listing every saved area.
// The planner reads these files from the site first, so those areas load in a second or two.
//
// The queries below must stay the same as the ones in hike-master.html (loadTrails, loadRoads, loadOfficial).
//
// Each run refreshes the areas that are missing or older than REFRESH_DAYS, up to MAX_PER_RUN, one at a time
// with a pause between them (the Overpass servers ask for polite use). A file is only rewritten when the
// data in it changed, and every map feature is written on its own line, so git stores only the changes.
//
// Data: © OpenStreetMap contributors (ODbL); USDA Forest Service (CC BY 4.0).

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.env.TRAILBOOK_DIR || process.cwd();
const OUT = path.join(ROOT, "trail-cache");
const RADIUS_M = 8000;                    // same as the planner
const CATS = ["Hikes", "Backpacking", "Rocks & peaks"]; // same as HM_CATS in the planner
const REFRESH_DAYS = Number(process.env.REFRESH_DAYS || 3);
const MAX_PER_RUN = Number(process.env.MAX_PER_RUN || 20);
const PAUSE_MS = 8000;
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const USFS_TRAILS = "https://apps.fs.usda.gov/arcx/rest/services/EDW/EDW_TrailNFSPublish_01/MapServer/0/query";
const UA = "HikeMaster-trail-cache/1.0 (scoutactivitytracker.com; nightly, a few dozen areas)";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);
const keyOf = ll => ll.map(v => v.toFixed(3)).join("_");

// ---------- the start points ----------
function startPoints() {
  const ctx = {};
  vm.createContext(ctx);
  const data = fs.readFileSync(path.join(ROOT, "trailbook-data.js"), "utf8");
  const contact = fs.readFileSync(path.join(ROOT, "trailbook-contact.js"), "utf8").split("// ---------- add the box")[0];
  vm.runInContext(data + ";" + contact + ";this.T=T;this.COORDS=COORDS;", ctx);
  const areas = new Map();
  for (const r of ctx.T) {
    const c = ctx.COORDS[r[0]];
    if (!CATS.includes(r[2]) || !c) continue;
    const k = keyOf(c.ll);
    if (!areas.has(k)) areas.set(k, { key: k, ll: c.ll, at: c.at, trips: [] });
    areas.get(k).trips.push(r[0]);
  }
  return [...areas.values()];
}

// ---------- downloads ----------
async function overpass(q) {
  for (const url of OVERPASS) {
    for (let tries = 0; tries < 2; tries++) {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 120000);
      try {
        const r = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(q), signal: ac.signal,
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA } });
        const t = r.ok ? await r.text() : "";
        clearTimeout(tm);
        let d = null; try { d = JSON.parse(t); } catch (e) {}
        if (d && Array.isArray(d.elements) && !d.remark?.includes("runtime error")) return d;
        console.log(`  ${new URL(url).host}: ${r.status}${d?.remark ? " " + d.remark.slice(0, 80) : ""}`);
      } catch (e) { clearTimeout(tm); console.log(`  ${new URL(url).host}: ${e.name}`); }
      await sleep(5000);
    }
  }
  return null;
}
const trailsQuery = ([lat, lon]) => {
  const A = `(around:${RADIUS_M},${lat},${lon})`;
  return `[out:json][timeout:30];(way["highway"~"^(path|footway|track|bridleway|steps)$"]${A};way["highway"]["sac_scale"]${A};)->.t;.t out body;.t >;out skel qt;` +
    `(node["tourism"~"^(camp_site|wilderness_hut|viewpoint)$"]${A};way["tourism"~"^(camp_site|wilderness_hut)$"]${A};rel["tourism"="camp_site"]${A};nwr["highway"="trailhead"]${A};node["natural"~"^(peak|spring|saddle)$"]${A};node["waterway"="waterfall"]${A};node["amenity"="drinking_water"]${A};);out center tags;`;
};
const roadsQuery = ([lat, lon]) =>
  `[out:json][timeout:40];(way["highway"~"^(primary|secondary|tertiary|unclassified)$"](around:${RADIUS_M},${lat},${lon});way["highway"~"^(service|residential|living_street)$"](around:3000,${lat},${lon}););out body;>;out skel qt;` +
  `(node["amenity"="parking"](around:2500,${lat},${lon});way["amenity"="parking"](around:2500,${lat},${lon}););out center tags;`;
async function official([lat, lon]) {
  const dlat = RADIUS_M / 111000, dlon = RADIUS_M / (111000 * Math.cos(lat * Math.PI / 180));
  const bb = [lon - dlon, lat - dlat, lon + dlon, lat + dlat].map(v => v.toFixed(4)).join(",");
  const q = new URLSearchParams({ where: "1=1", geometry: bb, geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
    outFields: "trail_name,trail_no,trail_class,trail_surface", returnGeometry: "true", geometryPrecision: "5", outSR: "4326", f: "geojson" });
  for (let tries = 0; tries < 3; tries++) {
    try {
      const r = await fetch(USFS_TRAILS + "?" + q, { headers: { "User-Agent": UA } });
      if (r.ok) { const j = await r.json(); if (Array.isArray(j.features)) return j; }
      console.log(`  usfs: ${r.status}`);
    } catch (e) { console.log(`  usfs: ${e.name}`); }
    await sleep(5000);
  }
  return null;
}

// ---------- writing: stable order, one feature per line ----------
const KEEP_TAGS = /^(highway|name|ref|sac_scale|trail_visibility|surface|access|foot|bicycle|horse|motor_vehicle|tourism|natural|waterway|amenity|ele|capacity|fee|operator|drinking_water|seasonal|website|opening_hours|parking)$/;
function slimOsm(d) {
  const els = d.elements.map(e => {
    const o = { type: e.type, id: e.id };
    if (e.lat != null) { o.lat = e.lat; o.lon = e.lon; }
    if (e.center) o.center = e.center;
    if (e.nodes) o.nodes = e.nodes;
    if (e.tags) { const t = {}; for (const k of Object.keys(e.tags).sort()) if (KEEP_TAGS.test(k)) t[k] = e.tags[k]; if (Object.keys(t).length) o.tags = t; }
    return o;
  });
  // the same feature can come back twice (once as a trail, once as a place): keep the fuller copy
  const byKey = new Map();
  for (const e of els) { const k = e.type + e.id, old = byKey.get(k); byKey.set(k, old ? { ...old, ...e, tags: { ...(old.tags || {}), ...(e.tags || {}) } } : e); }
  const order = { node: 0, way: 1, relation: 2 };
  return [...byKey.values()].sort((a, b) => order[a.type] - order[b.type] || a.id - b.id);
}
function slimUsfs(j) {
  return j.features.filter(f => f.geometry && /LineString/.test(f.geometry.type))
    .map(f => ({ type: "Feature", properties: f.properties || {}, geometry: f.geometry }))
    .sort((a, b) => JSON.stringify(a.properties).localeCompare(JSON.stringify(b.properties)) || JSON.stringify(a.geometry).localeCompare(JSON.stringify(b.geometry)));
}
function render(area, t, r, u) {
  const lines = [];
  const arr = (name, items, last) => {
    lines.push(`"${name}":[`);
    items.forEach((x, i) => lines.push(JSON.stringify(x) + (i < items.length - 1 ? "," : "")));
    lines.push("]" + (last ? "" : ","));
  };
  lines.push("{" + `"area":${JSON.stringify({ at: area.at, ll: area.ll, radiusM: RADIUS_M })},`);
  lines.push(`"credit":"© OpenStreetMap contributors (ODbL); USDA Forest Service (CC BY 4.0)",`);
  lines.push(`"t":{`); arr("elements", t, true); lines.push("},");
  lines.push(`"r":{`); arr("elements", r, true); lines.push("},");
  lines.push(`"u":{"type":"FeatureCollection",`); arr("features", u, true); lines.push("}");
  lines.push("}");
  return lines.join("\n") + "\n";
}

// ---------- run ----------
fs.mkdirSync(OUT, { recursive: true });
const idxPath = path.join(OUT, "index.json");
const index = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, "utf8")) : { areas: {} };
const areas = startPoints();
const wanted = new Set(areas.map(a => a.key));
for (const k of Object.keys(index.areas)) if (!wanted.has(k)) { delete index.areas[k]; fs.rmSync(path.join(OUT, k + ".json"), { force: true }); console.log(`removed ${k} (no longer a Trailbook start point)`); }

const age = k => index.areas[k]?.checked ? (Date.now() - Date.parse(index.areas[k].checked)) / 864e5 : Infinity;
const due = areas.filter(a => age(a.key) >= REFRESH_DAYS - 0.5).sort((a, b) => age(b.key) - age(a.key)).slice(0, MAX_PER_RUN);
console.log(`${areas.length} start points; refreshing ${due.length} tonight`);

let changed = 0, failed = 0;
for (const a of due) {
  console.log(`${a.key} · ${a.at} (${a.trips.join(", ")})`);
  const t = await overpass(trailsQuery(a.ll)); await sleep(PAUSE_MS);
  const r = t && await overpass(roadsQuery(a.ll)); await sleep(PAUSE_MS / 2);
  const u = t && r && await official(a.ll);
  if (!t || !r || !u) { failed++; console.log("  skipped: a server did not answer; the saved copy (if any) stays"); continue; }
  const file = path.join(OUT, a.key + ".json");
  const text = render(a, slimOsm(t), slimOsm(r), slimUsfs(u));
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (text !== old) { fs.writeFileSync(file, text); changed++; index.areas[a.key] = { ...(index.areas[a.key] || {}), updated: today }; }
  index.areas[a.key] = { ...index.areas[a.key], ll: a.ll, at: a.at, trips: a.trips, checked: today, kb: Math.round(text.length / 1024) };
  console.log(`  ${text !== old ? "saved" : "no change"} (${Math.round(text.length / 1024)} KB)`);
  await sleep(PAUSE_MS);
}
index.radiusM = RADIUS_M;
index.note = "Saved nightly by tools/trail-cache.mjs for Hike Master. © OpenStreetMap contributors (ODbL); USDA Forest Service (CC BY 4.0).";
const sorted = Object.fromEntries(Object.entries(index.areas).sort());
fs.writeFileSync(idxPath, JSON.stringify({ ...index, areas: sorted }, null, 1) + "\n");
console.log(`done: ${changed} changed, ${due.length - changed - failed} unchanged, ${failed} skipped`);
