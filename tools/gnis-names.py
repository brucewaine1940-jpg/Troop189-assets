#!/usr/bin/env python3
"""Hike Master: official USGS place names (GNIS, public domain) for hike destinations OpenStreetMap is missing.

Downloads the USGS Geographic Names Information System file for California and keeps the summits, falls,
springs and gaps (saddles) in Southern California: hikes/gnis.json  {"built", "credit", "n": [[name, lat, lon, kind], ...]}
kind: peak, falls, water, saddle (the same kinds tools/hike-index.mjs uses).
tools/hike-index.mjs adds a name as a destination only when OpenStreetMap has nothing by that name nearby
and a trail passes close by. If the download fails, last week's file stays.
Standard library only.
"""
import csv, io, json, os, sys, time, urllib.request, zipfile

URL = "https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/DomesticNames/DomesticNames_CA_Text.zip"
OUT = "hikes/gnis.json"
BOX = (32.3, -121.6, 36.1, -113.9)   # Southern California, as the hike list
KIND = {"summit": "peak", "falls": "falls", "spring": "water", "gap": "saddle"}

def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "HikeMaster/1.0 (scoutactivitytracker.com; free Scout trip planner)"})
            with urllib.request.urlopen(req, timeout=300) as r: return r.read()
        except Exception as e:
            print(f"  try {k + 1} failed: {e}", flush=True); time.sleep(10 * (k + 1))
    raise RuntimeError("download failed")

def summary(msg):
    print(msg)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a").write("### USGS place names\n- " + msg + "\n")

src = os.environ.get("GNIS_FILE")   # a local zip or txt, for tests
try:
    raw = open(src, "rb").read() if src else get(URL)
except Exception as e:
    summary(f"USGS place names not refreshed this week ({e}); last week's list stays."); sys.exit(0)
if raw[:2] == b"PK":
    z = zipfile.ZipFile(io.BytesIO(raw)); name = next(n for n in z.namelist() if n.lower().endswith(".txt")); raw = z.read(name)
text = raw.decode("utf-8-sig", errors="replace")
rows = csv.reader(io.StringIO(text), delimiter="|")
head = [h.strip().lower() for h in next(rows)]
col = lambda *keys: next(i for i, h in enumerate(head) if all(k in h for k in keys))
iN, iC, iY, iX = col("feature_name"), col("feature_class"), col("lat", "dec"), col("lon", "dec")
out, seen = [], set()
for r in rows:
    try:
        kind = KIND.get(r[iC].strip().lower()); lat, lon = float(r[iY]), float(r[iX])
    except (IndexError, ValueError):
        continue
    if not kind or not (BOX[0] <= lat <= BOX[2] and BOX[1] <= lon <= BOX[3]) or (lat == 0 and lon == 0): continue
    nm = r[iN].strip()
    k = (nm, round(lat, 3), round(lon, 3))
    if not nm or k in seen: continue
    seen.add(k); out.append([nm, round(lat, 5), round(lon, 5), kind])
if len(out) < 500:
    summary(f"USGS place names looked incomplete ({len(out)} places); last week's list stays."); sys.exit(0)
out.sort(key=lambda a: (a[1], a[2]))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w") as f:
    f.write('{"built":"%s","credit":"Place names: USGS Geographic Names Information System (public domain)","n":[\n' % time.strftime("%Y-%m-%d", time.gmtime()))
    f.write(",\n".join(json.dumps(a, ensure_ascii=False) for a in out) + "\n]}\n")
by = {}
for a in out: by[a[3]] = by.get(a[3], 0) + 1
summary(f"{len(out)} places in Southern California: " + ", ".join(f"{v} {k}" for k, v in sorted(by.items())))
