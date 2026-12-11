import Foundation

/// D011: between the app's own workout (ActiveWorkout) and the shared document (LiveDoc), the PWA's
/// liveStamp / liveWire / liveFromWire (index.html:3505-3560).
///  - Stamping: every exercise gets a stable `lid`, every set a `sid`, each a change stamp (u = epoch ms, ud = device).
///    Changes are found by diffing against the last stamped state (the shadow), so no edit path has to remember to
///    stamp anything; removed items become tombstones.
///  - The doc is the in-memory form (tombstones in `tomb`); LiveDoc.liveOut puts it on the wire.
enum LiveWire {
    static let metaKeys: Set<String> = ["lid", "sid", "u", "ud", "sets", "imgUrl"]
    static let workoutFields = ["name", "notes", "swaps", "order"]

    // MARK: ids

    /// liveDevice(): this install's id, `phone-xxxxxxxx` (the prefix is what other devices' prompts read).
    static var deviceId: String {
        let k = "jacked_deviceId"
        if let d = UserDefaults.standard.string(forKey: k), !d.isEmpty { return d }
        let d = "phone-" + String(String(UUID().uuidString.lowercased().filter { $0.isLetter || $0.isNumber }).prefix(8))
        UserDefaults.standard.set(d, forKey: k)
        return d
    }
    static func newId(_ prefix: String, now: Double) -> String {
        let r = String(UUID().uuidString.lowercased().filter { $0.isLetter || $0.isNumber }.prefix(6))
        return prefix + String(Int64(now), radix: 36) + r
    }

    // MARK: stamping

    struct Mark { var sig: String; var u: Double }
    /// The last stamped state: signature + stamp per exercise / set, set -> exercise, workout field signatures, rest signature.
    struct Shadow {
        var e: [String: Mark] = [:], s: [String: Mark] = [:]
        var p: [String: String] = [:], w: [String: String] = [:]
        var r: String?
    }

    private static func sig(_ o: [String: JSONValue]) -> String {
        LiveDoc.canon(.object(o.filter { !metaKeys.contains($0.key) }))
    }
    private static func wsig(_ a: ActiveWorkout, _ k: String) -> String {
        switch k {
        case "order": return a.exercises.map { $0.lid ?? "" }.joined(separator: ",")
        case "name": return LiveDoc.canon(.string(a.name))
        case "notes": return LiveDoc.canon(a.live?.notes ?? .null)
        default: return LiveDoc.canon(a.live?.swaps ?? .null)
        }
    }
    static func restSig(_ a: ActiveWorkout) -> String { LiveDoc.canon(.array([a.restEndsAt.map(JSONValue.number) ?? .null, a.live?.restDur.map(JSONValue.number) ?? .null])) }
    /// Is there a rest-timer record to carry (a timer running, or one that was stamped and then skipped)?
    static func hasRest(_ a: ActiveWorkout) -> Bool { a.restEndsAt != nil || a.live?.restU != nil }

    /// liveStamp(): stamp whatever changed since `shadow`. Returns true when anything did.
    @discardableResult
    static func stamp(_ a: inout ActiveWorkout, shadow: inout Shadow?, now: Double, me: String) -> Bool {
        let sh = shadow
        var ns = Shadow()
        func next(_ u: Double?) -> Double { max(now, (u ?? 0) + 1) }   // an edit always beats the version it was made on, even with clock skew
        var ch = false
        var live = a.live ?? LiveMeta()
        if a.startedAt == 0 { a.startedAt = now }
        if live.startedBy == nil { live.startedBy = "phone" }
        for i in a.exercises.indices {
            if (a.exercises[i].lid ?? "").isEmpty { a.exercises[i].lid = newId("x", now: now) }
            let lid = a.exercises[i].lid!
            let es = sig(a.exercises[i].json)
            if (a.exercises[i].u ?? 0) == 0 || (sh?.e[lid].map { $0.sig != es } ?? false) {
                a.exercises[i].u = next(a.exercises[i].u); a.exercises[i].ud = me; ch = true
            }
            ns.e[lid] = Mark(sig: es, u: a.exercises[i].u!)
            for j in a.exercises[i].sets.indices {
                if (a.exercises[i].sets[j].sid ?? "").isEmpty { a.exercises[i].sets[j].sid = newId("s", now: now) }
                let sid = a.exercises[i].sets[j].sid!
                let ss = sig(a.exercises[i].sets[j].json.object ?? [:])
                if (a.exercises[i].sets[j].u ?? 0) == 0 || (sh?.s[sid].map { $0.sig != ss } ?? false) {
                    a.exercises[i].sets[j].u = next(a.exercises[i].sets[j].u); a.exercises[i].sets[j].ud = me; ch = true
                }
                ns.s[sid] = Mark(sig: ss, u: a.exercises[i].sets[j].u!); ns.p[sid] = lid
            }
        }
        if let sh {
            for (id, m) in sh.e where ns.e[id] == nil { live.tomb[id] = LiveTomb(u: next(m.u), ud: me, p: nil); ch = true }
            for (id, m) in sh.s where ns.s[id] == nil { live.tomb[id] = LiveTomb(u: next(m.u), ud: me, p: sh.p[id]); ch = true }
        }
        a.live = live
        for k in workoutFields {
            let sg = wsig(a, k), st = a.live!.stamps[k]
            if st == nil || (sh.map { $0.w[k] != sg } ?? false) { a.live!.stamps[k] = LiveStamp(u: next(st?.u), ud: me); ch = true }
            ns.w[k] = sg
        }
        if hasRest(a) {
            let rs = restSig(a)
            if (a.live?.restU ?? 0) == 0 || (sh.map { $0.r != rs } ?? false) { a.live!.restU = next(a.live?.restU); a.live!.restUd = me; ch = true }
            ns.r = rs
        }
        shadow = ns
        return ch
    }

