// Hike Master: official campground details from Recreation.gov (RIDB API), for the weekly hike list.
// Needs the free RIDB key as the GitHub secret RIDB_API_KEY (same key as the Scout Event Finder).
// Writes hikes/ridb-camps.json: name, location, short official description, main photo, booking link.
// Without a key it does nothing and the hike list uses OpenStreetMap camp details only.
import fs from "node:fs";
const KEY = process.env.RIDB_API_KEY, OUT = process.argv[2] || "hikes/ridb-camps.json";
if (!KEY) { console.log("RIDB_API_KEY not set: Recreation.gov campground details skipped."); process.exit(0); }
const API = "https://ridb.recreation.gov/api/v1";
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(path, params) {
  const u = new URL(API + "/" + path); for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  for (let i = 0; i < 5; i++) {
    const r = await fetch(u, { headers: { apikey: KEY, Accept: "application/json", "User-Agent": "HikeMaster/1.0 (volunteer Scout leader project)" } });
    if (r.status === 429) { await sleep(5000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`${r.status} ${path}`); return r.json();
  }
  throw new Error("rate limited: " + path);
}
// the part of the official description that describes the place: the "Overview" (or About / Natural Features)
// section, without app-download notices, road alerts and booking rules
const BOILER = /\b(download|the app|app store|google play|alert|currently closed|is closed|road (is|conditions?)|poor condition|4 ?w(heel|d)|high clearance|check[- ]in|check[- ]out|reservations? (are|is|must)|cancellation|booking window|recreation\.gov|www\.|http|cell (service|phone)|wifi|no refunds?)\b/i;
function describePlace(html) {
  const parts = String(html || "").split(/<h[1-6][^>]*>/i).map(p => { const m = p.match(/^([\s\S]*?)<\/h[1-6]>([\s\S]*)$/i); return m ? { h: clean(m[1]), t: clean(m[2]) } : { h: "", t: clean(p) }; });
  const pick = parts.find(p => /overview|about|natural features|description/i.test(p.h)) || parts.find(p => p.t.length > 80) || parts[0] || { t: "" };
  const sents = pick.t.split(/(?<=[.!?])\s+/).filter(x => x.length > 20 && !BOILER.test(x));
  let d = ""; for (const x of sents) { if ((d + " " + x).length > 320) break; d = (d + " " + x).trim(); }
  return d || undefined;
}
const clean = t => String(t || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
// Southern California and a bit beyond (same reach as the hike list)
const inBox = (la, lo) => la > 32.4 && la < 36.0 && lo > -121.6 && lo < -114.0;
const out = []; let off = 0, total = 1;
while (off < total) {
  const j = await get("facilities", { state: "CA", full: "true", limit: 50, offset: off });
  const rows = j.RECDATA || []; total = +((j.METADATA || {}).RESULTS || {}).TOTAL_COUNT || 0; off += rows.length; if (!rows.length) break;
  for (const f of rows) {
    const la = +f.FacilityLatitude, lo = +f.FacilityLongitude;
    if (!la || !lo || !inBox(la, lo) || !/camp/i.test(f.FacilityTypeDescription || "")) continue;
    const media = (f.MEDIA || []).filter(m => m.MediaType === "Image" && m.URL), ph = (media.find(m => m.IsPrimary) || media[0] || {}).URL;
    const d = describePlace(f.FacilityDescription) || "";
    const tc = n => n === n.toUpperCase() ? n.toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()) : n;
    out.push({ id: f.FacilityID, n: tc(clean(f.FacilityName)), ll: [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5],
      d: d || undefined, ph: ph || undefined,
      url: `https://www.recreation.gov/camping/campgrounds/${f.FacilityID}`, res: f.Reservable ? 1 : 0,
      phone: f.FacilityPhone || undefined, ada: /^Y/i.test(f.FacilityAdaAccess || "") ? 1 : undefined });
  }
  await sleep(1300);
}
fs.writeFileSync(OUT, "[\n" + out.map(c => JSON.stringify(c)).join(",\n") + "\n]\n");
console.log(`${out.length} Recreation.gov campgrounds saved to ${OUT}`);
