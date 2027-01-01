// Automatic hikes for Hike Master's "Find a hike".
//
// From OpenStreetMap trails, trailheads and destinations, this finds real hikes: every trailhead (and every
// Trailbook start point) is routed along the trails to the named peaks, waterfalls, camps, viewpoints, springs
// and saddles within reach. Each hike gets its miles, climb (from free terrain tiles), a difficulty rating and
// its route line. Trailbook trips are added too, marked as Trailbook picks.
//
// Input, one of:
//   --geojsonseq <file>   osmium export of the region (the weekly job makes this from the Geofabrik SoCal file)
//   --cache <dir>         the nightly saved trail areas (trail-cache/), for testing or as a fallback
// Output: hikes/socal.json (one hike per line, so git stores only changes).
//
// Data: © OpenStreetMap contributors (ODbL). Elevation: AWS Terrain Tiles (Mapzen terrarium; USGS 3DEP and others).

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import readline from "node:readline";
import { checkHikes } from "./hike-check.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? a.concat([[v.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]]) : a), []));
const ROOT = process.env.TRAILBOOK_DIR || process.cwd();
function readTrailbook() {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "trailbook-data.js"), "utf8") + ";" + fs.readFileSync(path.join(ROOT, "trailbook-contact.js"), "utf8").split("// ---------- add the box")[0] + ";this.T=T;this.COORDS=COORDS;", ctx);
  return ctx.T.filter(r => ctx.COORDS[r[0]] && ["Hikes", "Backpacking", "Rocks & peaks"].includes(r[2])).map(r => ({ id: r[0], name: r[1], at: ctx.COORDS[r[0]].at, ll: ctx.COORDS[r[0]].ll }));
}
let TBL = null; const TBSTARTS = () => { try { TBL = TBL || readTrailbook(); } catch (e) { TBL = []; } return TBL.map(t => t.ll); };
const OUT = args.out || path.join(ROOT, "hikes", "socal.json");
const MAX_ONE_WAY_M = 8 * 1609.344, MIN_ONE_WAY_M = 400;
const PER_START = 25, PER_DEST = 3, SNAP_START_M = 150, SNAP_DEST_M = 200, MERGE_START_M = 150;
const TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const TZ = 13; // terrain zoom: about 19 m per pixel in SoCal
const NO_ELEV = !!args["no-elevation"];

