#!/usr/bin/env python3
"""Compare launchrepair-fixtures.json (node, the PWA's six launch passes) with launchrepair-swift-out.json (Swift)."""
import json, sys, os
d = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
fx = {c["name"]: c for c in json.load(open(os.path.join(d, "launchrepair-fixtures.json")))}
got = {c["name"]: c for c in json.load(open(os.path.join(d, "launchrepair-swift-out.json")))}
def norm(v):
    if isinstance(v, bool) or v is None: return v
    if isinstance(v, (int, float)): return round(float(v), 6)
    if isinstance(v, list): return [norm(x) for x in v]
    if isinstance(v, dict): return {k: norm(x) for k, x in v.items()}
    return v
ok = 0; bad = []
for n, c in fx.items():
    e, g = c["expected"], got.get(n, {}).get("got", {})
    diff = [k for k in sorted(set(e) | set(g)) if norm(e.get(k)) != norm(g.get(k))]
    if c["expectedFlags"] != got.get(n, {}).get("gotFlags"): diff.append("flags")
    if not diff: ok += 1
    else: bad.append((n, diff))
print(f"Launch PR passes parity: {ok}/{len(fx)} identical")
for n, diff in bad[:4]:
    for k in diff[:2]:
        if k == "flags": print(n, "flags\n node: ", fx[n]["expectedFlags"], "\n swift:", got[n]["gotFlags"]); continue
        print(n, k, "\n node: ", json.dumps(norm(fx[n]["expected"].get(k)))[:700], "\n swift:", json.dumps(norm(got[n]["got"].get(k)))[:700])
sys.exit(0 if not bad else 1)