    // MARK: ActiveWorkout <-> doc

    /// liveWire(aw): the in-memory doc (tombstones in `tomb`, no photos).
    static func doc(_ a: ActiveWorkout) -> [String: JSONValue] {
        let live = a.live ?? LiveMeta()
        var d: [String: JSONValue] = ["v": .number(1), "id": .string(a.id), "name": .string(a.name), "date": .string(a.date),
                                      "startedAt": .number(a.startedAt)]
        if let r = a.routineId { d["routineId"] = .string(r) }
        d["startedBy"] = .string(live.startedBy ?? "phone")
        if let f = live.finishedBy { d["finishedBy"] = .string(f) }
        if let n = live.notes, n != .null { d["notes"] = n }
        if let s = live.swaps, s != .null { d["swaps"] = s }
        if hasRest(a) {
            d["rest"] = .object(["endsAt": .number(a.restEndsAt ?? live.restU ?? 0), "dur": .number(live.restDur ?? 0),
                                 "u": .number(live.restU ?? 0), "ud": .string(live.restUd ?? "")])
        }
        d["stamps"] = .object(live.stamps.mapValues { LiveDoc.stampValue(u: $0.u, ud: $0.ud) })
        d["tomb"] = .object(live.tomb.mapValues { t in
            var o: [String: JSONValue] = ["u": .number(t.u), "ud": .string(t.ud)]
            if let p = t.p { o["p"] = .string(p) }
            return .object(o)
        })
        d["exercises"] = .array(a.exercises.map { e in
            var o = e.json
            o["imgUrl"] = nil
            if let u = e.u { o["u"] = .number(u) }
            if let ud = e.ud { o["ud"] = .string(ud) }
            o["sets"] = .array(e.sets.map { s in
                var so = s.json.object ?? [:]
                if let u = s.u { so["u"] = .number(u) }
                if let ud = s.ud { so["ud"] = .string(ud) }
                return .object(so)
            })
            return .object(o)
        })
        return d
    }

    /// liveFromWire(doc, local): the doc as this app's workout, keeping this device's photo for each exercise
    /// (or the library's, via `img`) and its on-screen identity.
    static func workout(from doc: [String: JSONValue], local: ActiveWorkout?, now: Double, img: (String) -> String?) -> ActiveWorkout {
        let byLid = Dictionary((local?.exercises ?? []).compactMap { e in e.lid.map { ($0, e) } }, uniquingKeysWith: { a, _ in a })
        var exs = (doc["exercises"]?.array ?? []).compactMap { $0.object }.map { o -> LogExercise in
            var e = LogExercise(json: o)
            if let l = e.lid, let old = byLid[l] { e.uid = old.uid; e.imgUrl = old.imgUrl } else { e.imgUrl = img(e.exId) }
            if e.imgUrl == nil { e.imgUrl = img(e.exId) }
            return e
        }
        for i in exs.indices where exs[i].sets.isEmpty { exs[i].sets = [] }
        var a = ActiveWorkout(id: doc["id"]?.string ?? local?.id ?? "w\(Int64(now))", routineId: doc["routineId"]?.string,
                              name: doc["name"]?.string ?? "Quick Workout", date: doc["date"]?.string ?? local?.date ?? "",
                              exercises: exs, startedAt: doc["startedAt"]?.double ?? local?.startedAt ?? now, restEndsAt: nil, live: nil)
        var live = LiveMeta()
        live.startedBy = doc["startedBy"]?.string; live.finishedBy = doc["finishedBy"]?.string
        live.notes = doc["notes"]; live.swaps = doc["swaps"]
        for (k, v) in doc["stamps"]?.object ?? [:] { if let u = v["u"]?.double { live.stamps[k] = LiveStamp(u: u, ud: v["ud"]?.string ?? "") } }
        for (k, v) in doc["tomb"]?.object ?? [:] { if let u = v["u"]?.double { live.tomb[k] = LiveTomb(u: u, ud: v["ud"]?.string ?? "", p: v["p"]?.string) } }
        if let r = doc["rest"]?.object {
            let ends = r["endsAt"]?.double ?? 0
            a.restEndsAt = ends > now ? ends : nil
            live.restDur = r["dur"]?.double; live.restU = r["u"]?.double ?? 1; live.restUd = r["ud"]?.string
        }
        a.live = live
        return a
    }
}
