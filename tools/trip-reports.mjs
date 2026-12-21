// Hike Master: approved leader trip reports, for the hike cards.
// Reads the "Approved" tab of the sheet "Hike Master - Trip Reports" (published to the web as CSV: only
// reports marked "yes" are in it) and writes hikes/reports.json, grouped by Hike ID.
// Columns are found by their wording, so renaming a question slightly doesn't break it.
// Privacy: names are never written out; only the unit ("a leader from Pack 123"), if one is given.
import fs from "node:fs";
const CSV = process.env.TRIP_REPORTS_CSV || "https://docs.google.com/spreadsheets/d/e/2PACX-1vT61bc-JEgUNjoLG3wcjioOo1lvuwpjyJX2Vlb5dKoReKCOZF-KnHEUFe0aJ8YNbUthSXlQwJTFkLFZ/pub?gid=67699471&single=true&output=csv";
const OUT = process.argv[2] || "hikes/reports.json";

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
// which column holds what, by the words in its header (first match wins, so order matters)
const COLS = {
  id: /hike\s*id/i, hike: /^\s*hike\s*\*?\s*$|^hike\b(?!.*id)/i, date: /date|when did you/i, group: /who was in|group/i, good: /good for/i,
  water: /water/i, shade: /shade/i, watch: /watch out|hazard/i, rest: /restroom|bathroom|toilet/i, parking: /parking/i,
  cell: /cell|signal/i, carrier: /carrier/i, best: /best part|highlight/i, know: /one thing|know before/i, who: /your name|unit/i, photo: /photo/i, approved: /approved/i
};
const clean = s => String(s || "").replace(/\s+/g, " ").trim();
const unitOf = s => { const m = String(s || "").match(/\b(pack|troop|crew|ship|post)\s*#?\s*(\d{1,4})\b/i); return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : ""; };
const dateOf = s => { const d = new Date(s); return isNaN(d) ? clean(s) : d.toISOString().slice(0, 10); };
const safeUrl = s => { try { const u = new URL(clean(s)); return /^https:$/.test(u.protocol) ? u.href : ""; } catch (e) { return ""; } };

const r = await fetch(CSV, { redirect: "follow" });
if (!r.ok) { console.log(`Trip reports sheet answered ${r.status}; reports not refreshed tonight.`); process.exit(0); }
const rows = parseCSV(await r.text());
if (rows.length < 1) { console.log("Trip reports sheet is empty."); process.exit(0); }
const head = rows[0].map(clean), col = {};
for (const [k, rx] of Object.entries(COLS)) { const i = head.findIndex((h, j) => rx.test(h) && !Object.values(col).includes(j) && !(k === "water" && /carrier/i.test(h))); if (i >= 0) col[k] = i; }
// the carrier question also says "cell" sometimes: keep them apart
if (col.carrier != null && col.cell === col.carrier) delete col.cell;
console.log("Columns found:", Object.fromEntries(Object.entries(col).map(([k, i]) => [k, head[i]])));
const by = {};
for (const row of rows.slice(1)) {
  const g = k => col[k] != null ? clean(row[col[k]]) : "";
  if (col.approved != null && !/^y/i.test(g("approved"))) continue; // only approved (the tab already filters; belt and braces)
  const id = g("id").replace(/\s+cut\s+[\d.]+$/i, ""), hike = g("hike");
  if (!id && !hike) continue;
  const rep = { d: dateOf(g("date")), grp: g("group"), good: g("good"), water: g("water"), shade: g("shade"), watch: g("watch"), rest: g("rest"),
    park: g("parking"), cell: g("cell"), car: g("carrier"), best: g("best").slice(0, 200), know: g("know").slice(0, 300), unit: unitOf(g("who")), photo: safeUrl(g("photo")), hike };
  for (const k of Object.keys(rep)) if (!rep[k]) delete rep[k];
  const key = id || "name:" + hike.toLowerCase();
  (by[key] = by[key] || []).push(rep);
}
for (const k of Object.keys(by)) by[k].sort((a, b) => String(b.d).localeCompare(String(a.d)));
fs.writeFileSync(OUT, JSON.stringify({ built: new Date().toISOString().slice(0, 10), reports: by }, null, 0) + "\n");
console.log(`${Object.values(by).reduce((n, l) => n + l.length, 0)} approved reports for ${Object.keys(by).length} hikes saved to ${OUT}`);
