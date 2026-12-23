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
        /// true = the check was just pressed and is locked (Mr. Roni 12/21): the card draws it disabled and the app ignores
        /// further check presses until the next set has landed and the set-done animation has played out (CheckLock).
        var checkLocked: Bool? = nil
        #if DEBUG
        /// PROBE (Dev builds only, 12/23): set by LiveActivityProbeIntent in the extension for a few seconds. The card's
        /// probe label shows it instead of "probe", and the app reads it on open for the Profile probe line. Optional, so
        /// every other update (which leaves it nil) decodes as before and puts the label back.
        var probeNote: String? = nil
        /// The same result kept after the label goes back: "<count>|<unix seconds>|<verdict>". Gone on the app's next update.
        var probeSeen: String? = nil
        #endif
    }
    var workoutName: String
}
#if os(iOS)
extension RestActivityAttributes: ActivityAttributes {}
#endif

/// Set-done animation (timing numbers). Build 52 (Mr. Roni 12/21 9:17 PM, "Still not right"): the teal block that slid
/// across the check box is gone, it left the box half dark while the check was locked. The box now stays one even teal;
/// on a logged set the check glyph pops in place (checkPop) and the new dot leaves the check for its slot (splashDelay,
/// dot*). `sweep` stays as the length of the whole set-done beat, because the one-press lock holds for it (CheckLock.hold).
/// A Live Activity cannot run its own timeline: every beat is a system transition started by the update that lands.
/// Pure numbers so the logic test can check the timing on any machine.
enum SetDoneFX {
    /// Teal block width in box widths. The moving piece is the block plus one clear box width, so the block
    /// covers the whole box for (fillSpan - 1) / (fillSpan + 1) of the sweep.
    static let fillSpan: Double = 3
    /// The whole sweep, linear: 0.45 s filling, 0.9 s fully teal, 0.45 s back to black.
    static let sweep: Double = 1.8
    /// Box fully teal (check covered) at this time.
    static var fillIn: Double { sweep / (fillSpan + 1) }
    /// Box starts going back to black at this time.
    static var wipeOut: Double { sweep * fillSpan / (fillSpan + 1) }
    /// The teal fill out of the check mark on press (12/22): the disc reaches the bar's corners in this time.
    static let flood: Double = 0.35
    /// Back to rest (black inside, teal outline) when the app unlocks the check: the fill fades out in this time.
    static let unfill: Double = 0.3
    /// The check glyph's pop when a set is logged (spring response, s) and its start scale.
    static let checkPop: Double = 0.35, checkPopFrom: Double = 0.4
    /// The splash (rings) and the dot leave the check at this time. 0 since 12/22 1:48 PM (Mr. Roni: the splash on the
    /// check mark must happen AT THE SAME TIME as the dot moving to the top right, one motion, not one after the other):
    /// the fill, the ripple and the dot all start on the touch itself.
    static let splashDelay: Double = 0
    static let ring: Double = 0.6, ringGap: Double = 0.15, rings = 2
    static var splashEnd: Double { splashDelay + Double(rings - 1) * ringGap + ring }
    /// Dot flight: spring after splashDelay (settles in about dotSettle).
    static let dotResponse: Double = 0.5, dotDamping: Double = 0.6, dotSettle: Double = 1.0
    /// The flying dot fades in this fast, so it is seen leaving the check mark (with the splash) rather than appearing
    /// halfway to its slot.
    static let dotFadeIn: Double = 0.08
    /// Ring size at the start of the splash (points), it then grows past the box edges.
    static let ringStart: Double = 16, ringLine: Double = 5
}

extension RestActivityAttributes.ContentState {
    /// Changes once per logged set (and on a new exercise): the set-done animation replays when this changes and
    /// only then, so a +/- press never sets it off.
    var fxKey: String { "\(exercise)|\(setsDone)" }

    /// Same text as WorkoutMath.n: 135 / 137.5 (one decimal, no trailing .0).
    static func num(_ v: Double) -> String {
        let r = (v * 10).rounded() / 10
        return r == r.rounded() ? String(Int(r)) : String(format: "%.1f", r)
    }

    /// One +/- press done on the card itself, the same maths as LiveActivityOps.apply: weight steps 5 lb / 2.5 kg on the
    /// number as shown (never below 0), reps step 1. nil when this press needs the app (no raw numbers, all done).
    /// mark false = the app's optimistic paint (12/21): same numbers, but no card-edit mark, since the app itself commits them.
    func stepped(_ action: String, mark: Bool = true) -> Self? {
        guard !allDone else { return nil }
        let dir = action.hasSuffix("+") ? 1.0 : action.hasSuffix("-") ? -1.0 : 0
        guard dir != 0 else { return nil }
        var s = self
        if action.hasPrefix("w") {
            guard canWeight, let w = wDisp, let u = unit else { return nil }
            let next = max(0, ((w * 10).rounded() + dir * (u == "lb" ? 50 : 25)) / 10)   // in tenths: same double as the app's rounding
            s.wDisp = next; s.weightText = Self.num(next) + " " + u
        } else if action.hasPrefix("r") {
            guard canReps, let r = reps else { return nil }
            let next = max(0, r + dir)
            s.reps = next; s.repsText = Self.num(next)
        } else { return nil }
        if mark { s.cardEdit = true }
        return s
    }
}
