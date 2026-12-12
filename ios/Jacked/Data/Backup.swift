import Foundation

/// The whole `profile_backups.backup` blob: every `jk_*` key the PWA keeps in localStorage
/// (watch-client/API.md section 3). `raw` is the source of truth and is what gets saved to
/// disk; the typed accessors below are read-only views over it.
struct Backup: Equatable {
    var raw: [String: JSONValue]

    static let empty = Backup(raw: [:])

    /// `jk_hist`, cleaned like the PWA's histClean(): a null or non-object where a workout,
    /// exercise or set belongs is dropped instead of breaking every screen. Stored order is
    /// kept (the PWA reads history newest-last).
    var history: [Workout] {
        (raw["jk_hist"]?.array ?? []).compactMap { $0.object.map(Workout.init) }
    }

    var settings: Settings { Settings(raw["jk_settings"]?.object ?? [:]) }

    var profileName: String? { raw["jk_prof"]?["name"]?.string }
    /// cleanAvatar(): only the version stamp is read; the URL is rebuilt from the bucket and the code.
    var avatarURL: URL? {
        let p = raw["jk_prof"]?.object ?? [:]
        let u = FriendsMath.cleanAvatar(p["avatarUrl"]?.string, p["code"]?.string ?? p["username"]?.string ?? "")
        return u.isEmpty ? nil : URL(string: u)
    }
}

/// `jk_settings`, with the PWA's gSet() defaults.
struct Settings: Equatable {
    var wUnit: String
    var restDefault: Int
    var autoRest: Bool
    /// The go-up / consider-lighter rep range (progMin / progMax).
    var repMin: Int
    var repMax: Int

    init(_ o: [String: JSONValue]) {
        wUnit = o["wUnit"]?.string ?? "lb"
        restDefault = o["restDefault"]?.int ?? 90
        autoRest = o["autoRest"]?.bool ?? true
        let mn = Settings.parseInt(o["repMin"]).flatMap { $0 >= 1 ? $0 : nil } ?? 5
        repMin = mn
        repMax = Settings.parseInt(o["repMax"]).flatMap { $0 > mn ? $0 : nil } ?? max(12, mn + 1)
    }

    /// parseInt(v, 10) for a number or a numeric string.
    private static func parseInt(_ v: JSONValue?) -> Int? {
        if let d = v?.double, d.isFinite { return Int(d) }
        guard let s = v?.string?.trimmingCharacters(in: .whitespaces) else { return nil }
        let digits = s.prefix { $0.isNumber || $0 == "-" }
        return Int(digits)
    }

    var isLb: Bool { wUnit == "lb" }
    var unitLabel: String { isLb ? "lb" : "kg" }
    /// Every weight is stored in kg; this is only for display (index.html toDisp).
    func display(_ kg: Double) -> Double { isLb ? kg * 2.20462 : kg }
}

struct Workout: Identifiable {
    let id: String
    /// The stored `id` exactly as it is in the blob (number or string): edits match on this.
    let rawId: JSONValue?
    let name: String
    let date: Date?
    let rawDate: String?
    let duration: String
    /// ms since 1970, saved on every finished workout (PWA startedAt / endedAt). Nil on a record with no time of day.
    let startedAt: Double?
    let endedAt: Double?
    let sets: Int
    let totalVolume: Double
    let prCount: Int
    /// prCount as stored (nil when the workout has none): prsOfDoc treats "absent" differently from 0.
    let prCountStored: Int?
    let exercises: [WorkoutExercise]
    /// The PR record finish saved (prSets / sugSets), for the day view's gold lines.
    let prSets: [JSONValue]?
    let sugSets: [JSONValue]?

    init(_ o: [String: JSONValue]) {
        prSets = o["prSets"]?.array
        sugSets = o["sugSets"]?.array
        id = o["id"]?.string ?? o["id"]?.double.map { String(Int($0)) } ?? UUID().uuidString
        rawId = o["id"]
        name = o["name"]?.string ?? "Workout"
        rawDate = o["date"]?.string
        date = rawDate.flatMap(JackedDate.parse)
        duration = o["duration"]?.string ?? ""
        startedAt = o["startedAt"]?.double; endedAt = o["endedAt"]?.double
        sets = o["sets"]?.int ?? 0
        totalVolume = o["totalVolume"]?.double ?? 0
        prCount = o["prCount"]?.int ?? 0
        prCountStored = o["prCount"]?.double.map { Int($0) }
        exercises = (o["exercises"]?.array ?? []).compactMap { $0.object.map(WorkoutExercise.init) }
    }

    /// Local calendar day, "YYYY-MM-DD" (index.html dayKey).
    var dayKey: String {
        if let r = rawDate, JackedDate.isDayKey(r) { return r }
        return date.map { JackedDate.dayKey($0) } ?? ""
    }

    /// Miles over every distance-tracked set (index.html workoutDistance).
    var distance: Double {
        exercises.filter { $0.tracking == "distance" }.reduce(0) { $0 + $1.sets.reduce(0) { $0 + $1.weight } }
    }

