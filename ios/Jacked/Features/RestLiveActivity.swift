import ActivityKit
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
        Task { @MainActor in await syncNow(a, raw: LiveActivityControls.currentRaw()) }
    }

    /// Same, but returns once ActivityKit has the update: an intent running in the background must not
    /// return (and let the app suspend) before the card shows the new set.
    static func syncNow(_ a: ActiveWorkout?, raw: [String: JSONValue]) async {
        lastActive = a
        expiry?.cancel(); expiry = nil
        guard let a, a.exercises.contains(where: { !$0.sets.isEmpty }) else { shown = nil; await end(); return }
        let state = LiveActivityOps.state(for: a, raw: raw)
        if state != shown || current == nil {
            shown = state
            let content = ActivityContent(state: state, staleDate: nil)
            if current == nil { current = Activity<RestActivityAttributes>.activities.first(where: { $0.activityState == .active }) }
            if let c = current, c.activityState == .active {
                await c.update(content)
            } else if ActivityAuthorizationInfo().areActivitiesEnabled {
                current = try? Activity.request(attributes: RestActivityAttributes(workoutName: a.name), content: content, pushType: nil)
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

    /// Debug / test: how many activities the system currently holds.
    static var liveCount: Int { Activity<RestActivityAttributes>.activities.count }
}
