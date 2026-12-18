// Trailbook nightly health check
// ------------------------------------------------------------
// Reads trailbook-data.js, checks every source link, pulls official
// National Park Service closure alerts and Forest Service alert lists
// for the forests in the Trailbook, flags closures not re-checked in 3 months,
// compares with last night, and writes a short report ONLY when
// something changed. GitHub Actions turns that report into an issue,
// and GitHub emails it to you.
//
// Run locally:  NPS_API_KEY=xxxx node tools/trailbook-health.mjs
// Files it uses:
//   trailbook-data.js            (read)
//   health/state.json            (read + write: last night's results)
//   health/report.md             (written only when there is news)
// ------------------------------------------------------------
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";

// TRAILBOOK_DIR: folder holding trailbook-data.js, trailbook.html and pack.html (default: here)
// HEALTH_DIR:    folder for state.json and report.md (default: ./health)
const ROOT = path.resolve(process.env.TRAILBOOK_DIR || ".");
const DATA = path.join(ROOT, "trailbook-data.js");
const DIR = path.resolve(process.env.HEALTH_DIR || "health");
const STATE = path.join(DIR, "state.json");
const REPORT = path.join(DIR, "report.md");
const NPS_KEY = process.env.NPS_API_KEY || "";
const TIMEOUT_MS = 20000;
const CONCURRENCY = 8;
// A link has to fail this many nights in a row before it is reported,
// so a site that is down for one evening doesn't trigger an email.
const FAIL_NIGHTS = 2;

// National Park Service units that Trailbook trips sit in.
// Trips are matched by their link (nps.gov/xxxx/) or by words in the name.
const PARKS = {
  samo: { name: "Santa Monica Mountains NRA", match: /circle x|grotto|sandstone|backbone|sycamore canyon|point mugu|paramount ranch|rocky oaks|santa monica mountains/i },
  jotr: { name: "Joshua Tree NP", match: /joshua tree|lost palms|sheep pass|boy scout trail/i },
  chis: { name: "Channel Islands NP", match: /channel islands|santa cruz island|santa rosa island|anacapa|scorpion|del norte/i },
  moja: { name: "Mojave National Preserve", match: /mojave|kelso|hole-in-the-wall|rings trail|lava tube/i },
  deva: { name: "Death Valley NP", match: /death valley/i },
  seki: { name: "Sequoia & Kings Canyon NP", match: /sequoia|crystal cave/i },
  pinn: { name: "Pinnacles NP", match: /pinnacles/i },
  depo: { name: "Devils Postpile NM", match: /devils postpile/i },
  manz: { name: "Manzanar NHS", match: /manzanar/i },
  lame: { name: "Lake Mead NRA", match: /black canyon|lake mead/i },
  cabr: { name: "Cabrillo NM", match: /cabrillo national/i },
};

