#if os(iOS)
import ActivityKit
#endif
import Foundation

/// The workout card on the Lock Screen and in the Dynamic Island: the current set (exercise, set N of M,
/// weight x reps with the step buttons and the check) for the whole workout, and the rest countdown while
/// resting. Compiled into both the app (which starts / updates / ends it) and the JackedWidgets extension
/// (which draws it). Kept under its original name: it began as the rest-timer card.
struct RestActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// When the rest ends, nil when no rest is running. The extension counts down to it with
        /// Text(timerInterval:), so the app does not have to wake up every second to keep the number moving.
        var endsAt: Date?
        /// The current set = the first set not done yet, in workout order.
        var exercise: String
        var setNo: Int
        var setCount: Int
        /// Display strings in the user's unit, e.g. "135 lb" / "8".
        var weightText: String
        var repsText: String
        /// Which step buttons make sense for this exercise (a hold or bodyweight-only set has no weight to nudge).
        var canWeight: Bool
        var canReps: Bool
        /// "5" (lb) or "2.5" (kg): the weight step on the +/- buttons.
        var weightStep: String
        /// Every set in the workout is done: the card keeps the rest countdown but drops the set controls.
        var allDone: Bool
        /// Sets of the current exercise already logged: fills the header's progress dots (one dot per set,
        /// setCount of them). Lock-in animation C (Mr. Roni 12/15): when this goes up the check pops and the new
        /// dot flies up from the check into its place while "Set N of M" rolls to the next number.
        var setsDone: Int = 0
        /// Raw numbers behind weightText / repsText, so the card's own +/- buttons can step them in the WIDGET process
        /// without waking the app (12/19, third round on slow Lock Screen buttons). nil = this set's numbers are not
        /// plain weight / reps (hold, distance): those buttons still go through the app.
        var wDisp: Double? = nil      // weight in the user's unit, one decimal ("135 lb" -> 135)
        var unit: String? = nil       // "lb" / "kg"
        var reps: Double? = nil
        /// Which set the numbers belong to: "<workout id>|<exercise index>|<set index>".
        var setKey: String? = nil
        /// true = the card's buttons changed wDisp / reps and the app has not taken the change in yet.
        var cardEdit: Bool? = nil
    }
    var workoutName: String
}
#if os(iOS)
extension RestActivityAttributes: ActivityAttributes {}
#endif

extension RestActivityAttributes.ContentState {
    /// Same text as WorkoutMath.n: 135 / 137.5 (one decimal, no trailing .0).
    static func num(_ v: Double) -> String {
        let r = (v * 10).rounded() / 10
        return r == r.rounded() ? String(Int(r)) : String(format: "%.1f", r)
    }

    /// One +/- press done on the card itself, the same maths as LiveActivityOps.apply: weight steps 5 lb / 2.5 kg on the
    /// number as shown (never below 0), reps step 1. nil when this press needs the app (no raw numbers, all done).
    func stepped(_ action: String) -> Self? {
        guard !allDone else { return nil }
        let dir = action.hasSuffix("+") ? 1.0 : action.hasSuffix("-") ? -1.0 : 0
        guard dir != 0 else { return nil }
        var s = self
        if action.hasPrefix("w") {
            guard canWeight, let w = wDisp, let u = unit else { return nil }
            let next = max(0, (w * 10).rounded() / 10 + dir * (u == "lb" ? 5 : 2.5))
            s.wDisp = next; s.weightText = Self.num(next) + " " + u
        } else if action.hasPrefix("r") {
            guard canReps, let r = reps else { return nil }
            let next = max(0, r + dir)
            s.reps = next; s.repsText = Self.num(next)
        } else { return nil }
        s.cardEdit = true
        return s
    }
}
