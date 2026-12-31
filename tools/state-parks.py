#!/usr/bin/env python3
"""Hike Master: California State Parks official data for every hike in hikes/socal/*.json.

From California State Parks' own open GIS data (California Department of Parks and Recreation,
CC BY; credit "Trail and park data: California State Parks"), for hikes that run inside a state park:

  csp  {"u": park name, "i": % of the hike inside state parks,
        "t": % of that part on an official State Park trail, "r": % on a park road or fire road,
        "x": % not on the park's trail map (could be a use path or an unmapped trail),
        "c": most common State Parks trail class ("Class I".."Class IV"), "s": most common surface,
        "n": official trail names along the way (up to 3),
        "w": the park's official web page, "m": the park map link, "k": State Parks trailhead lot at the start}

Layers (ArcGIS feature services published by California State Parks, queried for the hike area only):
  RecreationalRoutes (roads and trails), ParkBoundaries, ParkingPoints (TRAILHEAD = Yes), ParkEntryPoints (web page, map links).

Run:  python3 tools/state-parks.py
      STATE_PARKS_DIR=folder  reads <layer>.geojson files from that folder instead of downloading (for tests).
If a download fails, hikes keep the values from last week. Standard library only.
"""
import json, math, os, sys, glob, time, urllib.request, urllib.parse, urllib.error
from collections import Counter, defaultdict

HIKES = "hikes/socal"
INFO_F = "hikes/stateparks.json"
BASE = "https://services2.arcgis.com/AhxrK3F6WM8ECvDi/arcgis/rest/services"
LAYERS = {
    "routes":  ("RecreationalRoutes/FeatureServer/0", "ROUTENAME,ROUTECLASS,ROUTECAT,ROUTETYPE,UNITNBR,UNITNAME"),
    "parks":   ("ParkBoundaries/FeatureServer/0", "UNITNAME,UNITNBR,SUBTYPE"),
    "parking": ("ParkingPoints/FeatureServer/0", "NAME,TYPE,UNITNBR,UNITNAME,TRAILHEAD,USETYPE"),
    "entry":   ("ParkEntryPoints/FeatureServer/2", "PARK_NAME,UNIT_NBR,PARK_WEB_PG,MAP_TYPE_1,MAP_LINK_1,MAP_TYPE_2,MAP_LINK_2,MGMT_STATUS"),
}
STEP = 25.0        # metres between route samples
ON_M = 45.0        # a sample this close to a State Parks line is "on" it (the State Parks layer is simplified, OSM is drawn separately)
WOBBLE = 4         # an "off" stretch shorter than this many samples (100 m) is map wobble, not a use path
NOMAP = 10         # a park whose hikes are on its State Parks lines less than this % overall has no trail map in this data
MIN_INSIDE = 15    # % of a hike inside state parks before it gets a csp entry
TH_M = 250.0       # trailhead lot this close to the start
summary = []

def log(*a): print(*a, flush=True)

# ---------- geometry ----------
def dec(s):
    """Google encoded polyline (precision 5) -> [[lat, lon], ...]"""
    out, i, la, lo = [], 0, 0, 0
    def n():
        nonlocal i
        r = sh = 0
        while True:
            b = ord(s[i]) - 63; i += 1
            r |= (b & 31) << sh; sh += 5
            if b < 32: break
        return ~(r >> 1) if r & 1 else r >> 1
    try:
        while i < len(s):
            la += n(); lo += n(); out.append([la / 1e5, lo / 1e5])
    except IndexError:
        pass
    return out

def hav(a, b):
    R = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(min(1, math.sqrt(h)))