// ---------- load the trip list ----------
function loadData() {
  const ctx = {};
  vm.createContext(ctx);
  const CONTACT_JS = path.join(ROOT, "trailbook-contact.js");
  // trailbook-contact.js also draws on the page; only its data part (before the "add the box" section) is read here.
  const contactData = fs.existsSync(CONTACT_JS) ? fs.readFileSync(CONTACT_JS, "utf8").split("// ---------- add the box")[0] : "var AG={},CONTACT={},PLACES={};";
  vm.runInContext(fs.readFileSync(DATA, "utf8") + ";" + contactData + ";this.D={T,BTS,CITY,CAMPS,SUMMER,DATES,AG,CONTACT,STATUS:typeof STATUS===\"undefined\"?{}:STATUS,PLACES:typeof PLACES===\"undefined\"?{}:PLACES};", ctx);
  const D = ctx.D, entries = [];
  globalThis.TB = D;
  // Which page(s) each entry shows on. The Pack page lists trips that aren't troop-only
  // (and skips backpacking, urban treks and hikes over 4 miles).
  const onPack = r => r[5] !== "Troop" && r[2] !== "Backpacking" && r[2] !== "Urban treks" && !((r[12] || {}).miles > 4);
  const onTroop = r => r[5] !== "PackOnly";
  const pages = (troop, pack) => troop && pack ? "Troop + Pack" : pack ? "Pack" : "Troop";
  D.T.forEach(r => entries.push({ id: r[0], name: r[1], link: r[11], status: (r[12] || {}).status || "", where: "Trip", page: pages(onTroop(r), onPack(r)) }));
  D.BTS.forEach(x => entries.push({ id: "bts:" + x.name, name: x.name, link: x.link, where: "Behind the Scenes", page: "Troop" }));
  D.CITY.forEach(x => entries.push({ id: "city:" + x.name, name: x.name, link: x.link, where: "City Explorer", page: x.age === "teen" ? "Troop" : "Troop + Pack" }));
  D.CAMPS.forEach(x => entries.push({ id: "camp:" + x.name, name: x.name, link: x.link, where: "Scout Camps", page: "Troop" }));
  D.SUMMER.forEach(x => entries.push({ id: "summer:" + x.name, name: x.name, link: x.link, where: "Summer Camp Finder", page: "Troop" }));
  D.DATES.forEach(x => entries.push({ id: "date:" + x[3] + "|" + x[2], name: `${x[3]} (${x[2]})`, link: x[4], where: "Big Trip Planner", page: "Troop", start: x[0], end: x[1] }));
  // "Before you go" links: each agency's conditions page and each booking link
  for (const [k, a] of Object.entries(D.AG)) for (const u of [a.cond, a.book]) if (u) entries.push({ id: "ag:" + k + "|" + u, name: a.name, link: u, where: "Before you go (agency)", page: "Troop + Pack" });
  for (const [k, p] of Object.entries(D.PLACES)) if (p.site) entries.push({ id: "place:" + k + "|" + p.site, name: k, link: p.site, where: "Before you go (official site)", page: "Troop + Pack" });
  for (const [k, c] of Object.entries(D.CONTACT)) for (const u of [c.cond, c.book]) if (u) entries.push({ id: "contact:" + k + "|" + u, name: (D.T.find(r => r[0] === k) || [, k])[1], link: u, where: "Before you go", page: "Troop + Pack" });
  // Links written directly into the pages (e.g. the Pack page's Midway-by-Train sources)
  const known = new Set(entries.map(e => e.link));
  for (const [file, page] of [["pack.html", "Pack"], ["trailbook.html", "Troop"]]) {
    const f = path.join(ROOT, file);
    if (!fs.existsSync(f)) continue;
    const html = fs.readFileSync(f, "utf8");
    for (const m of html.matchAll(/<a[^>]+href="(https?:\/\/[^"$]+)"[^>]*>([^<]{1,80})/g)) {
      if (known.has(m[1])) continue;
      known.add(m[1]);
      entries.push({ id: "page:" + m[1], name: m[2].replace(/\s*↗$/, "").trim() || m[1], link: m[1], where: page === "Pack" ? "Pack page text" : "Troop page text", page });
    }
  }
  return entries;
}

