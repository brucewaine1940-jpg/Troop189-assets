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
const ways = [], points = [];
const trailTags = t => /^(path|footway|track|bridleway|steps)$/.test(t.highway) && !/^(sidewalk|crossing|traffic_island|access_aisle)$/.test(t.footway || "") && t.access !== "private" && t.foot !== "no";
function centroid(rings) { let a = 0, b = 0, n = 0; for (const r of rings) for (const p of r) { a += p[0]; b += p[1]; n++; } return n ? [a / n, b / n] : null; }
const lines = async function* (file) { for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) { const s = line.replace(/^\x1e/, "").trim(); if (!s) continue; try { yield JSON.parse(s); } catch (e) {} } };
if (args.geojsonseq) {
  // pass 1: points (trailheads, destinations); pass 2: only the trail lines near a trailhead, so the whole region fits in memory
  for await (const f of lines(args.geojsonseq)) {
    const t = f.properties || {}, g = f.geometry; if (!g || t.highway && t.highway !== "trailhead") continue;
    if (g.type === "Point") points.push({ ll: [g.coordinates[1], g.coordinates[0]], t });
    else if (g.type === "Polygon" || g.type === "MultiPolygon") { const rings = g.type === "Polygon" ? g.coordinates : g.coordinates.flat(); const c = centroid(rings.map(r => r.map(p => [p[1], p[0]]))); if (c) points.push({ ll: c, t }); }
  }
  const near = new Set(), C = 0.1; // ~10 km cells around every trailhead and Trailbook start
  const mark = ll => { const y = Math.floor(ll[0] / C), x = Math.floor(ll[1] / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add((y + a) + "," + (x + b)); };
  points.filter(p => p.t.highway === "trailhead").forEach(p => mark(p.ll)); TBSTARTS().forEach(mark);
  const keepLine = ll => ll.some(q => near.has(Math.floor(q[0] / C) + "," + Math.floor(q[1] / C)));
  for await (const f of lines(args.geojsonseq)) {
    const t = f.properties || {}, g = f.geometry; if (!g || !t.highway || !trailTags(t)) continue;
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
      else if (e.tags && (e.lat != null || e.center)) points.push({ ll: e.lat != null ? [e.lat, e.lon] : [e.center.lat, e.center.lon], t: e.tags });
    }
  }
}
console.log(`${ways.length} trail lines, ${points.length} points`);