const hav = (a, b) => { const R = 6371008.8, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dn = (b[1] - a[1]) * t, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const key = ll => ll[0].toFixed(6) + "," + ll[1].toFixed(6);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- read the map data into ways (lines) and points ----------
const ways = [], points = [], PARKS = [];
// names kept as people know them, whatever the map data currently says (Bruce, Dec 2026): edit to change
const KEEP_NAMES = [[/\bJohn Wayne Peak\b/g, "Santiago Peak"]];
const keepName = t => { if (t && t.name) for (const [rx, to] of KEEP_NAMES) if (rx.test(t.name)) { rx.lastIndex = 0; t.name = t.name.replace(rx, to); } return t; };
const PARKTAG = t => t.name && (/^(park|nature_reserve)$/.test(t.leisure || "") || t.boundary === "protected_area") && !/^(private|no)$/.test(t.access || "");
function addPark(t, rings) { // rings: outer rings as [lat,lon]
  let a = 90, b = 180, c = -90, d = -180; for (const r of rings) for (const p of r) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
  const kind = t.boundary === "national_park" || /National Park$/i.test(t.name) ? "np" : /Wilderness/i.test(t.name) || t.protect_class === "1b" ? "wild" : /National Forest$/i.test(t.name) ? "nf" : /State (Park|Beach|Historic Park)/i.test(t.name) ? "sp" : t.leisure === "nature_reserve" ? "reserve" : t.leisure === "park" ? "park" : "protected";
  PARKS.push({ name: t.name.trim(), kind, rings, bb: [a, b, c, d], diag: hav([a, b], [c, d]) });
}
// things a route can pass: kept as points every ~50 m along lines and outlines, in a fine grid
const FCELL = 0.002, FEAT = new Map();
function addFeat(ll, code, name) { const g = Math.floor(ll[0] / FCELL) + "," + Math.floor(ll[1] / FCELL); (FEAT.get(g) || FEAT.set(g, []).get(g)).push([ll[0], ll[1], code, name || ""]); }
function addFeatLine(ll, code, name) { for (let i = 0; i < ll.length; i++) { addFeat(ll[i], code, name); if (i) { const d = hav(ll[i - 1], ll[i]); for (let s = 50; s < d; s += 50) { const f = s / d; addFeat([ll[i - 1][0] + (ll[i][0] - ll[i - 1][0]) * f, ll[i - 1][1] + (ll[i][1] - ll[i - 1][1]) * f], code, name); } } } }
const HIST = /^(ruins|mine|mine_shaft|monument|archaeological_site|building|fort|wreck|aircraft|tomb|cannon|locomotive|railway_car|castle|ship|kiln|mill|charcoal_pile|bridge)$/;
// what a campground has, from its OpenStreetMap tags (only what's mapped; unknown is left out)
function campInfo(t) {
  const y = v => v === "yes" || v === "designated" || /^(flush|pitlatrine|chemical|vault)/.test(v || ""), n = v => v === "no";
  const o = {};
  if (y(t.toilets) || t["toilets:disposal"]) o.t = 1; else if (n(t.toilets)) o.t = 0;
  if (y(t.drinking_water) || y(t.water_point)) o.w = 1; else if (n(t.drinking_water)) o.w = 0;
  if (y(t.fireplace) || y(t.openfire) || y(t.bbq)) o.f = 1; else if (n(t.openfire) || n(t.fireplace)) o.f = 0;
  if (y(t.shower) || y(t.showers)) o.s = 1;
  if (t.capacity && /^\d+$/.test(t.capacity)) o.c = +t.capacity;
  if (t.fee) o.fee = t.fee === "no" ? 0 : 1;
  if (t.reservation) o.r = /^(required|yes|recommended)$/.test(t.reservation) ? 1 : 0;
  if (t.group_only === "yes" || /group/i.test(t.name || "")) o.g = 1;
  if (t.backcountry === "yes" || /trail camp/i.test(t.name || "")) o.b = 1;
  if (t.website || t["contact:website"]) o.url = t.website || t["contact:website"];
  if (t.operator) o.op = t.operator;
  return Object.keys(o).length ? o : undefined;
}
const featCode = t => t.amenity === "toilets" ? "T" : t.amenity === "drinking_water" || t.natural === "spring" ? "q" : t.waterway === "waterfall" ? "w" : t.natural === "cave_entrance" ? "c" : t.natural === "hot_spring" ? "h" : HIST.test(t.historic || "") ? "i" : t.tourism === "viewpoint" || t.natural === "peak" ? "v" : t.tourism === "camp_site" ? "e" : t.natural === "beach" ? "b" : t.natural === "wetland" && t.name ? "x" : t.natural === "water" && t.name && !/^(pool|swimming_pool|wastewater|basin|reflecting_pool)$/.test(t.water || "") ? "l" : null;
const footOK = t => /^(yes|designated|permissive)$/.test(t.foot || "");
// paved roads closed to cars but open on foot (Mt. Lee Drive to the Hollywood sign, gated fire-station roads) count as trails
const closedRoad = t => /^(service|unclassified|residential)$/.test(t.highway) && t.service !== "driveway" && t.service !== "parking_aisle" && /^(no|private|forestry|agricultural|permit)$/.test(t.motor_vehicle || t.motorcar || t.vehicle || t.access || "") && t.foot !== "no" && (footOK(t) || t.access !== "private");
const trailTags = t => (/^(path|footway|track|bridleway|steps)$/.test(t.highway) && !/^(sidewalk|crossing|traffic_island|access_aisle)$/.test(t.footway || "") && (t.access !== "private" || footOK(t)) && t.foot !== "no") || closedRoad(t);
function centroid(rings) { let a = 0, b = 0, n = 0; for (const r of rings) for (const p of r) { a += p[0]; b += p[1]; n++; } return n ? [a / n, b / n] : null; }
const lines = async function* (file) { for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) { const s = line.replace(/^\x1e/, "").trim(); if (!s) continue; try { yield JSON.parse(s); } catch (e) {} } };
if (args.geojsonseq) {
  // pass 1: points (trailheads, destinations); pass 2: only the trail lines near a trailhead, so the whole region fits in memory
  for await (const f of lines(args.geojsonseq)) {
    const t = keepName(f.properties || {}), g = f.geometry; if (!g || t.highway && t.highway !== "trailhead") continue;
    if ((g.type === "LineString" || g.type === "MultiLineString") && (t.waterway === "river" || t.waterway === "stream" && t.name)) { (g.type === "LineString" ? [g.coordinates] : g.coordinates).forEach(l => addFeatLine(l.map(c => [c[1], c[0]]), "r", t.name)); continue; }
    if (g.type === "Point") { points.push({ ll: [g.coordinates[1], g.coordinates[0]], t }); const fc = featCode(t); if (fc) addFeat([g.coordinates[1], g.coordinates[0]], fc, t.name); }
    else if (g.type === "Polygon" || g.type === "MultiPolygon") {
      const outers = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(pl => pl[0]); const rings = outers.map(r => r.map(p => [p[1], p[0]]));
      if (PARKTAG(t) || t.boundary === "national_park" && t.name) addPark(t, rings);
      else { const fc = featCode(t); if (fc && /^[lbx]$/.test(fc)) rings.forEach(r => addFeatLine(r, fc, t.name)); else { const c = centroid(rings); if (c) { points.push({ ll: c, t }); if (fc) addFeat(c, fc, t.name); } } }
    }
  }
  const near = new Set(), C = 0.1; // ~10 km cells around every trailhead and Trailbook start
  const mark = ll => { const y = Math.floor(ll[0] / C), x = Math.floor(ll[1] / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add((y + a) + "," + (x + b)); };
  points.filter(p => p.t.highway === "trailhead").forEach(p => mark(p.ll)); TBSTARTS().forEach(mark);
  // parks up to 15 km across: every cell they cover (bigger ones are reached from their trailheads)
  for (const k of PARKS) if (k.diag < 15000) for (let y = Math.floor(k.bb[0] / C); y <= Math.floor(k.bb[2] / C); y++) for (let x = Math.floor(k.bb[1] / C); x <= Math.floor(k.bb[3] / C); x++) near.add(y + "," + x);
  const keepLine = ll => ll.some(q => near.has(Math.floor(q[0] / C) + "," + Math.floor(q[1] / C)));
  for await (const f of lines(args.geojsonseq)) {
    const t = keepName(f.properties || {}), g = f.geometry; if (!g || !t.highway || !trailTags(t)) continue;
    const ls = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
    for (const l of ls) { const ll = l.map(c => [c[1], c[0]]); if (keepLine(ll)) ways.push({ ll, t }); }
  }
} else {
  const dir = args.cache || path.join(ROOT, "trail-cache"), seen = new Set(), nodes = new Map();
  for (const f of fs.readdirSync(dir).filter(f => /^-?\d.*\.json$/.test(f))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const e of d.t.elements) if (e.type === "node" && e.lat != null) nodes.set(e.id, [e.lat, e.lon]);
    for (const e of d.t.elements) {
      const k = e.type + e.id; if (seen.has(k)) continue; seen.add(k);
      if (e.type === "way" && e.nodes && e.tags && e.tags.highway) { if (trailTags(e.tags)) ways.push({ ll: e.nodes.map(n => nodes.get(n)).filter(Boolean), t: e.tags }); }
      else if (e.tags && (e.lat != null || e.center)) { const ll = e.lat != null ? [e.lat, e.lon] : [e.center.lat, e.center.lon]; points.push({ ll, t: keepName(e.tags) }); const fc = featCode(e.tags); if (fc) addFeat(ll, fc, e.tags.name); }
    }
  }
}
console.log(`${ways.length} trail lines, ${points.length} points, ${PARKS.length} parks`);
// which park a point is in (smallest one wins)
const PCELL = 0.02, PGRID = new Map();
PARKS.forEach((k, i) => { for (let y = Math.floor(k.bb[0] / PCELL); y <= Math.floor(k.bb[2] / PCELL); y++) for (let x = Math.floor(k.bb[1] / PCELL); x <= Math.floor(k.bb[3] / PCELL); x++) { if (k.diag > 60000) continue; const g = y + "," + x; (PGRID.get(g) || PGRID.set(g, []).get(g)).push(i); } });
const inRing = (ll, r) => { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[0] > ll[0]) !== (b[0] > ll[0]) && ll[1] < (b[1] - a[1]) * (ll[0] - a[0]) / (b[0] - a[0]) + a[1]) o = !o; } return o; };
function areaAt(ll) { // smallest named park / forest / wilderness of any size
  let best = null, rank = k => /^(wild|np|sp|park)$/.test(k.kind) || k.kind === "reserve" && k.diag < 20000 ? 0 : k.kind === "nf" ? 1 : 2;
  for (const k of PARKS) { if (ll[0] < k.bb[0] || ll[0] > k.bb[2] || ll[1] < k.bb[1] || ll[1] > k.bb[3]) continue;
    if (best && (rank(k) > rank(best) || rank(k) === rank(best) && k.diag >= best.diag)) continue; if (k.rings.some(r => inRing(ll, r))) best = k; }
  return best;
}
const BIG = PARKS.filter(k => /^(wild|np|nf|sp)$/.test(k.kind));
const inKind = (ll, kind) => BIG.some(k => k.kind === kind && ll[0] >= k.bb[0] && ll[0] <= k.bb[2] && ll[1] >= k.bb[1] && ll[1] <= k.bb[3] && k.rings.some(r => inRing(ll, r)));
function parkAt(ll) {
  let best = null; for (const i of PGRID.get(Math.floor(ll[0] / PCELL) + "," + Math.floor(ll[1] / PCELL)) || []) { const k = PARKS[i];
    if (ll[0] < k.bb[0] || ll[0] > k.bb[2] || ll[1] < k.bb[1] || ll[1] > k.bb[3]) continue;
    if (k.rings.some(r => inRing(ll, r)) && (!best || k.diag < best.diag)) best = k; }
  return best;
}