def samples(ll):
    """points every STEP metres along the line"""
    if len(ll) < 2: return list(ll)
    out, carry = [ll[0]], 0.0
    for a, b in zip(ll, ll[1:]):
        d = hav(a, b)
        if d <= 0: continue
        t = STEP - carry
        while t <= d:
            f = t / d; out.append([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); t += STEP
        carry = d - (t - STEP)
    return out

BAND = 0.002   # outlines indexed in latitude bands, so a point only checks the edges at its latitude
def band_index(rings):
    """all edges of an outline (holes included) bucketed by latitude band; even-odd rule handles holes"""
    idx = defaultdict(list)
    for ring in rings:
        for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
            if y1 == y2: continue
            for b in range(math.floor(min(y1, y2) / BAND), math.floor(max(y1, y2) / BAND) + 1): idx[b].append((x1, y1, x2, y2))
    return idx

def in_poly(pt, idx):
    x, y, c = pt[1], pt[0], False
    for x1, y1, x2, y2 in idx.get(math.floor(y / BAND), ()):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c

def seg_dist(p, a, b):
    """metres from p to segment ab (lat/lon; flat approximation, fine at this scale)"""
    k = math.cos(math.radians(p[0]))
    ax, ay, bx, by, px, py = a[1] * k, a[0], b[1] * k, b[0], p[1] * k, p[0]
    dx, dy = bx - ax, by - ay
    t = 0 if dx == dy == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * 111320.0

# ---------- download ----------
def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "HikeMaster/1.0 (scoutactivitytracker.com; free Scout trip planner)"})
            with urllib.request.urlopen(req, timeout=180) as r: return json.load(r)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            log(f"  try {k + 1} failed: {e}"); time.sleep(5 * (k + 1))
    raise RuntimeError("download failed: " + url)

def layer(name, bbox):
    local = os.environ.get("STATE_PARKS_DIR")
    if local:
        return json.load(open(os.path.join(local, name + ".geojson")))["features"]
    path, fields = LAYERS[name]
    feats, off = [], 0
    while True:
        q = {"where": "1=1", "outFields": fields, "f": "geojson", "outSR": "4326", "inSR": "4326",
             "geometry": ",".join(f"{v:.4f}" for v in bbox), "geometryType": "esriGeometryEnvelope",
             "spatialRel": "esriSpatialRelIntersects", "resultOffset": off, "resultRecordCount": 2000,
             "orderByFields": "FID" if name != "entry" else "OBJECTID"}
        d = get(f"{BASE}/{path}/query?" + urllib.parse.urlencode(q))
        if "error" in d: raise RuntimeError(f"{name}: {d['error']}")
        page = d.get("features", []); feats += page; off += len(page)
        more = d.get("exceededTransferLimit") or (d.get("properties") or {}).get("exceededTransferLimit")
        if not page or (not more and len(page) < 2000): break
    log(f"{name}: {len(feats)} features")
    return feats

# ---------- main ----------
files = sorted(glob.glob(f"{HIKES}/*.json"))
data = {f: json.load(open(f)) for f in files}
hikes = [h for lst in data.values() for h in lst if h.get("p")]
lat = [h["sl"][0] for h in hikes]; lon = [h["sl"][1] for h in hikes]
bbox = (min(lon) - 0.15, min(lat) - 0.15, max(lon) + 0.15, max(lat) + 0.15)   # xmin, ymin, xmax, ymax
log(f"{len(hikes)} hikes; area {bbox}")

def write_all():
    for f, lst in data.items():
        with open(f, "w") as fh:  # same layout as tools/hike-index.mjs: one hike per line
            fh.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in lst) + "\n]\n")

def keep_last_week():
    """the weekly hike list rewrites every file, so copy each hike's csp from the last saved version (git)"""
    import subprocess
    kept = 0
    for f, lst in data.items():
        try: old = json.loads(subprocess.run(["git", "show", "HEAD:" + f], capture_output=True, text=True, check=True).stdout)
        except Exception: continue
        prev = {h.get("id"): h["csp"] for h in old if h.get("csp")}
        for h in lst:
            if "csp" not in h and h.get("id") in prev: h["csp"] = prev[h["id"]]; kept += 1
    write_all()
    return kept

try:
    L = {k: layer(k, bbox) for k in LAYERS}