    /// Minutes per mile over every distance-tracked set; 0 if none (index.html workoutPace).
    var pace: Double {
        var d = 0.0, t = 0.0
        for e in exercises where e.tracking == "distance" { for s in e.sets { d += s.weight; t += s.reps } }
        return d > 0 && t > 0 ? t / d : 0
    }
}

extension Workout {
    struct ShownPR { let ei: Int; let si: Int; let weight: Double; let reps: Double; let cardio: Bool; let hold: Bool }

    /// prsOf(w) / prsOfDoc(w) for display. Nothing shown may disagree with the stored prCount:
    ///  - prSets (saved by finish) is trusted for the stars when every entry still resolves and the count agrees;
    ///  - no prSets: the full-history replay (PRReplay), when prCount is absent or equals the replay's count;
    ///  - anything else shows the count alone, never a guess at which sets.
    /// Suggested PRs: sugSets when they still resolve, else the replay's.
    func shownPRs(replay: [String: PRReplay.Entry]) -> (list: [ShownPR], sug: [ShownPR]) {
        func resolve(_ a: [JSONValue]?) -> [ShownPR]? {
            guard let a else { return nil }
            var out: [ShownPR] = []
            for v in a {
                guard let p = v.object, let ei = p["ei"]?.int, let si = p["si"]?.int, exercises.indices.contains(ei),
                      exercises[ei].exId == (p["exId"]?.string ?? ""), exercises[ei].sets.indices.contains(si) else { return nil }
                let ex = exercises[ei]
                out.append(ShownPR(ei: ei, si: si, weight: p["weight"]?.double ?? 0, reps: p["reps"]?.double ?? 0,
                                   cardio: ex.tracking == "distance", hold: ex.tracking == "duration"))
            }
            return out
        }
        let r = replay[id] ?? PRReplay.Entry()
        let conv: (PRReplay.Hit) -> ShownPR = { ShownPR(ei: $0.ei, si: $0.si, weight: $0.weight, reps: $0.reps, cardio: $0.cardio, hold: $0.hold) }
        var list: [ShownPR] = []
        if prSets != nil {
            if let l = resolve(prSets), prCountStored == nil || prCountStored == l.count { list = l }
        } else if prCountStored == nil || prCountStored == r.list.count {
            list = r.list.map(conv)
        }
        return (list, resolve(sugSets) ?? r.sug.map(conv))
    }

    /// prSetText
    static func prSetText(_ p: ShownPR, settings: Settings) -> String {
        if p.cardio { return "\(WorkoutMath.jsNumberString(p.weight)) mi \u{00B7} \(WorkoutMath.fmtPace(WorkoutMath.pacePerMile(p.weight, p.reps)))" }
        if p.hold { return "\(WorkoutMath.fmtHold(p.weight)) hold" }
        return "\(WorkoutMath.n((settings.display(p.weight) * 10).rounded() / 10))\(settings.unitLabel) \u{00D7} \(WorkoutMath.jsNumberString(p.reps))"
    }
}

struct WorkoutExercise: Identifiable {
    let id = UUID()
    let exId: String
    let name: String
    let muscle: String
    let tracking: String
    let imgUrl: String?
    let durUnit: String?
    /// "pulley" | "single" on a cable lift, shown beside the name (setCable).
    let cable: String?
    let sets: [WorkoutSet]
    /// The exercise note saved at finish (shown on the workout detail page).
    let note: String

    init(_ o: [String: JSONValue]) {
        note = o["note"]?.string ?? ""
        exId = o["exId"]?.string ?? ""
        name = o["name"]?.string ?? "Exercise"
        muscle = o["muscle"]?.string ?? ""
        tracking = o["tracking"]?.string ?? "weight_reps"
        imgUrl = o["imgUrl"]?.string
        durUnit = o["durUnit"]?.string
        cable = o["cable"]?.string
        sets = (o["sets"]?.array ?? []).compactMap { $0.object.map(WorkoutSet.init) }
    }

    var imageURL: URL? { imgUrl.map(ExerciseImages.rewrite).flatMap(URL.init(string:)) }
}

struct WorkoutSet: Identifiable {
    let id = UUID()
    /// kg, or miles for cardio, or seconds for duration (API.md "Set").
    let weight: Double
    /// reps, or minutes for cardio.
    let reps: Double
    let done: Bool

    init(_ o: [String: JSONValue]) {
        weight = o["weight"]?.double ?? 0
        reps = o["reps"]?.double ?? 0
        done = o["done"]?.bool ?? false
    }
}

/// Exercise photos moved from GitHub raw to Jacked's own Storage bucket (93b6ebf). Older
/// workouts still carry the GitHub URL; the PWA rewrites it at render time (exImgSrc).
enum ExerciseImages {
    static let base = SupabaseConfig.url.absoluteString + "/storage/v1/object/public/exercise-images/"
    private static let legacy = try! NSRegularExpression(
        pattern: #"^https://[^/]+/yuhonas/free-exercise-db/main/exercises/"#)

    static func rewrite(_ u: String) -> String {
        legacy.stringByReplacingMatches(in: u, range: NSRange(u.startIndex..., in: u), withTemplate: base)
    }
}
