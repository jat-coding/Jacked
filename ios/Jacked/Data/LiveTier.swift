import Foundation

/// D019: the live metric-tier chip on an exercise card (index.html exerciseBadgeKey / badgeTierForKey /
/// the mTierBadge block in renderWS). Did finishing THIS exercise's logged sets just push its tier up,
/// compared with saved history alone? Pure presentation over the badge math the Achievements page already uses.
struct LiveTier: Equatable {
    let key: String        // bench | ohp | squat | pullup | pushup | cardio | club (1000lb Club, finish summary only)
                           // finish summary only, untiered: variety | pr | consistency | challenge | comeback | jacked
    let tier: String       // bronze | silver | gold ("" for the untiered badges)
    let value: Double      // lb for the weight ladders, reps for pull/push-ups, minutes per mile for cardio
    var color: String? = nil   // untiered badges: the badge's own colour (Challenge-Maxing: its muscle group's)
    /// Finish summary drop-down only (12/23): why it was earned, and the 1000lb Club's lift rows ("Bench press\t315 lb × 3", last row the total).
    var why: String = ""
    var lines: [String] = []
}

extension HEx {
    /// A live (unsaved) exercise as a history entry, so the badge helpers can read it like a saved one.
    init(live ex: LogExercise) {
        log = ex
        exId = ex.exId
        name = ex.name
    }
}

extension HWorkout {
    /// "gH() plus today's in-progress exercise appended as one extra pseudo-workout".
    private static func iso(_ d: Date) -> String {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: d)
    }
    init(liveExercise ex: LogExercise, now: Date) {
        w = Workout(["id": .string("live"), "date": .string(Self.iso(now))])
        ms = now.timeIntervalSince1970 * 1000
        exercises = [HEx(live: ex)]
    }
}

extension MetricsMath {
    /// exerciseBadgeKey(ex): which Maxing badge an exercise feeds, or nil. Duration holds feed none.
    func exerciseBadgeKey(_ ex: LogExercise) -> String? {
        if ex.tracking == "duration" { return nil }
        let probe = HEx(live: ex), w = HWorkout(liveExercise: ex, now: now)
        for k in ["bench", "ohp"] where Self.LIFT_VARIANTS[k]!.contains(where: { isStdEx(probe, $0.key, w) }) { return k }
        for k in ["bench", "ohp", "squat", "pullup", "pushup", "cardio"] {
            if k == "pullup" || k == "pushup" ? repBadgeEx(probe, k, w) : isStdEx(probe, k, w) { return k }
        }
        return nil
    }

    /// badgeTierForKey(key, h): one badge's tier and the raw stat behind it for a given history.
    func badgeTierForKey(_ key: String, _ h: [HWorkout]) -> (tier: String?, value: Double) {
        let T = badgeT()
        switch key {
        case "bench": let r = liftVariantsOf("bench", h, 1, T.bench); return (r.tier, r.value)
        case "ohp": let r = liftVariantsOf("ohp", h, 1, bwLb > 0 ? T.ohp : nil); return (r.tier, r.value)
        case "squat":
            var best = 0.0
            for w in h { for ex in w.exercises where isStdEx(ex, "squat", w) {
                for s in ex.log.sets where s.done && s.reps >= 1 { best = max(best, s.weight * 2.20462) }
            } }
            guard bwLb > 0 else { return (nil, best) }
            return (wTierOf(best, T.squat), best)
        case "pullup", "pushup": let r = repTierOf(key, h, T); return (r.tier, r.value)
        case "cardio":
            // Cardio-Maxing resets every 3 months: current calendar quarter only (matches computeBadges).
            let c = cal.dateComponents([.year, .month], from: now)
            let qStart = cal.date(from: DateComponents(year: c.year, month: ((c.month! - 1) / 3) * 3 + 1, day: 1))!.timeIntervalSince1970 * 1000
            var best = Double.infinity
            for w in h { guard let ms = w.ms, ms >= qStart else { continue }
                for ex in w.exercises where stdRun(ex, w) {
                    for s in ex.log.sets where s.done && s.weight > 0 && s.reps > 0 { best = min(best, cardioEquiv(ex, w, s)) }
                }
            }
            guard best.isFinite else { return (nil, 0) }
            return (Self.tierOfLiveLow(best, T.cardio), best)
        default: return (nil, 0)
        }
    }

    /// The chip: only when the live tier is strictly higher than the saved-history tier.
    func liveTier(for ex: LogExercise) -> LiveTier? {
        guard let key = exerciseBadgeKey(ex) else { return nil }
        let pre = badgeTierForKey(key, hist)
        let live = badgeTierForKey(key, hist + [HWorkout(liveExercise: ex, now: now)])
        guard let lt = live.tier, (Self.TIER_RANK[lt] ?? 0) > (Self.TIER_RANK[pre.tier ?? ""] ?? 0) else { return nil }
        return LiveTier(key: key, tier: lt, value: live.value)
    }