// ---------- the trail network (junctions wherever lines share a point) ----------
const kindOf = t => t.highway === "track" ? "f" : "t";
const NODES = [], IDX = new Map(), ADJ = [];
const nodeId = ll => { const k = key(ll); let i = IDX.get(k); if (i == null) { i = NODES.length; NODES.push(ll); IDX.set(k, i); ADJ.push([]); } return i; };
const NAME = new Map(); // edge -> trail name
const EF = new Map(); // edge -> flags (256 fire road): 1 bikes ok, 2 no bikes, 4 horses ok, 8 no horses, 16 dogs ok, 32 no dogs, 64 smooth, 128 rough
const yes = v => /^(yes|designated|permissive|official|leashed)$/.test(v || "");
function flagsOf(t) {
  let f = 0;
  if (yes(t.bicycle) || t["mtb:scale"] != null) f |= 1; if (t.bicycle === "no" || t.bicycle === "dismount") f |= 2;
  if (yes(t.horse) || t.highway === "bridleway") f |= 4; if (t.horse === "no") f |= 8;
  if (yes(t.dog)) f |= 16; if (t.dog === "no") f |= 32;
  if (/^(paved|asphalt|concrete|paving_stones|compacted|fine_gravel|wood|metal|concrete:plates)$/.test(t.surface || "") || t.wheelchair === "yes") f |= 64;
  if (t.highway === "track") f |= 256;
  if (/^(yes|designated|permissive)$/.test(t.motor_vehicle || t.motorcycle || t.atv || t.ohv || "") || t["4wd_only"] === "yes") f |= 512;   // open to off-road vehicles
  if (t.highway === "steps" || /^(dirt|ground|earth|rock|rocks|sand|grass|mud|pebblestone|gravel|unpaved|stone|scree)$/.test(t.surface || "") || /^(mountain|demanding|alpine)/.test(t.sac_scale || "") || t.wheelchair === "no") f |= 128;
  return f;
}
for (const w of ways) {
  if (w.ll.length < 2) continue;
  const k = kindOf(w.t), nm = w.t.name || w.t.ref || "", fl = flagsOf(w.t);
  for (let i = 1; i < w.ll.length; i++) {
    const a = nodeId(w.ll[i - 1]), b = nodeId(w.ll[i]); if (a === b) continue;
    const d = hav(w.ll[i - 1], w.ll[i]), c = d * (k === "f" ? 1.15 : 1);
    ADJ[a].push(b, d, c); ADJ[b].push(a, d, c);
    if (nm) NAME.set(a < b ? a + "_" + b : b + "_" + a, nm);
    if (fl) EF.set(a < b ? a + "_" + b : b + "_" + a, fl);
  }
}
console.log(`${NODES.length.toLocaleString()} trail points in the network`);
// grid index for "nearest point on the network"
const CELL = 0.01, GRID = new Map();
NODES.forEach((ll, i) => { const g = Math.floor(ll[0] / CELL) + "," + Math.floor(ll[1] / CELL); (GRID.get(g) || GRID.set(g, []).get(g)).push(i); });
function nearest(ll, maxM) {
  const gy = Math.floor(ll[0] / CELL), gx = Math.floor(ll[1] / CELL); let best = -1, bd = maxM;
  for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 1; x <= gx + 1; x++) for (const i of GRID.get(y + "," + x) || []) { const d = hav(ll, NODES[i]); if (d < bd) { bd = d; best = i; } }
  return best < 0 ? null : { i: best, d: bd };
}

// connected pieces of the trail network: a start snaps to a real network, not a stray parking-lot path
const PAR = NODES.map((_, i) => i), find = i => { while (PAR[i] !== i) i = PAR[i] = PAR[PAR[i]]; return i; };
ADJ.forEach((a, u) => { for (let k = 0; k < a.length; k += 3) { const x = find(u), y = find(a[k]); if (x !== y) PAR[x] = y; } });
const SIZE = new Map(); NODES.forEach((_, i) => { const r = find(i); SIZE.set(r, (SIZE.get(r) || 0) + 1); });
function nearestStart(ll, maxM) { // nearest node of a piece with 60+ points, else the nearest node
  const gy = Math.floor(ll[0] / CELL), gx = Math.floor(ll[1] / CELL); let best = -1, bd = maxM;
  for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 1; x <= gx + 1; x++) for (const i of GRID.get(y + "," + x) || []) { if (SIZE.get(find(i)) < 60) continue; const d = hav(ll, NODES[i]); if (d < bd) { bd = d; best = i; } }
  return best >= 0 ? { i: best, d: bd } : nearest(ll, Math.min(maxM, SNAP_START_M));
}
// ---------- starts and destinations ----------
const DEST = t => t.waterway === "waterfall" ? "falls" : t.natural === "peak" || t.natural === "hill" ? "peak" : t.tourism === "camp_site" || t.tourism === "wilderness_hut" ? "camp" : t.tourism === "viewpoint" ? "view" : t.natural === "cave_entrance" ? "cave" : t.natural === "spring" ? "water" : t.natural === "saddle" ? "saddle" : null;
const starts = [], dests = [];
for (const p of points) {
  const t = p.t;
  if (t.highway === "trailhead") { const n = nearestStart(p.ll, 300); if (n) starts.push({ ll: p.ll, node: n.i, name: t.name || "", tb: null }); }
  const k = DEST(t);
  if (k && t.name && !/^(private|no)$/.test(t.access || "")) { const n = nearest(p.ll, SNAP_DEST_M); if (n) dests.push({ ll: p.ll, node: n.i, name: t.name, k, ele: parseFloat(t.ele) || null, am: k === "camp" ? campInfo(t) : undefined }); }
}
// official USGS place names (tools/gnis-names.py, public domain) for summits, falls, springs and saddles OpenStreetMap
// doesn't have: only when OSM has nothing by that name within 1 km, no OSM destination of the same kind within 300 m,
// and a trail passes within 200 m (no cross-country summits)
{ let G = []; try { G = JSON.parse(fs.readFileSync(path.join(path.dirname(OUT), "gnis.json"), "utf8")).n || []; } catch (e) {}
  const norm = n => String(n).toLowerCase().replace(/\bmount\b/g, "mt").replace(/\bsaint\b/g, "st").replace(/[^a-z0-9]/g, "");
  const GC = 0.02, gk = ll => Math.floor(ll[0] / GC) + "," + Math.floor(ll[1] / GC), put = (M, ll, v) => (M.get(gk(ll)) || M.set(gk(ll), []).get(gk(ll))).push(v);
  const around = (M, ll) => { const y = Math.floor(ll[0] / GC), x = Math.floor(ll[1] / GC), o = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) o.push(...(M.get((y + a) + "," + (x + b)) || [])); return o; };
  const DG = new Map(); for (const d of dests) put(DG, d.ll, d);
  let add = 0; const ex = [];
  for (const [name, lat, lon, k] of G) { const ll = [lat, lon];
    if (around(DG, ll).some(d => norm(d.name) === norm(name) && hav(d.ll, ll) < 1000 || d.k === k && hav(d.ll, ll) < 300)) continue;
    const n = nearest(ll, SNAP_DEST_M); if (!n) continue;
    dests.push({ ll, node: n.i, name, k, ele: null, usgs: 1 }); add++; if (ex.length < 12 && k === "peak") ex.push(name); }
  if (G.length) console.log(`${add} destinations added from USGS place names (${G.length} available), e.g. peaks: ${ex.join(", ")}`); }
