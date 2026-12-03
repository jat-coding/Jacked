import Foundation
#if canImport(WatchConnectivity)
import WatchConnectivity
#endif

/// Phone -> Apple Watch hand-off of the workout being logged ("workout started" / "workout ended").
/// The payload is a small, versioned property list (WCSession application context: latest value wins,
/// delivered even if the watch app is not running). Wire format is documented in
/// watch-client/WATCH_HANDOFF_SPEC.md. Silent no-op when no watch is paired or the watch app is not installed.
enum WatchPayload {
    static let version = 1
    static let key = "jkActiveWorkout"

    /// The context sent for the current workout state. `active == nil` means "no workout": the watch closes its copy.
    static func make(_ a: ActiveWorkout?, now: Double) -> [String: Any] {
        guard let a = a else { return [key: ["v": version, "active": false, "sentAt": now] as [String: Any]] }
        let ex: [[String: Any]] = a.exercises.map {
            ["exId": $0.exId, "name": $0.name, "tracking": $0.tracking,
             "sets": $0.sets.count, "done": $0.sets.filter(\.done).count]
        }
        var d: [String: Any] = ["v": version, "active": true, "id": a.id, "name": a.name,
                                "startedAt": a.startedAt, "exercises": ex, "sentAt": now]
        if let r = a.routineId { d["routineId"] = r }
        if let e = a.restEndsAt { d["restEndsAt"] = e }
        return [key: d]
    }
}

#if canImport(WatchConnectivity)
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    private var latest: [String: Any]?

    private override init() { super.init() }

    /// Call once at launch.
    func activate() {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        s.delegate = self
        s.activate()
    }

    /// Push the current workout state. Safe to call on every change; no-ops without a paired, app-installed watch.
    func push(_ a: ActiveWorkout?) {
        guard WCSession.isSupported() else { return }
        let payload = WatchPayload.make(a, now: Date().timeIntervalSince1970 * 1000)
        latest = payload
        send(payload)
    }

    private func send(_ payload: [String: Any]) {
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        try? s.updateApplicationContext(payload)
        // Live path too, so a running, reachable watch app reacts immediately.
        if s.isReachable { s.sendMessage(payload, replyHandler: nil, errorHandler: nil) }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated, let p = latest { send(p) }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    func sessionWatchStateDidChange(_ session: WCSession) { if let p = latest { send(p) } }
    func sessionReachabilityDidChange(_ session: WCSession) { if session.isReachable, let p = latest { send(p) } }
}
#else
final class WatchLink {
    static let shared = WatchLink()
    func activate() {}
    func push(_ a: ActiveWorkout?) {}
}
#endif
