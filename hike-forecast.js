// Hike Master: forecast for the trip date, hour by hour while the group is on the trail.
// Weather: National Weather Service hourly forecast (api.weather.gov, free, no key; about 7 days ahead).
// Air quality: Open-Meteo air quality forecast (US AQI, free, no key, CC BY 4.0; about 4 days ahead).
// Sunset: worked out here (NOAA formula), any date.
// Cautions are Hike Master's own rules of thumb, stricter for Cub Scouts; they are a prompt to think, not a rule.
// HMForecast.run({pts:[[lat,lon,label],...], date:"YYYY-MM-DD", from:minutes, to:minutes, days:1, group:"cub"|"scout"|"adult"}, box)
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cache = new Map();
  const get = (u, opt) => { if (!cache.has(u)) cache.set(u, fetch(u, opt).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { cache.delete(u); throw e; })); return cache.get(u); };
  const clock = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0"); return `${(h + 11) % 12 + 1}:${mm} ${h < 12 ? "AM" : "PM"}`; };
  const TZ = "America/Los_Angeles";
  // local wall-clock parts of an instant in Pacific time
  function parts(t) {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const o = Object.fromEntries(f.formatToParts(t).map(p => [p.type, p.value]));
    return { date: `${o.year}-${o.month}-${o.day}`, min: +o.hour * 60 + +o.minute };
  }
  const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const dayLabel = d => new Date(d + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

  // heat index (°F) from temperature (°F) and humidity (%), NWS Rothfusz formula
  function heatIndex(T, R) {
    if (T == null) return null; if (R == null || T < 80) return T;
    let hi = -42.379 + 2.04901523 * T + 10.14333127 * R - .22475541 * T * R - .00683783 * T * T - .05481717 * R * R + .00122874 * T * T * R + .00085282 * T * R * R - .00000199 * T * T * R * R;
    if (R < 13 && T <= 112) hi -= ((13 - R) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    if (R > 85 && T <= 87) hi += ((R - 85) / 10) * ((87 - T) / 5);
    return Math.round(hi);
  }
  const windChill = (T, V) => T <= 50 && V >= 3 ? Math.round(35.74 + .6215 * T - 35.75 * V ** .16 + .4275 * T * V ** .16) : T;
  const mph = s => { const n = String(s || "").match(/\d+/g); return n ? Math.max(...n.map(Number)) : 0; };

  // sunrise and sunset in minutes after local midnight (NOAA), for the date at that point
  function sun(lat, lon, date) {
    const rad = Math.PI / 180, d = new Date(date + "T12:00:00Z"), J = d / 864e5 + 2440587.5, n = Math.round(J - 2451545 + .0008);
    const M = (357.5291 + .98560028 * (n - lon / 360)) % 360, C = 1.9148 * Math.sin(M * rad) + .02 * Math.sin(2 * M * rad) + .0003 * Math.sin(3 * M * rad);
    const Lm = (M + C + 180 + 102.9372) % 360, Jt = 2451545 + n - lon / 360 + .0053 * Math.sin(M * rad) - .0069 * Math.sin(2 * Lm * rad);
    const dec = Math.asin(Math.sin(Lm * rad) * Math.sin(23.44 * rad)), cosw = (Math.sin(-.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
    if (Math.abs(cosw) > 1) return null;
    const w = Math.acos(cosw) / rad, toT = j => new Date((j - 2440587.5) * 864e5);
    return { rise: parts(toT(Jt - w / 360)).min, set: parts(toT(Jt + w / 360)).min };
  }

  async function hourly(lat, lon) {
    const pt = await get(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, { headers: { Accept: "application/geo+json" } });
    const url = pt.properties && pt.properties.forecastHourly; if (!url) throw new Error("no forecast");
    const f = await get(url, { headers: { Accept: "application/geo+json" } });
    return (f.properties.periods || []).map(p => ({ t: new Date(p.startTime), T: p.temperature, R: p.relativeHumidity && p.relativeHumidity.value, W: mph(p.windSpeed), P: (p.probabilityOfPrecipitation && p.probabilityOfPrecipitation.value) || 0, sky: p.shortForecast || "" }));
  }
  async function aqi(lat, lon) {
    const j = await get(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=us_aqi&timezone=UTC&forecast_days=5`);
    const t = (j.hourly && j.hourly.time) || [], v = (j.hourly && j.hourly.us_aqi) || [];
    return t.map((s, i) => ({ t: new Date(s + "Z"), A: v[i] }));
  }
  const AQ = a => a == null ? "" : a <= 50 ? "Good" : a <= 100 ? "Moderate" : a <= 150 ? "Unhealthy for sensitive groups" : a <= 200 ? "Unhealthy" : "Very unhealthy";

  // the rules of thumb: [level 1 caution | 2 rethink, text]
  function cautions(s, group) {
    const out = [], cub = group === "cub";
    const hot = cub ? [85, 95] : [90, 100];
    if (s.hiMax >= hot[1]) out.push([2, `Feels like ${s.hiMax}°F. ${cub ? "Too hot for most Cub Scout hikes: pick a shorter, shaded hike or another day." : "Heat illness risk: start at first light, shorten the hike or pick another day."}`]);
    else if (s.hiMax >= hot[0]) out.push([1, `Feels like up to ${s.hiMax}°F. Start early, plan shade breaks and extra water${cub ? ", and watch the youngest hikers closely" : ""}.`]);
    if (s.wcMin <= 32) out.push([s.wcMin <= 20 ? 2 : 1, `Feels like ${s.wcMin}°F at the coldest: warm layers, hats and gloves; watch for ice on shady trail.`]);
    else if (s.wcMin <= 45) out.push([1, `Cool: feels like ${s.wcMin}°F at the coldest, so pack a warm layer.`]);
    if (s.wMax >= 30) out.push([2, `Winds to ${s.wMax} mph: stay off exposed ridges and summits.`]);
    else if (s.wMax >= 20) out.push([1, `Winds to ${s.wMax} mph on the way; ridges will feel colder.`]);
    if (s.thunder) out.push([2, "Thunderstorms possible: plan to be off peaks and ridges before they build, and know where you'll turn back."]);
    if (s.pMax >= 60) out.push([2, `Rain likely (${s.pMax}%): slick trail and rising creeks; check crossings.`]);
    else if (s.pMax >= 30) out.push([1, `Chance of rain up to ${s.pMax}%: rain gear for everyone.`]);
    if (s.aMax != null) {
      if (s.aMax > 150) out.push([2, `Air quality ${AQ(s.aMax)} (AQI ${s.aMax}): reschedule or keep it short and easy.`]);
      else if (s.aMax > 100) out.push([cub ? 2 : 1, `Air quality ${AQ(s.aMax)} (AQI ${s.aMax}). Children count as a sensitive group${cub ? ": consider another day" : ": lighter effort, more rests"}.`]);
    }
    if (s.dark) out.push([2, s.dark]);
    else if (s.dusk) out.push([1, s.dusk]);
    return out.sort((a, b) => b[0] - a[0]);
  }

  async function run(o, box) {
    if (!box) return null;
    const pts = (o.pts || []).filter(p => p && isFinite(p[0]) && isFinite(p[1])).slice(0, 3);
    if (!pts.length || !o.date) { box.innerHTML = ""; return null; }
    const days = Math.max(1, o.days || 1), from = o.from == null ? 480 : o.from, to = o.to == null ? from + 240 : o.to;
    const now = parts(new Date()), dEnd = addDays(o.date, days - 1);
    const startPt = pts[0], s0 = sun(startPt[0], startPt[1], o.date), sE = sun(startPt[0], startPt[1], dEnd);
    const finishLate = to % 1440;
    const sunLine = sE ? `Sunrise ${clock(s0.rise)}, sunset ${clock(sE.set)}${days > 1 ? " on the last day" : ""}.` : "";
    let dark = "", dusk = "";
    if (sE && finishLate > sE.set) dark = `The planned finish (${clock(finishLate)}) is after sunset (${clock(sE.set)}): start earlier or shorten the hike, and pack headlamps.`;
    else if (sE && finishLate > sE.set - 45) dusk = `The planned finish (${clock(finishLate)}) is within 45 minutes of sunset (${clock(sE.set)}): pack headlamps.`;
    if (o.date < now.date) { box.innerHTML = ""; return null; }
    const daysOut = Math.round((new Date(o.date + "T12:00:00Z") - new Date(now.date + "T12:00:00Z")) / 864e5);
    const head = `<b>Forecast for ${esc(dayLabel(o.date))}${days > 1 ? ` to ${esc(dayLabel(dEnd))}` : ""}</b>`;
    if (daysOut > 6) {
      box.innerHTML = `<div class="fc fc-0">${head}<p>The hour-by-hour forecast opens about a week ahead, around ${esc(dayLabel(addDays(o.date, -6)))}. ${esc(sunLine)}</p>${dark || dusk ? `<p class="fc-c fc-${dark ? 2 : 1}">${esc(dark || dusk)}</p>` : ""}</div>`;
      return { ok: true, later: true };
    }
    box.innerHTML = `<div class="fc fc-0">${head}<p class="hint">Checking the National Weather Service…</p></div>`;
    let hrs;
    try { hrs = await Promise.all(pts.map(p => hourly(p[0], p[1]))); }
    catch (e) { box.innerHTML = `<div class="fc fc-0">${head}<p>Couldn't reach the National Weather Service right now. ${esc(sunLine)}</p></div>`; return { ok: false }; }
    let aq = null; if (daysOut <= 4) { try { aq = await aqi(startPt[0], startPt[1]); } catch (e) { aq = null; } }
    // hours the group is out: each day from the start time to the finish (multi-day: start to finish every day)
    const inWin = t => { const p = parts(t); if (p.date < o.date || p.date > dEnd) return false; const last = p.date === dEnd; return p.min >= Math.floor(from / 60) * 60 && p.min <= (last ? finishLate : Math.max(finishLate, from + 480)); };
    const rows = [];
    hrs[0].forEach(h => {
      if (!inWin(h.t)) return;
      const at = pts.map((p, i) => hrs[i].find(x => +x.t === +h.t) || h);
      const T = Math.max(...at.map(x => x.T)), Tlo = Math.min(...at.map(x => x.T)), R = h.R, W = Math.max(...at.map(x => x.W)), P = Math.max(...at.map(x => x.P));
      const a = aq && aq.find(x => Math.abs(x.t - h.t) < 18e5);
      rows.push({ t: h.t, T, Tlo, HI: Math.max(...at.map(x => heatIndex(x.T, x.R))), WC: Math.min(...at.map(x => windChill(x.T, x.W))), W, P, A: a ? a.A : null, sky: h.sky, thunder: at.some(x => /thunder/i.test(x.sky)) });
    });
    if (!rows.length) { box.innerHTML = `<div class="fc fc-0">${head}<p>No forecast hours for that time yet. ${esc(sunLine)}</p></div>`; return { ok: true }; }
    const s = { hiMax: Math.max(...rows.map(r => r.HI)), wcMin: Math.min(...rows.map(r => r.WC)), wMax: Math.max(...rows.map(r => r.W)), pMax: Math.max(...rows.map(r => r.P)),
      aMax: rows.some(r => r.A != null) ? Math.max(...rows.filter(r => r.A != null).map(r => r.A)) : null, thunder: rows.some(r => r.thunder), dark, dusk };
    const c = cautions(s, o.group), lvl = c.length ? c[0][0] : 0;
    const tMin = Math.min(...rows.map(r => r.Tlo)), tMax = Math.max(...rows.map(r => r.T));
    const sky = [...new Set(rows.map(r => r.sky))].slice(0, 2).join(", then ");
    const where = pts.length > 1 ? ` (warmest and coldest of ${pts.map(p => esc(p[2] || "")).filter(Boolean).join(" and ") || "the start and the high point"})` : "";
    const step = rows.length > 12 ? 2 : 1, show = rows.filter((r, i) => i % step === 0).slice(0, 14);
    const tbl = `<table class="fc-t"><tr><th>Time</th><th>°F</th><th>Feels</th><th>Wind</th><th>Rain</th>${s.aMax != null ? "<th>AQI</th>" : ""}<th></th></tr>${show.map(r => { const p = parts(r.t);
      return `<tr><td>${days > 1 ? esc(dayLabel(p.date).split(",")[0]) + " " : ""}${clock(p.min)}</td><td>${r.Tlo === r.T ? r.T : r.Tlo + "–" + r.T}</td><td>${r.HI > r.T ? r.HI : r.WC < r.Tlo ? r.WC : ""}</td><td>${r.W} mph</td><td>${r.P}%</td>${s.aMax != null ? `<td>${r.A == null ? "" : r.A}</td>` : ""}<td class="fc-sky">${esc(r.sky)}</td></tr>`; }).join("")}</table>`;
    box.innerHTML = `<div class="fc fc-${lvl}">${head}
      <p>${esc(sky)}, ${tMin === tMax ? tMax : tMin + " to " + tMax}°F while you're out${where}. ${esc(sunLine)}${s.aMax != null ? ` Air quality: ${esc(AQ(s.aMax))} at worst.` : ""}</p>
      ${c.length ? `<ul class="fc-list">${c.map(([l, t]) => `<li class="fc-c fc-${l}">${esc(t)}</li>`).join("")}</ul>` : `<p class="fc-c fc-0">No weather cautions for these hours.</p>`}
      <details><summary>Hour by hour</summary>${tbl}</details>
      <p class="hint">National Weather Service hourly forecast${s.aMax != null ? "; air quality from Open-Meteo (CAMS)" : ""}. Cautions are Hike Master's rules of thumb${o.group === "cub" ? " for Cub Scouts" : ""}. Forecasts change: check again the night before.</p></div>`;
    return { ok: true, level: lvl, cautions: c, summary: s };
  }
  const CSS = `.fc{border:1px solid #d8d2c4;border-left:6px solid #6a8f5a;border-radius:8px;padding:8px 10px;margin:8px 0;background:#fbfaf6;font-size:14px}
.fc.fc-1{border-left-color:#d49a1c;background:#fffaf0}.fc.fc-2{border-left-color:#b8321f;background:#fff5f3}
.fc p{margin:4px 0}.fc-list{margin:4px 0;padding-left:18px}.fc-c.fc-2{color:#8f2414;font-weight:600}.fc-c.fc-1{color:#7a5300}
.fc-t{border-collapse:collapse;font-size:13px;margin-top:4px}.fc-t td,.fc-t th{padding:2px 6px;text-align:left;border-bottom:1px solid #eee}.fc-sky{color:#666}`;
  if (typeof document !== "undefined" && !document.getElementById("hm-fc-css")) { const st = document.createElement("style"); st.id = "hm-fc-css"; st.textContent = CSS; document.head.appendChild(st); }
  window.HMForecast = { run, sun, heatIndex, cautions };
})();
