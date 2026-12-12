import Foundation

/// The six passes the web app runs at every launch over the saved PR records (index.html, just before
/// checkOnboarding): repairBackExtBW, repairDipAdded, repairCardioHoldPRs, enforcePRRepairs,
/// enforcePRResets, enforceDocumentedPRs. Ported function by function, in the PWA's order. Pure: works on
/// the raw blob, no disk, no network, no clock (`at` is passed in).
///
/// The three one-shot passes keep a flag per device and account; `Flags` is that flag set, handed in and
/// handed back so the caller decides where it lives. Parity: Tests/parity/launchrepair-run.sh (the PWA's
/// real functions in node vs this, same blobs).
enum LaunchRepair {
    typealias Obj = [String: JSONValue]

    /// jacked_repairBackExt1, jacked_repairDip1, jacked_repairCardioHold1: true once the pass has run.
    struct Flags: Equatable, Codable { var backExt = false, dip = false, cardioHold = false }

    /// DIP_FIXES: the one reviewed correction (account, workout, exercise, stored added weight in kg, set indexes).
    static let dipFixes: [(code: String, wid: String, exId: String, kg: Double, sets: [Int])] =
        [("@jat", "w1790301227388", "Dips_-_Chest_Version", 104.32636917019714, [0, 1, 2, 3])]

    /// The whole launch sequence. Returns true when the blob changed.
    @discardableResult
    static func run(_ raw: inout Obj, accountCode: String, flags: inout Flags, at: String) -> Bool {
        let before = raw
        repairBackExtBW(&raw, flags: &flags, at: at)
        repairDipAdded(&raw, code: accountCode, flags: &flags, at: at)
        repairCardioHoldPRs(&raw, flags: &flags, at: at)
        enforcePRRepairs(&raw)
        enforcePRResets(&raw)
        enforceDocumentedPRs(&raw)
        _ = HistRepair.backfillTimes(&raw)   // startedAt / endedAt on old records (PWA histBackfillTimes)
        return raw != before
    }

    // MARK: helpers (gH, gBW, gPR..., dates)

    private static func isObj(_ v: JSONValue) -> Bool { v.object != nil }

    /// histClean(gH()): drops entries that are not objects, at every level.
    static func gH(_ raw: Obj) -> [JSONValue] {
        (raw["jk_hist"]?.array ?? []).filter(isObj).map { wv in
            guard var w = wv.object, let exs = w["exercises"]?.array else { return wv }
            w["exercises"] = .array(exs.filter(isObj).map { ev in
                guard var e = ev.object, let ss = e["sets"]?.array else { return ev }
                e["sets"] = .array(ss.filter(isObj))
                return .object(e)
            })
            return .object(w)
        }
    }
    private static func gBW(_ raw: Obj) -> Double { jsNum(raw["jk_bw"]) }
    private static func objs(_ raw: Obj, _ k: String) -> Obj { raw[k]?.object ?? [:] }
    private static func d(_ v: JSONValue?) -> Double { v?.string.map(BackupMerge.parseISO) ?? .nan }
    /// `+new Date(x||0)`
    private static func dt(_ v: JSONValue?) -> Double {
        guard let v, v.truthy else { return 0 }
        if let s = v.string { return BackupMerge.parseISO(s) }
        return v.jsNumber
    }
    private static func ex(_ v: JSONValue) -> LogExercise? { v.object.map(LogExercise.init(json:)) }
    private static func exs(_ w: JSONValue) -> [JSONValue] { w["exercises"]?.array ?? [] }
    private static func replay(_ h: [JSONValue], bw: Double) -> PRReplay.Full { PRReplay.full(h.compactMap(\.object), bw: bw) }
    private static func chEq(_ a: Double, _ b: Double) -> Bool { abs(a - b) < 1e-6 }
    private static func idStr(_ v: JSONValue?) -> String { PRReplay.key(v) }
    /// `arr[i]` for an index read out of the blob (anything that is not a whole in-range number is undefined).
    private static func at(_ a: [JSONValue], _ i: JSONValue?) -> JSONValue? {
        guard let n = i?.double, n >= 0, n == n.rounded(), Int(n) < a.count else { return nil }
        return a[Int(n)]
    }
    private static func sorted(_ hist: [JSONValue]) -> [JSONValue] {
        let items = hist.enumerated().map { ($0.offset, $0.element, JackedDate.parse($0.element["date"]?.string ?? "")?.timeIntervalSince1970) }
        return PRReplay.jsSort(items) { a, b in
            if let x = a.2, let y = b.2, x != y { return x - y }
            return Double(a.0 - b.0)
        }.map(\.1)
    }