except Exception as e:
    kept = keep_last_week()
    msg = f"State Parks data not refreshed this week ({e}); {kept} hikes keep last week's values."
    log(msg)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a").write("### California State Parks\n- " + msg + "\n")
    sys.exit(0)

def P(f, k): return ((f.get("properties") or {}).get(k) or "")
ABBR = {"SP": "State Park", "SB": "State Beach", "SHP": "State Historic Park", "SRA": "State Recreation Area", "SNR": "State Natural Reserve",
        "SVRA": "State Vehicular Recreation Area", "SHM": "State Historical Monument", "SMR": "State Marine Reserve", "SS": "State Seashore", "SMCA": "State Marine Conservation Area"}
KEEP_UP = {"II", "III", "IV", "OHV", "PCT", "USFS", "BLM", "CCC"}
def nice(s):
    """'CRAGS ROAD TRAIL' -> 'Crags Road Trail'; 'MALIBU CREEK SP' -> 'Malibu Creek State Park'; mixed-case names kept"""
    s = " ".join(str(s or "").split())
    if not s: return ""
    ws = s.split()
    if ws[-1].upper() in ABBR: ws[-1:] = [ABBR[ws[-1].upper()]]
    if s.upper() == s:
        def cap(w):
            core = w.strip("()[],.'\"")
            if core in KEEP_UP or not core: return w
            return w.replace(core, "-".join(p.capitalize() for p in core.split("-")))
        ws = [w if w in ABBR.values() else cap(w) for w in ws]
        ws = [w if i == 0 or w.lower() not in ("of", "and", "the", "to", "at", "in") else w.lower() for i, w in enumerate(ws)]
        ws = [w if not w.lower().startswith("(class") else w[:1] + "class" for w in ws]
    return " ".join(ws)

if len(L["routes"]) < 500 and not os.environ.get("STATE_PARKS_DIR"):
    kept = keep_last_week()
    msg = f"State Parks download looked incomplete ({len(L['routes'])} trail lines); {kept} hikes keep last week's values."
    log(msg)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a").write("### California State Parks\n- " + msg + "\n")
    sys.exit(0)

# parks: polygons with a bounding box
parks = []
for f in L["parks"]:
    g = f.get("geometry") or {}
    polys = [g["coordinates"]] if g.get("type") == "Polygon" else g.get("coordinates", []) if g.get("type") == "MultiPolygon" else []
    for poly in polys:
        rings = [[tuple(c[:2]) for c in r] for r in poly]
        if not rings or len(rings[0]) < 3: continue
        xs = [c[0] for c in rings[0]]; ys = [c[1] for c in rings[0]]
        parks.append({"name": nice(P(f, "UNITNAME")), "nbr": str(P(f, "UNITNBR")), "rings": band_index(rings), "bb": (min(ys), min(xs), max(ys), max(xs))})
PG = defaultdict(list)   # 0.1° grid of parks
for i, p in enumerate(parks):
    for y in range(math.floor(p["bb"][0] * 10), math.floor(p["bb"][2] * 10) + 1):
        for x in range(math.floor(p["bb"][1] * 10), math.floor(p["bb"][3] * 10) + 1): PG[(y, x)].append(i)
def park_at(pt):
    for i in PG.get((math.floor(pt[0] * 10), math.floor(pt[1] * 10)), ()):
        p = parks[i]; b = p["bb"]
        if b[0] <= pt[0] <= b[2] and b[1] <= pt[1] <= b[3] and in_poly(pt, p["rings"]): return p
    return None

