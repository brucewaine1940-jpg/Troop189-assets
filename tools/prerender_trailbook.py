"""Writes a static snapshot of the Explore tab (Good picks + first 12 trip cards) into trailbook.html and pack.html,
so the page shows trips even before (or without) JavaScript, e.g. for link previews and site checkers.
The page's own script replaces the snapshot as soon as it runs. Re-run after big data changes or each month:
    python3 tools/prerender_trailbook.py   (needs Playwright + Chrome)"""
import functools, http.server, os, re, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8799), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    for page in ["trailbook.html", "pack.html"]:
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.route("**fonts.g*/**", lambda r: r.fulfill(status=200, body=""))
        pg.route("**github.io/**", lambda r: r.fulfill(status=404, body=""))
        pg.goto(f"http://127.0.0.1:8799/{page}"); pg.wait_for_timeout(2500)
        feat = pg.evaluate("document.getElementById('feat').innerHTML")
        cards = pg.evaluate("[...document.querySelectorAll('#grid>article.card')].slice(0,12).map(c=>{c=c.cloneNode(true);c.querySelectorAll('.byg').forEach(x=>x.remove());return c.outerHTML}).join('\\n')")
        count = pg.evaluate("document.getElementById('count').innerHTML")
        path = os.path.join(ROOT, page); s = open(path).read()
        s = re.sub(r'<div id="feat">.*?<!--/snap--></div>|<div id="feat"></div>', lambda m: f'<div id="feat">{feat}<!--/snap--></div>', s, count=1, flags=re.S)
        s = re.sub(r'<div class="grid" id="grid">.*?<!--/snap--></div>|<div class="grid" id="grid"></div>', lambda m: f'<div class="grid" id="grid">{cards}<!--/snap--></div>', s, count=1, flags=re.S)
        # the count line: only on its own line, and only right before the List/Map switch (never across other markup)
        s, n = re.subn(r'<span id="count">[^\n]*?</span>(?=<div class="viewtog")', lambda m: f'<span id="count">{count}</span>', s, count=1)
        if not n: print("  (count line not found; left as is)")
        before = open(path).read()
        if abs(len(s) - len(before)) > 60000 or s.count("<section") != before.count("<section"):
            sys.exit(f"{page}: snapshot would change the page too much; nothing written")
        open(path, "w").write(s); print(page, "snapshot:", feat.count('class="fcard"'), "picks,", cards.count("<article"), "cards")
    b.close()
srv.shutdown()
