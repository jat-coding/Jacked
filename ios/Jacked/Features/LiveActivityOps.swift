import Foundation

/// What the Live Activity shows and what its buttons do, as pure functions of the open workout so the same
/// code serves the running app and a background launch. Every weight is kg on disk; the buttons step in the
/// user's unit: +/-5 lb, or +/-2.5 kg (the nearest plate-friendly step to 5 lb), reps +/-1.
enum LiveActivityOps {
    static let lbStep = 5.0, kgStep = 2.5, kgPerLb = 1 / 2.20462

    /// The current set: the first one not done, in workout order.
    static func cursor(_ a: ActiveWorkout) -> (ei: Int, si: Int)? {
        for (ei, e) in a.exercises.enumerated() {
            if let si = e.sets.firstIndex(where: { !$0.done }) { return (ei, si) }
        }
        return nil
    }

    /// A weight that can be nudged: weight x reps lifts, not a hold, not a bodyweight-only set.
    static func canWeight(_ e: LogExercise) -> Bool {
        WorkoutMath.isWT(e) && !(WorkoutMath.bwCapable(e) && WorkoutMath.bwMode(e) == "body")
    }
    static func canReps(_ e: LogExercise) -> Bool { e.tracking != "duration" && e.tracking != "distance" }

    static func state(for a: ActiveWorkout, raw: [String: JSONValue], now: Date = Date()) -> RestActivityAttributes.ContentState {
        let settings = Settings(raw["jk_settings"]?.object ?? [:])
        let rest = a.restEndsAt.map { Date(timeIntervalSince1970: $0 / 1000) }.flatMap { $0 > now ? $0 : nil }
        let step = settings.isLb ? "5" : "2.5"
        guard let c = cursor(a) else {
            let last = a.exercises.last(where: { !$0.sets.isEmpty })
            return .init(endsAt: rest, exercise: last?.name ?? a.name, setNo: last?.sets.count ?? 0, setCount: last?.sets.count ?? 0,
                         weightText: "", repsText: "", canWeight: false, canReps: false, weightStep: step, allDone: true,
                         setsDone: last?.sets.count ?? 0)
        }
        let e = a.exercises[c.ei], s = e.sets[c.si]
        let sug = WorkoutMath.suggestion(e, c.si, raw: raw)
        let w = s.weight > 0 ? s.weight : sug.w, r = s.reps > 0 ? s.reps : sug.r
        var wt = "", rt = ""
        switch e.tracking {
        case "duration":
            wt = WorkoutMath.toDispDur(w, WorkoutMath.durUnit(e)) + " " + WorkoutMath.durUnit(e)
        case "reps_only":
            rt = WorkoutMath.n(r)
        case "distance":
            wt = WorkoutMath.n(w) + " mi"; rt = WorkoutMath.minToClock(r)
        default:
            wt = canWeight(e) ? WorkoutMath.n((settings.display(w) * 10).rounded() / 10) + " " + settings.unitLabel : "BW"
            rt = WorkoutMath.n(r)
        }
        // Raw numbers for the card's own +/- (widget process): only where the card's step maths is the plain one.
        let plain = e.tracking != "duration" && e.tracking != "distance"
        return .init(endsAt: rest, exercise: e.name, setNo: c.si + 1, setCount: e.sets.count, weightText: wt, repsText: rt,
                     canWeight: canWeight(e), canReps: canReps(e), weightStep: step, allDone: false,
                     setsDone: e.sets.filter(\.done).count,
                     wDisp: plain && canWeight(e) ? (settings.display(w) * 10).rounded() / 10 : nil,
                     unit: plain && canWeight(e) ? settings.unitLabel : nil,
                     reps: plain && canReps(e) ? r : nil,
                     setKey: setKey(a, c.ei, c.si), cardEdit: nil)
    }

    static func setKey(_ a: ActiveWorkout, _ ei: Int, _ si: Int) -> String { "\(a.id)|\(ei)|\(si)" }

    /// Takes in +/- presses made on the card while the app slept (cardEdit): writes the card's numbers into the same
    /// set of `a`, but only fields that differ from what the app would show, so an untouched suggestion stays a
    /// suggestion. nil when there is nothing to take (no edit, or the card is about a different workout / set now).
    static func adopt(_ card: RestActivityAttributes.ContentState, into a: ActiveWorkout, raw: [String: JSONValue]) -> ActiveWorkout? {
        guard card.cardEdit == true, let c = cursor(a), card.setKey == setKey(a, c.ei, c.si) else { return nil }
        let mine = state(for: a, raw: raw)
        var next = a
        var changed = false
        if let w = card.wDisp, w != mine.wDisp, card.unit == mine.unit, canWeight(a.exercises[c.ei]) {
            next.exercises[c.ei].sets[c.si].weight = card.unit == "lb" ? w * kgPerLb : w
            changed = true
        }
        if let r = card.reps, r != mine.reps, canReps(a.exercises[c.ei]) {
            next.exercises[c.ei].sets[c.si].reps = r
            changed = true
        }
        return changed ? next : a
    }