    /// metricBadgeInfo(): what the tap popup says. Name, the exact number that crossed the line, and the rule.
    func liveTierInfo(_ t: LiveTier, exName: String) -> (title: String, forLine: String, achieved: String, rule: String) {
        let T = badgeT()
        let sub = (t.key == "bench" || t.key == "ohp") && exName.range(of: "dumbbell|smith", options: [.regularExpression, .caseInsensitive]) != nil
        let achieved = t.key == "pullup" || t.key == "pushup" ? "\(Int(jsRound(t.value))) reps"
            : t.key == "cardio" ? "\(Self.fmtClock(t.value))/mi" : sub ? "\(lbTxt(t.value)) credited" : lbTxt(t.value)
        let subNote = t.key == "ohp" && BadgeTables.BADGE_STD["ohpSmith"]?.isEmpty != false
            ? " Dumbbells: both together +15%." : " Dumbbells: both together +15%. Smith machine: -15%."
        let u = isLb ? "lb" : "kg"
        func ladder(_ a: [Double]) -> String { a.map { String(lbN($0)) }.joined(separator: " / ") }
        let rule: String
        switch t.key {
        case "bench": rule = "Bronze / Silver / Gold \u{2014} 1-rep barbell bench: \(ladder(T.bench)) \(u)." + (sub ? subNote : "")
        case "ohp": rule = "Bronze / Silver / Gold \u{2014} 1-rep standing barbell overhead press: \(ladder(T.ohp)) \(u)." + (sub ? subNote : "")
        case "squat": rule = "Bronze / Silver / Gold \u{2014} 1-rep barbell back squat: \(ladder(T.squat)) \(u)."
        case "pullup": rule = "Bronze / Silver / Gold \u{2014} best set of strict pull-ups: \(T.pullup.map { String(Int($0)) }.joined(separator: " / ")) reps."
        case "club": rule = "Barbell bench + back squat + deadlift from one workout, summed to 1000 lb or more."
        case "pushup": rule = "Bronze / Silver / Gold \u{2014} best set of standard push-ups: \(T.pushup.map { String(Int($0)) }.joined(separator: " / ")) reps."
        default: rule = "Bronze / Silver / Gold \u{2014} best running mile pace: \(T.cardio.map(Self.fmtClock).joined(separator: " / ")) /mi."
        }
        let names = ["bench": "Bench-Maxing", "ohp": "Shoulder-Maxing", "squat": "Leg-Maxing", "pullup": "Pull-up-Maxing",
                     "pushup": "Push-up-Maxing", "cardio": "Cardio-Maxing", "club": "1000lb Club"]
        return (names[t.key] ?? "", exName.isEmpty ? "" : "For \(exName)", achieved, rule)
    }
}

/// The chip is recomputed only when something it reads changed: this exercise's ticked sets, saved history,
/// body weight, profile. Re-parsing history on every keystroke would stall the card.
@MainActor final class LiveTierCache {
    static let shared = LiveTierCache()
    private var memo: [String: LiveTier?] = [:]
    /// Last measured cost of one uncached computation, in ms (DEBUG log + parity note).
    private(set) var lastMs: Double = 0
    func tier(for ex: LogExercise, raw: [String: JSONValue], db: [CatalogExercise]) -> LiveTier? {
        guard ex.tracking != "duration", ex.sets.contains(where: \.done) else { return nil }
        let hist = raw["jk_hist"]?.array ?? []
        let sets = ex.sets.filter(\.done).map { "\($0.weight)x\($0.reps)" }.joined(separator: ",")
        let prof = raw["jk_prof"]?.object.map { "\($0["sex"]?.string ?? "")\($0["age"]?.string ?? "")\($0["dob"]?.string ?? "")" } ?? ""
        let key = "\(ex.exId)|\(ex.assist)|\(ex.bwMode ?? "")|\(hist.count)|\(hist.last?["id"]?.string ?? "")|\(jsNum(raw["jk_bw"]))|\(prof)|\(Settings(raw["jk_settings"]?.object ?? [:]).wUnit)|\(sets)"
        if let m = memo[key] { return m }
        let t0 = Date()
        let r = MetricsMath(raw: raw, lib: ExLib(db: db, raw: raw)).liveTier(for: ex)
        lastMs = Date().timeIntervalSince(t0) * 1000
        if memo.count > 200 { memo.removeAll() }
        memo[key] = r
        return r
    }
}

