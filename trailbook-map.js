/* Map view for the Troop and Pack Trailbooks.
   TBMap.show(box, list, { onDetails(id) })  draws (or updates) a topo map with one pin per trip in `list` that has a
   start point in COORDS (from trailbook-contact.js), plus a side list. Hovering a pin highlights its row and hovering a
   row highlights its pin. Leaflet loads only the first time the map is opened. */
(function () {
  const LEAF = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";
  const COLORS = { "Hikes": "#24553f", "Backpacking": "#1f6f5c", "Urban treks": "#6b4fa0", "Base camps": "#8a6a2c", "Water & sea": "#2d5e86",
    "Rocks & peaks": "#7a4a2a", "Desert & geology": "#b0772a", "Caves & underground": "#5b5147", "History": "#8c3b3b", "Sky & space": "#26407a",
    "Rails & machines": "#4a5a66", "Craft & skills": "#a0522d", "Wildlife & nature": "#3f7a2a", "Snow & winter": "#3d7ea6", "Service": "#7a6a2c" };
  const color = (c) => COLORS[c] || "#c4561b";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let map = null, layer = null, markers = {}, ready = null, opts = {}, fitted = "";

  function load() {
    if (ready) return ready;
    ready = new Promise((res, rej) => {
      if (window.L) return res();
      const css = document.createElement("link"); css.rel = "stylesheet"; css.href = LEAF + "leaflet.min.css"; document.head.append(css);
      const js = document.createElement("script"); js.src = LEAF + "leaflet.min.js"; js.onload = res; js.onerror = rej; document.head.append(js);
    });
    return ready;
  }
  const waitCoords = () => new Promise((res) => { let n = 0; const t = setInterval(() => { if (typeof COORDS !== "undefined" || ++n > 40) { clearInterval(t); res(); } }, 100); });

  function build(box) {
    box.innerHTML = `<div class="tbm"><div class="tbm-map" id="tbmMap" role="region" aria-label="Map of trips"></div>
      <div class="tbm-side"><p class="tbm-note" id="tbmNote"></p><ol class="tbm-list" id="tbmList"></ol></div></div>`;
    map = L.map("tbmMap", { scrollWheelZoom: true }).setView([34.25, -118.4], 8);
    const topo = L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}", { maxZoom: 16, attribution: "USGS The National Map" });
    const otm = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "© OpenStreetMap contributors, SRTM · OpenTopoMap (CC-BY-SA)" });
    topo.addTo(map); L.control.layers({ "USGS Topo": topo, "OpenTopoMap": otm }).addTo(map);
    L.circleMarker([34.1867, -118.4487], { radius: 5, color: "#fff", weight: 2, fillColor: "#000", fillOpacity: 1, interactive: false }).addTo(map)
      .bindTooltip("Van Nuys (drive times start here)", { permanent: false });
    layer = L.layerGroup().addTo(map);
    const list = box.querySelector("#tbmList");
    list.addEventListener("mouseover", (e) => { const li = e.target.closest("[data-id]"); hl(li && li.dataset.id); });
    list.addEventListener("mouseleave", () => hl(null));
    list.addEventListener("focusin", (e) => { const li = e.target.closest("[data-id]"); hl(li && li.dataset.id); });
    list.addEventListener("click", (e) => {
      const b = e.target.closest("[data-go]"); if (b) { opts.onDetails && opts.onDetails(b.dataset.go); return; }
      const li = e.target.closest("[data-id]"); const m = li && markers[li.dataset.id];
      if (m) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 11), { animate: !reduce() }); m.openPopup(); }
    });
    box.querySelector(".tbm-map").addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) opts.onDetails && opts.onDetails(b.dataset.go); });
  }
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  let lit = null;
  function hl(id) {
    if (lit && markers[lit]) markers[lit].setStyle({ radius: 7, weight: 2 });
    document.querySelectorAll("#tbmList li.on").forEach((x) => x.classList.remove("on"));
    lit = id || null;
    if (!lit || !markers[lit]) return;
    markers[lit].setStyle({ radius: 12, weight: 4 }).bringToFront();
    const li = document.querySelector(`#tbmList li[data-id="${CSS.escape(lit)}"]`); if (li) li.classList.add("on");
  }

  async function show(box, items, o) {
    opts = o || {};
    if (!box.querySelector(".tbm")) { box.innerHTML = `<p class="tbm-note">Loading map…</p>`; try { await load(); } catch (e) { box.innerHTML = `<p class="empty">The map couldn't load right now. Check your connection and try again.</p>`; return; } await waitCoords(); build(box); }
    setTimeout(() => map.invalidateSize(), 50);
    const C = typeof COORDS !== "undefined" ? COORDS : {};
    const pinned = items.filter((i) => C[i.id] && C[i.id].ll);
    layer.clearLayers(); markers = {}; lit = null;
    pinned.forEach((i) => {
      const c = C[i.id];
      const m = L.circleMarker(c.ll, { radius: 7, color: "#fff", weight: 2, fillColor: color(i.cat), fillOpacity: .95 })
        .bindTooltip(`${esc(i.name)}<br><small>${esc(i.cat)} · ${esc(i.driveText)} · ${esc(i.cost)}</small>`, { direction: "top", offset: [0, -6] })
        .bindPopup(`<b>${esc(i.name)}</b><br>${esc(i.cat)} · ${esc(i.driveText)} · ${esc(i.cost)}<br><small>Starts at ${esc(c.at)}</small><br>
          <button type="button" class="tbm-go" data-go="${esc(i.id)}">See trip details</button>`)
        .on("mouseover", () => hl(i.id)).on("mouseout", () => hl(null)).addTo(layer);
      markers[i.id] = m;
    });
    const missing = items.length - pinned.length;
    box.querySelector("#tbmNote").textContent = `${pinned.length} trip${pinned.length === 1 ? "" : "s"} on the map` +
      (missing ? ` · ${missing} without a single start point (city-wide, at home or varies) are in the List view` : "") + ". Point at a pin or a name to match them up.";
    box.querySelector("#tbmList").innerHTML = pinned.map((i) => `<li data-id="${esc(i.id)}" tabindex="0"><span class="dot" style="background:${color(i.cat)}"></span>
      <span class="nm">${esc(i.name)}</span><span class="mt">${esc(i.cat)} · ${esc(i.driveText)} · ${esc(i.cost)}</span>
      <button type="button" class="tbm-go" data-go="${esc(i.id)}">Details</button></li>`).join("");
    const key = pinned.map((i) => i.id).join(",");
    const near = pinned.filter((i) => !(i.drive > 180)); // frame the weekend-range trips; far ones are a pan away
    if (pinned.length && key !== fitted) { map.fitBounds(L.latLngBounds((near.length ? near : pinned).map((i) => C[i.id].ll)), { padding: [30, 30], maxZoom: 12, animate: !reduce() }); fitted = key; }
  }
  window.TBMap = { show };
})();