    // MARK: repairBackExtBW (one-shot, v1.10.56)

    /// wasBWAdded: back extensions saved under the pre-v1.10.55 rule, body weight + the typed weight.
    static func wasBWAdded(_ v: JSONValue) -> Bool {
        guard let o = v.object else { return false }
        let e = LogExercise(json: o)
        guard PWATables.NOT_BW_IDS.contains(e.exId), o["bwMode"]?.string == "added", !(o["assist"]?.truthy ?? false) else { return false }
        if e.name.lowercased().contains("weighted") { return false }
        let eq = e.equip.lowercased()
        return e.tracking == "weight_reps" && (eq == "body only" || eq == "bodyweight")
    }

    /// bwOnDay: the last body-weight log entry on or before the workout's day (earliest if it predates the log), else today's.
    static func bwOnDay(_ raw: Obj, _ iso: JSONValue?) -> Double {
        let log = (raw["jk_bwlog"]?.array ?? []).filter { v in
            guard let o = v.object, let dd = o["d"], dd.truthy else { return false }
            return jsNum(o["kg"]) > 0
        }
        // .sort(a.d<b.d?-1:a.d>b.d?1:0): stable, plain string order
        let byDay = log.enumerated().sorted { a, b in
            let x = a.element["d"]?.string ?? "", y = b.element["d"]?.string ?? ""
            return x != y ? x < y : a.offset < b.offset
        }.map(\.element)
        let k: String = {
            guard let s = iso?.string else { return "" }
            if JackedDate.isDayKey(s) { return s }
            return JackedDate.parse(s).map { JackedDate.dayKey($0) } ?? ""
        }()
        guard let first = byDay.first else { return gBW(raw) }
        var kg = jsNum(first["kg"])
        for e in byDay where (e["d"]?.string ?? "") <= k { kg = jsNum(e["kg"]) }
        return kg
    }

    /// oldRulePRs: which (workout, entry) pairs were a PR under the OLD rule (sets loaded with that day's body weight).
    static func oldRulePRs(_ raw: Obj, _ hist: [JSONValue], _ exId: String) -> Set<String> {
        var out = Set<String>(); var rec = (weight: 0.0, reps: 0.0); let bw = gBW(raw)
        for w in sorted(hist) {
            let id = idStr(w["id"])
            let imported = WorkoutMath.importedId.firstMatch(in: id, range: NSRange(id.startIndex..., in: id)) != nil
            for (ei, ev) in exs(w).enumerated() {
                guard var e = ex(ev), e.exId == exId else { continue }
                let add = wasBWAdded(ev) ? bwOnDay(raw, w["date"]) : 0
                if add != 0 { e.sets = e.sets.map { var s = $0; s.weight = add + max(0, s.weight); return s } }
                guard let b = imported ? PRReplay.importBest(e) : WorkoutMath.prBest(e, bw: bw) else { continue }
                let isPR = imported ? (b.weight > rec.weight || (b.weight == rec.weight && b.reps > rec.reps))
                    : WorkoutMath.e1rm(b.weight, b.reps) > WorkoutMath.e1rm(rec.weight, rec.reps)
                if isPR { rec = (b.weight, b.reps); out.insert(id + ":" + String(ei)) }
            }
        }
        return out
    }

