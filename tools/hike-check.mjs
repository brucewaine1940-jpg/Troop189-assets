// Hike Master route checker: run on every hike before the list is saved.
// Drops hikes that can't be right, flags ones that need a person to look, and writes a report.
// Flags (h.q) the Find a hike page shows as warnings:
//   long   goes the long way round to a nearby place (direct trail missing or closed)
//   steep  climb per mile beyond what a real trail does (usually bad elevation data)
//   start  the start point is well away from where the route begins
//   noclimb climb could not be measured
const R = 6371008.8, T = Math.PI / 180;
const hav = (a, b) => { const dl = (b[0] - a[0]) * T, dn = (b[1] - a[1]) * T, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * T) * Math.cos(b[0] * T) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
function dec(s) { const o = []; let i = 0, la = 0, lo = 0; const n = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }; while (i < s.length) { la += n(); lo += n(); o.push([la / 1e5, lo / 1e5]); } return o; }
const MI = 1609.344, FT = 3.28084;

export function checkHikes(list) {
  const drop = new Map(), flag = new Map(), ex = new Map();
  const note = (m, why, h) => { m.set(why, (m.get(why) || 0) + 1); const e = ex.get(why) || ex.set(why, []).get(why); if (e.length < 6) e.push(`${h.n} from ${h.s} (${h.mi} mi)`); };
  const keep = [];
  for (const h of list) {
    const p = h.p ? dec(h.p) : [];
    let len = 0, longest = 0; for (let i = 1; i < p.length; i++) { const d = hav(p[i - 1], p[i]); len += d; longest = Math.max(longest, d); }
    const line = hav(h.sl, h.dl), q = [];
    // can't be right: drop
    if (p.length < 2 || len < 100) { note(drop, "no real route", h); continue; }
    if (h.mi > 20) { note(drop, "longer than 20 miles one way", h); continue; }
    if (h.lp && hav(p[0], p[p.length - 1]) > 60) { note(drop, "loop doesn't come back to its start", h); continue; }
    if (!h.lp && hav(p[p.length - 1], h.dl) > 250) { note(drop, "route ends far from where it says it goes", h); continue; }
    // needs a look: flag
    if (!h.lp && line < 1200 && h.mi * MI > Math.max(3.5 * line, line + 1200)) { q.push("long"); note(flag, "goes the long way to a nearby place", h); }
    const climb = h.up == null ? null : h.lp ? h.up : h.up + h.dn, rt = h.lp ? h.mi : h.mi * 2;
    if (climb == null) { q.push("noclimb"); note(flag, "climb not measured", h); }
    else if (rt >= 0.3 && climb / rt > 1500) { q.push("steep"); note(flag, "more than 1,500 ft of climb per mile", h); }
    if (hav(h.sl, p[0]) > 200) { q.push("start"); note(flag, "start point over 200 m from where the route begins", h); }
    if (q.length) h.q = q;
    keep.push(h);
  }
  // near-duplicates: same start, same end, about the same length
  const out = [], byStart = new Map();
  for (const h of keep) {
    const k = Math.round(h.sl[0] * 500) + "," + Math.round(h.sl[1] * 500), same = byStart.get(k) || [];
    const dup = same.find(o => !!o.lp === !!h.lp && hav(o.dl, h.dl) < 100 && Math.abs(o.mi - h.mi) <= Math.max(0.1, 0.1 * o.mi) && (o.lp ? Math.abs(o.mi - h.mi) < 0.15 : true));
    if (dup) { note(drop, "near-duplicate of another hike", h); continue; }
    same.push(h); byStart.set(k, same); out.push(h);
  }
  const lines = [`Hike list check: ${list.length} hikes in, ${out.length} kept, ${list.length - out.length} dropped, ${out.filter(h => h.q).length} flagged for a look.`, ""];
  const sect = (title, m) => { if (!m.size) return; lines.push(title); for (const [why, n] of [...m].sort((a, b) => b[1] - a[1])) { lines.push(`- ${why}: ${n}`); for (const e of ex.get(why) || []) lines.push(`    e.g. ${e}`); } lines.push(""); };
  sect("Dropped:", drop); sect("Flagged (kept, with a warning on the card):", flag);
  return { hikes: out, report: lines.join("\n") };
}