    /// Every set of every exercise is done (and there is at least one set): the card swaps the check for Finish workout.
    static func readyToFinish(_ a: ActiveWorkout) -> Bool {
        cursor(a) == nil && a.exercises.contains(where: { !$0.sets.isEmpty })
    }

    /// Runs one button on `a`. Returns false when there is nothing to do (no open set, or a step the exercise doesn't take).
    static func apply(_ action: String, to a: inout ActiveWorkout, raw: [String: JSONValue],
                      nowMs: Double = (Date().timeIntervalSince1970 * 1000).rounded(.down)) -> Bool {
        // "finish" changes nothing here: it is allowed only when every set is done, and the caller then saves through the app's finish path.
        if action == "finish" { return readyToFinish(a) }
        guard let c = cursor(a) else { return false }
        let settings = Settings(raw["jk_settings"]?.object ?? [:])
        if action == "done" {
            _ = WorkoutMath.applyToggle(&a, c.ei, c.si, raw: raw, settings: settings, nowMs: nowMs)
            // The next set is NOT copied from the one just logged (Mr. Roni 12/15): it stays unfilled, so the card shows
            // WorkoutMath.suggestion for it, which is last time's numbers for that same set (pw/pr) when there is
            // history, else the cascade from the earlier sets. Same as the workout screen's greyed placeholder.
            return true
        }
        let e = a.exercises[c.ei], s = e.sets[c.si]
        let sug = WorkoutMath.suggestion(e, c.si, raw: raw)
        let dir = action.hasSuffix("+") ? 1.0 : action.hasSuffix("-") ? -1.0 : 0
        guard dir != 0 else { return false }
        if action.hasPrefix("w"), canWeight(e) {
            // Step in the displayed unit on the number as shown (one decimal), then back to kg.
            let shown = (settings.display(s.weight > 0 ? s.weight : sug.w) * 10).rounded() / 10
            let next = max(0, shown + dir * (settings.isLb ? lbStep : kgStep))
            a.exercises[c.ei].sets[c.si].weight = settings.isLb ? next * kgPerLb : next
            return true
        }
        if action.hasPrefix("r"), canReps(e) {
            a.exercises[c.ei].sets[c.si].reps = max(0, (s.reps > 0 ? s.reps : sug.r) + dir)
            return true
        }
        return false
    }

    /// The order a button press runs in: change the workout in memory, show it on the card FIRST, and only then
    /// commit it (the session's save, watch handoff, live-share stamp, rest alert). Returns false when the press
    /// did nothing. `card` and `commit` are closures so the order can be checked without ActivityKit.
    @MainActor
    static func applyCardFirst(_ action: String, to a: ActiveWorkout, raw: [String: JSONValue],
                               card: (ActiveWorkout) async -> Void,
                               commit: (ActiveWorkout) async -> Void) async -> Bool {
        var next = a
        guard apply(action, to: &next, raw: raw) else { return false }
        await card(next)
        await commit(next)
        return true
    }
}

/// The card's check is a one-shot per set (Mr. Roni 12/21 voice memo: "the lock-in button must not be pressable multiple
/// times"). A press locks it; it stays locked until the next set is on the card AND the whole set-done animation
/// (SetDoneFX.sweep) has played, then it unlocks. Presses while locked are dropped. Safety: the lock never outlives
/// `cap` from the press, whatever happens (slow wake, a failed card update), so the check can never stay dead.
/// Pure value with an injected clock so the logic test can check it on any machine.
struct CheckLock {
    /// Longest the check can ever be locked, counted from the press.
    static let cap: Double = 6
    /// How long the check stays locked after the next set lands on the card: the whole animation plus a small margin.
    static var hold: Double { SetDoneFX.sweep + 0.2 }
    private(set) var until: Date? = nil
    private(set) var token = 0

    func isLocked(_ now: Date) -> Bool { until.map { now < $0 } ?? false }

    /// A check press. Returns its token when taken, nil when the check is still locked (press ignored).
    mutating func press(_ now: Date) -> Int? {
        guard !isLocked(now) else { return nil }
        token &+= 1
        until = now.addingTimeInterval(Self.cap)
        return token
    }

    /// The next set is on the card: keep the lock for the animation (never past the cap). Returns when it unlocks.
    mutating func landed(_ t: Int, _ now: Date) -> Date? {
        guard t == token, let u = until else { return nil }
        let end = min(u, now.addingTimeInterval(Self.hold))
        until = end
        return end
    }

    /// Unlock after the animation. false = a newer press owns the lock now (leave it alone).
    mutating func release(_ t: Int) -> Bool {
        guard t == token else { return false }
        until = nil
        return true
    }
}