    static func repairBackExtBW(_ raw: inout Obj, flags: inout Flags, at: String) {
        if flags.backExt { return }
        defer { flags.backExt = true }
        let hist = gH(raw), bw = gBW(raw)
        var exIds: [String] = []
        for w in hist { for e in exs(w) where wasBWAdded(e) { let id = e["exId"]?.string ?? ""; if !exIds.contains(id) { exIds.append(id) } } }
        guard !exIds.isEmpty else { return }
        var oldPR: [String: Set<String>] = [:]
        for id in exIds { oldPR[id] = oldRulePRs(raw, hist, id) }
        var touched: [(index: Int, fix: [Int])] = []
        var hist2 = hist
        for (wi, wv) in hist.enumerated() {
            let fix = exs(wv).enumerated().filter { wasBWAdded($0.element) }.map(\.offset)
            if fix.isEmpty { continue }
            let dayBW = bwOnDay(raw, wv["date"])
            var reps = 0.0
            for ei in fix {
                guard let e = ex(exs(wv)[ei]), WorkoutMath.isWT(e) else { continue }
                for s in e.sets where s.done { reps += max(0, s.reps) }
            }
            var w2 = wv.object!
            w2["exercises"] = .array(exs(wv).enumerated().map { i, ev in
                guard fix.contains(i), var o = ev.object else { return ev }
                o["bwMode"] = nil; o["equip"] = .string("other")
                return .object(o)
            })
            if case .number(let tv)? = wv["totalVolume"] { w2["totalVolume"] = .number(max(0, jsRound(tv - dayBW * reps))) }
            hist2[wi] = .object(w2)
            touched.append((wi, fix))
        }
        // S.s('hist',hist2) then prReplay() over it
        raw["jk_hist"] = .array(hist2)
        let rp = replay(hist2, bw: bw)
        for (wi, fix) in touched {
            var w2 = hist2[wi].object!
            let now = rp.map[idStr(w2["id"])]?.list ?? []
            var delta = 0
            for ei in fix {
                let exId = (exs(hist2[wi])[ei]["exId"]?.string) ?? ""
                delta += (now.contains { $0.ei == ei && $0.exId == exId } ? 1 : 0) - ((oldPR[exId]?.contains(idStr(w2["id"]) + ":" + String(ei)) ?? false) ? 1 : 0)
            }
            if let ps = w2["prSets"]?.array {
                var keep = ps.filter { p in !(p["ei"]?.double.map { e in fix.contains { Double($0) == e } } ?? false) }
                for p in now where fix.contains(p.ei) {
                    keep.append(.object(["exId": .string(p.exId), "ei": .number(Double(p.ei)), "si": .number(Double(p.si)), "weight": .number(p.weight), "reps": .number(p.reps)]))
                }
                w2["prSets"] = .array(keep)
            }
            if case .number(let c)? = w2["prCount"] { w2["prCount"] = .number(max(0, c + Double(delta))) }
            hist2[wi] = .object(w2)
        }
        raw["jk_hist"] = .array(hist2)
        var prs = objs(raw, "jk_prs"), cut = objs(raw, "jk_prRepair")
        let rp2 = replay(hist2, bw: bw)
        for id in exIds {
            HistRepair.setRepairedPR(&raw, &prs, id, at: at, rp: rp2, hist: hist2)
            if !(cut[id]?.truthy ?? false) || HistRepair.jsGreater(cut[id]!, .string(at)) { cut[id] = .string(at) }
        }
        raw["jk_prs"] = .object(prs); raw["jk_prRepair"] = .object(cut)
    }

    // MARK: repairDipAdded (one-shot, v1.10.59)

    static func repairDipAdded(_ raw: inout Obj, code: String, flags: inout Flags, at: String) {
        if flags.dip { return }
        let fixes = dipFixes.filter { $0.code == code }
        if fixes.isEmpty { return }   // another account: nothing to do, and no flag so a later login still checks
        defer { flags.dip = true }
        var exIds: [String] = []
        let hist = gH(raw)
        let hist2: [JSONValue] = hist.map { wv in
            guard var w = wv.object, let f = fixes.first(where: { $0.wid == idStrIfString(w["id"]) }) else { return wv }
            guard let ei = exs(wv).firstIndex(where: { $0["exId"]?.string == f.exId }), var e = exs(wv)[ei].object else { return wv }
            var vol = 0.0, fixed: [Int] = []
            let sets: [JSONValue] = (e["sets"]?.array ?? []).enumerated().map { si, sv in
                guard f.sets.contains(si), var s = sv.object, abs(jsNum(s["weight"]) - f.kg) <= 0.01 else { return sv }
                if s["done"]?.truthy ?? false { vol += jsNum(s["weight"]) * max(0, jsNum(s["reps"])) }
                fixed.append(si); s["weight"] = .number(0)
                return .object(s)
            }
            if fixed.isEmpty { return wv }
            if !exIds.contains(f.exId) { exIds.append(f.exId) }
            e["sets"] = .array(sets)
            var all = exs(wv); all[ei] = .object(e); w["exercises"] = .array(all)
            if case .number(let tv)? = wv["totalVolume"] { w["totalVolume"] = .number(max(0, jsRound(tv - vol))) }
            return .object(w)
        }
        if !exIds.isEmpty { HistRepair.commitHistRepair(&raw, hist2, exIds, at: at) }
    }
    private static func idStrIfString(_ v: JSONValue?) -> String? { v?.string }

    // MARK: repairCardioHoldPRs (one-shot, v1.10.74)