# route segments in a fine grid (~110 m)
G = 0.001
SG = defaultdict(list)
segs = []
for f in L["routes"]:
    g = f.get("geometry") or {}
    lines = [g["coordinates"]] if g.get("type") == "LineString" else g.get("coordinates", []) if g.get("type") == "MultiLineString" else []
    cls = P(f, "ROUTECLASS")
    kind = "t" if cls == "State Park Trail" else "r"
    info = (kind, nice(P(f, "ROUTENAME")), str(P(f, "ROUTECAT")).strip(), str(P(f, "ROUTETYPE")).strip())
    for ln in lines:
        pts = [[c[1], c[0]] for c in ln]
        for a, b in zip(pts, pts[1:]):
            si = len(segs); segs.append((a, b, info))
            for y in range(math.floor(min(a[0], b[0]) / G) - 0, math.floor(max(a[0], b[0]) / G) + 1):
                for x in range(math.floor(min(a[1], b[1]) / G), math.floor(max(a[1], b[1]) / G) + 1): SG[(y, x)].append(si)
def near_route(pt, reach=ON_M):
    best, bi = reach, None
    cy, cx = math.floor(pt[0] / G), math.floor(pt[1] / G)
    k = 1 if reach <= 100 else 2
    for y in range(cy - k, cy + k + 1):
        for x in range(cx - k, cx + k + 1):
            for si in SG.get((y, x), ()):
                a, b, info = segs[si]; d = seg_dist(pt, a, b)
                if d <= best: best, bi = d, info
    return bi if reach == ON_M else (bi, best if bi else None)

# park web pages + map links, by unit number (and by name as a fallback)
pages = {}
for f in L["entry"]:
    https = lambda u: "https://" + u[7:] if str(u).startswith("http://") else str(u)
    links = [(P(f, "MAP_TYPE_1"), https(P(f, "MAP_LINK_1"))), (P(f, "MAP_TYPE_2"), https(P(f, "MAP_LINK_2")))]
    mp = next((u for t, u in links if u.startswith("https") and ("map" in t.lower() or "brochure" in t.lower() or u.lower().endswith(".pdf"))), "") or \
         next((u for t, u in links if u.startswith("https")), "")
    w = P(f, "PARK_WEB_PG"); w = w if str(w).startswith("https") else ("https://" + w[7:] if str(w).startswith("http://") else "")
    rec = {"w": w, "m": mp}
    if P(f, "UNIT_NBR"): pages.setdefault(str(P(f, "UNIT_NBR")), rec)
    if P(f, "PARK_NAME"): pages.setdefault("n:" + nice(P(f, "PARK_NAME")).lower(), rec)

lots = []
for f in L["parking"]:
    g = f.get("geometry") or {}
    if g.get("type") != "Point" or str(P(f, "TRAILHEAD")).lower() not in ("yes", "y"): continue
    lots.append(([g["coordinates"][1], g["coordinates"][0]], nice(P(f, "NAME")) or "Trailhead parking", str(P(f, "UNITNBR"))))

