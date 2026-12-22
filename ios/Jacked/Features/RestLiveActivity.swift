import ActivityKit
import os
import Foundation

/// The workout's Live Activity: one card for the whole workout (current exercise, set N of M, weight x reps,
/// step buttons + check, rest countdown while resting). WorkoutSession calls sync() whenever the workout
/// changes, so every path that logs, nudges, starts, skips, expires or ends goes through here. Everything is
/// best effort: no Live Activities permission means no-op. The buttons are in LiveActivityControls.
@MainActor
enum RestLiveActivity {
    private static var current: Activity<RestActivityAttributes>?
    private static var shown: RestActivityAttributes.ContentState?
    private static var expiry: Task<Void, Never>?
    private static var lastActive: ActiveWorkout?

    /// The workout as the app just changed it (nil = none open: the card comes down).
    static func sync(_ a: ActiveWorkout?) {
        seq &+= 1; let mine = seq
        Task { @MainActor in
            // A newer update was asked for while this one waited its turn: drop this one, or an older snapshot
            // would land on the card after a newer one and roll the number back for a moment.
            guard mine == seq else { return }
            // A Lock Screen press is in flight: it puts its own (newer) state on the card. The app's echo of an
            // earlier press must not overwrite it.
            guard !LiveActivityControls.pressInFlight else { return }
            await syncNow(a, raw: LiveActivityControls.currentRaw())
        }
    }
    private static var seq = 0

    /// Same, but returns once ActivityKit has the update: an intent running in the background must not
    /// return (and let the app suspend) before the card shows the new set.
    static func syncNow(_ a: ActiveWorkout?, raw: [String: JSONValue], force: Bool = false) async {
        seq &+= 1   // anything queued before this is older than what is being drawn now
        // One at a time: the body awaits ActivityKit, and two overlapping calls (app echo + Lock Screen press + the
        // rest expiry) both saw current == nil and each requested its own card (the stacked "Set 1 of 4" + "Set 2 of 4"
        // flag, 12/20). Each call waits for the one before it.
        let prev = gate
        let me = Task { @MainActor in
            await prev?.value
            await syncBody(a, raw: raw, force: force)
        }
        gate = me
        await me.value
    }
    private static var gate: Task<Void, Never>?

    /// Optimistic +/- (Mr. Roni video 12/21, build 48: the haptic came at once but the number changed late). Steps the
    /// number on what the card shows right now and puts it on the card straight away, before the press touches the
    /// workout (adopt, apply, state, save). Called first thing in the press, right after the haptic, so the number moves
    /// with the buzz. `shown` is set before the await, so quick taps (+ + +) each build on the one before. Returns false
    /// when the card cannot step it itself (hold, distance, a widget edit not taken in yet): the normal path draws it.
    static func paintStep(_ action: String) async -> Bool {
        guard let base = shown ?? cardState(), base.cardEdit != true,
              let next = base.stepped(action, mark: false) else { return false }
        shown = next
        seq &+= 1   // an app refresh queued before this press is older than this number
        let prev = gate
        let me = Task { @MainActor in
            await prev?.value
            if current == nil || current?.activityState != .active {
                current = Activity<RestActivityAttributes>.activities.first(where: { $0.activityState == .active })
            }
            guard let c = current, c.activityState == .active else { return }
            await c.update(ActivityContent(state: next, staleDate: c.content.staleDate))
            // Timing check (12/21): press->buzz and press->number, both from the intent's perform() entry.
            if let p = PressHaptic.sincePress() {
                os_log("[haptic] timing %{public}@: press->buzz %.2f ms, press->number %.1f ms epoch=%.3f", log: liveActivityLog,
                       type: .info, action, p.hapticMs, p.ms, Date().timeIntervalSince1970)
                LATiming.record(action: action, buzzMs: p.hapticMs, numberMs: p.ms)
            }
        }
        gate = me
        await me.value
        return true
    }

    /// Optimistic check (12/22, build 57: "the set number does not change immediately", "the rest timer number must pop
    /// up in between sets"). First thing on an accepted check press, before the press reads the workout (adopt, file
    /// load on a background wake, apply, save): the card moves to the next set number, fills the next dot, starts the
    /// rest countdown and shows the check locked. The full update (next set's numbers) follows from the normal path.
    static func paintDone(restSec: Int?) async {
        guard let base = shown ?? cardState(), !base.allDone else { return }
        var next = base
        next.setsDone = min(base.setsDone + 1, base.setCount)
        if base.setNo < base.setCount { next.setNo = base.setNo + 1 }
        if let r = restSec, r > 0 { next.endsAt = Date().addingTimeInterval(Double(r)) }
        next.checkLocked = true
        shown = next
        seq &+= 1
        let prev = gate
        let me = Task { @MainActor in
            await prev?.value
            if current == nil || current?.activityState != .active {
                current = Activity<RestActivityAttributes>.activities.first(where: { $0.activityState == .active })
            }
            guard let c = current, c.activityState == .active else { return }
            let cap = Date().addingTimeInterval(CheckLock.cap)
            await c.update(ActivityContent(state: next, staleDate: next.endsAt.map { min($0, cap) } ?? cap))
            if let p = PressHaptic.sincePress() {
                os_log("[haptic] timing done (paint): press->buzz %.2f ms, press->number %.1f ms epoch=%.3f", log: liveActivityLog,
                       type: .info, p.hapticMs, p.ms, Date().timeIntervalSince1970)
                LATiming.record(action: "done", buzzMs: p.hapticMs, numberMs: p.ms)
            }
        }
        gate = me
        await me.value
    }