    /// chStaleIds: cardio/hold exercises whose stored stars or records no longer match the sets in history.
    static func chStaleIds(_ raw: Obj) -> [String] {
        let hist = gH(raw), cardio = objs(raw, "jk_cardioPR"), hold = objs(raw, "jk_holdPR"), resets = objs(raw, "jk_prReset")
        var ids: [String] = []
        func add(_ id: String) { if !ids.contains(id) { ids.append(id) } }
        for w in hist {
            guard let ps = w["prSets"]?.array else { continue }
            for p in ps {
                guard let ev = at(exs(w), p["ei"]), let e = ex(ev), e.exId == p["exId"]?.string, WorkoutMath.isCardio(e) || WorkoutMath.isHold(e) else { continue }
                let sv = at(ev["sets"]?.array ?? [], p["si"])
                guard let sv, sv.object != nil else { add(p["exId"]?.string ?? ""); continue }
                let s = LogSet(json: sv.object!)
                if !s.done || !chEq(s.weight, jsNum(p["weight"])) || (WorkoutMath.isCardio(e) && !chEq(s.reps, jsNum(p["reps"]))) { add(p["exId"]?.string ?? "") }
            }
        }
        var sets: [String: [(c: Bool, weight: Double, reps: Double, date: JSONValue?)]] = [:]
        for w in hist { for ev in exs(w) {
            guard let e = ex(ev) else { continue }
            let c = WorkoutMath.isCardio(e); if !c && !WorkoutMath.isHold(e) { continue }
            for s in e.sets where s.done && s.weight > 0 && (!c || s.reps > 0) { sets[e.exId, default: []].append((c, s.weight, s.reps, w["date"])) }
        } }
        func after(_ id: String, _ date: JSONValue?) -> Bool { !(resets[id]?.truthy ?? false) || dt(date) >= dt(resets[id]) }
        for id in cardio.keys.sorted() {
            guard let r = cardio[id], r.truthy, jsNum(r["dist"]) > 0, jsNum(r["time"]) > 0 else { continue }
            let dist = jsNum(r["dist"]), time = jsNum(r["time"])
            let mine = (sets[id] ?? []).filter(\.c)
            if !mine.contains(where: { chEq($0.weight, dist) && chEq($0.reps, time) }) { add(id) }
            else if mine.contains(where: { after(id, $0.date) && WorkoutMath.mileEquiv($0.weight, $0.reps) < WorkoutMath.mileEquiv(dist, time) - 1e-9 }) { add(id) }
        }
        for id in hold.keys.sorted() {
            guard let r = hold[id], r.truthy, jsNum(r["sec"]) > 0 else { continue }
            let sec = jsNum(r["sec"])
            let mine = (sets[id] ?? []).filter { !$0.c }
            if !mine.contains(where: { chEq($0.weight, sec) }) { add(id) }
            else if mine.contains(where: { after(id, $0.date) && $0.weight > sec }) { add(id) }
        }
        return ids
    }

    static func repairCardioHoldPRs(_ raw: inout Obj, flags: inout Flags, at: String) {
        if flags.cardioHold { return }
        defer { flags.cardioHold = true }
        let ids = chStaleIds(raw)
        if !ids.isEmpty { HistRepair.commitHistRepair(&raw, gH(raw), ids, at: at) }
    }

    // MARK: enforcePRRepairs / enforcePRResets / enforceDocumentedPRs (every launch)

    /// prOkAfterRepair: a record that is missing, stamped repaired, or dated on/after the repair.
    private static func prOkAfterRepair(_ r: JSONValue?, _ cutIso: JSONValue) -> Bool {
        guard let r, r.truthy else { return true }
        if r["repaired"]?.truthy ?? false { return true }
        return dt(r["date"]) >= dt(cutIso)
    }

    static func enforcePRRepairs(_ raw: inout Obj) {
        guard let cut = raw["jk_prRepair"]?.object else { return }
        let hist = gH(raw), rp = replay(hist, bw: gBW(raw))
        var prs = objs(raw, "jk_prs"), cardio = objs(raw, "jk_cardioPR"), hold = objs(raw, "jk_holdPR")
        var n = 0, nc = 0, nh = 0
        let ids = cut.keys.sorted()
        for id in ids where !prOkAfterRepair(prs[id], cut[id]!) {
            HistRepair.setRepairedPR(&raw, &prs, id, at: cut[id]?.string ?? "", rp: rp, hist: hist); n += 1
        }
        for id in ids {
            if let c = cardio[id], c.truthy, !prOkAfterRepair(c, cut[id]!) { HistRepair.setRepairedCardioPR(raw, &cardio, id, at: cut[id]?.string ?? "", hist: hist); nc += 1 }
            if let h = hold[id], h.truthy, !prOkAfterRepair(h, cut[id]!) { HistRepair.setRepairedHoldPR(raw, &hold, id, at: cut[id]?.string ?? "", hist: hist); nh += 1 }
        }
        if n > 0 { raw["jk_prs"] = .object(prs) }
        if nc > 0 { raw["jk_cardioPR"] = .object(cardio) }
        if nh > 0 { raw["jk_holdPR"] = .object(hold) }
    }

