"""Runs the JavaScript and Rust engines side by side in a headless browser.

  python rust/compare.py fixtures            record the reference fights used by `cargo test`
  python rust/compare.py check [n] [seeds] [from]   play n random match-ups in both and report any difference
  python rust/compare.py ahead [n] [seeds] [from]   the same, with creatures that think ahead
  python rust/compare.py speed [goes]        time both
"""
import html, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
JS = HERE.parent / "js"
PACKED = JS / "rust-engine.js"                                                # written by pack.py
APP = "engine spells importer specials monsters monsters-more monsters-own swim reactions grants classes subclasses feats items tip extras maps mapmaker".split()


def browser():
    for name in ("google-chrome", "chromium", "chrome", "msedge"):
        if shutil.which(name): return shutil.which(name)
    for p in (r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Google\Chrome\Application\chrome.exe"):
        if Path(p).exists(): return p
    sys.exit("No Chrome or Edge found.")


def run(code, wasm=True, timeout=600):
    data = re.search(r'"([A-Za-z0-9+/=]+)"', PACKED.read_text("utf-8"))[1] if wasm else ""
    srcs = [JS / (f + ".js") for f in APP] + [JS / "rust-bridge.js", HERE / "web" / "compare.js"]
    page = '<!doctype html><meta charset="utf-8"><pre id="out">nothing ran</pre>' + "".join(f'<script src="{s.as_uri()}"></script>' for s in srcs) + f"""<script>
let text; try {{ const rust = {'RustBridge.start(Uint8Array.from(atob("' + data + '"), c => c.charCodeAt(0)))' if wasm else 'null'}; const L = []; const say = s => L.push(s); {code}; text = L.join("\\n"); }} catch (e) {{ text = "CRASH " + e.stack; }}
document.getElementById("out").textContent = text;</script>"""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        p = Path(d) / "p.html"
        p.write_text(page, encoding="utf-8")
        args = [browser(), "--headless=new", "--disable-gpu", "--allow-file-access-from-files", f"--user-data-dir={d}/u", "--dump-dom", p.as_uri()]
        if os.environ.get("CI"): args.insert(1, "--no-sandbox")
        out = subprocess.run(args, capture_output=True, timeout=timeout).stdout.decode("utf-8", "replace")
    m = re.search(r'<pre id="out">(.*?)</pre>', out, re.S)
    return html.unescape(m[1]) if m else "CRASH no answer from the browser"


what, rest = (sys.argv[1:2] or ["check"])[0], sys.argv[2:]
if what == "fixtures":
    t = run("say(Compare.fixtures())", wasm=False)
    if t.startswith("CRASH"): sys.exit(t)
    (HERE / "fixtures" / "fights.txt").write_text(t + "\n", encoding="utf-8", newline="\n")
    print(t.count("\nfight "), "fights recorded")
elif what in ("check", "ahead"):
    n, seeds = int(rest[0]) if rest else 300, int(rest[1]) if len(rest) > 1 else 3
    t = run(f"""const r = Compare.check(rust, {n}, {seeds}, {int(rest[2]) if len(rest) > 2 else 0}, {int(what == "ahead")});
say((r.bad.length ? "DIFFERENT " : "SAME ") + r.fights + " fights, " + r.events + " events, " + r.creatures + " of " + r.of + " creatures, " + r.heroes + " different characters, " + r.full + " without room, " + r.bad.length + " differences; seen: " + Object.entries(r.rare).map(e => e[0] + " " + e[1]).join(", ")); if (r.bad.length) say("feats in differing fights: " + Object.entries(r.blame).sort((a, b) => eval(b[1]) - eval(a[1])).slice(0, 45).map(e => e.join(" ")).join(", ")); r.bad.filter(t => !t.includes(": statistics")).slice(0, 4).forEach(t => say(t.slice(t.indexOf(" seed "))))""")
    print(t)
    sys.exit(0 if t.startswith("SAME") else 1)
elif what == "speed":
    print(run(f"""for (const r of Compare.speed(rust, {int(rest[0]) if rest else 5})) say(r.why ? r.name + ": " + r.why : r.name + ": JavaScript " + r.js.toFixed(2) + " ms, Rust " + r.rust.toFixed(2) + " ms, " + r.times.toFixed(1) + "x" + (r.same ? "" : "  RESULTS DIFFER"))"""))
else:
    sys.exit(__doc__)