// every named peak, for the skyline view (hike-master-peaks.html): [name, lat, lon, elevation m or null]
{
  const seen = new Set(), pk = [];
  for (const p of points) { const t = p.t; if (t.natural !== "peak" || !t.name) continue; const k = t.name + "|" + p.ll.map(v => v.toFixed(3)).join(); if (seen.has(k)) continue; seen.add(k);
    const e = parseFloat(String(t.ele || "").replace(",", ".")); pk.push([t.name, +p.ll[0].toFixed(5), +p.ll[1].toFixed(5), isFinite(e) && e > -100 && e < 5000 ? Math.round(e) : null]); }
  pk.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(OUT), "peaks.json"), JSON.stringify({ built: new Date().toISOString().slice(0, 10), credit: "Peaks © OpenStreetMap contributors (ODbL)", peaks: pk }) + "\n");
  console.log(`wrote ${pk.length} named peaks`);
}
// parking lots inside a park
for (const p of points) {
  const t = p.t; if (t.amenity !== "parking" || /^(private|no|customers|permit)$/.test(t.access || "")) continue;
  const n = nearestStart(p.ll, 300); if (!n) continue; const k = parkAt(p.ll) || parkAt(NODES[n.i]); if (!k) continue;
  starts.push({ ll: NODES[n.i], node: n.i, name: t.name || `${k.name} parking`, tb: null, park: k });
}
// parks with trails but no trailhead or parking: start where a trail leaves the park toward a street (a dead end at the edge)
{
  const size = SIZE;
  const has = new Set(starts.map(s => s.park || parkAt(s.ll)).filter(Boolean)), cand = new Map();
  NODES.forEach((ll, i) => { if (ADJ[i].length !== 3) return; const k = parkAt(ll) || parkAt(NODES[ADJ[i][0]]); if (!k || has.has(k) || k.diag > 15000) return;
    (cand.get(k) || cand.set(k, []).get(k)).push(i); });
  for (const [k, list] of cand) {
    list.sort((a, b) => size.get(find(b)) - size.get(find(a)));
    const a = list[0]; if (size.get(find(a)) < 20) continue; starts.push({ ll: NODES[a], node: a, name: `${k.name} entrance`, tb: null, park: k });
    const far = list.filter(i => find(i) === find(a)).sort((x, y) => hav(NODES[y], NODES[a]) - hav(NODES[x], NODES[a]))[0];
    if (far != null && hav(NODES[far], NODES[a]) > 600) starts.push({ ll: NODES[far], node: far, name: `${k.name} entrance`, tb: null, park: k });
  }
}
{
  const near = (ll, m) => starts.some(s => hav(s.ll, ll) < m);
  const edge = (ll, k) => [0, 45, 90, 135, 180, 225, 270, 315].some(a => { const r = a * Math.PI / 180, q = [ll[0] + Math.cos(r) * 150 / 111000, ll[1] + Math.sin(r) * 150 / (111000 * Math.cos(ll[0] * Math.PI / 180))]; return !k.rings.some(g => inRing(q, g)); });
  const per = new Map(); let added = 0;
  NODES.forEach((ll, i) => { if (ADJ[i].length !== 3) return; const k = parkAt(ll); if (!k || k.diag > 30000 || (per.get(k) || 0) >= 6) return;
    if (near(ll, 1200) || !edge(ll, k)) return;
    let n = 0; const seen = new Set([i]), q = [i]; while (q.length && n < 40) { const u = q.pop(); n++; for (let j = 0; j < ADJ[u].length; j += 3) if (!seen.has(ADJ[u][j])) { seen.add(ADJ[u][j]); q.push(ADJ[u][j]); } } if (n < 40) return;
    starts.push({ ll, node: i, name: "", tb: null, park: k }); per.set(k, (per.get(k) || 0) + 1); added++; });
  console.log(`${added} trail access points at park edges`);
}
// Trailbook start points (named, and marked as Trailbook picks)
TBSTARTS(); const TB = TBL;
for (const t of TB) { const n = nearestStart(t.ll, 400); if (n) starts.push({ ll: t.ll, node: n.i, name: /^the\b/i.test(t.at) && t.at.split(" ").length <= 3 ? `${t.name} trailhead` : t.at, tb: t.id }); }
// merge starts that are the same place (keep the Trailbook / named one)
starts.sort((a, b) => (b.tb ? 2 : 0) + (b.name ? 1 : 0) - ((a.tb ? 2 : 0) + (a.name ? 1 : 0)));
const S = []; for (const s of starts) if (!S.some(o => hav(o.ll, s.ll) < MERGE_START_M)) S.push(s);
const D = []; for (const d of dests) if (!D.some(o => o.name === d.name && hav(o.ll, d.ll) < 500)) D.push(d);
// official Recreation.gov details (tools/ridb-camps.mjs) for campgrounds: matched by place and name
{ const f = path.join(path.dirname(OUT), "ridb-camps.json"); let R = [];
  try { R = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) {}
  const words = n => new Set(String(n).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2 && !/^(camp|campground|campgrounds|group|site|sites|the|and|area|trail|family|loop)$/.test(w)));
  let hit = 0;
  // a match needs the same name (every distinctive word of the shorter name in the other) and to be within 1.5 km,
  // or to be right on top of each other (150 m); yellow-post and numbered primitive sites are their own thing
  for (const d of D) { if (d.k !== "camp" || /yellow post|#\s*\d|\bsite \d/i.test(d.name)) continue; const W = words(d.name);
    const m = R.map(r => [r, hav(d.ll, r.ll)]).filter(([r, dm]) => { const V = words(r.n), [a, b] = W.size <= V.size ? [W, V] : [V, W]; return dm < 150 || dm < 1500 && a.size > 0 && [...a].every(w => b.has(w)); }).sort((a, b) => a[1] - b[1])[0];
    if (m) { const r = m[0]; d.am = { ...(d.am || {}), rg: { d: r.d, ph: r.ph, url: r.url, res: r.res, ada: r.ada, phone: r.phone, n: r.n } }; hit++; } }
  if (R.length) console.log(`${hit} campgrounds matched to Recreation.gov details (${R.length} available)`); }
S.forEach(s => { s.park = s.park || parkAt(s.ll) || parkAt(NODES[s.node]); });
console.log(`${S.length} trailheads, ${D.length} destinations`);
const destAt = new Map(); D.forEach((d, j) => (destAt.get(d.node) || destAt.set(d.node, []).get(d.node)).push(j));