// ---------- the trail network (junctions wherever lines share a point) ----------
const kindOf = t => t.highway === "track" ? "f" : "t";
const NODES = [], IDX = new Map(), ADJ = [];
const nodeId = ll => { const k = key(ll); let i = IDX.get(k); if (i == null) { i = NODES.length; NODES.push(ll); IDX.set(k, i); ADJ.push([]); } return i; };
const NAME = new Map(); // edge -> trail name
for (const w of ways) {
  if (w.ll.length < 2) continue;
  const k = kindOf(w.t), nm = w.t.name || w.t.ref || "";
  for (let i = 1; i < w.ll.length; i++) {
    const a = nodeId(w.ll[i - 1]), b = nodeId(w.ll[i]); if (a === b) continue;
    const d = hav(w.ll[i - 1], w.ll[i]), c = d * (k === "f" ? 1.15 : 1);
    ADJ[a].push(b, d, c); ADJ[b].push(a, d, c);
    if (nm) NAME.set(a < b ? a + "_" + b : b + "_" + a, nm);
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

// ---------- starts and destinations ----------
const DEST = t => t.waterway === "waterfall" ? "falls" : t.natural === "peak" ? "peak" : t.tourism === "camp_site" || t.tourism === "wilderness_hut" ? "camp" : t.tourism === "viewpoint" ? "view" : t.natural === "spring" ? "water" : t.natural === "saddle" ? "saddle" : null;
const starts = [], dests = [];
for (const p of points) {
  const t = p.t;
  if (t.highway === "trailhead") { const n = nearest(p.ll, SNAP_START_M); if (n) starts.push({ ll: p.ll, node: n.i, name: t.name || "", tb: null }); }
  const k = DEST(t);
  if (k && t.name && !/^(private|no)$/.test(t.access || "")) { const n = nearest(p.ll, SNAP_DEST_M); if (n) dests.push({ ll: p.ll, node: n.i, name: t.name, k, ele: parseFloat(t.ele) || null }); }
}
// Trailbook start points (named, and marked as Trailbook picks)
TBSTARTS(); const TB = TBL;
for (const t of TB) { const n = nearest(t.ll, 400); if (n) starts.push({ ll: t.ll, node: n.i, name: t.at, tb: t.id }); }
// merge starts that are the same place (keep the Trailbook / named one)
starts.sort((a, b) => (b.tb ? 2 : 0) + (b.name ? 1 : 0) - ((a.tb ? 2 : 0) + (a.name ? 1 : 0)));
const S = []; for (const s of starts) if (!S.some(o => hav(o.ll, s.ll) < MERGE_START_M)) S.push(s);
const D = []; for (const d of dests) if (!D.some(o => o.name === d.name && hav(o.ll, d.ll) < 500)) D.push(d);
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
  return { found, prev };
}
const pathTo = (prev, src, dst) => { const o = []; for (let u = dst; u !== undefined; u = prev.get(u)) { o.push(u); if (u === src) break; } return o.reverse(); };
const cands = [];
S.forEach((s, si) => {
  const { found, prev } = reach(s.node);
  found.filter(([j, m]) => m >= MIN_ONE_WAY_M && hav(s.ll, D[j].ll) > 250).sort((a, b) => a[1] - b[1]).slice(0, PER_START)
    .forEach(([j, m]) => cands.push({ si, j, m, ids: pathTo(prev, s.node, D[j].node) }));
});
// each destination keeps its few shortest starts
const byDest = new Map(); cands.forEach(c => (byDest.get(c.j) || byDest.set(c.j, []).get(c.j)).push(c));
let hikes = [];
for (const [, list] of byDest) list.sort((a, b) => a.m - b.m).slice(0, PER_DEST).forEach(c => hikes.push(c));
console.log(`${hikes.length} hikes found`);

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
  const pts = [ll[0]]; let acc = 0;
  for (let i = 1; i < ll.length; i++) { acc += hav(ll[i - 1], ll[i]); if (acc >= 30) { pts.push(ll[i]); acc = 0; } }
  pts.push(ll[ll.length - 1]);
  const z = []; for (const p of pts) { const e = await elev(p); if (e == null) return null; z.push(e); }
  return climb(z);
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
let done = 0, noElev = 0;
hikes.sort((a, b) => Math.round(S[a.si].ll[0] * 20) - Math.round(S[b.si].ll[0] * 20) || S[a.si].ll[1] - S[b.si].ll[1]);
const out = [];
for (const c of hikes) {
  const s = S[c.si], d = D[c.j], ll = c.ids.map(i => NODES[i]);
  // the trail the hike mostly follows
  const len = new Map(); for (let i = 1; i < c.ids.length; i++) { const a = c.ids[i - 1], b = c.ids[i], nm = NAME.get(a < b ? a + "_" + b : b + "_" + a); if (nm) len.set(nm, (len.get(nm) || 0) + hav(NODES[a], NODES[b])); }
  const via = [...len.entries()].sort((a, b) => b[1] - a[1])[0];
  let up = null, down = null, high = null;
  if (!NO_ELEV) { const e = await elevationFor(ll); if (e) [up, down, high] = e; else noElev++; }
  const mi = c.m / 1609.344, rtMi = 2 * mi, rtGainFt = up != null ? (up + down) * 3.28084 : null;
  const rating = rtGainFt != null ? Math.round(Math.sqrt(rtGainFt * 2 * rtMi)) : null;
  let first = ""; for (let i = 1; i < c.ids.length && !first; i++) { const a = c.ids[i - 1], b = c.ids[i]; first = NAME.get(a < b ? a + "_" + b : b + "_" + a) || ""; }
  const startName = s.name.trim() || (first ? `${first} trailhead` : "Unnamed trailhead");
  const destName = /^\d+$/.test(d.name) ? `${d.k === "peak" ? "Peak" : "Point"} ${d.name}` : d.name;
  out.push({ id: (s.tb || key(s.ll)) + "|" + d.name, n: destName, k: d.k, s: startName, tb: s.tb || undefined, sl: [r5(s.ll[0]), r5(s.ll[1])], dl: [r5(d.ll[0]), r5(d.ll[1])],
    mi: Math.round(mi * 10) / 10, up: up != null ? Math.round(up * 3.28084) : undefined, dn: down != null ? Math.round(down * 3.28084) : undefined, hi: high != null ? Math.round(high * 3.28084) : undefined,
    r: rating ?? undefined, via: via ? via[0] : undefined, p: enc(simplify(ll, 8)) });
  if (++done % 250 === 0) console.log(`  ${done}/${hikes.length} measured`);
}
// short, stable ids
const idOf = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
out.forEach(h => h.id = idOf(h.id));
out.sort((a, b) => a.n.localeCompare(b.n) || a.mi - b.mi);
const tb = TB.map(t => ({ tb: t.id, n: t.name, s: t.at, sl: [r5(t.ll[0]), r5(t.ll[1])], trip: 1 }));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const outLines = ["{", `"built":"${new Date().toISOString().slice(0, 10)}","count":${out.length},`,
  `"credit":"Trails, trailheads and places © OpenStreetMap contributors (ODbL). Climb from AWS Terrain Tiles. Routes are computer-planned: check them before you go.",`,
  `"trips":[`, tb.map(t => JSON.stringify(t)).join(",\n"), `],`, `"hikes":[`, out.map(h => JSON.stringify(h)).join(",\n"), `]}`];
fs.writeFileSync(OUT, outLines.join("\n") + "\n");
console.log(`wrote ${out.length} hikes + ${tb.length} Trailbook trips to ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} KB)${noElev ? `; ${noElev} without climb (terrain tiles unreachable)` : ""}`);