    /// dropPreReset + clearPRsBefore: forget records dated before the exercise's last Reset PR.
    static func clearPRsBefore(_ raw: inout Obj, _ resets: Obj) {
        let books: [(String, (JSONValue) -> JSONValue?)] = [
            ("jk_prs", { $0["date"] }),
            ("jk_cardioPR", { ($0["date"]?.truthy ?? false) ? $0["date"] : $0["maxDate"] }),
            ("jk_holdPR", { $0["date"] }),
            ("jk_prSug", { $0["date"] }),
        ]
        for (k, dateOf) in books {
            let m = objs(raw, k); var out = m
            for id in resets.keys {
                if let r = out[id], r.truthy, dt(dateOf(r)) < dt(resets[id]) { out[id] = nil }
            }
            if out.count != m.count { raw[k] = .object(out) }
        }
    }

    static func enforcePRResets(_ raw: inout Obj) {
        guard let cut = raw["jk_prReset"]?.object else { return }
        clearPRsBefore(&raw, cut)
    }

    static func enforceDocumentedPRs(_ raw: inout Obj) {
        let hist = gH(raw), bw = gBW(raw), rp = replay(hist, bw: bw)
        var prs = objs(raw, "jk_prs"), sugs = objs(raw, "jk_prSug")
        let resets = objs(raw, "jk_prReset"), repairs = objs(raw, "jk_prRepair")
        var bwEx = Set<String>()
        for w in hist { for ev in exs(w) {
            guard let e = ex(ev) else { continue }
            if e.sets.contains(where: { $0.done && abs(WorkoutMath.effWeight(e, $0, bw: bw) - $0.weight) > 1e-9 }) { bwEx.insert(e.exId) }
        } }
        var n = 0, ns = 0; var rebuild: [String] = []
        func prE1(_ v: JSONValue?) -> Double { v?.object.map { WorkoutMath.prE1rm($0) } ?? 0 }
        func dateOf(_ wid: JSONValue?) -> JSONValue? { hist.first { $0["id"] == wid }?["date"] }
        for exId in rp.docEnd.keys.sorted() {
            let r = rp.docEnd[exId]!
            guard let cur = prs[exId], cur.truthy, !(resets[exId]?.truthy ?? false), !bwEx.contains(exId) else { continue }
            let curW = jsNum(cur["weight"])
            if repairs[exId]?.truthy ?? false {
                if r.weight > curW + 0.01 { rebuild.append(exId) }
                continue
            }
            if r.weight > curW + 0.01 {   // 0.01 kg: lb/kg rounding in stored copies is not a heavier lift
                var np: Obj = ["weight": .number(r.weight), "reps": .number(r.reps)]
                if let wd = dateOf(r.wid), wd.truthy { np["date"] = wd } else if let cd = cur["date"] { np["date"] = cd }
                prs[exId] = .object(np); n += 1
            }
            if let g = rp.sugEnd[exId] {
                let gObj: Obj = ["weight": .number(g.weight), "reps": .number(g.reps)]
                let stands = WorkoutMath.prE1rm(gObj) > jsNum(prs[exId]?["weight"]) + WorkoutMath.sugEps
                if stands && WorkoutMath.prE1rm(gObj) > prE1(sugs[exId]) {
                    var ng: Obj = ["weight": .number(g.weight), "reps": .number(g.reps)]
                    if let wd = dateOf(g.wid), wd.truthy { ng["date"] = wd } else if let cd = cur["date"] { ng["date"] = cd }
                    sugs[exId] = .object(ng); ns += 1
                }
            }
        }
        if n > 0 { raw["jk_prs"] = .object(prs) }
        // pruneSug: a suggestion only stands while the 1RM it implies is above the documented weight.
        var keep: Obj = [:]
        for (id, s) in sugs where s.object != nil && WorkoutMath.prE1rm(s.object!) > jsNum(prs[id]?["weight"]) + WorkoutMath.sugEps { keep[id] = s }
        if ns > 0 || keep.count != sugs.count { raw["jk_prSug"] = .object(keep) }
        if !rebuild.isEmpty {
            var p2 = objs(raw, "jk_prs")
            for id in rebuild { HistRepair.setRepairedPR(&raw, &p2, id, at: repairs[id]?.string ?? "", rp: rp, hist: hist) }
            raw["jk_prs"] = .object(p2)
        }
    }
}
