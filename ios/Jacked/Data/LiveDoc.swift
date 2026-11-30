import Foundation

/// D011: the live shared workout's pure document rules, ported function by function from index.html
/// (LIVE SHARED WORKOUT section, ~3440-3680): liveGt, liveSeq, mergeLive, liveIn, liveOut, liveFold, liveTouch.
/// Wire contract: watch-client/WATCH_BRIDGE.md A17. Everything works on JSON documents (not the Swift model) so a
/// field this app does not model survives a merge, exactly as in the web app, and a merge that changes nothing
/// compares equal to the server row (no endless writes).
/// Parity: ios/Tests/parity/live-run.sh runs the PWA's own functions against these on random documents.
enum LiveDoc {
    typealias Obj = [String: JSONValue]

    // MARK: helpers

    /// JS truthiness of a string field (`e.lid || ...`): present and non-empty.
    private static func str(_ v: JSONValue?) -> String? {
        if case .string(let s)? = v, !s.isEmpty { return s }
        return nil
    }
    private static func num(_ v: JSONValue?) -> Double {
        guard let d = v?.double, d.isFinite else { return 0 }
        return d
    }
    /// JS string `>` : UTF-16 code unit order.
    private static func jsGreater(_ a: String, _ b: String) -> Bool { Array(b.utf16).lexicographicallyPrecedes(Array(a.utf16)) }

    /// canonJson(): JSON with object keys sorted, integral numbers without a ".0". Only ever compared with itself.
    static func canon(_ v: JSONValue) -> String {
        switch v {
        case .null: return "null"
        case .bool(let b): return b ? "true" : "false"
        case .number(let d):
            if d == d.rounded(), abs(d) < 1e15 { return String(Int64(d)) }
            return d.isFinite ? "\(d)" : "null"
        case .string(let s):
            let data = (try? JSONEncoder().encode(s)) ?? Data("\"\"".utf8)
            return String(decoding: data, as: UTF8.self)
        case .array(let a): return "[" + a.map(canon).joined(separator: ",") + "]"
        case .object(let o): return "{" + o.keys.sorted().map { canon(.string($0)) + ":" + canon(o[$0]!) }.joined(separator: ",") + "}"
        }
    }

    /// liveGt(a, b): is stamp a newer than b? By `u`, then `ud` as a string. A missing stamp is {u:0, ud:''}.
    static func gt(_ a: JSONValue?, _ b: JSONValue?) -> Bool {
        let au = num(a?["u"]), bu = num(b?["u"])
        if au != bu { return au > bu }
        return jsGreater(a?["ud"]?.string ?? "", b?["ud"]?.string ?? "")
    }

    static func stampValue(u: Double, ud: String) -> JSONValue { .object(["u": .number(u), "ud": .string(ud)]) }

    /// liveSeq(primary, secondary): primary's order, plus each item only secondary has, placed right after its
    /// nearest predecessor there.
    static func seq(_ primary: [String], _ secondary: [String]) -> [String] {
        var out = primary
        var have = Set(out)
        for (i, k) in secondary.enumerated() {
            if have.contains(k) { continue }
            var at = -1
            var j = i - 1
            while j >= 0 && at < 0 {
                let pk = secondary[j]
                at = out.firstIndex(of: pk) ?? -1
                j -= 1
            }
            out.insert(k, at: at + 1)
            have.insert(k)
        }
        return out
    }

    /// liveTouch(doc): the latest change time anywhere in the doc (any device).
    static func touch(_ doc: Obj) -> Double {
        var t = 0.0
        func m(_ s: JSONValue?) { let u = num(s?["u"]); if u > t { t = u } }
        for e in doc["exercises"]?.array ?? [] { m(e); for s in e["sets"]?.array ?? [] { m(s) } }
        for s in Array((doc["stamps"]?.object ?? [:]).values) { m(s) }
        for s in Array((doc["tomb"]?.object ?? [:]).values) { m(s) }
        m(doc["rest"])
        return t
    }

    // MARK: mergeLive

    private static func exKey(_ e: JSONValue) -> String { str(e["lid"]) ?? ("nolid:" + (e["exId"]?.string ?? "undefined")) }

