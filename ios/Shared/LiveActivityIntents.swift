import AppIntents
import Foundation

/// Hands a Live Activity button press to the app. LiveActivityIntent.perform() always runs in the APP's
/// process (the system wakes the app in the background if needed), so no app group is needed: the app
/// reads and writes its own active-workout file. Compiled into the extension too only so the widget can
/// build Button(intent:); there the handler is never set and nothing happens.
enum LiveActivityBridge {
    @MainActor static var handler: (@MainActor (String) async -> Void)?
    @MainActor static func run(_ action: String) async { await handler?(action) }
}

/// Check mark: completes the current set (same path as the check in the workout screen) and moves on.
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
