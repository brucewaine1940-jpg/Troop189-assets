// Hike Master: "Tonight at camp" for overnight trips.
// For each night at a camp: sunset, when headlamps come out (end of civil twilight), full dark, moon phase, moonrise/moonset,
// whether it's a good night for stars, sunrise, and the overnight low when the National Weather Service forecast reaches that night.
// Sun and moon worked out here with low-precision formulas (times good to a few minutes, shown as "about"). Pacific time.
// HMNight.run([{ll:[lat,lon], date:"YYYY-MM-DD", name:"Camp name"}], box)
(function () {
  const RAD = Math.PI / 180, TZ = "America/Los_Angeles";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = t => t ? t.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }) : "";
  const dayLabel = d => new Date(d + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  // noon Pacific on a date, as an instant (handles daylight time)
  function noonPT(date) { const guess = new Date(date + "T20:00:00Z"); const h = +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(guess); return new Date(guess - (h - 12) * 36e5); }
  const days = t => t / 864e5 + 2440587.5 - 2451545;
  function sunPos(d) {
    const M = (357.5291 + .98560028 * d) * RAD, C = (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M) + .0003 * Math.sin(3 * M)) * RAD;
    const L = M + C + Math.PI + 102.9372 * RAD; return { lon: L, lat: 0 };
  }
  function moonPos(d) {
    const L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.22935 * d) * RAD;
    return { lon: L + 6.289 * RAD * Math.sin(M), lat: 5.128 * RAD * Math.sin(F) };
  }
  const E = 23.4397 * RAD;
  function altitude(p, d, lat, lon) {
    const ra = Math.atan2(Math.sin(p.lon) * Math.cos(E) - Math.tan(p.lat) * Math.sin(E), Math.cos(p.lon));
    const dec = Math.asin(Math.sin(p.lat) * Math.cos(E) + Math.cos(p.lat) * Math.sin(E) * Math.sin(p.lon));
    const H = (280.16 + 360.9856235 * d) * RAD + lon * RAD - ra, f = lat * RAD;
    return Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)) / RAD;
  }
  function moonPhase(t) {
    const d = days(+t), s = sunPos(d), m = moonPos(d), el = Math.acos(Math.cos(m.lat) * Math.cos(m.lon - s.lon));
    const frac = (1 - Math.cos(el)) / 2, waxing = (((m.lon - s.lon) / RAD) % 360 + 360) % 360 < 180;
    const name = frac < .04 ? "New moon" : frac > .96 ? "Full moon" : Math.abs(frac - .5) < .08 ? (waxing ? "First quarter" : "Last quarter") : (frac < .5 ? (waxing ? "Waxing crescent" : "Waning crescent") : (waxing ? "Waxing gibbous" : "Waning gibbous"));
    return { frac, waxing, name };
  }
  // one night: from noon on the date to noon the next day, every 4 minutes
  function night(lat, lon, date) {
    const t0 = +noonPT(date), step = 4 * 6e4, N = 24 * 15, S = [], Mo = [], T = [];
    for (let i = 0; i <= N; i++) { const t = t0 + i * step, d = days(t); T.push(t); S.push(altitude(sunPos(d), d, lat, lon)); Mo.push(altitude(moonPos(d), d, lat, lon)); }
    const cross = (A, lvl, down) => { for (let i = 1; i < A.length; i++) if (down ? A[i - 1] >= lvl && A[i] < lvl : A[i - 1] < lvl && A[i] >= lvl) { const f = (lvl - A[i - 1]) / (A[i] - A[i - 1]); return new Date(T[i - 1] + f * step); } return null; };
    const ev = { sunset: cross(S, -.833, true), dusk: cross(S, -6, true), dark: cross(S, -18, true), dawn: cross(S, -18, false), sunrise: cross(S, -.833, false), moonrise: cross(Mo, .125, false), moonset: cross(Mo, .125, true) };
    // dark sky: sun 18° down and the moon below the horizon (or a thin moon)
    const ph = moonPhase(new Date(t0 + 12 * 36e5));
    let darkMin = 0, runs = [], cur = null;
    for (let i = 0; i < T.length; i++) { const ok = S[i] < -18 && (Mo[i] < 0 || ph.frac < .15);
      if (ok) { darkMin += 4; if (!cur) cur = [T[i], T[i]]; cur[1] = T[i]; } else if (cur) { runs.push(cur); cur = null; } }
    if (cur) runs.push(cur);
    const nightMin = S.filter(a => a < -18).length * 4, moonUpDark = S.reduce((n, a, i) => n + (a < -18 && Mo[i] > 0 ? 4 : 0), 0);
    return { ev, ph, darkMin, nightMin, moonUpDark, best: runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0] || null };
  }
  function verdict(n) {
    const { ph, darkMin, nightMin, moonUpDark, best } = n;
    if (ph.frac >= .7 && moonUpDark > nightMin * .6) return `Bright ${ph.name.toLowerCase()} most of the night: easier walking in camp, but only the brightest stars show.`;
    if (darkMin >= 120 && best) return `Good night for stars: dark sky from about ${fmt(new Date(best[0]))} to ${fmt(new Date(best[1]))}.`;
    if (darkMin > 0 && best) return `Some dark sky, about ${fmt(new Date(best[0]))} to ${fmt(new Date(best[1]))}; the moon is up the rest of the night.`;
    return "The moon is up through the dark hours, so stargazing will be so-so.";
  }
  async function low(lat, lon, n) {
    try {
      const pt = await (await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { headers: { Accept: "application/geo+json" } })).json();
      const f = await (await fetch(pt.properties.forecastHourly, { headers: { Accept: "application/geo+json" } })).json();
      const a = +(n.ev.sunset || 0), b = +(n.ev.sunrise || 0); if (!a || !b) return null;
      const t = (f.properties.periods || []).filter(p => { const s = +new Date(p.startTime); return s >= a && s <= b; }).map(p => p.temperature);
      return t.length >= 6 ? Math.min(...t) : null;
    } catch (e) { return null; }
  }
  async function run(list, box) {
    if (!box) return;
    list = (list || []).filter(x => x && x.ll && x.date).slice(0, 4);
    if (!list.length) { box.innerHTML = ""; return; }
    const out = [];
    for (const c of list) {
      const n = night(c.ll[0], c.ll[1], c.date), e = n.ev;
      const moonTimes = [e.moonrise && `rises about ${fmt(e.moonrise)}`, e.moonset && `sets about ${fmt(e.moonset)}`].filter(Boolean).join(", ");
      out.push({ c, n, html: `<div class="nt"><b>${esc(dayLabel(c.date))} night${c.name ? " at " + esc(c.name) : ""}</b>
        <ul><li>Sunset about ${fmt(e.sunset)}. <b>Headlamps out by about ${fmt(e.dusk)}</b>; fully dark about ${fmt(e.dark)}.</li>
        <li>🌙 ${esc(n.ph.name)} (${Math.round(n.ph.frac * 100)}% lit)${moonTimes ? ", " + moonTimes : ""}.</li>
        <li>✨ ${esc(verdict(n))}</li>
        <li class="nt-low" hidden></li>
        <li>Sunrise about ${fmt(e.sunrise)}.</li></ul></div>` });
    }
    box.innerHTML = `<div class="ntbox"><h4>Tonight at camp</h4>${out.map(o => o.html).join("")}<p class="hint">Sun and moon times worked out for each camp (about ±5 minutes) for a flat horizon; in a canyon the sun leaves earlier and the moon shows later. Overnight lows from the National Weather Service once the forecast reaches that night.</p></div>`;
    const lis = box.querySelectorAll(".nt-low");
    out.forEach(async (o, i) => { const t = await low(o.c.ll[0], o.c.ll[1], o.n); if (t != null && lis[i]) { lis[i].hidden = false; lis[i].innerHTML = `🌡 Overnight low around <b>${t}°F</b>${t <= 32 ? ": below freezing, so warm sleeping bags, hats, and keep water bottles in the tent" : t <= 45 ? ": cold, so warm layers to sleep in" : ""}.`; } });
  }
  const CSS = `.ntbox{border:1px solid #d8d2c4;border-left:6px solid #2f3e7a;border-radius:8px;padding:8px 10px;margin:8px 0;background:#f7f8fc;font-size:14px}
.ntbox h4{margin:0 0 4px;font-size:15px}.nt{margin:6px 0}.nt ul{margin:2px 0 0;padding-left:18px}.nt li{margin:2px 0}`;
  if (typeof document !== "undefined" && !document.getElementById("hm-nt-css")) { const st = document.createElement("style"); st.id = "hm-nt-css"; st.textContent = CSS; document.head.appendChild(st); }
  window.HMNight = { run, night, moonPhase };
})();