// ---------- route every start to the destinations within reach ----------
function reach(src) { // Dijkstra by cost, keeps real meters too
  const cost = new Map([[src, 0]]), real = new Map([[src, 0]]), prev = new Map(), h = [[0, src]], found = [];
  const push = x => { h.push(x); let i = h.length - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const t = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return t; };
  while (h.length) {
    const [c, u] = pop(); if (c > cost.get(u)) continue;
    if (real.get(u) > MAX_ONE_WAY_M) continue;
    if (destAt.has(u)) for (const j of destAt.get(u)) found.push([j, real.get(u)]);
    const a = ADJ[u]; for (let k = 0; k < a.length; k += 3) { const v = a[k], nc = c + a[k + 2]; if (nc < (cost.has(v) ? cost.get(v) : Infinity)) { cost.set(v, nc); real.set(v, real.get(u) + a[k + 1]); prev.set(v, u); push([nc, v]); } }
  }
  return { found, prev, real };
}
const ek = (a, b) => a < b ? a + "_" + b : b + "_" + a;
// a plain shortest path by cost from a to b, with some edges made expensive; gives up past maxM
function route(a, b, pen, maxM) {
  const cost = new Map([[a, 0]]), real = new Map([[a, 0]]), prev = new Map(), h = [[0, a]];
  const push = x => { h.push(x); let i = h.length - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const t = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let m = i; const x = 2 * i + 1, y = x + 1; if (x < h.length && h[x][0] < h[m][0]) m = x; if (y < h.length && h[y][0] < h[m][0]) m = y; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return t; };
  while (h.length) {
    const [c, u] = pop(); if (c > cost.get(u)) continue; if (u === b) break; if (real.get(u) > maxM) continue;
    const ad = ADJ[u]; for (let k = 0; k < ad.length; k += 3) { const v = ad[k], nc = c + ad[k + 2] * (pen.has(ek(u, v)) ? 12 : 1); if (nc < (cost.has(v) ? cost.get(v) : Infinity)) { cost.set(v, nc); real.set(v, real.get(u) + ad[k + 1]); prev.set(v, u); push([nc, v]); } }
  }
  if (!prev.has(b)) return null; const o = []; for (let u = b; u !== undefined; u = prev.get(u)) { o.push(u); if (u === a) break; } return o.reverse();
}
const lenOf = ids => { let m = 0; for (let i = 1; i < ids.length; i++) m += hav(NODES[ids[i - 1]], NODES[ids[i]]); return m; };
const pathTo = (prev, src, dst) => { const o = []; for (let u = dst; u !== undefined; u = prev.get(u)) { o.push(u); if (u === src) break; } return o.reverse(); };
const cands = [], trailC = [], loops = [];
const LOOP_MIN = 800, LOOP_MAX = 6 * 1609.344, TRAIL_MAX = 4 * 1609.344;
S.forEach((s, si) => {
  const { found, prev, real } = reach(s.node);
  found.filter(([j, m]) => m >= 250 && hav(s.ll, D[j].ll) > 150).sort((a, b) => a[1] - b[1]).slice(0, PER_START)
    .forEach(([j, m]) => cands.push({ si, j, m, ids: pathTo(prev, s.node, D[j].node) }));
  // named trails: walk each named trail reached from here to its far end (within 4 mi)
  const farOn = new Map();
  for (const [v, m] of real) { if (m > TRAIL_MAX || m < MIN_ONE_WAY_M) continue; const u = prev.get(v); if (u == null) continue; const nm = NAME.get(ek(u, v)); if (!nm || /^\d|\b(street|st|ave|avenue|blvd|sidewalk)\b/i.test(nm) || /\b(road|rd|drive|dr)\b/i.test(nm) && !((EF.get(ek(u, v)) || 0) & 256)) continue;
    const b = farOn.get(nm); if (!b || m > b[1]) farOn.set(nm, [v, m]); }
  [...farOn].sort((a, b) => a[1][1] - b[1][1]).slice(0, 8).forEach(([nm, [v, m]]) => {
    const ids = pathTo(prev, s.node, v); let on = 0; for (let i = 1; i < ids.length; i++) if (NAME.get(ek(ids[i - 1], ids[i])) === nm) on += hav(NODES[ids[i - 1]], NODES[ids[i]]);
    if (on >= 400 && on >= 0.5 * m) trailC.push({ si, nm, m, on, ids }); });
  // loops: out to a junction one way, back another way that shares little of the first
  const js = []; for (const [v, m] of real) if (m >= 300 && m <= LOOP_MAX / 2 && ADJ[v].length >= 9) js.push([v, m]);
  js.sort((a, b) => a[1] - b[1]); const step = Math.max(1, Math.floor(js.length / 16)), mine = [];
  for (let q = 0; q < js.length; q += step) {
    const F = js[q][0], out = pathTo(prev, s.node, F), pen = new Set(); for (let i = 1; i < out.length; i++) pen.add(ek(out[i - 1], out[i]));
    const back = route(F, s.node, pen, LOOP_MAX); if (!back) continue;
    let shared = 0; for (let i = 1; i < back.length; i++) if (pen.has(ek(back[i - 1], back[i]))) shared += hav(NODES[back[i - 1]], NODES[back[i]]);
    const ids = out.concat(back.slice(1)), m = lenOf(ids); if (m < LOOP_MIN || m > LOOP_MAX || shared > 0.2 * m) continue;
    const es = new Set(); for (let i = 1; i < ids.length; i++) es.add(ek(ids[i - 1], ids[i]));
    if (mine.some(o => { let c = 0; for (const e of es) if (o.es.has(e)) c++; return c > 0.6 * Math.min(es.size, o.es.size); })) continue;
    mine.push({ si, ids, m, es });
  }
  mine.sort((a, b) => a.m - b.m); const keep = mine.length > 3 ? [mine[0], mine[mine.length >> 1], mine[mine.length - 1]] : mine; keep.forEach(l => loops.push(l));
});
// each destination keeps its few shortest starts
const byDest = new Map(); cands.forEach(c => (byDest.get(c.j) || byDest.set(c.j, []).get(c.j)).push(c));
let hikes = [];
for (const [, list] of byDest) list.sort((a, b) => a.m - b.m).slice(0, PER_DEST).forEach(c => hikes.push(c));
// a loop that another start already has (mostly the same trails) is kept once
const LP = []; loops.sort((a, b) => (S[b.si].tb ? 1 : 0) - (S[a.si].tb ? 1 : 0) || a.m - b.m);
for (const l of loops) { if (LP.some(o => hav(S[o.si].ll, S[l.si].ll) < 6000 && (() => { let c = 0; for (const e of l.es) if (o.es.has(e)) c++; return c > 0.6 * Math.min(l.es.size, o.es.size); })())) continue; LP.push(l); }
// named trails: each keeps its 2 closest starts, unless a destination hike already ends there
const TR = [], byName = new Map(); trailC.forEach(c => (byName.get(c.nm) || byName.set(c.nm, []).get(c.nm)).push(c));
const destEnds = hikes.map(c => D[c.j].ll);
for (const [, list] of byName) list.sort((a, b) => a.m - a.on - (b.m - b.on) || b.on - a.on).slice(0, 2).forEach(c => { const end = NODES[c.ids[c.ids.length - 1]]; if (!destEnds.some(d => hav(d, end) < 150)) TR.push(c); });
// parks whose trails are unnamed and don't loop: walk out to the park's farthest trail point
const covered = new Set([...hikes, ...TR, ...LP].map(c => S[c.si].park).filter(Boolean)), PW = [];
S.forEach((s, si) => {
  const k = s.park; if (!k || covered.has(k) || k.diag > 15000) return;
  const { prev, real } = reach(s.node); let best = null;
  for (const [v, m] of real) if (m <= 3 * 1609.344 && (!best || m > best[1]) && parkAt(NODES[v]) === k) best = [v, m];
  if (!best || best[1] < 400) return; covered.add(k);
  PW.push({ si, nm: `${k.name} Trail`, m: best[1], ids: pathTo(prev, s.node, best[0]) });
});
hikes = hikes.map(c => ({ ...c, type: "dest" })).concat(TR.map(c => ({ ...c, type: "trail" })), PW.map(c => ({ ...c, type: "trail" })), LP.map(c => ({ ...c, type: "loop" })));
console.log(`${PW.length} park walks`);
// ---------- gaps: trails no hike uses yet; the biggest get an out-and-back from the nearest trailhead ----------
const GAP_MIN = 400, GAP_REACH = 4 * 1609.344, GAP_CAP = 2000, GAP_PER_START = 5;
const STREETY = /\b(street|st|ave|avenue|blvd|boulevard|avenida|calle|lane|ln|court|ct|place|pl|highway|hwy|sidewalk|walk of fame|promenade|boardwalk|pier|plaza|mall|parking)\b/i;
const UNOFFICIAL = /\b(unofficial|unmaintained|abandoned|closed|decommissioned|social trail|use trail|border patrol|service road|access road|sdg&e|ohv|atv|4x4|jeep|motorcycle)\b|^(blm|sv)\s?\d*\b/i;
const OHV_AREA = /vehicular recreation|\bohv\b|\bsvra\b|off[- ]highway/i;
const streetName = (n, e) => STREETY.test(n) || /^via\s/i.test(n) || UNOFFICIAL.test(n) || /\b(road|rd|drive|dr|way)\b/i.test(n) && !((EF.get(e) || 0) & 256);
const gapHikes = [], coverage = [];
{
  const N = NODES.length, used = new Set(), useIds = ids => { for (let i = 1; i < ids.length; i++) used.add(ek(ids[i - 1], ids[i])); };
  hikes.forEach(c => useIds(c.ids));
  const EA = [], EB = [], EM = []; for (let a = 0; a < N; a++) for (let k = 0; k < ADJ[a].length; k += 3) { const b = ADJ[a][k]; if (a < b) { EA.push(a); EB.push(b); EM.push(ADJ[a][k + 1]); } }
  // one search from every trailhead at once: the nearest trailhead (by trail) for every point, and the way back to it
  const dist = new Float64Array(N).fill(Infinity), par = new Int32Array(N).fill(-1), own = new Int32Array(N).fill(-1), h = [];
  const push = x => { h.push(x); let i = h.length - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const t = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return t; };
  S.forEach((s, si) => { if (dist[s.node] > 0) { dist[s.node] = 0; own[s.node] = si; push([0, s.node]); } });
  while (h.length) { const [d, u] = pop(); if (d > dist[u] || d > GAP_REACH) continue;
    const a = ADJ[u]; for (let k = 0; k < a.length; k += 3) { const v = a[k], nd = d + a[k + 1]; if (nd < dist[v]) { dist[v] = nd; par[v] = u; own[v] = own[u]; push([nd, v]); } } }
  const reachable = i => dist[EA[i]] <= GAP_REACH || dist[EB[i]] <= GAP_REACH;
  const sum = f => { let m = 0; for (let i = 0; i < EA.length; i++) if (f(i)) m += EM[i]; return m; };
  const isUsed = i => used.has(EA[i] + "_" + EB[i]);
  const totM = sum(() => true), reachM = sum(reachable), before = sum(i => reachable(i) && isUsed(i));
  const perStart = new Map();
  for (let pass = 0; pass < 3; pass++) {
    // stretches of unused trail: pieces joined where unused edges meet
    const P = new Int32Array(N); for (let i = 0; i < N; i++) P[i] = i; const fd = i => { while (P[i] !== i) i = P[i] = P[P[i]]; return i; };
    for (let i = 0; i < EA.length; i++) if (!isUsed(i) && reachable(i)) { const x = fd(EA[i]), y = fd(EB[i]); if (x !== y) P[x] = y; }
    const comp = new Map(); for (let i = 0; i < EA.length; i++) if (!isUsed(i) && reachable(i)) { const r = fd(EA[i]); const c = comp.get(r) || comp.set(r, { m: 0, nodes: new Set() }).get(r); c.m += EM[i]; c.nodes.add(EA[i]); c.nodes.add(EB[i]); }
    const list = [...comp.values()].filter(c => c.m >= GAP_MIN).sort((a, b) => b.m - a.m);
    for (const c of list) {
      if (gapHikes.length >= GAP_CAP) break;
      let far = -1; for (const v of c.nodes) if (dist[v] <= GAP_REACH && own[v] >= 0 && (far < 0 || dist[v] > dist[far])) far = v;
      if (far < 0 || dist[far] < MIN_ONE_WAY_M) continue;
      const si = own[far]; if ((perStart.get(si) || 0) >= GAP_PER_START) continue;
      const ids = []; for (let u = far; u >= 0; u = par[u]) { ids.push(u); if (u === S[si].node) break; } ids.reverse();
      let fresh = 0, m = 0, fire = 0; const nm = new Map();
      for (let i = 1; i < ids.length; i++) { const e = ek(ids[i - 1], ids[i]), d = hav(NODES[ids[i - 1]], NODES[ids[i]]); m += d; if ((EF.get(e) || 0) & 256) fire += d;
        if ((EF.get(e) || 0) & 512) { fresh = -1e9; break; }   // open to off-road vehicles: not a Scout hike
        if (!used.has(e)) { const n = NAME.get(e); if (n && streetName(n, e)) continue; fresh += d; if (n && !/^\d/.test(n)) nm.set(n, (nm.get(n) || 0) + d); } }
      if (fresh < GAP_MIN || fresh < 0.3 * m) continue;
      { const ar = areaAt(NODES[far]) || S[si].park; if (ar && OHV_AREA.test(ar.name) || S[si].park && OHV_AREA.test(S[si].park.name)) continue; }
      { const line = hav(S[si].ll, NODES[far]); if (line < 1200 && m > Math.max(3.5 * line, line + 1200)) continue; }   // the long way round: skip
      const top = [...nm].sort((a, b) => b[1] - a[1])[0], end = NODES[far];
      const nearD = D.filter(d => hav(d.ll, end) < 400).sort((a, b) => hav(a.ll, end) - hav(b.ll, end))[0], area = areaAt(end) || S[si].park;
      let name = top && top[1] >= 0.4 * fresh ? top[0] : nearD ? `Toward ${nearD.name}` : `${area ? area.name : "Unnamed"} ${fire > 0.6 * m ? "fire road" : "trail"}${top ? " via " + top[0] : ""}`;
      name = name[0].toUpperCase() + name.slice(1);
      gapHikes.push({ si, nm: name, m, ids, gap: 1 }); useIds(ids); perStart.set(si, (perStart.get(si) || 0) + 1);
    }
  }
  const after = sum(i => reachable(i) && isUsed(i));
  // what is still missing: named trails and areas with the most unused trail within reach of a trailhead
  const missNm = new Map(), missArea = new Map();
  for (let i = 0; i < EA.length; i++) { if (!reachable(i) || isUsed(i)) continue; const e = EA[i] + "_" + EB[i], n = NAME.get(e), mid = NODES[EA[i]];
    if (n && streetName(n, e)) continue;
    const k = areaAt(mid), an = k ? k.name : "(outside named parks)";
    missArea.set(an, (missArea.get(an) || 0) + EM[i]); if (n) { const key = n + " | " + an; missNm.set(key, (missNm.get(key) || 0) + EM[i]); } }
  const mi = m => (m / 1609.344).toFixed(1), pc = (a, b) => Math.round(100 * a / Math.max(1, b));
  coverage.push(`Trail coverage: ${mi(totM)} mi of trail in the network; ${mi(reachM)} mi within 4 trail miles of a trailhead.`,
    `Used by a hike: ${mi(before)} mi (${pc(before, reachM)}%) before gap hikes, ${mi(after)} mi (${pc(after, reachM)}%) after ${gapHikes.length} gap hikes.`, "",
    "Named trails with the most unused miles (within reach of a trailhead):", ...[...missNm].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, m]) => `- ${k}: ${mi(m)} mi`), "",
    "Areas with the most unused trail miles:", ...[...missArea].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, m]) => `- ${k}: ${mi(m)} mi`));
  console.log(coverage.slice(0, 2).join("\n"));
}
hikes = hikes.concat(gapHikes.map(c => ({ ...c, type: "trail" })));
console.log(`${hikes.length} hikes found (${TR.length} named trails, ${LP.length} loops)`);

