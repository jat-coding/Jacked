import ActivityKit
import Foundation

/// The workout card on the Lock Screen and in the Dynamic Island: the current set (exercise, set N of M,
/// weight x reps with the step buttons and the check) for the whole workout, and the rest countdown while
/// resting. Compiled into both the app (which starts / updates / ends it) and the JackedWidgets extension
/// (which draws it). Kept under its original name: it began as the rest-timer card.
struct RestActivityAttributes: ActivityAttributes {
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
    }
    var workoutName: String
}