    /// mergeLive(a, b): pure merge of two docs of the SAME session (in-memory form, tombstones in `tomb`).
    /// `a` is the server's copy when there is one: ties and key order follow it, so every device converges.
    static func merge(_ a: Obj?, _ b: Obj?) -> Obj? {
        guard let a else { return b }
        guard let b else { return a }
        var tomb = a["tomb"]?.object ?? [:]
        for (k, s) in b["tomb"]?.object ?? [:] where tomb[k] == nil || gt(s, tomb[k]) { tomb[k] = s }
        func dead(_ id: String?, _ st: JSONValue?) -> Bool {
            guard let id, let t = tomb[id] else { return false }
            return !gt(st, t)
        }
        var out = b.merging(a) { _, new in new }
        let aS = a["stamps"]?.object ?? [:], bS = b["stamps"]?.object ?? [:]
        var stamps: Obj = [:]
        let sa: Double? = a["startedAt"].map { num($0) }, sb: Double? = b["startedAt"].map { num($0) }
        let startA = (sa ?? 0) != 0 ? sa! : Double.infinity, startB = (sb ?? 0) != 0 ? sb! : Double.infinity
        let started = min(startA, startB)
        if started.isFinite { out["startedAt"] = .number(started) } else { out["startedAt"] = nil }
        for k in ["name", "notes"] {
            let useB = gt(bS[k], aS[k]), src = useB ? b : a, st = useB ? bS[k] : aS[k]
            if let v = src[k] { out[k] = v } else { out[k] = nil }
            if let st { stamps[k] = st }
        }
        do {   // swaps: a from->to map; union the keys, same-key conflict to the newer stamp
            let useB = gt(bS["swaps"], aS["swaps"])
            let aSw = a["swaps"]?.object ?? [:], bSw = b["swaps"]?.object ?? [:]
            let merged = useB ? aSw.merging(bSw) { _, n in n } : bSw.merging(aSw) { _, n in n }
            if !merged.isEmpty { out["swaps"] = .object(merged) } else { out["swaps"] = nil }
            if let st = useB ? bS["swaps"] : aS["swaps"] { stamps["swaps"] = st }
        }
        let aRest = a["rest"].flatMap { truthyObj($0) }, bRest = b["rest"].flatMap { truthyObj($0) }
        let rest = aRest == nil ? bRest : bRest == nil ? aRest : (gt(bRest, aRest) ? bRest : aRest)
        if let rest { out["rest"] = rest } else { out["rest"] = nil }

        let aEx = a["exercises"]?.array ?? [], bEx = b["exercises"]?.array ?? []
        var ea: [String: JSONValue] = [:], eb: [String: JSONValue] = [:]
        var keys: [String] = []
        for e in aEx { let k = exKey(e); if ea[k] == nil && !keys.contains(k) { keys.append(k) }; ea[k] = e }
        for e in bEx { let k = exKey(e); if eb[k] == nil && !keys.contains(k) { keys.append(k) }; eb[k] = e }
        var exs: [String: JSONValue] = [:]
        for k in keys {
            let x = ea[k], y = eb[k]
            let head: JSONValue = x == nil ? y! : y == nil ? x! : (gt(y, x) ? y! : x!)
            if dead(k, head) { continue }
            func sk(_ s: JSONValue, _ i: Int) -> String { str(s["sid"]) ?? "nosid:\(i)" }
            let xs = x?["sets"]?.array ?? [], ys = y?["sets"]?.array ?? []
            var vx: [String: JSONValue] = [:], vy: [String: JSONValue] = [:]
            for (i, s) in xs.enumerated() { vx[sk(s, i)] = s }
            for (i, s) in ys.enumerated() { vy[sk(s, i)] = s }
            let ids = seq(xs.enumerated().map { sk($1, $0) }, ys.enumerated().map { sk($1, $0) })
            var sets: [JSONValue] = []
            for id in ids {
                let p = vx[id], q = vy[id]
                let pick: JSONValue? = p == nil ? q : q == nil ? p : (gt(q, p) ? q : p)
                guard let s = pick else { continue }
                if dead(str(s["sid"]), s) { continue }
                sets.append(s)
            }
            var h = head.object ?? [:]
            h["sets"] = .array(sets)
            exs[k] = .object(h)
        }
        let bWins = gt(bS["order"], aS["order"])
        let w = bWins ? b : a, o = bWins ? a : b
        if let st = bWins ? bS["order"] : aS["order"], truthyObj(st) != nil { stamps["order"] = st }
        let order = seq((w["exercises"]?.array ?? []).map(exKey), (o["exercises"]?.array ?? []).map(exKey))
        out["exercises"] = .array(order.compactMap { exs[$0] })
        out["stamps"] = .object(stamps)
        out["tomb"] = .object(tomb)
        out["mu"] = nil
        return out
    }
    /// A JS-truthy object value (the stamps / rest slots are objects or absent).
    private static func truthyObj(_ v: JSONValue) -> JSONValue? {
        if case .object = v { return v }
        return nil
    }

    // MARK: wire <-> memory