// ---------- link checking ----------
const UA = "Mozilla/5.0 (compatible; TrailbookHealthCheck/1.0; +https://scoutactivitytracker.com)";
async function fetchWithTimeout(url, method) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { method, redirect: "follow", signal: ac.signal, headers: { "user-agent": UA, accept: "text/html,*/*" } });
  } finally { clearTimeout(t); }
}
// Result kinds:
//   ok       page loads
//   broken   404/410 or the site doesn't exist any more
//   error    server error / timeout / couldn't connect (retried next night)
//   blocked  the site refuses automated checks (403/429) - not reported
async function checkLink(url) {
  if (!/^https?:\/\//.test(url || "")) return { kind: "broken", code: "bad link" };
  for (const method of ["HEAD", "GET"]) {
    try {
      const r = await fetchWithTimeout(url, method);
      if (method === "HEAD" && r.status >= 400) continue; // many sites answer HEAD wrongly; trust only a GET for bad news
      const finalUrl = r.url || url;
      if (r.status >= 200 && r.status < 400) {
        const moved = new URL(finalUrl).hostname.replace(/^www\./, "") !== new URL(url).hostname.replace(/^www\./, "");
        const toHome = new URL(finalUrl).pathname.replace(/\/$/, "") === "" && new URL(url).pathname.replace(/\/$/, "") !== "";
        return { kind: "ok", code: r.status, moved: moved || toHome ? finalUrl : "" };
      }
      if ([404, 410].includes(r.status)) return { kind: "broken", code: r.status };
      if ([401, 403, 429].includes(r.status)) return { kind: "blocked", code: r.status };
      return { kind: "error", code: r.status };
    } catch (e) {
      const msg = String(e && (e.cause && e.cause.code || e.name || e.message));
      if (/ENOTFOUND|EAI_AGAIN/.test(msg) && method === "GET") return { kind: "broken", code: "site not found" };
      if (method === "GET") return { kind: "error", code: msg.slice(0, 40) };
    }
  }
  return { kind: "blocked", code: "refused" };
}
async function checkAll(urls) {
  const out = {}, list = [...urls];
  let i = 0;
  async function worker() { while (i < list.length) { const u = list[i++]; out[u] = await checkLink(u); } }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return out;
}

// ---------- NPS alerts ----------
async function npsAlerts(codes) {
  if (!NPS_KEY) return { skipped: true, alerts: [] };
  const url = `https://developer.nps.gov/api/v1/alerts?parkCode=${codes.join(",")}&limit=200&api_key=${NPS_KEY}`;
  try {
    const r = await fetchWithTimeout(url, "GET");
    if (!r.ok) return { error: `NPS API answered ${r.status}`, alerts: [] };
    const j = await r.json();
    // Keep closures and danger notices; skip routine "information" alerts.
    const alerts = (j.data || [])
      .filter(a => /closure|danger|caution/i.test(a.category || ""))
      .map(a => ({ id: a.id, park: a.parkCode, category: a.category, title: a.title, url: a.url || `https://www.nps.gov/${a.parkCode}/planyourvisit/conditions.htm` }));
    return { alerts };
  } catch (e) { return { error: "Couldn't reach the NPS API", alerts: [] }; }
}


// ---------- Forest Service alerts ----------
// Each national forest lists its closure orders and alerts at fs.usda.gov/r05/<forest>/alerts.
// We read the alert titles there each night and report any that are new, with the trips in that forest.
const FORESTS = {
  angeles: { name: "Angeles NF", ag: /^anf/ },
  lospadres: { name: "Los Padres NF", ag: /^lp_/ },
  sanbernardino: { name: "San Bernardino NF", ag: /^sbnf/ },
  cleveland: { name: "Cleveland NF", ag: /^cnf/ },
  inyo: { name: "Inyo NF", ag: /^inyo/ },
  sequoia: { name: "Sequoia NF", ag: /^seq_/ },
  "shasta-trinity": { name: "Shasta-Trinity NF", ag: /^stnf/ },
};
function forestTrips(slug) {
  const f = FORESTS[slug], out = new Set();
  for (const r of TB.T) {
    const c = TB.CONTACT[r[0]];
    if ((c && c.ag && f.ag.test(c.ag)) || (r[11] || "").includes(`fs.usda.gov/r05/${slug}`)) out.add(r[1]);
  }
  return [...out];
}
async function forestAlerts() {
  const found = {}, errors = [];
  for (const slug of Object.keys(FORESTS)) {
    const url = `https://www.fs.usda.gov/r05/${slug}/alerts`;
    try {
      const r = await fetchWithTimeout(url, "GET");
      if (!r.ok) { errors.push(`${FORESTS[slug].name} (${r.status})`); continue; }
      const html = await r.text(), re = new RegExp(`href="(?:https://www\\.fs\\.usda\\.gov)?(/r05/${slug}/alerts/[a-z0-9-]+)"[^>]*>([\\s\\S]*?)</a>`, "g");
      let m;
      while ((m = re.exec(html))) {
        const title = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (title) found[m[1]] = { forest: slug, title, url: "https://www.fs.usda.gov" + m[1] };
      }
    } catch (e) { errors.push(FORESTS[slug].name); }
  }
  return { found, errors };
}

// ---------- Hike Master closures (hike-closures.js) ----------
// Each closure Hike Master marks hikes closed for points to its order page. Watch that page's order numbers
// and dates (not the whole page, whose menus change), whether the page is still up, and the order's end date.
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan\\.?|Feb\\.?|Mar\\.?|Apr\\.?|Jun\\.?|Jul\\.?|Aug\\.?|Sept?\\.?|Oct\\.?|Nov\\.?|Dec\\.?";
function hikeClosures() {
  try { const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, "hike-closures.js"), "utf8"), ctx); return (ctx.window.HMClosures && ctx.window.HMClosures.list) || []; }
  catch (e) { console.log("hike-closures.js not read:", e.message); return []; }
}
async function closureWatch(list) {
  const out = {};
  for (const c of list) {
    if (!c.link) continue;
    try {
      const r = await fetchWithTimeout(c.link, "GET");
      if (!r || r.status === 404 || r.status === 410) { out[c.id] = { gone: true, code: r ? r.status : "no answer" }; continue; }
      if (!r.ok) { out[c.id] = { error: r.status }; continue; }
      const text = (await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ");
      const orders = [...new Set(text.match(/\b\d{2}-\d{2}-\d{2}-\d{2}\b/g) || [])].sort();
      const dates = [...new Set((text.match(new RegExp(`\\b(?:${MONTHS}) \\d{1,2}, \\d{4}\\b`, "g")) || []).map(d => d.replace(/\s+/g, " ")))].filter(d => { const t = Date.parse(d.replace(/\./g, "")); return isNaN(t) || Math.abs(t - Date.now()) > 2 * 864e5; }).sort(); // a page's own "today" date isn't news
      out[c.id] = { sig: orders.join(",") + " | " + dates.join(","), orders, dates };
    } catch (e) { out[c.id] = { error: String(e.message || e) }; }
  }
  return out;
}
const UNTIL = u => { const d = Date.parse(String(u || "").replace(/\./g, "")); return isNaN(d) ? null : new Date(d).toISOString().slice(0, 10); };

// ---------- main ----------
const entries = loadData();
const prev = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { links: {}, alerts: [], firstRun: true };
const urls = new Set(entries.map(e => e.link).filter(Boolean));
console.log(`Checking ${urls.size} links...`);
const results = await checkAll(urls);

// failure streaks
const links = {};
for (const u of urls) {
  const r = results[u], p = prev.links[u] || {};
  const bad = r.kind === "broken" || r.kind === "error";
  links[u] = { ...r, streak: bad ? (p.streak || 0) + 1 : 0, reported: bad ? !!p.reported : false };
}

// park codes in use
const parkTrips = {};
for (const e of entries) {
  const m = (e.link || "").match(/nps\.gov\/([a-z]{4})\//);
  const codes = new Set(m && PARKS[m[1]] ? [m[1]] : []);
  for (const [code, p] of Object.entries(PARKS)) if (p.match.test(e.name)) codes.add(code);
  for (const c of codes) (parkTrips[c] = parkTrips[c] || new Set()).add(e.name);
}
const nps = await npsAlerts(Object.keys(parkTrips));
const prevAlertIds = new Set((prev.alerts || []).map(a => a.id));
const fsr = await forestAlerts();
const HMC = hikeClosures(), hmw = await closureWatch(HMC), prevHm = prev.hikeClosures || null;
const prevFs = prev.forestAlerts || null;
const newFs = prevFs ? Object.entries(fsr.found).filter(([k]) => !prevFs[k]).map(([, v]) => v) : [];
const goneFs = prevFs ? Object.entries(prevFs).filter(([k, v]) => !fsr.found[k] && !fsr.errors.includes(FORESTS[v.forest].name)).map(([, v]) => v) : [];
// "closed" / "check" statuses that haven't been re-checked in 3+ months
const monthsAgo = d => { const [y, m] = (d || "2000-01").split("-").map(Number), n = new Date(); return (n.getUTCFullYear() - y) * 12 + (n.getUTCMonth() + 1 - m); };
const staleStatus = Object.entries(TB.STATUS || {}).filter(([, v]) => monthsAgo(v.checked) >= 3).map(([k, v]) => ({ id: k, name: (TB.T.find(r => r[0] === k) || [, k])[1], s: v.s, checked: v.checked }));

// ---------- build the report (only new news) ----------
const byLink = {};
entries.forEach(e => (byLink[e.link] = byLink[e.link] || []).push(e));
const newlyBroken = [], fixed = [], moved = [];
for (const [u, s] of Object.entries(links)) {
  if (s.streak >= FAIL_NIGHTS && !s.reported) { newlyBroken.push(u); s.reported = true; }
  const p = prev.links[u];
  if (p && p.reported && s.streak === 0) fixed.push(u);
  if (s.moved && (!p || p.moved !== s.moved)) moved.push(u);
}
const newAlerts = nps.alerts.filter(a => !prevAlertIds.has(a.id));
const today = new Date().toISOString().slice(0, 10);
const expiredDates = entries.filter(e => e.where === "Big Trip Planner" && e.end && e.end < today);

const names = u => (byLink[u] || []).map(e => `**${e.name}** (${e.page} · ${e.where})`).join(", ");
const lines = [];
if (prev.firstRun) lines.push(`First run: now watching ${urls.size} links${nps.skipped ? "" : ` and closure alerts for ${Object.keys(parkTrips).length} national parks`}. From now on you'll only hear about changes.\n`);
if (newlyBroken.length) {
  lines.push(`### Broken links (${newlyBroken.length})`, "These have failed two nights in a row. The page may have moved, or the place may have closed.", "");
  newlyBroken.forEach(u => lines.push(`- ${names(u)}: ${links[u].code}. ${u}`));
  lines.push("");
}
if (newAlerts.length) {
  lines.push(`### New park closure or danger alerts (${newAlerts.length})`, "");
  newAlerts.forEach(a => lines.push(`- **${PARKS[a.park] ? PARKS[a.park].name : a.park}**, ${a.category}: ${a.title}. Trips there: ${[...(parkTrips[a.park] || [])].join(", ")}. ${a.url}`));
  lines.push("");
}
if (moved.length) {
  lines.push(`### Links that now redirect somewhere else (${moved.length})`, "Often fine, but sometimes a sign the program page was removed.", "");
  moved.forEach(u => lines.push(`- ${names(u)}: ${u} now goes to ${links[u].moved}`));
  lines.push("");
}
if (newFs.length) {
  lines.push(`### New Forest Service alerts (${newFs.length})`, "A forest posted a new closure order or alert. Check whether these trips are affected, then tell Claude what to change.", "");
  newFs.forEach(a => { const t = forestTrips(a.forest); lines.push(`- **${FORESTS[a.forest].name}**: ${a.title}. ${a.url}${t.length ? `\n  Trips in this forest: ${t.join(", ")}` : ""}`); });
  lines.push("");
}
// Hike Master closures: order page changed, taken down, or past its end date
{
  const changed = [], gone = [], ended = [], todayD = new Date().toISOString().slice(0, 10);
  for (const c of HMC) {
    const now = hmw[c.id], was = prevHm && prevHm[c.id];
    if (now && now.gone && !(was && was.gone)) gone.push(c);
    else if (now && now.sig && was && was.sig && now.sig !== was.sig) {
      const addO = now.orders.filter(x => !was.orders.includes(x)), addD = now.dates.filter(x => !was.dates.includes(x)), dropD = was.dates.filter(x => !now.dates.includes(x));
      changed.push({ c, what: [addO.length && `new order number ${addO.join(", ")}`, addD.length && `new date ${addD.join(", ")}`, dropD.length && `date removed ${dropD.join(", ")}`].filter(Boolean).join("; ") || "order numbers or dates changed" });
    }
    const u = UNTIL(c.until); if (u && u < todayD && !(prev.hikeClosuresEnded || []).includes(c.id)) ended.push(c);
  }
  if (changed.length + gone.length + ended.length) {
    lines.push(`### Hike Master closures to check (${changed.length + gone.length + ended.length})`, "Find a hike and the planner mark hikes closed for these. If a closure ended or changed, tell Claude so hike-closures.js can be updated.", "");
    changed.forEach(({ c, what }) => lines.push(`- **${c.name}** (${c.order}): the order page changed: ${what}. ${c.link}`));
    gone.forEach(c => lines.push(`- **${c.name}** (${c.order}): the order page was taken down (${hmw[c.id].code}). The closure may have ended. ${c.link}`));
    ended.forEach(c => lines.push(`- **${c.name}** was set to end ${c.until}. Hikes are still marked closed until it's taken off the list. ${c.link}`));
    lines.push("");
  }
  var hmEnded = [...new Set([...(prev.hikeClosuresEnded || []), ...ended.map(c => c.id)])];
}
if (goneFs.length) {
  lines.push(`### Forest Service alerts that were taken down (${goneFs.length})`, "Often a closure has ended. If a trip is marked closed because of one of these, it may be open again.", "");
  goneFs.forEach(a => lines.push(`- **${FORESTS[a.forest].name}**: ${a.title}`));
  lines.push("");
}
const prevStale = new Set(prev.staleStatus || []);
const newStale = staleStatus.filter(x => !prevStale.has(x.id + "@" + x.checked));
if (newStale.length) {
  lines.push(`### Closures to re-check (${newStale.length})`, "These trips are marked closed or \"check status\" and haven't been re-checked in 3 months or more.", "");
  newStale.forEach(x => lines.push(`- ${x.name}: marked ${x.s}, last checked ${x.checked}`));
  lines.push("");
}
if (fixed.length) {
  lines.push(`### Working again (${fixed.length})`, "");
  fixed.forEach(u => lines.push(`- ${names(u)}`));
  lines.push("");
}
const prevExpired = new Set(prev.expiredDates || []);
const newlyExpired = expiredDates.filter(e => !prevExpired.has(e.id));
if (newlyExpired.length) {
  lines.push(`### Big Trip Planner dates that have passed (${newlyExpired.length})`, "Time to update these with next year's dates.", "");
  newlyExpired.forEach(e => lines.push(`- ${e.name}: ended ${e.end}`));
  lines.push("");
}
if (fsr.errors.length && newFs.length + goneFs.length) lines.push(`_Note: couldn't read Forest Service alerts for ${fsr.errors.join(", ")} tonight._`);
if (!prevFs && Object.keys(fsr.found).length) lines.push(`_Now watching ${Object.keys(fsr.found).length} Forest Service alerts across ${Object.keys(FORESTS).length} national forests. You'll hear when one is added or taken down._`);
if (nps.error) lines.push(`_Note: ${nps.error}; park alerts were skipped tonight._`);
if (nps.skipped && prev.firstRun) lines.push("_Park alerts are off until an NPS_API_KEY secret is added._");

const blocked = Object.values(links).filter(s => s.kind === "blocked").length;
const counts = Object.values(links).reduce((a, s) => (a[s.kind] = (a[s.kind] || 0) + 1, a), {});
console.log("Results:", counts, "| new alerts:", newAlerts.length);

fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(STATE, JSON.stringify({ checked: new Date().toISOString(), counts, links, alerts: nps.error ? prev.alerts : nps.alerts, forestAlerts: { ...(prevFs || {}), ...Object.fromEntries(Object.entries(prevFs || {}).filter(([k, v]) => !fsr.found[k] && !fsr.errors.includes(FORESTS[v.forest].name)).map(([k]) => [k, undefined])), ...fsr.found }, staleStatus: staleStatus.map(x => x.id + "@" + x.checked), expiredDates: expiredDates.map(e => e.id),
  hikeClosures: Object.fromEntries(HMC.map(c => [c.id, hmw[c.id] && (hmw[c.id].sig || hmw[c.id].gone) ? hmw[c.id] : (prevHm || {})[c.id]]).filter(([, v]) => v)), hikeClosuresEnded: hmEnded }, null, 1));
const news = newFs.length || goneFs.length || newStale.length || (!prevFs && Object.keys(fsr.found).length) || newlyBroken.length || newAlerts.length || moved.length || fixed.length || newlyExpired.length || prev.firstRun;
if (news) {
  lines.push("", `_Checked ${urls.size} links on ${today}. ${blocked} sites block automated checks and are skipped. Change a trip in trailbook-data.js (or send the list to Claude) and this issue can be closed._`);
  fs.writeFileSync(REPORT, lines.join("\n"));
  console.log("Report written to " + path.relative(process.cwd(), path.join(DIR, "report.md")));
} else {
  if (fs.existsSync(REPORT)) fs.unlinkSync(REPORT);
  console.log("No changes tonight.");
}
