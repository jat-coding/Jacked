import ActivityKit
import AppIntents
import AudioToolbox
import Foundation
import os
import UserNotifications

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

/// Press buzz for every Lock Screen / Dynamic Island button (Mr. Roni 12/21 8:52 PM, build 50: "There should be no
/// delay. The buzz should be immediate when you press."). Fired as the FIRST line of each intent's perform(), on the
/// intent's own thread, before the hop to the main actor where the app's state, disk and card work runs. On a
/// background wake the main thread can still be busy with launch work for a while; the buzz no longer waits for it.
/// The widget itself cannot buzz (its buttons are archived views, no code runs at tap time), and a widget-process
/// intent cannot reach the Live Activity (12/20: Activity.activities is empty there), so the app process is the
/// earliest code that sees the press. 1519 is the Taptic "peek" system sound: haptic only, no audio, works with the
/// app in the background (UIKit feedback generators are silent there). Thread safe, never awaits.
enum PressHaptic {
    private static let l = NSLock()
    private static var lockedUntil = 0.0      // epoch s: check presses until then are dropped by the app, so stay silent
    private static var pressAt: UInt64 = 0    // uptime ns of the newest press (perform() entry)
    private static var hapticNs: UInt64 = 0   // perform() entry to the buzz call returning

    static func press(_ action: String) {
        let t0 = DispatchTime.now().uptimeNanoseconds
        l.lock()
        if action == "done" {
            // One press per set: a repeat while the check is locked buzzes nothing (the app drops it too). A taken press
            // holds the lock at once, here, so two presses that land together can never both buzz.
            let now = Date().timeIntervalSince1970
            if now < lockedUntil { l.unlock(); return }
            lockedUntil = now + 6   // CheckLock.cap; the app narrows / clears it (setCheckLock)
        }
        l.unlock()
        AudioServicesPlaySystemSound(1519)
        let t1 = DispatchTime.now().uptimeNanoseconds
        l.lock(); pressAt = t0; hapticNs = t1 &- t0; l.unlock()
        os_log("[haptic] press %{public}@ buzz issued %.2f ms after perform() main=%d epoch=%.3f", log: liveActivityLog,
               type: .info, action, Double(t1 &- t0) / 1_000_000, Thread.isMainThread ? 1 : 0, Date().timeIntervalSince1970)
    }

    /// The app's CheckLock, mirrored here so the off-main check above agrees with it. nil = unlocked.
    static func setCheckLock(_ until: Date?) {
        l.lock(); lockedUntil = until?.timeIntervalSince1970 ?? 0; l.unlock()
    }

    /// ms from the newest press to now, and press-to-buzz ms, for the timing log ("press->number").
    static func sincePress() -> (ms: Double, hapticMs: Double)? {
        l.lock(); defer { l.unlock() }
        guard pressAt != 0 else { return nil }
        return (Double(DispatchTime.now().uptimeNanoseconds &- pressAt) / 1_000_000, Double(hapticNs) / 1_000_000)
    }

    /// Opens the system sound connection at launch, so the first buzz after a wake does not pay for setting it up.
    static func warm() {
        var id: SystemSoundID = 1519
        var isUI: UInt32 = 0
        var size = UInt32(MemoryLayout<UInt32>.size)
        _ = AudioServicesGetProperty(kAudioServicesPropertyIsUISound, UInt32(MemoryLayout<SystemSoundID>.size), &id, &size, &isUI)
    }
}

/// The check while it is locked (Mr. Roni 12/22 1:32 PM: "must NOT be pressable" for the whole animation). A clear
/// button over the check swallows the touch: this runs in the widget process, does nothing, does not buzz and never
/// wakes the app, so the check keeps its filled look until the app unlocks it.
struct CheckLockedIntent: AppIntent {
    static var title: LocalizedStringResource = "Check locked"
    static var isDiscoverable: Bool = false
    init() {}
    func perform() async throws -> some IntentResult { .result() }
}

/// Check mark: completes the current set (same path as the check in the workout screen) and moves on.
/// One press per set (Mr. Roni 12/21): the app takes the first press and drops repeats until the next set is on the card
/// and the set-done animation has finished (LiveActivityControls.handle, CheckLock); the card draws the check disabled
/// meanwhile (ContentState.checkLocked). The lock always expires within CheckLock.cap seconds.
struct CompleteSetIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Complete set"
    static var description = IntentDescription("Marks the current set done and starts the rest timer.")
    init() {}
    // nonisolated (12/21 9:02 PM, build 51 follow-up): the buzz runs on the intent's own executor even if the SDK
    // makes AppIntent.perform main-actor isolated, so it can never queue behind the app's main thread. The number
    // update is the separate main-actor step after it (LiveActivityBridge.run) and never holds the buzz up.
    nonisolated func perform() async throws -> some IntentResult {
        PressHaptic.press("done")   // buzz first, before anything else (12/21)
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
    // nonisolated (12/21 9:02 PM, build 51 follow-up): the buzz runs on the intent's own executor even if the SDK
    // makes AppIntent.perform main-actor isolated, so it can never queue behind the app's main thread. The number
    // update is the separate main-actor step after it (LiveActivityBridge.run) and never holds the buzz up.
    nonisolated func perform() async throws -> some IntentResult {
        PressHaptic.press(action)   // buzz first, before anything else (12/21)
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
    // nonisolated (12/21 9:02 PM, build 51 follow-up): the buzz runs on the intent's own executor even if the SDK
    // makes AppIntent.perform main-actor isolated, so it can never queue behind the app's main thread. The number
    // update is the separate main-actor step after it (LiveActivityBridge.run) and never holds the buzz up.
    nonisolated func perform() async throws -> some IntentResult {
        PressHaptic.press("finish")   // buzz first, before anything else (12/21)
        await LiveActivityBridge.run("finish")
        return .result()
    }
}

#if DEBUG
/// PROBE (Dev builds only, 12/22): answers "can the widget extension see the running Live Activity on this iOS?".
/// A plain AppIntent, so it runs in the EXTENSION. It counts Activity.activities, tries one harmless update (same content
/// back, no visible change) and posts a local notification with the answer. No notification permission: os_log only
/// (subsystem com.inclineinstitute.jacked, category liveactivity). Remove: delete this block, ProbeButton in
/// RestLiveActivityWidget.swift, and its one call site (all marked "PROBE").
struct LiveActivityProbeIntent: AppIntent {
    static var title: LocalizedStringResource = "Live Activity probe"
    static var isDiscoverable: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        let all = Activity<RestActivityAttributes>.activities
        var verdict = "update skipped (no activity)"
        if let act = all.first {
            await act.update(act.content)   // same content back: nothing changes on the card
            verdict = "update ok"           // update() does not throw; it just does nothing if the process cannot reach the activity
        }
        let text = "Extension sees \(all.count) activities, \(verdict)"
        os_log("PROBE %{public}@", log: liveActivityLog, type: .info, text)
        let center = UNUserNotificationCenter.current()
        let st = await center.notificationSettings().authorizationStatus
        guard st == .authorized || st == .provisional || st == .ephemeral else {
            os_log("PROBE no notification permission (status %d), result only in this log line", log: liveActivityLog, type: .info, st.rawValue)
            return .result()
        }
        let c = UNMutableNotificationContent()
        c.title = "Jacked probe"
        c.body = text
        c.sound = .default
        do { try await center.add(UNNotificationRequest(identifier: "jacked.probe.\(UUID().uuidString)", content: c, trigger: nil)) }
        catch { os_log("PROBE notification failed: %{public}@", log: liveActivityLog, type: .error, error.localizedDescription) }
        return .result()
    }
}
#endif