    private static func syncBody(_ a: ActiveWorkout?, raw: [String: JSONValue], force: Bool) async {
        var a = a
        // The card holds +/- steps made in the widget that the app has not taken in yet: never draw over them with
        // older numbers. Fold them into this update and hand them to the session / saved file (adoptCardEdit).
        if !force, let ws = a, let card = cardState(), card.cardEdit == true {
            if let m = LiveActivityOps.adopt(card, into: ws, raw: raw) {
                a = m
                if m != ws { LiveActivityControls.commitAdopted(m) }   // its echo sync() finds the card already showing m
            }
            shown = nil   // the card differs from what the app last drew: redraw so the edit mark clears
        }
        if force { shown = nil }
        lastActive = a
        expiry?.cancel(); expiry = nil
        guard let a, a.exercises.contains(where: { !$0.sets.isEmpty }) else { shown = nil; await end(); return }
        var state = LiveActivityOps.state(for: a, raw: raw)
        // Check locked by a Lock Screen press (Mr. Roni 12/21): draw it disabled until the set-done animation is over.
        let lockEnd = LiveActivityControls.checkLockedUntil
        if lockEnd != nil { state.checkLocked = true }
        if state != shown || current == nil {
            shown = state
            // staleDate = rest end: iOS redraws the card by itself when the rest is over, even with the app asleep
            // (the expiry Task below cannot run while the app is suspended, so the card used to sit on 0:00).
            // While the check is locked, stale no later than the lock's safety cap: if the app dies before its unlock
            // update, the widget sees isStale and draws the check live again (restEnd ignores isStale before the rest end).
            let stale = lockEnd.map { l in state.endsAt.map { min($0, l) } ?? l } ?? state.endsAt
            let content = ActivityContent(state: state, staleDate: stale)
            if current == nil || current?.activityState != .active {
                current = Activity<RestActivityAttributes>.activities.first(where: { $0.activityState == .active })
            }
            if let c = current, c.activityState == .active {
                await c.update(content)
            } else if ActivityAuthorizationInfo().areActivitiesEnabled {
                current = try? Activity.request(attributes: RestActivityAttributes(workoutName: a.name), content: content, pushType: nil)
            }
            // Exactly one card per workout: end any other (left from a previous launch, a dismissed-but-alive one,
            // a request that raced) so two sets never sit stacked on the Lock Screen.
            if let keep = current {
                for extra in Activity<RestActivityAttributes>.activities where extra.id != keep.id {
                    await extra.end(nil, dismissalPolicy: .immediate)
                }
            }
        }
        // The rest ending on its own while the app is in the background: flip the card back to "no rest" on time.
        if let ms = a.restEndsAt, ms / 1000 > Date().timeIntervalSince1970 {
            let wait = ms / 1000 - Date().timeIntervalSince1970
            expiry = Task { @MainActor in
                try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000) + 500_000_000)
                guard !Task.isCancelled else { return }
                await syncNow(lastActive, raw: LiveActivityControls.currentRaw())
            }
        }
    }

    private static func end() async {
        let a = current; current = nil
        await a?.end(nil, dismissalPolicy: .immediate)
        // Anything left over from a previous launch (app killed mid-workout).
        for stale in Activity<RestActivityAttributes>.activities where stale.id != a?.id {
            await stale.end(nil, dismissalPolicy: .immediate)
        }
    }

    /// What the card shows right now (it may hold edits made in the widget process).
    static func cardState() -> RestActivityAttributes.ContentState? {
        if current == nil { current = Activity<RestActivityAttributes>.activities.first(where: { $0.activityState == .active }) }
        return current?.content.state
    }

    /// Debug / test: how many activities the system currently holds.
    static var liveCount: Int { Activity<RestActivityAttributes>.activities.count }
}

/// Jacked Dev only (Debug builds, the OTA install on his own phone; never TestFlight or the App Store). Nightly-lessons
/// slug 2026-12-21-livact-unmeasured (Mr. Roni "Apply it" 12/22): the lock screen card went seven rounds of fixed, then
/// not fixed, because every round was judged on a simulator. Each real press now keeps its press->buzz and
/// press->number times, and the newest 50 are posted quietly a few seconds later to the desktop's Jacked Dev
/// install server (JKDevTimingURL, set only by the Dev install build). scripts/jacked-la-timing.sh reads them, and a
/// Live Activity job cannot report Done until a row from his phone, newer than the job, looks right.
@MainActor
enum LATiming {
    #if DEBUG
    private static let key = "jk.dev.laTiming"
    private static var pending: Task<Void, Never>?
    #endif

    static func record(action: String, buzzMs: Double, numberMs: Double) {
        #if DEBUG
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        let row: [String: Any] = ["epoch": Date().timeIntervalSince1970, "action": action,
                                  "buzz_ms": (buzzMs * 100).rounded() / 100, "number_ms": (numberMs * 10).rounded() / 10,
                                  "build": build]
        var rows = (UserDefaults.standard.array(forKey: key) as? [[String: Any]]) ?? []
        rows.append(row)
        if rows.count > 50 { rows.removeFirst(rows.count - 50) }
        UserDefaults.standard.set(rows, forKey: key)
        pending?.cancel()
        pending = Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)   // a burst of presses sends once
            guard !Task.isCancelled else { return }
            upload()
        }
        #endif
    }

    #if DEBUG
    private static func upload() {
        guard let s = Bundle.main.object(forInfoDictionaryKey: "JKDevTimingURL") as? String,
              s.hasPrefix("https://"), let url = URL(string: s),
              let rows = UserDefaults.standard.array(forKey: key),
              let body = try? JSONSerialization.data(withJSONObject: ["device": "phone", "rows": rows]) else { return }
        var r = URLRequest(url: url, timeoutInterval: 10)
        r.httpMethod = "POST"
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = body
        URLSession.shared.dataTask(with: r) { _, _, _ in }.resume()
    }
    #endif
}
