// Hike Master: approved trail suggestions from leaders, for the Find a hike map.
// Reads the "Approved" tab of the sheet "Hike Master - Trail Suggestions" (published to the web as CSV) and writes
// hikes/suggestions.json. The trailhead comes from the Google Maps link in the form (short links are followed).
// Each suggestion is checked against the hike list: if a hike with a matching name starts within 1.5 km, it's marked
// as "already in Find a hike" so Bruce can point the leader to it. Names are never saved, only the unit.
// Set the published CSV link in TRAIL_SUGGESTIONS_CSV (workflow) or below.
import fs from "node:fs";
const CSV = process.env.TRAIL_SUGGESTIONS_CSV || "";
const OUT = process.argv[2] || "hikes/suggestions.json";
if (!CSV) { console.log("No trail suggestions sheet linked yet."); process.exit(0); }

function parseCSV(t) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const COLS = { name: /trail or hike name|hike name|trail name/i, start: /where it starts|google maps|trailhead/i, to: /where it goes/i, mi: /how long|miles/i,
  kind: /kind of hike/i, good: /good for/i, season: /time of year|season/i, why: /why/i, url: /official/i, unit: /unit/i, approved: /approved/i };
const clean = s => String(s || "").replace(/\s+/g, " ").trim();
const unitOf = s => { const m = String(s || "").match(/\b(pack|troop|crew|ship|post)\s*#?\s*(\d{1,4})\b/i); return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : ""; };
const safeUrl = s => { try { const u = new URL(clean(s)); return u.protocol === "https:" ? u.href : ""; } catch (e) { return ""; } };
const inSoCal = ([la, lo]) => la > 32 && la < 36.5 && lo > -121.5 && lo < -114;
// a point from a Google Maps link or typed coordinates: "!3d34.2!4d-118.1", "@34.2,-118.1", "q=34.2,-118.1", "34.2, -118.1"
function pointIn(s) {
  s = decodeURIComponent(String(s || ""));
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:q|query|ll|destination|daddr)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /(-?\d{2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/];
  for (const rx of pats) { const m = s.match(rx); if (m) { const p = [+m[1], +m[2]]; if (inSoCal(p)) return p; } }
  return null;
}
async function locate(s) {
  let p = pointIn(s); if (p) return p;
  let u = (String(s).match(/https:\/\/\S+/) || [])[0]; if (!u) return null;
  for (let k = 0; k < 5 && u; k++) { // short links (maps.app.goo.gl) redirect to the full link with the coordinates
    if (!/^https:\/\/(maps\.app\.goo\.gl|goo\.gl|(www\.)?google\.[a-z.]+|maps\.google\.[a-z.]+)\//.test(u)) return null;
    try {
      const r = await fetch(u, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (Hike Master trail suggestions)" } });
      const loc = r.headers.get("location"); if (loc) { p = pointIn(loc); if (p) return p; u = new URL(loc, u).href; continue; }
      p = pointIn(await r.text()); return p;
    } catch (e) { return null; }
  }
  return null;
}
const hav = (a, b) => { const R = 6371008.8, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dn = (b[1] - a[1]) * t, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const GENERIC = new Set("trail trails trailhead loop hike path the to and of via from canyon creek park peak falls road fire mount mt north south east west upper lower old new".split(" "));
const words = s => new Set(String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 2 && !GENERIC.has(w)));
function alreadyThere(sg) {
  let idx; try { idx = JSON.parse(fs.readFileSync("hikes/socal.json", "utf8")); } catch (e) { return null; }
  const W = words(sg.n + " " + (sg.to || "")); if (!W.size) return null;
  const c = idx.cell || 0.25, [la, lo] = sg.ll, out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const f = `hikes/${idx.dir}/${Math.floor(la / c) + dy}_${Math.floor(lo / c) + dx}.json`;
    if (!fs.existsSync(f)) continue;
    for (const h of JSON.parse(fs.readFileSync(f, "utf8"))) {
      if (hav(sg.ll, h.sl) > 1500) continue;
      const H = words([h.n, h.via, ...(h.tn || [])].join(" "));
      if ([...W].some(w => H.has(w))) { const N = words(h.n); out.push({ id: h.id, n: h.n, s: h.s, sc: [...W].filter(w => N.has(w)).length * 10 - hav(sg.ll, h.sl) / 1000 }); }
    }
  }
  return out.length ? out.sort((a, b) => b.sc - a.sc).slice(0, 3).map(({ sc, ...d }) => d) : null;
}

const r = await fetch(CSV, { redirect: "follow" });
if (!r.ok) { console.log(`Trail suggestions sheet answered ${r.status}; not refreshed tonight.`); process.exit(0); }
const rows = parseCSV(await r.text());
if (!rows.length) { console.log("Trail suggestions sheet is empty."); process.exit(0); }
const head = rows[0].map(clean), col = {};
for (const [k, rx] of Object.entries(COLS)) { const i = head.findIndex((h, j) => rx.test(h) && !Object.values(col).includes(j)); if (i >= 0) col[k] = i; }
console.log("Columns found:", Object.fromEntries(Object.entries(col).map(([k, i]) => [k, head[i]])));
const list = [], report = [];
for (const row of rows.slice(1)) {
  const g = k => col[k] != null ? clean(row[col[k]]) : "";
  if (col.approved != null && !/^y/i.test(g("approved"))) continue;
  const n = g("name").slice(0, 100); if (!n) continue;
  const ll = await locate(g("start"));
  if (!ll) { report.push(`⚠ "${n}": couldn't find a Southern California spot in the map link (${g("start").slice(0, 80)})`); continue; }
  const sg = { n, ll: ll.map(v => +v.toFixed(5)), to: g("to").slice(0, 100), mi: parseFloat(g("mi")) || undefined, kind: g("kind"), good: g("good"), season: g("season"),
    why: g("why").slice(0, 400), url: safeUrl(g("url")), unit: unitOf(g("unit")) };
  for (const k of Object.keys(sg)) if (sg[k] === "" || sg[k] === undefined) delete sg[k];
  const dup = alreadyThere(sg);
  if (dup) { sg.dup = dup; report.push(`ℹ "${n}" may already be in Find a hike: ${dup.map(d => `${d.n} from ${d.s} (Hike ID ${d.id})`).join("; ")}`); }
  else report.push(`✓ "${n}" added to the map at ${sg.ll.join(", ")}`);
  list.push(sg);
}
fs.writeFileSync(OUT, JSON.stringify({ built: new Date().toISOString().slice(0, 10), list }) + "\n");
console.log(`${list.length} approved trail suggestions saved to ${OUT}`); report.forEach(l => console.log(l));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Trail suggestions\n${list.length} approved\n\n${report.map(l => "- " + l).join("\n")}\n`);
