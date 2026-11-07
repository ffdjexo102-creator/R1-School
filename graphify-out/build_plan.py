import json
import sys
from pathlib import Path

d = json.loads(Path("graphify-out/.graphify_detect.json").read_text(encoding="utf-8"))
root = d["scan_root"]

docs = [(f, sum(1 for _ in Path(f).open(encoding="utf-8", errors="ignore")))
        for f in d["files"].get("document", [])
        if "\\phet\\" not in f and "/phet/" not in f]
docs.sort(key=lambda x: (str(Path(x[0]).parent).lower().replace("\\", "/"), x[0].lower()))

chunks = []


def add_docs(files):
    chunks.append({"kind": "docs", "files": [f for f, _ in files], "ranges": []})


cur_f, cur_lines = [], 0
for f, n in docs:
    if n > 6000:
        if cur_f:
            add_docs(cur_f)
            cur_f, cur_lines = [], 0
        pos, idx = 1, 0
        while pos <= n:
            chunks.append({"kind": "range", "file": f, "offset": pos,
                           "limit": min(6000, n - pos + 1), "part": idx + 1,
                           "total_lines": n})
            pos += 6000
            idx += 1
        continue
    if cur_f and (len(cur_f) >= 25 or cur_lines + n > 6000):
        add_docs(cur_f)
        cur_f, cur_lines = [], 0
    cur_f.append((f, n))
    cur_lines += n
if cur_f:
    add_docs(cur_f)

imgs = d["files"].get("image", [])
imgs.sort(key=lambda x: str(Path(x).parent).lower().replace("\\", "/"))
for i in range(0, len(imgs), 15):
    chunks.append({"kind": "imgs", "files": imgs[i:i + 15], "ranges": []})

line_max = 0
for c in chunks:
    if c["kind"] == "range":
        line_max = max(line_max, c["limit"])
    elif c["kind"] == "docs":
        line_max = max(line_max, sum(n for f, n in [(x, 0) for x in c["files"]]))

manifest = {"root": root, "chunks": chunks}
Path("graphify-out/.graphify_plan.json").write_text(
    json.dumps(manifest, ensure_ascii=False), encoding="utf-8")

kinds = {}
for c in chunks:
    kinds[c["kind"]] = kinds.get(c["kind"], 0) + 1
print("chunks:", len(chunks), kinds)
sys.exit(0)
