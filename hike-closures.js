// Hike Master: known trail closures, shared by Find a hike and the planner.
// Kept by hand from the agencies' own closure orders. A hike counts as closed when its route
// enters the closure's box AND uses one of the closed trails or roads named in the order
// (or ends at one of its closed places). Matching by name keeps open trails right beside a
// closure (Sunset Ridge, Millard Canyon, Mount Wilson Trail) from being marked closed.
// When an order changes: edit the entry, or delete it when the closure ends.
(function () {
  const CLOSURES = [
    {
      id: "eaton",
      name: "Eaton Fire closure",
      by: "Angeles National Forest, LA County and Sierra Madre",
      order: "Forest Order 05-01-26-04",
      until: "Dec. 31, 2027",
      link: "https://www.fs.usda.gov/r05/angeles/alerts/eaton-fire-area-closure",
      checked: "Dec. 2026",
      box: [34.165, -118.175, 34.255, -118.035], // [south, west, north, east]
      trails: /\b(Idle ?hour|Castle Canyon|Sam Merrill|Echo Mountain|Mount Lowe (West|East)|Mt\.? Lowe (West|East)|Mount Lowe Trail|Mt\.? Lowe Trail|Mount Wilson Toll Road|Mt\.? Wilson Toll Road|Toll Road|Altadena Crest|Chaney Trail|Eaton Canyon( Trail)?|Hastings? (Debris|Canyon)|Bailey Canyon|Henninger)\b/i,
      places: /\b(Echo Mountain|Inspiration Point|Mount Lowe Trail Camp|Mt\.? Lowe (Trail )?Camp|Idlehour( Trail Camp)?|Henninger Flats|Millard Trail Camp|Castle Canyon|Eaton Canyon Falls|Ye Alpine Tavern)\b/i
    },
    {
      id: "airport",
      name: "Airport Fire burned-area closure",
      by: "Cleveland National Forest",
      order: "burned-area closure (one recent report says through May 26, 2027)",
      until: "",
      link: "https://www.fs.usda.gov/r05/cleveland/alerts",
      checked: "Dec. 2026",
      box: [33.62, -117.60, 33.75, -117.45],
      trails: /\bHoly Jim\b/i,
      places: /\bHoly Jim Falls\b/i
    }
  ];
  const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
  // path: [[lat,lon],...]; names: trail names along the route; dest: name of where it goes
  function check(path, names, dest) {
    const out = [];
    for (const c of CLOSURES) {
      if (!path.some(p => inBox(p, c.box))) continue;
      const hit = (names || []).find(n => n && c.trails.test(n)) || (dest && c.places.test(dest) ? dest : null);
      if (hit) out.push({ ...c, hit });
    }
    return out;
  }
  const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  function html(list) {
    return list.map(c => `<div class="closure">⛔ <b>Closed: ${esc(c.name)}</b>. ${esc(c.hit)} is closed by ${esc(c.by)} (${esc(c.order)}${c.until ? ", through " + esc(c.until) : ""}). <a href="${esc(c.link)}" target="_blank" rel="noopener">Read the closure order</a>. <span class="hint">Last checked ${esc(c.checked)}.</span></div>`).join("");
  }
  window.HMClosures = { list: CLOSURES, check, html };
})();
