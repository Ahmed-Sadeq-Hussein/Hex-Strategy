"""Runs the test parts in headless Edge or Chrome, three at a time.  Usage: python tests/run.py [part ...]"""
import html, os, re, subprocess, sys, tempfile, threading
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
BROWSERS = [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Google\Chrome\Application\chrome.exe", "google-chrome", "chromium"]
FLAGS = ["--no-sandbox"] if os.environ.get("CI") else []          # test machines often forbid the browser's sandbox; only our own files are opened
EXE = next(b for b in BROWSERS if os.path.exists(b) or not b.startswith("C:"))
PARTS = sys.argv[1:] or ["start", "art", "engines", "tips", "challenge", "duel", "bestParties", "campaign", "water", "usage0", "usage1", "usage2", "minds", "featRules", "weaponFeats", "passiveFeats", "passiveItems", "reactions", "gear", "arms", "feats", "capstones", "build", "content", "files", "luck", "day", "balance", "attacks", "features", "bosses", "pages", "resources", "rules", "damage", "saves", "effects", "space", "creatures0", "creatures1", "creatures2", "creatures3", "characters", "classRules", "fixes", "newRules", "sheets", "sandbox", "areas", "items", "originals", "maps", "tactics", "ahead", "legendary", "doors", "shapes", "goals", "phases", "why", "play", "playMagic", "creatureTraits", "banish", "closeIn"]


def start():
    """Opens the real app at #watch and checks that a fight is playing."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        cmd = [EXE, "--headless=new", *FLAGS, "--disable-gpu", "--allow-file-access-from-files", f"--user-data-dir={tmp}", "--virtual-time-budget=6000", "--dump-dom", f"{(HERE.parent / 'index.html').as_uri()}#watch"]
        try:
            dom = subprocess.run(cmd, capture_output=True, timeout=120).stdout.decode("utf-8", "replace")
        except subprocess.TimeoutExpired:
            return "FAIL the app opens  [timed out]"
    shown = re.search(r'<div id="show">.*?Young red dragon.*?<canvas', dom, re.S)
    lines = len(re.findall(r'data-i="\d+"', dom))
    src = lambda n: (HERE.parent / "js" / n).read_text("utf-8")
    page = set(re.findall(r"[\w]+", re.sub(r"\([^()]*\) =>.*?(?=, \w+:|$)", "", next(l for l in src("app.js").splitlines() if "run, one, hand: playIt" in l))))
    clash = {b for b in re.findall(r'<button[^>]*data-a="(\w+)"', src("replay.js"))} & page
    names = {n.encode().decode("unicode_escape") if "\\" in n else n for n in re.findall(r'\["([^"]+)", four\(', src("app.js"))}
    # specials.js is only used by tools/fetch_srd.py and the tests.
    # Both pages list the scripts by hand. The tests may leave out pages, but must load the rest in the same order.
    scripts = lambda p: re.findall(r'src="[./]*js/([\w-]+)\.js', p.read_text("utf-8"))
    app_js, test_js = scripts(HERE.parent / "index.html"), scripts(HERE / "index.html")
    stray = [x.stem for x in (HERE.parent / "js").glob("*.js") if x.stem not in app_js + ["specials"]] + [x for x in test_js if x not in app_js + ["specials"]]
    best = set(re.findall(r'^  "([^"]+)": \{', src("best.js"), re.M))
    return f"{'PASS' if not stray else 'FAIL'} every script file is loaded by the app  [{' '.join(stray) or len(app_js)}]\n{'PASS' if names == best else 'FAIL'} every ready-made fight has a best party  [{len(best)} of {len(names)}{' ' + str(names ^ best) if names ^ best else ''}]\n{'PASS' if shown else 'FAIL'} the app opens and one click shows a fight\n{'PASS' if lines > 40 else 'FAIL'} with a full log  [{lines} lines]\n{'FAIL' if clash else 'PASS'} replay buttons do not trigger page buttons  [{' '.join(sorted(clash))}]\nDONE"


def ready_made():
    """The ids of every creature in the app's ready-made fights."""
    lines = (HERE.parent / "js" / "app.js").read_text("utf-8").split("const PRESETS = ", 1)[1].split("const SHOW", 1)[0]
    return ",".join(sorted(set(re.findall(r'\["([a-z0-9-]+)", \d+[\],]', lines))))


class Hold(BaseHTTPRequestHandler):
    """The browser prints a page as soon as it has loaded, even if a test is still reading a file.
    So the page asks for a picture at /hold, which only answers once the page has asked for /free.
    Each part has its own signal, as in /hold/files, so that one part cannot cut off another."""
    free = {p: threading.Event() for p in ("files", "engines", "art", "duel")}

    def do_GET(self):
        _, what, part = self.path.split("/")
        if what == "free":
            Hold.free[part].set()
        else:
            Hold.free[part].wait(120)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *_):
        pass


def run(part):
    if part == "start":
        return part, start()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        cmd = [EXE, "--headless=new", *FLAGS, "--disable-gpu", "--allow-file-access-from-files", f"--user-data-dir={tmp}", "--dump-dom", f"{(HERE / 'index.html').as_uri()}?part={part}" + (f"&hold={server.server_port}" if part in Hold.free else "") + (f"&fights={ready_made()}" if part == "art" else "")]
        try:
            dom = subprocess.run(cmd, capture_output=True, timeout=240).stdout.decode("utf-8", "replace")
        except subprocess.TimeoutExpired:
            return part, "FAIL timed out after 240 seconds"
    found = re.search(r'<pre id="out">(.*?)</pre>', dom, re.S)
    return part, html.unescape(found.group(1)) if found else "FAIL no output"


server = ThreadingHTTPServer(("127.0.0.1", 0), Hold)
server.daemon_threads = True
threading.Thread(target=server.serve_forever, daemon=True).start()
failed = 0
with ThreadPoolExecutor(3) as pool:
    for part, text in pool.map(run, PARTS):
        failed += len(re.findall(r"^FAIL", text, re.M)) + ("DONE" not in text)
        print(f"== {part}\n{text}")
print("\nALL PASSED" if not failed else f"\n{failed} FAILED")
sys.exit(bool(failed))
