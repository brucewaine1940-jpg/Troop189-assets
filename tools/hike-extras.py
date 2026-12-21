#!/usr/bin/env python3
"""Hike Master: shade and cell coverage along every hike in hikes/socal/*.json.

For each hike it walks the route (the "p" line) in 100 m steps and adds:
  sd  one character per 100 m, "0"-"9": share of tree cover within ~15 m of the trail (0 = none, 9 = all),
      from ESA WorldCover 10 m 2021 (CC BY 4.0, class 10 = tree cover). Canyon walls and buildings are not counted.
  cv  one character per 100 m, "0"-"7": which carriers report 4G LTE coverage there, as bits
      1 = AT&T, 2 = Verizon, 4 = T-Mobile. From the FCC National Broadband Map (H3 hexagons, carrier-reported,
      not measured). Needs the FCC_USERNAME and FCC_API_TOKEN secrets; skipped without them.

Run:  python3 tools/hike-extras.py [--shade] [--cell]   (both by default)
Needs: pip install rasterio h3 numpy
Downloads go to ./extras-cache (kept between runs by the workflow).
"""
import json, math, os, re, sys, glob, zipfile, sqlite3, struct, io, time, urllib.request, urllib.error

HIKES = "hikes/socal"
CACHE = os.environ.get("EXTRAS_CACHE", "extras-cache")
STEP = 100.0          # metres per character
SUB = 10              # sample points per step (every 10 m)
os.makedirs(CACHE, exist_ok=True)
args = set(sys.argv[1:])
DO_SHADE = "--cell" not in args or "--shade" in args
DO_CELL = "--shade" not in args or "--cell" in args
summary = []

def log(*a):
    print(*a, flush=True)

# ---------- route helpers ----------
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
        pass  # a damaged line: keep the points read so far
    return out

def hav(a, b):
    R, t = 6371008.8, math.pi / 180
    dl, dn = (b[0] - a[0]) * t, (b[1] - a[1]) * t
    x = math.sin(dl / 2) ** 2 + math.cos(a[0] * t) * math.cos(b[0] * t) * math.sin(dn / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))

def samples(ll):
    """Points every STEP/SUB metres along the line, grouped by 100 m step: [[pt, ...], ...]"""
    if len(ll) < 2: return []
    pts, d_at, acc = [], STEP / SUB / 2, 0.0
    for a, b in zip(ll, ll[1:]):
        seg = hav(a, b)
        while seg > 0 and d_at <= acc + seg:
            f = (d_at - acc) / seg
            pts.append([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); d_at += STEP / SUB
        acc += seg
    return [pts[k:k + SUB] for k in range(0, len(pts), SUB)]

def load_hikes():
    files = sorted(glob.glob(os.path.join(HIKES, "*.json")))
    data = {f: json.load(open(f)) for f in files}
    return data

def save_hikes(data):
    for f, lst in data.items():
        with open(f, "w") as fh:  # same layout as tools/hike-index.mjs: one hike per line
            fh.write("[\n" + ",\n".join(json.dumps(h, ensure_ascii=False, separators=(",", ":")) for h in lst) + "\n]\n")

def download(url, dest, headers=None, tries=3):
    if os.path.exists(dest) and os.path.getsize(dest) > 0: return dest
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "HikeMaster/1.0 (scout trip planner)", **(headers or {})})
            with urllib.request.urlopen(req, timeout=600) as r, open(dest + ".part", "wb") as out:
                while True:
                    b = r.read(1 << 20)
                    if not b: break
                    out.write(b)
            os.replace(dest + ".part", dest); return dest
        except Exception as e:
            log(f"  download try {k + 1} failed: {e}"); time.sleep(5 * (k + 1))
    return None

# ---------- shade: ESA WorldCover ----------
def wc_tile(lat, lon):
    la, lo = math.floor(lat / 3) * 3, math.floor(lon / 3) * 3
    return f"{'N' if la >= 0 else 'S'}{abs(la):02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}"