# ---------- each hike ----------
n_csp = n_off = 0
units = Counter()
park_on = Counter(); park_all = Counter()   # per park: samples on any State Parks line / all samples
gap = Counter()                             # how far "off" samples are from the nearest State Parks line
pending = []
for h in hikes:
    h.pop("csp", None)
    ll = dec(h["p"])
    if not ll or not any(PG.get((math.floor(a * 10), math.floor(b * 10))) for a, b in ll[::5] + ll[-1:]): continue
    pts = samples(ll)
    if not pts: continue
    inside = 0; kinds = Counter(); cls = Counter(); surf = Counter(); names = Counter(); unit = Counter()
    seq = []   # (park, info or None) for samples inside a park, in order
    for pt in pts:
        p = park_at(pt)
        if not p: continue
        seq.append([p, near_route(pt), pt])
    # short "off" stretches between "on" samples are map wobble: borrow the neighbour's line
    i = 0
    while i < len(seq):
        if seq[i][1] is None:
            j = i
            while j < len(seq) and seq[j][1] is None: j += 1
            if j - i < WOBBLE and i > 0 and j < len(seq):
                for k in range(i, j): seq[k][1] = seq[i - 1][1]
            else:
                for k in range(i, j):
                    _, d = near_route(seq[k][2], 200.0)
                    gap["45-100 m" if d and d <= 100 else "100-200 m" if d else "over 200 m"] += 1
            i = j
        else: i += 1
    for p, r, _ in seq:
        inside += 1; unit[(p["name"], p["nbr"])] += 1; park_all[p["name"]] += 1
        if not r: kinds["x"] += 1; continue
        park_on[p["name"]] += 1
        kind, nm, cat, typ = r
        kinds[kind] += 1
        if kind == "t" and cat.lower().startswith("class"): cls[cat.title().replace("Iv", "IV").replace("Iii", "III").replace("Ii", "II")] += 1
        if typ and typ.lower() not in ("not determined", ""): surf[typ] += 1
        if nm and kind == "t": names[nm] += 1
    ipct = round(100 * inside / len(pts))
    if ipct < MIN_INSIDE: continue
    (uname, unbr), _ = unit.most_common(1)[0]
    c = {"u": uname, "i": ipct, "t": round(100 * kinds["t"] / inside), "r": round(100 * kinds["r"] / inside), "x": round(100 * kinds["x"] / inside)}
    if cls: c["c"] = cls.most_common(1)[0][0]
    if surf: c["s"] = surf.most_common(1)[0][0]
    nn = [n for n, k in names.most_common(3) if k * STEP >= 150]
    if nn: c["n"] = nn
    pg = pages.get(unbr) or pages.get("n:" + uname.lower()) or {}
    if pg.get("w"): c["w"] = pg["w"]
    if pg.get("m"): c["m"] = pg["m"]
    lot = min(((hav(h["sl"], l[0]), l[1]) for l in lots), default=None)
    if lot and lot[0] <= TH_M: c["k"] = lot[1]
    h["csp"] = c; pending.append(c); units[uname] += 1

# parks the State Parks trail layer doesn't cover (run by another agency, or off-road parks with their own layer):
# no on/off-map numbers for their hikes, just the park, its page and map
nomap = {u for u in park_all if 100 * park_on[u] / park_all[u] < NOMAP}
for c in pending:
    if c["u"] in nomap:
        for k in ("t", "r", "x", "c", "s", "n"): c.pop(k, None)
        c["nm"] = 1
    elif c["x"] >= 25: n_off += 1
n_csp = len(pending)

write_all()

info = {"built": time.strftime("%Y-%m-%d", time.gmtime()), "source": "California State Parks open GIS data (California Department of Parks and Recreation), CC BY",
        "credit": "Trail and park data: California State Parks", "parks": len(parks), "routes": len(L["routes"]), "trailhead_lots": len(lots),
        "hikes": n_csp, "off_map_25": n_off, "no_trail_map": sorted(nomap)}
json.dump(info, open(INFO_F, "w"), indent=1)
summary += [f"{len(L['routes'])} State Parks road and trail lines, {len(parks)} park areas, {len(lots)} trailhead lots, {len(pages)} park pages",
            f"{n_csp} hikes run mostly inside state parks; {n_off} have a quarter or more not on the park's trail map",
            "Most hikes: " + ", ".join(f"{u} {k}" for u, k in units.most_common(8)),
            "Parks with no trail map in this data (no on/off numbers shown): " + (", ".join(sorted(nomap)) or "none"),
            "Off-the-map stretches, distance to the nearest State Parks line: " + ", ".join(f"{k} {v * STEP / 1609.34:.1f} mi" for k, v in sorted(gap.items())),
            "Most off the map: " + "; ".join(sorted((f"{u} {100 - round(100 * park_on[u] / park_all[u])}%" for u in park_all if u not in nomap and park_all[u] > 200), key=lambda t: -int(t.split()[-1][:-1]))[:6])]
for s in summary: log(s)
if os.environ.get("GITHUB_STEP_SUMMARY"):
    open(os.environ["GITHUB_STEP_SUMMARY"], "a").write("### California State Parks\n" + "\n".join("- " + s for s in summary) + "\n")
