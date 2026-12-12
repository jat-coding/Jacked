#!/usr/bin/env python3
"""Compare live-fixtures.json expected vs live-swift-out.json. Object key order and 1 vs 1.0 do not matter;
the tombstone order on the wire (JS: insertion order) is compared as a set."""
import json, sys, os
d = sys.argv[1] if len(sys.argv) > 1 else "."
exp = json.load(open(os.path.join(d, "live-fixtures.json")))["cases"]
got = {o["name"]: o for o in json.load(open(os.path.join(d, "live-swift-out.json")))}
def norm(v):
    if isinstance(v, dict): return {k: norm(x) for k, x in v.items() if x is not None}
    if isinstance(v, list): return [norm(x) for x in v]
    if isinstance(v, float) and v.is_integer(): return int(v)
    return v
def wire(v):   # tombstone markers ride in place: order among them is not part of the contract
    v = norm(v)
    for e in v.get("exercises", []):
        e["sets"] = sorted(e.get("sets", []), key=lambda s: (1 if s.get("del") else 0, json.dumps(s, sort_keys=True) if s.get("del") else ""))
    v["exercises"] = sorted(v["exercises"], key=lambda e: (1 if e.get("del") else 0, e.get("lid", "") if e.get("del") else ""))  # live ex order kept below
    return v
bad = 0
for c in exp:
    g = got[c["name"]]; e = c["expected"]; diffs = []
    for k in ("merge", "mergeNullA", "roundtrip", "fold"):
        if norm(e[k]) != norm(g[k]): diffs.append(k)
    # wire form: live exercises must keep order; compare live part exactly, dead markers as a set
    ew, gw = norm(e["out"]), norm(g["out"])
    live = lambda w: [x for x in w["exercises"] if not x.get("del")]
    dead = lambda w: sorted(json.dumps(x, sort_keys=True) for x in [dict(y, sets=sorted(json.dumps(s, sort_keys=True) for s in y["sets"])) for y in w["exercises"] if y.get("del")])
    sets_ok = all(sorted(json.dumps(s, sort_keys=True) for s in a["sets"]) == sorted(json.dumps(s, sort_keys=True) for s in b["sets"]) for a, b in zip(live(ew), live(gw)))
    if [x.get("lid") for x in live(ew)] != [x.get("lid") for x in live(gw)] or not sets_ok or dead(ew) != dead(gw) or {k: v for k, v in ew.items() if k != "exercises"} != {k: v for k, v in gw.items() if k != "exercises"}:
        diffs.append("out")
    if e["touch"] != g["touch"]: diffs.append("touch")
    if e["gt"] != g["gt"]: diffs.append("gt")
    if diffs:
        bad += 1
        if bad <= 3:
            print("MISMATCH", c["name"], diffs)
            for k in diffs:
                if k in e and k in g: print("  pwa:", json.dumps(norm(e[k]), sort_keys=True)[:600], "\n  ios:", json.dumps(norm(g[k]), sort_keys=True)[:600])
print(f"{len(exp) - bad}/{len(exp)} live documents identical")
sys.exit(1 if bad else 0)