def shade(data):
    import numpy as np, rasterio
    from rasterio.windows import Window
    by_tile = {}
    for f, lst in data.items():
        for h in lst:
            if h.get("p"):
                ll = dec(h["p"]); h["_ll"] = ll
                by_tile.setdefault(wc_tile(*ll[0]), []).append(h)
    done = 0
    for tile, hikes in sorted(by_tile.items()):
        url = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"
        path = download(url, os.path.join(CACHE, f"wc_{tile}.tif"))
        if not path: log(f"WorldCover tile {tile} could not be downloaded; {len(hikes)} hikes without shade"); continue
        with rasterio.open(path) as ds:
            for h in hikes:
                ll = h["_ll"]
                rows_cols = [ds.index(p[1], p[0]) for p in ll]
                r0 = max(0, min(r for r, c in rows_cols) - 3); r1 = min(ds.height, max(r for r, c in rows_cols) + 4)
                c0 = max(0, min(c for r, c in rows_cols) - 3); c1 = min(ds.width, max(c for r, c in rows_cols) + 4)
                if r1 <= r0 or c1 <= c0: continue
                a = ds.read(1, window=Window(c0, r0, c1 - c0, r1 - r0))
                tree = (a == 10)
                out = []
                for grp in samples(ll):
                    v = []
                    for p in grp:
                        r, c = ds.index(p[1], p[0]); r -= r0; c -= c0
                        if 0 <= r < tree.shape[0] and 0 <= c < tree.shape[1]:
                            v.append(tree[max(0, r - 1):r + 2, max(0, c - 1):c + 2].mean())  # 3x3 pixels, ~30 m square
                    out.append(str(min(9, round(9 * sum(v) / len(v)))) if v else "0")
                if out: h["sd"] = "".join(out); done += 1
    for lst in data.values():
        for h in lst: h.pop("_ll", None)
    shaded = sum(1 for lst in data.values() for h in lst if h.get("sd") and int(round(sum(map(int, h["sd"])) / len(h["sd"]))) >= 4)
    INFO["sd"] = {"source": "ESA WorldCover 10 m 2021 (CC BY 4.0)", "built": time.strftime("%Y-%m-%d")}
    summary.append(f"Shade: {done} hikes measured from ESA WorldCover; {shaded} are mostly shaded.")
    log(summary[-1])

# ---------- cell: FCC National Broadband Map, H3 hexagons ----------
CARRIERS = [(1, "AT&T", re.compile(r"\bat&?t\b|at&t mobility|cingular", re.I)),
            (2, "Verizon", re.compile(r"verizon|cellco", re.I)),
            (4, "T-Mobile", re.compile(r"t-?mobile", re.I))]
API = "https://bdc.fcc.gov/api/public/map"

