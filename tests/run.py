"""Runs the test parts in headless Edge or Chrome, three at a time.  Usage: python tests/run.py [part ...]"""
import html, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
BROWSERS = [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Google\Chrome\Application\chrome.exe", "google-chrome", "chromium"]
EXE = next(b for b in BROWSERS if os.path.exists(b) or not b.startswith("C:"))
PARTS = sys.argv[1:] or ["usage0", "usage1", "usage2", "minds", "passiveFeats", "passiveItems", "reactions", "feats", "build", "files", "luck", "day", "balance", "attacks", "features", "bosses", "pages", "resources", "rules", "damage", "saves", "effects", "space", "creatures0", "creatures1", "creatures2", "creatures3", "characters", "sheets", "sandbox", "areas", "items", "originals", "maps", "tactics", "ahead", "legendary", "doors", "shapes", "goals", "phases", "why", "play"]


def run(part):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        cmd = [EXE, "--headless=new", "--disable-gpu", "--allow-file-access-from-files", f"--user-data-dir={tmp}", *(["--virtual-time-budget=20000"] if part == "files" else []), "--dump-dom", f"{(HERE / 'index.html').as_uri()}?part={part}"]
        try:
            dom = subprocess.run(cmd, capture_output=True, timeout=90).stdout.decode("utf-8", "replace")
        except subprocess.TimeoutExpired:
            return part, "FAIL timed out after 90 seconds"
    found = re.search(r'<pre id="out">(.*?)</pre>', dom, re.S)
    return part, html.unescape(found.group(1)) if found else "FAIL no output"


failed = 0
with ThreadPoolExecutor(3) as pool:
    for part, text in pool.map(run, PARTS):
        failed += len(re.findall(r"^FAIL", text, re.M)) + ("DONE" not in text)
        print(f"== {part}\n{text}")
print("\nALL PASSED" if not failed else f"\n{failed} FAILED")
sys.exit(bool(failed))