    /// liveIn(w): inline `del` markers move into `tomb`; nothing downstream ever meets one.
    static func liveIn(_ w: Obj) -> Obj {
        var tomb: Obj = [:], exercises: [JSONValue] = []
        for e in w["exercises"]?.array ?? [] {
            if e["del"]?.truthy == true {
                if let lid = str(e["lid"]) { tomb[lid] = stampValue(u: num(e["u"]), ud: e["ud"]?.string ?? "") }
                // Orphaned set tombstones ride along on the dead exercise's own marker (see liveOut).
                for s in e["sets"]?.array ?? [] where s["del"]?.truthy == true {
                    if let sid = str(s["sid"]) { tomb[sid] = tombValue(u: num(s["u"]), ud: s["ud"]?.string ?? "", p: str(e["lid"])) }
                }
                continue
            }
            var sets: [JSONValue] = []
            for s in e["sets"]?.array ?? [] {
                if s["del"]?.truthy == true {
                    if let sid = str(s["sid"]) { tomb[sid] = tombValue(u: num(s["u"]), ud: s["ud"]?.string ?? "", p: str(e["lid"])) }
                } else { sets.append(s) }
            }
            var o = e.object ?? [:]; o["sets"] = .array(sets)
            exercises.append(.object(o))
        }
        var out = w
        out["exercises"] = .array(exercises); out["tomb"] = .object(tomb); out["stamps"] = w["stamps"] ?? .object([:])
        return out
    }
    private static func tombValue(u: Double, ud: String, p: String?) -> JSONValue {
        var o: Obj = ["u": .number(u), "ud": .string(ud)]
        if let p { o["p"] = .string(p) }
        return .object(o)
    }

    /// liveOut(doc): the wire form. Deletes stay in place as `{sid|lid, del:true, u, ud}`.
    static func liveOut(_ doc: Obj) -> Obj {
        var w = doc
        w["tomb"] = nil; w["mu"] = nil; w["_pairFrom"] = nil
        let t = doc["tomb"]?.object ?? [:]
        // Deterministic order for the tombstones (JS uses insertion order; the receiver does not care).
        let tKeys = t.keys.sorted()
        var exs: [JSONValue] = (doc["exercises"]?.array ?? []).map { e in
            var o = e.object ?? [:]
            o["imgUrl"] = nil
            var sets = e["sets"]?.array ?? []
            let lid = str(e["lid"])
            for sid in tKeys {
                guard let p = str(t[sid]?["p"]), p == lid else { continue }
                sets.append(.object(["sid": .string(sid), "del": .bool(true), "u": t[sid]?["u"] ?? .number(0), "ud": t[sid]?["ud"] ?? .string("")]))
            }
            o["sets"] = .array(sets)
            return .object(o)
        }
        for lid in tKeys where str(t[lid]?["p"]) == nil {
            let nested: [JSONValue] = tKeys.filter { str(t[$0]?["p"]) == lid }.map { sid in
                .object(["sid": .string(sid), "del": .bool(true), "u": t[sid]?["u"] ?? .number(0), "ud": t[sid]?["ud"] ?? .string("")])
            }
            exs.append(.object(["lid": .string(lid), "del": .bool(true), "u": t[lid]?["u"] ?? .number(0), "ud": t[lid]?["ud"] ?? .string(""),
                                "sets": .array(nested)]))
        }
        w["exercises"] = .array(exs)
        w["v"] = .number(1)
        return w
    }

    // MARK: liveFold

    /// liveFold(target, mine): fold a separately started session into another device's live one: same exercise ->
    /// its sets are appended, otherwise the exercise is added. Ids are kept; every touched item gets a fresh stamp.
    static func fold(_ target: Obj, _ mine: Obj, now: Double, me: String) -> Obj {
        var out = target
        func st(_ u: JSONValue?) -> Obj { ["u": .number(max(now, num(u) + 1)), "ud": .string(me)] }
        var exercises = out["exercises"]?.array ?? []
        for m in mine["exercises"]?.array ?? [] {
            let mSets = m["sets"]?.array ?? []
            if let ti = exercises.firstIndex(where: { $0["exId"] == m["exId"] && $0["exId"] != nil }) {
                var t = exercises[ti].object ?? [:]
                var sets = t["sets"]?.array ?? []
                for s in mSets { sets.append(.object((s.object ?? [:]).merging(st(s["u"])) { _, n in n })) }
                t["sets"] = .array(sets); exercises[ti] = .object(t)
            } else {
                var o = (m.object ?? [:]).merging(st(m["u"])) { _, n in n }
                o["sets"] = .array(mSets.map { s in .object((s.object ?? [:]).merging(st(s["u"])) { _, n in n }) })
                exercises.append(.object(o))
            }
        }
        out["exercises"] = .array(exercises)
        var stamps = out["stamps"]?.object ?? [:]
        stamps["order"] = .object(st(out["stamps"]?["order"]))
        out["stamps"] = .object(stamps)
        let a = num(out["startedAt"]), b = num(mine["startedAt"])
        let m = min(a != 0 ? a : .infinity, b != 0 ? b : .infinity)
        if m.isFinite { out["startedAt"] = .number(m) } else { out["startedAt"] = nil }
        return out
    }
}
