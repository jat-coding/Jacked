import ActivityKit
import AppIntents
import AudioToolbox
import Foundation
import os

/// Hands a Live Activity button press to the app. LiveActivityIntent.perform() always runs in the APP's
/// process (the system wakes the app in the background if needed), so no app group is needed: the app
/// reads and writes its own active-workout file. Compiled into the extension too only so the widget can
/// build Button(intent:); there the handler is never set and nothing happens. The plain +/- buttons do not come
/// here any more: CardStepIntent runs them in the widget with no app wake.
enum LiveActivityBridge {
    @MainActor static var handler: (@MainActor (String) async -> Void)?
    @MainActor static func run(_ action: String) async { await handler?(action) }
}

/// The +/- weight and reps buttons (12/19, third round on slow Lock Screen buttons). A LiveActivityIntent always runs in
/// the APP, so every press had to wait for iOS to wake (or cold launch) the app before the number moved: that wake was
/// the delay the 12/11 and 12/16 fixes could not touch. This is a plain AppIntent, so iOS runs it in the WIDGET extension,
/// which is already up to draw the card: it steps the number on the card's own state and updates the activity right
/// away. The app is not woken; it takes the edit in later (LiveActivityControls.adoptCardEdit) on the next check press,
/// when it opens, or at once through the Darwin ping below if it happens to be running. Sets whose numbers are not plain
/// weight / reps (holds, distance) keep AdjustSetIntent through the app.
struct CardStepIntent: AppIntent {
    static var title: LocalizedStringResource = "Step set"
    static var description = IntentDescription("Nudges the current set's weight or reps on the card.")
    static var isDiscoverable: Bool = false
    @Parameter(title: "Action") var action: String
    init() { action = "" }
    init(action: String) { self.action = action }
    func perform() async throws -> some IntentResult {
        await CardStep.run(action)
        return .result()
    }
}

/// Darwin notification name: "the card was edited", posted by the widget, observed by the app while it runs.
let cardEditNote = "com.inclineinstitute.jacked.cardEdit"
let liveActivityLog = OSLog(subsystem: "com.inclineinstitute.jacked", category: "liveactivity")

@MainActor
enum CardStep {
    /// The newest card state this process drew, so quick taps (+ + +) each build on the one before even if the
    /// activity's content has not caught up yet. Used only while the card still carries an un-adopted edit of the same set.
    private static var latest: RestActivityAttributes.ContentState?

    static func run(_ action: String) async {
        let t0 = DispatchTime.now().uptimeNanoseconds
        // Press feedback first, before any await (keeps the 12/16 Lock Screen button tick).
        AudioServicesPlaySystemSound(1519)
        guard let act = Activity<RestActivityAttributes>.activities.first(where: { $0.activityState == .active }) else { return }
        let cur = act.content.state
        var base = cur
        if cur.cardEdit == true, let l = latest, l.setKey == cur.setKey { base = l }
        guard let next = base.stepped(action) else { return }
        latest = next
        await act.update(ActivityContent(state: next, staleDate: act.content.staleDate))
        let ms = Double(DispatchTime.now().uptimeNanoseconds - t0) / 1_000_000
        os_log("card step %{public}@ in widget, card updated in %.1f ms", log: liveActivityLog, type: .info, action, ms)
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(),
                                             CFNotificationName(cardEditNote as CFString), nil, nil, true)
    }
}

/// Check mark: completes the current set (same path as the check in the workout screen) and moves on.
/// One press per set (Mr. Roni 12/21): the app takes the first press and drops repeats until the next set is on the card
/// and the set-done animation has finished (LiveActivityControls.handle, CheckLock); the card draws the check disabled
/// meanwhile (ContentState.checkLocked). The lock always expires within CheckLock.cap seconds.
struct CompleteSetIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Complete set"
    static var description = IntentDescription("Marks the current set done and starts the rest timer.")
    init() {}
    func perform() async throws -> some IntentResult {
        await LiveActivityBridge.run("done")
        return .result()
    }
}

/// action: "w+" / "w-" weight step, "r+" / "r-" one rep, on the current set.
struct AdjustSetIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Adjust set"
    static var description = IntentDescription("Nudges the current set's weight or reps.")
    @Parameter(title: "Action") var action: String
    init() { action = "" }
    init(action: String) { self.action = action }
    func perform() async throws -> some IntentResult {
        await LiveActivityBridge.run(action)
        return .result()
    }
}

/// Finish workout: shown in place of the check once every set of every exercise is done. Saves through the
/// app's own finish and the card comes down. Opens the app so the save can run even from a cold launch.
struct FinishWorkoutIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Finish workout"
    static var description = IntentDescription("Finishes and saves the workout, then removes the Live Activity.")
    static var openAppWhenRun: Bool = true
    init() {}
    func perform() async throws -> some IntentResult {
        await LiveActivityBridge.run("finish")
        return .result()
    }
}
