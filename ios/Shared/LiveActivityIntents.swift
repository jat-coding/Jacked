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

/// Lock Screen unlock prompt (Mr. Roni 12/24: tapping the card made iOS ask for Face ID / passcode). Every card button
/// that is safe to press on a locked phone states authenticationPolicy = .alwaysAllowed outright (AppIntent, iOS 16+, so
/// no guard at our iOS 17 floor). Apple documents .alwaysAllowed as the default, so this pins it rather than changes it:
/// log set, weight / reps steps, the locked check (does nothing) and the Dev probe (reads only). FinishWorkoutIntent
/// does NOT: it ends and saves the workout and opens the app (openAppWhenRun), and opening an app from the Lock Screen
/// always asks for an unlock, as does a tap on the card outside a button (iOS opens the app for that).
/// The +/- weight and reps buttons (12/19, third round on slow Lock Screen buttons). A LiveActivityIntent always runs in
/// the APP, so every press had to wait for iOS to wake (or cold launch) the app before the number moved: that wake was
/// the delay the 12/11 and 12/16 fixes could not touch. This is a plain AppIntent, so iOS runs it in the WIDGET extension,
/// which is already up to draw the card: it steps the number on the card's own state and updates the activity right
/// away. The app is not woken; it takes the edit in later (LiveActivityControls.adoptCardEdit) on the next check press,
/// when it opens, or at once through the Darwin ping below if it happens to be running. Sets whose numbers are not plain
/// weight / reps (holds, distance) keep AdjustSetIntent through the app.
struct CardStepIntent: AppIntent {
    static var title: LocalizedStringResource = "Step set"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed   // no unlock prompt on the Lock Screen (12/24)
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
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed   // no unlock prompt on the Lock Screen (12/24)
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
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed   // no unlock prompt on the Lock Screen (12/24)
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
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed   // no unlock prompt on the Lock Screen (12/24)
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
        await LiveActivityBridge.run("finish")   // returns at once: the save runs after (finishAfterReturn, 12/23)
        return .result()
    }
}

#if DEBUG
/// PROBE (Dev builds only, 12/22, round 2 12/23): answers "can the widget extension see the running Live Activity on this
/// iOS?". A plain AppIntent, so it runs in the EXTENSION. It counts Activity.activities and reports the answer four ways,
/// because round 1's notification never arrived (Jacked Dev had never been allowed to send notifications):
///  1. Activity seen: one update puts "sees N" on the card's probe label for 5 s (probeNote), and keeps the result in
///     probeSeen until the app's next update, so the app can read it on open.
///  2. A local notification (needs permission; Dev builds now ask at launch, see ProbeReadout.askOnce). The app reads it
///     back from Notification Center on open, so it does not need to be tapped.
///  3. UserDefaults.standard of the EXTENSION (as briefed). The app cannot read it: there is no shared App Group and
///     none may be added, so this is only for a later sysdiagnose, not for the Profile line.
///  4. os_log (subsystem com.inclineinstitute.jacked, category liveactivity, text starts "PROBE").
/// The Profile screen shows what the app found (ProbeReadout.line). Remove: delete this block, ProbeButton in
/// RestLiveActivityWidget.swift, probeNote/probeSeen in RestActivityAttributes.swift and the PROBE lines in
/// JackedApp.swift / ProfileSheet.swift (all marked "PROBE").
enum ProbeReport {
    static let notePrefix = "jacked.probe."
    static let extensionDefaultsKey = "jacked.probe.extension.last"
}