// ---------- climb: sample the terrain along each route ----------
const tiles = new Map();
function decodePNG(buf) { // 8-bit RGB/RGBA, not interlaced (terrain tiles)
  let p = 8, w = 0, hgt = 0, ct = 0; const idat = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString("ascii", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); hgt = data.readUInt32BE(4); ct = data[9]; } else if (type === "IDAT") idat.push(data); else if (type === "IEND") break; p += 12 + len; }
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(hgt * stride);
  for (let y = 0; y < hgt; y++) { const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride;
    for (let x = 0; x < stride; x++) { const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o - stride + x] : 0, c = x >= bpp && y ? out[o - stride + x - bpp] : 0; let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = v & 255; } }
  return { w, h: hgt, bpp, px: out };
}
async function tile(x, y) {
  const k = x + "/" + y; if (tiles.has(k)) { const t = tiles.get(k); tiles.delete(k); tiles.set(k, t); return t; }
  if (tiles.size > 600) tiles.delete(tiles.keys().next().value);
  let t = null;
  for (let i = 0; i < 3 && !t; i++) { try { const r = await fetch(`${TERRAIN}/${TZ}/${x}/${y}.png`); if (r.ok) t = decodePNG(Buffer.from(await r.arrayBuffer())); } catch (e) {} if (!t) await sleep(500); }
  tiles.set(k, t); return t;
}
async function elev(ll) {
  const n = 2 ** TZ, fx = (ll[1] + 180) / 360 * n, lat = ll[0] * Math.PI / 180, fy = (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n;
  const t = await tile(Math.floor(fx), Math.floor(fy)); if (!t) return null;
  const px = Math.min(t.w - 1, Math.floor((fx % 1) * t.w)), py = Math.min(t.h - 1, Math.floor((fy % 1) * t.h)), o = (py * t.w + px) * t.bpp;
  return t.px[o] * 256 + t.px[o + 1] + t.px[o + 2] / 256 - 32768;
}
function climb(z) { // median-of-5 smoothing, then count only rises/falls bigger than 4 m
  const m = z.map((_, i) => { const w = z.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); return w[w.length >> 1]; });
  let up = 0, down = 0, ref = m[0];
  for (const v of m) { if (v - ref > 4) { up += v - ref; ref = v; } else if (ref - v > 4) { down += ref - v; ref = v; } }
  return [up, down, Math.max(...m)];
}
async function elevationFor(ll) {
  const pts = [ll[0]], at = [0]; let acc = 0, tot = 0;
  for (let i = 1; i < ll.length; i++) { const d = hav(ll[i - 1], ll[i]); acc += d; tot += d; if (acc >= 30) { pts.push(ll[i]); at.push(tot); acc = 0; } }
  pts.push(ll[ll.length - 1]); at.push(tot);
  const z = []; for (const p of pts) { const e = await elev(p); if (e == null) return null; z.push(e); }
  // profile every 100 m (feet), so the finder can show the climb for any turnaround point
  const m = z.map((_, i) => { const w = z.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); return w[w.length >> 1]; });
  const prof = []; for (let d = 0, j = 0; d <= tot; d += 100) { while (j < at.length - 1 && at[j + 1] <= d) j++; prof.push(Math.round(m[j] * 3.28084)); }
  return [...climb(z), prof];
}