def fcc_get(path, user, token, binary=False):
    req = urllib.request.Request(API + path, headers={"username": user, "hash_value": token, "User-Agent": "HikeMaster/1.0", "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=300) as r:
        b = r.read()
    return b if binary else json.loads(b)

def h3_cell():
    import h3
    if hasattr(h3, "latlng_to_cell"): return lambda la, lo: h3.latlng_to_cell(la, lo, 9)
    return lambda la, lo: h3.geo_to_h3(la, lo, 9)

H3RX = re.compile(r"^89[0-9a-f]{13}$")

def hexes_in_zip(path, wanted):
    """Every H3 res-9 hexagon id in the zip (GeoPackage or shapefile .dbf) that is in `wanted`."""
    got, z = set(), zipfile.ZipFile(path)
    for name in z.namelist():
        low = name.lower()
        if low.endswith(".gpkg"):
            tmp = os.path.join(CACHE, "tmp.gpkg")
            with z.open(name) as src, open(tmp, "wb") as out: out.write(src.read())
            con = sqlite3.connect(tmp)
            tables = [r[0] for r in con.execute("select table_name from gpkg_contents")] or [r[0] for r in con.execute("select name from sqlite_master where type='table'")]
            for t in tables:
                cols = [r[1] for r in con.execute(f'pragma table_info("{t}")')]
                for col in cols:
                    try: sample = [r[0] for r in con.execute(f'select "{col}" from "{t}" limit 20')]
                    except Exception: continue
                    if sample and all(isinstance(v, str) and H3RX.match(v.lower()) for v in sample if v):
                        for (v,) in con.execute(f'select "{col}" from "{t}"'):
                            if v and v.lower() in wanted: got.add(v.lower())
            con.close(); os.remove(tmp)
        elif low.endswith(".dbf"):
            b = z.read(name)
            nrec, hlen, rlen = struct.unpack("<IHH", b[4:12])
            fields, off = [], 32
            while b[off] != 0x0D:
                fname = b[off:off + 11].split(b"\0")[0].decode("latin-1"); flen = b[off + 16]
                fields.append((fname, flen)); off += 32
            pos = 1; spans = []
            for fname, flen in fields: spans.append((fname, pos, pos + flen)); pos += flen
            for i in range(nrec):
                rec = b[hlen + i * rlen: hlen + (i + 1) * rlen]
                for fname, s, e in spans:
                    v = rec[s:e].decode("latin-1").strip().lower()
                    if H3RX.match(v):
                        if v in wanted: got.add(v)
                        break
    return got

def cell(data):
    user, token = os.environ.get("FCC_USERNAME", ""), os.environ.get("FCC_API_TOKEN", "")
    if not user or not token:
        summary.append("Cell coverage: skipped (add the FCC_USERNAME and FCC_API_TOKEN secrets to turn it on)."); log(summary[-1]); return
    to_cell = h3_cell()
    # every hexagon the hikes pass through
    hk_cells = []
    for lst in data.values():
        for h in lst:
            if not h.get("p"): continue
            hk_cells.append((h, [[to_cell(p[0], p[1]) for p in grp] for grp in samples(dec(h["p"]))]))
    wanted = {c for _, groups in hk_cells for g in groups for c in g}
    log(f"{len(hk_cells)} hikes pass through {len(wanted):,} hexagons")
    try:
        dates = fcc_get("/listAsOfDates", user, token)
        av = sorted({d.get("as_of_date", "")[:10] for d in dates.get("data", []) if d.get("data_type") == "availability"})
        asof = av[-1]
        files = fcc_get(f"/downloads/listAvailabilityData/{asof}", user, token).get("data", [])
    except Exception as e:
        summary.append(f"Cell coverage: the FCC site didn't answer ({e}); kept last week's coverage."); log(summary[-1]); return
    log(f"FCC data as of {asof}: {len(files)} files listed")
    for old in glob.glob(os.path.join(CACHE, "fcc_*.zip")):  # coverage from older FCC releases isn't needed any more
        if f"fcc_{asof}_" not in old: os.remove(old)
    covered = {}
    for bit, label, rx in CARRIERS:
        def ok(f):
            txt = json.dumps(f).lower()
            return (str(f.get("state_fips", "")).zfill(2) == "06" or "california" in txt) and rx.search(f.get("provider_name", "") or "") \
                and ("4g" in txt or str(f.get("technology_code", "")) == "400") and "hex" in txt and "voice" not in txt
        pick = [f for f in files if ok(f)]
        if not pick:
            sample = [{k: f.get(k) for k in ("file_id", "category", "subcategory", "technology_type", "technology_code", "provider_name", "state_fips", "file_name")} for f in files if rx.search(json.dumps(f))][:5]
            summary.append(f"Cell coverage: no California 4G LTE hexagon file found for {label}. Files seen: {json.dumps(sample)[:600]}"); log(summary[-1]); continue
        hexes = set()
        for f in pick[:2]:
            fid = f.get("file_id"); dest = os.path.join(CACHE, f"fcc_{asof}_{fid}.zip")
            if not os.path.exists(dest):
                b = None
                for p in (f"/downloads/downloadFile/availability/{fid}", f"/downloads/downloadFile/availability/{fid}/1"):
                    try: b = fcc_get(p, user, token, binary=True); break
                    except Exception as e: log(f"  {p}: {e}")
                if not b: continue
                open(dest, "wb").write(b)
            try: hexes |= hexes_in_zip(dest, wanted)
            except Exception as e: log(f"  couldn't read {f.get('file_name')}: {e}")
        covered[bit] = hexes
        log(f"{label}: {len(hexes):,} of the hikes' hexagons covered ({', '.join(str(f.get('file_name')) for f in pick[:2])})")
    if not covered:
        summary.append("Cell coverage: nothing read; kept last week's coverage."); return
    n = 0
    for h, groups in hk_cells:
        out = []
        for g in groups:
            m = 0
            for bit, hexes in covered.items():
                if sum(c in hexes for c in g) * 2 >= len(g): m |= bit
            out.append(str(m))
        if out: h["cv"] = "".join(out); n += 1
    labels = ", ".join(l for b, l, _ in CARRIERS if b in covered)
    INFO["cv"] = {"carriers": [[b, l] for b, l, _ in CARRIERS if b in covered], "asof": asof}
    summary.append(f"Cell coverage: {n} hikes, carriers read: {labels} (FCC data as of {asof}, carrier-reported).")
    log(summary[-1])

# last good results, so a week when ESA or the FCC doesn't answer keeps what was there (only for unchanged routes)
LAST = os.path.join(CACHE, "extras-last.json")
def carry_over(data, key):
    try: last = json.load(open(LAST))
    except Exception: last = {}
    n = 0
    for lst in data.values():
        for h in lst:
            o = last.get(h.get("id", ""))
            if o and o.get("p") == h.get("p") and o.get(key) and not h.get(key): h[key] = o[key]; n += 1
    return n
def remember(data):
    try: last = json.load(open(LAST))
    except Exception: last = {}
    for lst in data.values():
        for h in lst:
            if h.get("id") and (h.get("sd") or h.get("cv")):
                last[h["id"]] = {"p": h.get("p"), "sd": h.get("sd") or last.get(h["id"], {}).get("sd"), "cv": h.get("cv") or last.get(h["id"], {}).get("cv")}
    json.dump(last, open(LAST, "w"))

INFO_F = "hikes/extras.json"   # what the shade and cell letters mean, for Find a hike
try: INFO = json.load(open(INFO_F))
except Exception: INFO = {}
data = load_hikes()
log(f"{sum(len(v) for v in data.values())} hikes in {len(data)} files")
if DO_SHADE:
    try: shade(data)
    except Exception as e: summary.append(f"Shade: failed ({e}); kept last week's shade."); log(summary[-1])
if DO_CELL:
    try: cell(data)
    except Exception as e: summary.append(f"Cell coverage: failed ({e}); kept last week's coverage."); log(summary[-1])
for key, what in (("sd", "shade"), ("cv", "cell coverage")):
    k = carry_over(data, key)
    if k: summary.append(f"Kept last good {what} for {k} hikes."); log(summary[-1])
remember(data)
save_hikes(data)
json.dump(INFO, open(INFO_F, "w"), indent=1)
if os.environ.get("GITHUB_STEP_SUMMARY"):
    open(os.environ["GITHUB_STEP_SUMMARY"], "a").write("### Shade and cell coverage\n" + "\n".join("- " + s for s in summary) + "\n")