struct LiveActivityProbeIntent: AppIntent {
    static var title: LocalizedStringResource = "Live Activity probe"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed   // no unlock prompt on the Lock Screen (12/24)
    static var isDiscoverable: Bool = false
    init() {}
    func perform() async throws -> some IntentResult {
        let all = Activity<RestActivityAttributes>.activities
        let now = Date()
        var verdict = "update skipped (no activity)"
        if let act = all.first {
            var st = act.content.state
            let note = "sees \(all.count)"
            st.probeNote = note
            st.probeSeen = "\(all.count)|\(Int(now.timeIntervalSince1970))|update ok"
            await act.update(ActivityContent(state: st, staleDate: act.content.staleDate))
            // update() does not throw: read the content back to see whether it took in this process.
            verdict = act.content.state.probeNote == note ? "update ok" : "update sent, not read back"
            os_log("PROBE card label set (%{public}@)", log: liveActivityLog, type: .info, verdict)
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            var back = act.content.state
            if back.probeNote == note {   // only if the app has not updated the card meanwhile
                back.probeNote = nil
                await act.update(ActivityContent(state: back, staleDate: act.content.staleDate))
            }
        }
        let text = "Extension sees \(all.count) activities, \(verdict)"
        os_log("PROBE %{public}@", log: liveActivityLog, type: .info, text)
        UserDefaults.standard.set(["count": all.count, "at": now.timeIntervalSince1970, "verdict": verdict], forKey: ProbeReport.extensionDefaultsKey)
        let center = UNUserNotificationCenter.current()
        let auth = await center.notificationSettings().authorizationStatus
        guard auth == .authorized || auth == .provisional || auth == .ephemeral else {
            os_log("PROBE no notification permission (status %d), result only on the card and in this log line", log: liveActivityLog, type: .info, auth.rawValue)
            return .result()
        }
        let c = UNMutableNotificationContent()
        c.title = "Jacked probe"
        c.body = text
        c.sound = .default
        c.userInfo = ["count": all.count, "at": now.timeIntervalSince1970, "verdict": verdict]
        do { try await center.add(UNNotificationRequest(identifier: ProbeReport.notePrefix + "\(Int(now.timeIntervalSince1970))", content: c, trigger: nil)) }
        catch { os_log("PROBE notification failed: %{public}@", log: liveActivityLog, type: .error, error.localizedDescription) }
        return .result()
    }
}

/// App side of the probe: asks for notification permission once at launch, and builds the Profile line from what the
/// app itself can see (the probe notification still in Notification Center, the card's probeSeen, or the last result
/// it found before, kept in the app's own UserDefaults).
enum ProbeReadout {
    private static let appKey = "jacked.probe.app.last"

    /// Dev builds only: raise the system prompt once (iOS remembers the answer). Never on simulator look-check runs.
    static func askOnce() async {
        let env = ProcessInfo.processInfo.environment
        if env["JACKED_DEV_USER"] != nil || env["JACKED_DEV_SESSION"] != nil || env["JACKED_DEV_SESSION_FILE"] != nil { return }
        let center = UNUserNotificationCenter.current()
        guard await center.notificationSettings().authorizationStatus == .notDetermined else { return }
        _ = try? await center.requestAuthorization(options: [.alert, .sound])
    }

    static func line() async -> String {
        let center = UNUserNotificationCenter.current()
        var best: (count: Int, at: Double, verdict: String, from: String)?
        func take(_ count: Int, _ at: Double, _ verdict: String, _ from: String) {
            if best == nil || at > best!.at { best = (count, at, verdict, from) }
        }
        for n in await center.deliveredNotifications() where n.request.identifier.hasPrefix(ProbeReport.notePrefix) {
            let u = n.request.content.userInfo
            if let c = u["count"] as? Int, let at = u["at"] as? Double { take(c, at, u["verdict"] as? String ?? "", "notification") }
        }
        for act in Activity<RestActivityAttributes>.activities {
            let p = (act.content.state.probeSeen ?? "").split(separator: "|", maxSplits: 2).map(String.init)
            if p.count == 3, let c = Int(p[0]), let at = Double(p[1]) { take(c, at, p[2], "card") }
        }
        let d = UserDefaults.standard
        if let saved = d.dictionary(forKey: appKey), let c = saved["count"] as? Int, let at = saved["at"] as? Double {
            take(c, at, saved["verdict"] as? String ?? "", saved["from"] as? String ?? "saved")
        }
        let auth: String
        switch await center.notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: auth = "allowed"
        case .denied: auth = "off"
        default: auth = "not asked yet"
        }
        guard let b = best else { return "Last probe: no result seen yet. Notifications: \(auth)." }
        d.set(["count": b.count, "at": b.at, "verdict": b.verdict, "from": b.from], forKey: appKey)
        let when = Date(timeIntervalSince1970: b.at)
        let f = DateFormatter(); f.dateFormat = "h:mm a, MM/dd"
        return "Last probe: Extension sees \(b.count) activities at \(f.string(from: when)) (\(b.verdict), via \(b.from)). Notifications: \(auth)."
    }
}
#endif
