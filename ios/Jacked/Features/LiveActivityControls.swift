import AudioToolbox
import Foundation
import UIKit
import os

/// Lets the Live Activity's buttons reach the workout. In the running app they go through the live
/// WorkoutSession (so the open screen, the watch handoff and the save all see the change); in a background
/// launch with no screen they edit the saved active-workout file the same way and the next launch loads it.
@MainActor
enum LiveActivityControls {
    private static weak var session: WorkoutSession?
    private static weak var store: BackupStore?
    private static weak var auth: AuthStore?
    private static let ctxKey = "jk_liveact_ctx"

    /// What a screen-less launch needs: whose file, and the few blob keys the set maths reads.
    private struct Ctx: Codable { var code: String; var raw: [String: JSONValue] }

    /// Called once at app launch: from here on a button press finds its way in.
    static func install() {
        LiveActivityBridge.handler = { action in
            // Finish (Mr. Roni 12/23: "running slow network calls after returning the intent result"): the save waits for
            // the workout screen on a cold launch and then the live-share finish claim, a server round trip. The intent now
            // returns at once and the save runs right after it in the app (which this intent opens), kept alive by a
            // background task. The check and +/- already paint the card first and do no network work before returning.
            if action == "finish" { LiveActivityControls.finishAfterReturn(); return }
            await LiveActivityControls.handle(action)
        }
        PressHaptic.warm()   // the first Lock Screen buzz after a wake skips the sound-service setup
        // +/- presses now run in the widget (CardStepIntent) and do not wake the app. Take them in as soon as the app
        // can: at once when it is running (Darwin ping from the widget), and every time it comes to the front.
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, _, _, _ in
            Task { @MainActor in await LiveActivityControls.adoptCardEdit() }
        }, cardEditNote as CFString, nil, .deliverImmediately)
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in await LiveActivityControls.adoptCardEdit() }
        }
    }

    static func register(session: WorkoutSession, store: BackupStore, auth: AuthStore) {
        self.session = session; self.store = store; self.auth = auth
        Task { @MainActor in await adoptCardEdit() }
    }

    /// Weight / reps steps made on the card in the widget process while the app slept: write them into the workout
    /// (live session, or the saved file in a screen-less launch) and clear the card's edit mark. No-op when the card
    /// carries no edit. Runs before every app-side press, so a check always logs the numbers the card shows.
    static func adoptCardEdit() async {
        guard let card = RestLiveActivity.cardState(), card.cardEdit == true, let (a, raw) = workoutNow() else { return }
        let next = LiveActivityOps.adopt(card, into: a, raw: raw) ?? a
        await RestLiveActivity.syncNow(next, raw: raw, force: true)   // card first, edit mark cleared
        if next != a { commitAdopted(next) }                          // then save / watch / share
    }

    /// The open workout and the blob keys the maths reads: live session, or the saved file in a screen-less launch.
    private static func workoutNow() -> (ActiveWorkout, [String: JSONValue])? {
        if let live = session, let st = store { return live.active.map { ($0, st.backup.raw) } }
        guard let ctx = loadCtx(), let d = try? Data(contentsOf: WorkoutSession.fileURL(ctx.code)),
              let a = try? JSONDecoder().decode(ActiveWorkout.self, from: d) else { return nil }
        return (a, ctx.raw)
    }

    /// Store a workout that took in card edits: through the live session (its didSet saves, mirrors to the watch,
    /// stamps the share) or, with no screen, into the saved file the next launch loads.
    static func commitAdopted(_ next: ActiveWorkout) {
        if let live = session, store != nil { if live.active?.id == next.id { live.active = next }; return }
        guard let ctx = loadCtx(), let out = try? JSONEncoder().encode(next) else { return }
        try? out.write(to: WorkoutSession.fileURL(ctx.code), options: .atomic)
        UserDefaults.standard.set(Double(WorkoutSession.nowMs), forKey: WorkoutSession.touchKey(ctx.code))
    }

    /// The blob keys the maths reads, from the live store or, failing that, the copy kept for background launches.
    static func currentRaw() -> [String: JSONValue] {
        if let r = store?.backup.raw, !r.isEmpty {
            let keep: [String: JSONValue] = ["jk_settings", "jk_prs", "jk_holdPR", "jk_bw"].reduce(into: [:]) { if let v = r[$1] { $0[$1] = v } }
            if let code = session?.code { remember(code: code, raw: keep) }
            return r
        }
        return loadCtx()?.raw ?? [:]
    }

    private static var rememberedCtx: Data?
    private static func remember(code: String, raw: [String: JSONValue]) {
        guard let d = try? JSONEncoder().encode(Ctx(code: code, raw: raw)), d != rememberedCtx else { return }
        rememberedCtx = d   // every card sync used to rewrite UserDefaults even when nothing in it changed
        UserDefaults.standard.set(d, forKey: ctxKey)
    }

    /// The newest workout a Lock Screen press produced that is not committed yet. Quick taps (+ + +) each start
    /// their own intent; the card update is awaited before the commit, so a second tap used to read the OLD workout
    /// and the taps after the first were lost (three taps, one step). Every press now builds on the newest one.
    private static var pending: ActiveWorkout?
    /// Presses running right now. While > 0 the app's own card refresh (an echo of an earlier press) stays off the card.
    private static var inFlight = 0
    static var pressInFlight: Bool { inFlight > 0 }
    private static func loadCtx() -> Ctx? {
        UserDefaults.standard.data(forKey: ctxKey).flatMap { try? JSONDecoder().decode(Ctx.self, from: $0) }
    }

    /// Lock Screen / Dynamic Island press feedback (Mr. Roni 12/16, 12/21). The buzz itself is no longer here: it fires in
    /// the intent's perform() (PressHaptic.press, Shared/LiveActivityIntents.swift) before the hop to this main-actor
    /// code, so it never waits for the app's launch or main-thread work (build 50: "the haptic buzz is now DELAYED").
    /// This only logs when the press reached the main actor.
    private static func pressFeedback() {
        if let p = PressHaptic.sincePress() {
            os_log("[haptic] press reached the app's main thread %.1f ms after perform() (buzz was %.2f ms)",
                   log: liveActivityLog, type: .info, p.ms, p.hapticMs)
        }
        #if DEBUG
        DevHooks.log("[haptic] t=\(Date().timeIntervalSince1970) liveActivityPress state=\(UIApplication.shared.applicationState.rawValue)")
        #endif
    }

    /// The check's one-press lock (Mr. Roni 12/21). RestLiveActivity stamps it onto the card so the check draws disabled.
    private static var checkLock = CheckLock()
    static var checkLockedUntil: Date? { checkLock.isLocked(Date()) ? checkLock.until : nil }

    static func handle(_ action: String) async {
        guard action == "done" else { await run(action); return }
        // Taken or dropped before any await, so two presses that arrive together can never both get through.
        guard let t = checkLock.press(Date()) else {
            os_log("check press ignored: locked until the set-done animation ends", log: liveActivityLog, type: .info)
            return
        }
        PressHaptic.setCheckLock(checkLock.until)
        // 12/22: next set number + rest countdown on the card first, before the press touches the workout.
        let settings = Settings(currentRaw()["jk_settings"]?.object ?? [:])
        await RestLiveActivity.paintDone(restSec: settings.autoRest ? settings.restDefault : nil)
        await run(action)   // card shows the next set (drawn locked), then the commit
        // Hold the lock for the whole animation that the update just started, then put the check back. 12/21 (build 48
        // video): this wait used to run INSIDE the intent, so the press stayed "in flight" for ~2 s after the next set
        // was already on the card. The unlock now runs on its own (kept alive by a background task) and the press
        // returns as soon as the card shows the next set. If iOS suspends the app anyway, the card's staleDate (lock cap)
        // draws the check live again, so the safety timeout is unchanged.
        guard let end = checkLock.landed(t, Date()) else { PressHaptic.setCheckLock(checkLockedUntil); return }
        PressHaptic.setCheckLock(end)
        beginUnlockBg()
        Task { @MainActor in
            let wait = end.timeIntervalSinceNow
            if wait > 0 { try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000)) }
            let freed = checkLock.release(t)
            PressHaptic.setCheckLock(checkLockedUntil)
            if freed, let (a, raw) = workoutNow() { await RestLiveActivity.syncNow(a, raw: raw) }
            endUnlockBg()
        }
    }

    /// Finish from the card, off the intent: the intent returns before any of this runs.
    private static var finishBg: UIBackgroundTaskIdentifier = .invalid
    private static var finishRunning = false
    static func finishAfterReturn() {
        guard !finishRunning else { return }   // a double tap on Finish: one save
        finishRunning = true
        if finishBg == .invalid {
            finishBg = UIApplication.shared.beginBackgroundTask(withName: "jk.cardFinish") {
                MainActor.assumeIsolated { LiveActivityControls.endFinishBg() }
            }
        }
        Task { @MainActor in
            await handle("finish")
            finishRunning = false
            endFinishBg()
        }
    }
    private static func endFinishBg() {
        guard finishBg != .invalid else { return }
        UIApplication.shared.endBackgroundTask(finishBg)
        finishBg = .invalid
    }

    private static var unlockBg: UIBackgroundTaskIdentifier = .invalid
    private static func beginUnlockBg() {
        endUnlockBg()
        unlockBg = UIApplication.shared.beginBackgroundTask(withName: "jk.checkUnlock") {
            MainActor.assumeIsolated { LiveActivityControls.endUnlockBg() }
        }
    }
    private static func endUnlockBg() {
        guard unlockBg != .invalid else { return }
        UIApplication.shared.endBackgroundTask(unlockBg)
        unlockBg = .invalid
    }

    private static func run(_ action: String) async {
        pressFeedback()
        // Optimistic +/- (12/21): the new number goes on the card now, with the haptic. The press below still does the
        // real edit; its own card update is skipped when this one already drew it.
        let painted = action != "done" && action != "finish" ? await RestLiveActivity.paintStep(action) : false
        // The card may hold +/- steps made in the widget: take them in first so this press builds on what the card shows.
        if pending == nil { await adoptCardEdit() }
        // Finish opens the app. From a cold launch the intent can run before the workout screen has registered,
        // so wait (up to ~10 s) for it instead of dropping the tap and leaving the card stuck on Finish.
        if action == "finish" {
            var waited = 0
            while session == nil || store == nil || auth == nil, waited < 40 {
                try? await Task.sleep(nanoseconds: 250_000_000); waited += 1
            }
        }
        if let live = session, let st = store {
            // Live app: same property the screen edits, so its didSet saves, mirrors to the watch and refreshes the card.
            guard let a = live.active else { return }
            if action == "finish" {
                // Same save path as Finish in the workout screen; active becomes nil, which brings the card down.
                guard LiveActivityOps.readyToFinish(a), let au = auth else { return }
                await live.finish(store: st, auth: au)
                if live.active == nil { await RestLiveActivity.syncNow(nil, raw: st.backup.raw) }
                return
            }
            // Card first: the number on the Lock Screen changes before the session's save / watch / share work
            // runs. The session's own refresh after that finds the card already showing this state and skips it.
            let raw = st.backup.raw
            await press(action, base: a, raw: raw, painted: painted) { live.active = $0 }
            return
        }
        // Background launch, no screen yet: work on the saved file. Finish needs the signed-in app (the intent opens
        // it); the card stays with its Finish button until the app is up, so there is never a dead end.
        if action == "finish" { return }
        guard let ctx = loadCtx() else { return }
        let url = WorkoutSession.fileURL(ctx.code)
        guard let d = try? Data(contentsOf: url), let a = try? JSONDecoder().decode(ActiveWorkout.self, from: d) else { return }
        await press(action, base: a, raw: ctx.raw, painted: painted) { next in
                guard let out = try? JSONEncoder().encode(next) else { return }
                try? out.write(to: url, options: .atomic)
                UserDefaults.standard.set(Double(WorkoutSession.nowMs), forKey: WorkoutSession.touchKey(ctx.code))
        }
    }

    /// One press: build on the newest uncommitted press (or `base`), show it on the card, then commit it.
    private static func press(_ action: String, base: ActiveWorkout, raw: [String: JSONValue], painted: Bool = false,
                              commit: (ActiveWorkout) -> Void) async {
        inFlight += 1
        defer { inFlight -= 1 }
        _ = await LiveActivityOps.applyCardFirst(action, to: pending ?? base, raw: raw,
            card: { next in
                pending = next   // set before the first await: the next tap sees it at once
                // Already on the card from paintStep: drawing it again here could put an older tap's number over a
                // newer tap's paint. The app's own refresh after the commit checks the card against the workout.
                if !painted {
                    await RestLiveActivity.syncNow(next, raw: raw)
                    if let p = PressHaptic.sincePress() {   // timing (12/21): the check's next set is on the card
                        os_log("[haptic] timing %{public}@: press->buzz %.2f ms, press->number %.1f ms epoch=%.3f",
                               log: liveActivityLog, type: .info, action, p.hapticMs, p.ms, Date().timeIntervalSince1970)
                    }
                }
            },
            commit: { next in
                // Only the newest press commits last; an older one landing here still commits (it is a step on the way).
                if pending == next { pending = nil }
                commit(next)
            })
    }
}