extension MetricsMath {
    /// Finish summary "Achievement unlocked" (Mr. Roni 12/12): the Maxing tiers this workout lifted, by comparing the
    /// badge tiers with the saved workout (`raw`) against the same history without it. Hevy imports never count
    /// (badgeTierForKey already skips them). Every other achievement kind too (Mr. Roni 12/23): the 1000lb Club,
    /// Variety, PR, Consistency, Challenge, Comeback and Jacked pop when this workout is the one that earned them.
    /// Order: Jacked, 1000lb Club, tiers (highest first), the rest. Mirrors index.html summaryUnlocks().
    static let ACH_FLAT: [(name: String, key: String)] = [("Variety-Maxing", "variety"), ("PR-Maxing", "pr"), ("Consistency-Maxing", "consistency"),
                                                          ("Challenge-Maxing", "challenge"), ("Comeback-Maxing", "comeback"), ("Jacked", "jacked")]
    /// This month's stored done/comeback flags make those badges stick once earned; the compare clears them so it sees
    /// what each history alone earns (the store may already hold the flag the new workout set). Mirrors index.html _mbBare().
    static func mbBare(_ mb: [String: JSONValue], now: Date = Date()) -> [String: JSONValue] {
        var m = mb
        let c = Calendar.current.dateComponents([.year, .month], from: now), ym = String(format: "%d-%02d", c.year!, c.month!)
        if var o = m[ym]?.object { o["done"] = nil; o["comeback"] = nil; m[ym] = .object(o) }
        return m
    }
    static func summaryUnlocks(raw: [String: JSONValue], excluding recId: String, db: [CatalogExercise]) -> [(tier: LiveTier, title: String, detail: String)] {
        guard !recId.isEmpty else { return [] }
        var after = raw
        after["jk_monthBadges"] = .object(mbBare(raw["jk_monthBadges"]?.object ?? [:]))
        var before = after
        before["jk_hist"] = .array((raw["jk_hist"]?.array ?? []).filter { $0["id"]?.string != recId })
        let post = MetricsMath(raw: after, lib: ExLib(db: db, raw: after))
        // After runs first so a month record with no Challenge group yet gets one, and before uses the same group.
        let postB = post.computeBadges()
        before["jk_monthBadges"] = .object(mbBare(postB.monthBadges))
        let pre = MetricsMath(raw: before, lib: ExLib(db: db, raw: before))
        var out: [LiveTier] = []
        for k in ["bench", "ohp", "squat", "pullup", "pushup", "cardio"] {
            let a = post.badgeTierForKey(k, post.hist), b = pre.badgeTierForKey(k, pre.hist)
            if let t = a.tier, (TIER_RANK[t] ?? 0) > (TIER_RANK[b.tier ?? ""] ?? 0) { out.append(LiveTier(key: k, tier: t, value: a.value)) }
        }
        out.sort { (TIER_RANK[$0.tier] ?? 0) > (TIER_RANK[$1.tier] ?? 0) }
        // 1000lb Club (Mr. Roni 12/23): one-time badge, shown first when this workout is the first to cross 1000 lb.
        let b3 = post.bigThreeBest(badgeHist(post.hist)), ca = b3.total, cb = pre.bigThreeBest(badgeHist(pre.hist)).total
        if ca >= 1000 && cb < 1000 {
            var lines: [String] = []
            if let p = b3.parts {
                let rx: (Double) -> String = { $0 > 0 ? " \u{00D7} \(Int($0))" : "" }
                lines = ["Bench press\t" + post.lbTxt(p.bench) + rx(p.reps[0]), "Squat\t" + post.lbTxt(p.squat) + rx(p.reps[1]),
                         "Deadlift\t" + post.lbTxt(p.dead) + rx(p.reps[2]), "Big 3 total\t" + post.lbTxt(ca)]
            }
            out.insert(LiveTier(key: "club", tier: "gold", value: ca, why: "Your heaviest bench, squat and deadlift in one workout add up to 1,000 lb or more. Earned once, it stays on your profile.", lines: lines), at: 0)
        }
        var res: [(tier: LiveTier, title: String, detail: String)] = out.map { t in
            let i = post.liveTierInfo(t, exName: "")
            if t.key == "club" { return (t, i.title, "Big 3 total \u{00B7} " + i.achieved) }
            let tn = t.tier.prefix(1).uppercased() + t.tier.dropFirst()
            var tt = t; tt.why = "This workout took \(i.title) to \(tn). Tiers follow your best of the last 3 months."
            return (tt, i.title, tn + " \u{00B7} " + i.achieved)
        }
        // The untiered badges: earned with this workout, not without it.
        let was = Set(pre.computeBadges().list.filter(\.earned).map(\.name))
        var flat: [(tier: LiveTier, title: String, detail: String)] = []
        for b in postB.list where b.earned && !was.contains(b.name) {
            guard let k = ACH_FLAT.first(where: { $0.name == b.name })?.key else { continue }
            let g = b.group ?? ""
            let d: String
            switch k {
            case "variety": d = "100 different exercises logged"
            case "pr": d = "7 PRs in one week"
            case "consistency": d = "7 days in a row"
            case "challenge": d = "\(MGNAME[g] ?? "Target group") trained this month"
            case "comeback": d = "Monthly \u{00B7} \(b.desc.components(separatedBy: " / ").first ?? "") days trained"
            default: d = "All required badges earned"
            }
            let t = LiveTier(key: k, tier: "", value: 0, color: k == "challenge" ? (MCOL[g] ?? "accent") : b.color, why: "Earned with this workout. It now shows on your profile.")
            if k == "jacked" { flat.insert((t, b.name, d), at: 0) } else { flat.append((t, b.name, d)) }
        }
        if let f = flat.first, f.tier.key == "jacked" { res.insert(flat.removeFirst(), at: 0) }
        return res + flat
    }
}