// ---------- tidy, measure and write ----------
function simplify(p, tol) {
  if (p.length < 3) return p; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const st = [[0, p.length - 1]];
  const k = Math.cos(p[0][0] * Math.PI / 180), X = q => [q[1] * 111320 * k, q[0] * 110540];
  while (st.length) { const [a, b] = st.pop(), A = X(p[a]), B = X(p[b]), dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1; let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const P = X(p[i]), f = Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2)), d = Math.hypot(A[0] + dx * f - P[0], A[1] + dy * f - P[1]); if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return p.filter((_, i) => keep[i]);
}
function enc(pts) { let o = "", pl = 0, pn = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [a, b] of pts) { const la = Math.round(a * 1e5), lo = Math.round(b * 1e5); o += e(la - pl) + e(lo - pn); pl = la; pn = lo; } return o; }
const r5 = v => Math.round(v * 1e5) / 1e5;
function describe(c, ll, d, s) {
  // length-weighted trail tags
  let tot = 0, bikeY = 0, horseY = 0, dogY = 0, smooth = 0, bikeN = false, horseN = false, dogN = false, rough = 0, track = 0;
  for (let i = 1; i < c.ids.length; i++) { const a = c.ids[i - 1], b = c.ids[i], m = hav(NODES[a], NODES[b]), f = EF.get(ek(a, b)) || 0; tot += m;
    if (f & 1) bikeY += m; if (f & 2) bikeN = true; if (f & 4) horseY += m; if (f & 8) horseN = true; if (f & 16) dogY += m; if (f & 32) dogN = true; if (f & 64) smooth += m; if (f & 128) rough += m; if (f & 256) track += m; }
  // what the route passes: within 60 m of water or a beach, 100 m of a point
  const feats = new Set(), names = {}, at = {}; let acc = 0, along = 0, wild = false, np = false, sp = false, nf = false;
  for (let i = 0; i < ll.length; i++) {
    if (i) { const dd = hav(ll[i - 1], ll[i]); acc += dd; along += dd; } if (i && acc < 40 && i < ll.length - 1) continue; acc = 0;
    const gy = Math.floor(ll[i][0] / FCELL), gx = Math.floor(ll[i][1] / FCELL);
    for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 1; x <= gx + 1; x++) for (const q of FEAT.get(y + "," + x) || []) {
      if (feats.has(q[2]) || q[2] === "T") continue; const dm = hav(ll[i], q); if (dm < (/^[lrbx]$/.test(q[2]) ? 60 : 100)) { feats.add(q[2]); at[q[2]] = Math.round(along / 160.9) / 10; if (q[3]) names[q[2]] = q[3]; } }
  }
  for (let i = 0; i < ll.length; i += Math.max(1, Math.floor(ll.length / 12))) { const p = ll[i]; if (!wild && inKind(p, "wild")) wild = true; if (!np && inKind(p, "np")) np = true; if (!sp && inKind(p, "sp")) sp = true; if (!nf && inKind(p, "nf")) nf = true; }
  if (d.k === "falls") feats.add("w"); if (d.k === "view" || d.k === "peak") feats.add("v"); if (d.k === "camp") feats.add("e"); if (d.k === "cave") feats.add("c");
  const area = areaAt(s.ll) || areaAt(ll[ll.length >> 1]);
  if (nf) feats.add("o"); if (area && area.kind === "reserve") feats.add("x");
  if (s.park && s.park.kind === "park" && s.park.diag < 5000) feats.add("y");
  const a = [];
  if (!bikeN && !wild && !np && (bikeY > 0.5 * tot || track > 0.5 * tot) && smooth < 0.5 * tot && c.m >= 800) a.push("m");
  if (!horseN && !np && horseY > 0.5 * tot) a.push("h");
  if (dogN || np || (sp && dogY < 0.5 * tot)) a.push("n"); else if (dogY > 0.3 * tot || (nf && !wild) || (s.park && s.park.kind === "park")) a.push("d");
  if (feats.has("e") && (c.type === "dest" ? c.m * 2 >= 3 * 1609 : true)) a.push("k");
  if (feats.has("l")) a.push("f");
  if (feats.has("x") || feats.has("l")) a.push("b");
  const order = "wvlrbchixoeyq";
  // trailhead: restroom or water within 150 m of the start
  const th = {}; { const gy = Math.floor(s.ll[0] / FCELL), gx = Math.floor(s.ll[1] / FCELL);
    for (let y = gy - 1; y <= gy + 1; y++) for (let x = gx - 1; x <= gx + 1; x++) for (const q of FEAT.get(y + "," + x) || []) if (hav(s.ll, q) < 150) { if (q[2] === "T") th.t = 1; if (q[2] === "q") th.q = 1; } }
  const fm = {}; for (const k of Object.keys(at)) if (/^[wlrbchieq]$/.test(k) && at[k] > 0.05) fm[k] = at[k];
  return { fm: Object.keys(fm).length ? fm : undefined, fn: names.q || names.w ? { q: names.q, w: names.w } : undefined, fr: tot ? Math.round(100 * track / tot) || undefined : undefined, th: Object.keys(th).length ? th : undefined,
    f: [...feats].filter(x => x !== "q").sort((x, y) => order.indexOf(x) - order.indexOf(y)).join("") || undefined, a: a.join("") || undefined, ar: area && area.name !== (s.park && s.park.name) ? area.name : undefined, _smooth: tot > 0 && smooth > 0.9 * tot && rough < 0.05 * tot };
}
function encNums(a) { let o = "", prev = 0; for (const n of a) { let v = n - prev; prev = n; v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } o += String.fromCharCode(v + 63); } return o; }
let done = 0, noElev = 0;
hikes.sort((a, b) => Math.round(S[a.si].ll[0] * 20) - Math.round(S[b.si].ll[0] * 20) || S[a.si].ll[1] - S[b.si].ll[1]);
const out = [];
for (const c of hikes) {
  const s = S[c.si], ll = c.ids.map(i => NODES[i]);
  const d = c.type === "dest" ? D[c.j] : { ll: ll[ll.length - 1], name: c.nm || "", k: c.type };
  // the trail the hike mostly follows
  const len = new Map(); for (let i = 1; i < c.ids.length; i++) { const a = c.ids[i - 1], b = c.ids[i], nm = NAME.get(a < b ? a + "_" + b : b + "_" + a); if (nm) len.set(nm, (len.get(nm) || 0) + hav(NODES[a], NODES[b])); }
  const via = [...len.entries()].sort((a, b) => b[1] - a[1])[0];
  const tags = describe(c, ll, d, s);
  let up = null, down = null, high = null, prof = null;
  if (!NO_ELEV) { const e = await elevationFor(ll); if (e) [up, down, high, prof] = e; else noElev++; }
  const loop = c.type === "loop", mi = c.m / 1609.344, rtMi = loop ? mi : 2 * mi, rtGainFt = up != null ? (loop ? up : up + down) * 3.28084 : null;
  const rating = rtGainFt != null ? Math.round(Math.sqrt(rtGainFt * 2 * rtMi)) : null;
  let first = ""; for (let i = 1; i < c.ids.length && !first; i++) { const a = c.ids[i - 1], b = c.ids[i]; first = NAME.get(a < b ? a + "_" + b : b + "_" + a) || ""; }
  const startName = s.name.trim() || (first ? `${first} trailhead` : "Unnamed trailhead");
  let destName = /^\d+$/.test(d.name) ? `${d.k === "peak" ? "Peak" : "Point"} ${d.name}` : d.name;
  const parkName = s.park ? s.park.name : "";
  if (loop) { const top = [...len.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]).filter(n => !/^\d/.test(n)).slice(0, 2);
    destName = parkName && s.park.diag < 15000 ? `${parkName} Loop` : top.length ? `${top.join(" and ")} Loop` : `${startName} Loop`; }
  let w; if (loop) { w = []; let acc = 0, want = [0.25, 0.5, 0.75].map(f => f * c.m); for (let i = 1; i < ll.length && want.length; i++) { acc += hav(ll[i - 1], ll[i]); if (acc >= want[0]) { w.push([r5(ll[i][0]), r5(ll[i][1])]); want.shift(); } } }
  out.push({ id: (s.tb || key(s.ll)) + "|" + c.type + "|" + destName + "|" + Math.round(c.m / 100), n: destName, k: d.k, s: startName, tb: s.tb || undefined, pk: parkName || undefined, lp: loop ? 1 : undefined, w,
    sl: [r5(s.ll[0]), r5(s.ll[1])], dl: [r5(d.ll[0]), r5(d.ll[1])],
    mi: Math.round(mi * 10) / 10, up: up != null ? Math.round(up * 3.28084) : undefined, dn: down != null ? Math.round(down * 3.28084) : undefined, hi: high != null ? Math.round(high * 3.28084) : undefined,
    r: rating ?? undefined, via: via ? via[0] : undefined, tn: [...len.entries()].sort((x, y) => y[1] - x[1]).map(e => e[0]).slice(0, 8), p: enc(simplify(ll, 8)), e: prof ? encNums(prof) : undefined, am: d.am, us: d.usgs || undefined, ...tags });
  { const h = out[out.length - 1], g = h.up == null ? null : loop ? h.up : h.up + h.dn;
    // stroller / wheelchair: nearly all smooth, no steps, gentle
    if (tags._smooth && (g == null || g / Math.max(rtMi, 0.3) < 150)) h.a = (h.a || "") + "s"; delete h._smooth;
    if (!h.a) delete h.a; }
  if (++done % 250 === 0) console.log(`  ${done}/${hikes.length} measured`);
}
{ const keep = []; for (const h of out) { if (h.lp && keep.some(o => o.lp && o.n === h.n && Math.abs(o.mi - h.mi) < 0.2 && Math.abs(o.sl[0] - h.sl[0]) + Math.abs(o.sl[1] - h.sl[1]) < 0.03)) continue; keep.push(h); } out.length = 0; out.push(...keep); }
{ const cnt = new Map(); out.forEach(h => h.lp && cnt.set(h.n, (cnt.get(h.n) || 0) + 1)); out.forEach(h => { if (h.lp && cnt.get(h.n) > 1) h.n += ` (${h.mi} mi)`; }); }
if (process.env.HM_DEBUG) {
  const rx = new RegExp(process.env.HM_DEBUG, "i"), rep = [];
  for (const k of PARKS) if (rx.test(k.name)) rep.push(`PARK ${k.name} | kind ${k.kind} | ${Math.round(k.diag)} m across | starts in it ${S.filter(s => s.park === k).length} | hikes from it ${out.filter(h => h.pk === k.name).length} | trail points in it ${NODES.filter((ll, i) => i % 7 === 0 && ll[0] >= k.bb[0] && ll[0] <= k.bb[2] && ll[1] >= k.bb[1] && ll[1] <= k.bb[3] && k.rings.some(r => inRing(ll, r))).length * 7}`);
  for (const p of points) if (p.t.name && rx.test(p.t.name)) { const n = nearest(p.ll, 5000); rep.push(`PLACE ${p.t.name} | ${Object.entries(p.t).filter(([k]) => /^(natural|tourism|leisure|amenity|highway|waterway)$/.test(k)).map(e => e.join("=")).join(",")} | nearest trail ${n ? Math.round(n.d) + " m" : ">5 km"} | in park ${parkAt(p.ll)?.name || "-"} | hikes to it ${out.filter(h => h.n === p.t.name).length}`); }
  for (const [nm, ll] of [["Switzer", [34.2635, -118.1460]], ["Islip Saddle", [34.3530, -117.8530]], ["Eaton Canyon", [34.1786, -118.0965]]]) rep.push(`AREA at ${nm}: ${PARKS.filter(k => ll[0] >= k.bb[0] && ll[0] <= k.bb[2] && ll[1] >= k.bb[1] && ll[1] <= k.bb[3] && k.rings.some(r => inRing(ll, r))).map(k => `${k.name} (${k.kind}, ${Math.round(k.diag / 1000)} km)`).join("; ") || "none"} -> ${areaAt(ll)?.name || "none"}`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(path.join(path.dirname(OUT), "debug.txt"), rep.join("\n") + "\n"); console.log(rep.join("\n"));
}
// short, stable ids
const idOf = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
out.forEach(h => h.id = idOf(h.id));
// check every hike: drop ones that can't be right, flag ones that need a look, write a report
{ const r = checkHikes(out); out.length = 0; out.push(...r.hikes);
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(path.join(path.dirname(OUT), "check.txt"), r.report + "\n");
  fs.writeFileSync(path.join(path.dirname(OUT), "coverage.txt"), coverage.join("\n") + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Missing hikes check\n" + coverage.map(l => l.startsWith("-") || !l ? l : "**" + l + "**").join("\n") + "\n"); console.log(r.report);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## Hike list check\n\n```\n" + r.report + "\n```\n"); }
out.sort((a, b) => a.n.localeCompare(b.n) || a.mi - b.mi);
const tb = TB.map(t => ({ tb: t.id, n: t.name, s: t.at, sl: [r5(t.ll[0]), r5(t.ll[1])], trip: 1 }));
// one small file per 0.25° square (by start point), so a phone only loads the squares near the search
const CELLD = 0.25, cellOf = ll => Math.floor(ll[0] / CELLD) + "_" + Math.floor(ll[1] / CELLD), cells = new Map();
out.forEach(h => { const c = cellOf(h.sl); (cells.get(c) || cells.set(c, []).get(c)).push(h); });
const CDIR = path.join(path.dirname(OUT), path.basename(OUT, ".json"));
fs.rmSync(CDIR, { recursive: true, force: true }); fs.mkdirSync(CDIR, { recursive: true });
for (const [c, list] of cells) fs.writeFileSync(path.join(CDIR, c + ".json"), "[\n" + list.map(h => JSON.stringify(h)).join(",\n") + "\n]\n");
const outLines = ["{", `"built":"${new Date().toISOString().slice(0, 10)}","count":${out.length},"cell":${CELLD},"dir":${JSON.stringify(path.basename(CDIR))},`,
  `"credit":"Trails, trailheads, parks and places © OpenStreetMap contributors (ODbL). Climb from AWS Terrain Tiles. Routes are computer-planned: check them before you go.",`,
  `"cells":${JSON.stringify(Object.fromEntries([...cells].map(([c, l]) => [c, l.length]).sort()))},`,
  `"trips":[`, tb.map(t => JSON.stringify(t)).join(",\n"), `]}`];
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, outLines.join("\n") + "\n");
const kb = [...cells.keys()].reduce((a, c) => a + fs.statSync(path.join(CDIR, c + ".json")).size, 0) / 1024;
console.log(`wrote ${out.length} hikes in ${cells.size} squares (${Math.round(kb)} KB, biggest ${Math.round(Math.max(...[...cells.keys()].map(c => fs.statSync(path.join(CDIR, c + ".json")).size)) / 1024)} KB) + ${tb.length} Trailbook trips to ${OUT}${noElev ? `; ${noElev} without climb (terrain tiles unreachable)` : ""}`);
