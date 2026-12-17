// Hike Master: leader-verified routes.
// Each entry is a route a leader walked or checked line by line on the map. The planner loads it
// for that Trailbook trip (instead of planning one by computer) and Find a hike shows a ✓ badge.
//   trip:    Trailbook trip id (optional)    hike:  Find a hike id (optional)
//   name:    what it's called                 by:    who checked it
//   checked: when (month year)                how:   "walked it" or "checked on the map"
//   hash:    the plan, copied from the planner's "Copy share link" (the part after #)
// To add one: plan it in the planner, Copy share link, and send it with who checked it and how.
window.HM_VERIFIED = [
];
(function () {
  const r = h => new URLSearchParams(h).get("r") || "";
  const dec = t => { const o = []; let i = 0, la = 0, lo = 0; const n = () => { let x = 0, sh = 0, b; do { b = t.charCodeAt(i++) - 63; x |= (b & 31) << sh; sh += 5; } while (b >= 32); return x & 1 ? ~(x >> 1) : x >> 1; }; while (i < t.length) { la += n(); lo += n(); o.push([la / 1e5, lo / 1e5]); } return o; };
  const near = (a, b) => Math.abs(a[0] - b[0]) * 111000 < 60 && Math.abs(a[1] - b[1]) * 92000 < 60;
  // same route: same points in the same order, each within about 200 ft (the planner snaps points onto the trail)
  const same = (x, y) => { if (!x || !y) return false; const p = dec(x), q = dec(y); return p.length === q.length && p.every((pt, i) => near(pt, q[i])); };
  window.HMVerified = {
    forTrip: id => HM_VERIFIED.find(v => v.trip && v.trip === id),
    forHike: id => HM_VERIFIED.find(v => v.hike && v.hike === id),
    matching: hash => { const x = r(hash); return x ? HM_VERIFIED.find(v => same(r(v.hash), x)) : null; },
    label: v => `✓ Leader-verified route: ${v.name}. ${v.how === "walked it" ? "Walked" : "Checked on the map"} by ${v.by}, ${v.checked}.`
  };
})();
