"""Turns a log into GitHub annotations, which show on the run's summary page. Keeps compiler errors and drops the noise."""
import re, sys
level, title, path = sys.argv[1:4]
text = re.sub(r"\x1b\[[0-9;]*m", "", open(path, encoding="utf-8", errors="replace").read())
blocks = [b for b in re.split(r"\n\s*\n", text) if re.match(r"\s*error(?!: test failed)", b)] if level == "error" else []
for i, b in enumerate(["\n\n".join(blocks[k:k + 4]) for k in range(0, min(len(blocks), 32), 4)] or [text[-3500:]]):
    print(f"::{level} title={title} {i + 1}::" + b[:3800].replace("%", "%25").replace("\r", "").replace("\n", "%0A"))
