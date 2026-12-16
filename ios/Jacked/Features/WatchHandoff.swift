import Foundation
#if canImport(WatchConnectivity)
import WatchConnectivity
#endif

/// What the phone tells a paired Apple Watch about the workout in progress. Plain values only
/// (a WCSession context must be a property list), built from ActiveWorkout so it is checkable
/// without a watch. Contract for the watch side: watch-client/WATCH_HANDOFF_SPEC.md.
enum WatchHandoffPayload {
    static let version = 1
    static let key = "jkLiveWorkout"

    /// nil workout = "no workout open" (finished, discarded or never started): the watch should close its copy.
    static func make(_ a: ActiveWorkout?, nowMs: Double) -> [String: Any] {
        guard let a else {
            return [key: ["v": version, "status": "none", "sentAt": nowMs] as [String: Any]]
        }
        var d: [String: Any] = [
            "v": version, "status": "active", "id": a.id, "name": a.name,
            "startedAt": a.startedAt, "startedBy": "phone", "sentAt": nowMs,
            "setsDone": a.exercises.reduce(0) { $0 + $1.sets.filter(\.done).count },
            "exercises": a.exercises.map { e -> [String: Any] in
                ["exId": e.exId, "name": e.name, "sets": e.sets.count, "done": e.sets.filter(\.done).count]
            },
        ]
        if let r = a.routineId { d["routineId"] = r }
        if let r = a.restEndsAt { d["restEndsAt"] = r }
        return [key: d]
    }

    /// True when two payloads differ in anything but the send time (so a re-send is worth it).
    static func differs(_ x: [String: Any]?, _ y: [String: Any]) -> Bool {
        guard let x else { return true }
        func strip(_ p: [String: Any]) -> NSDictionary {
            var inner = (p[key] as? [String: Any]) ?? [:]
            inner["sentAt"] = nil
            return inner as NSDictionary
        }
        return !strip(x).isEqual(strip(y))
    }
}

#if canImport(WatchConnectivity)
/// Pushes the open workout to the paired watch: updateApplicationContext (latest state, delivered even
/// if the watch is asleep or the watch app is not running) plus sendMessage when the watch is reachable
/// so a foreground watch app reacts at once. Best effort and silent: no paired watch, no watch app
/// installed, or an inactive session all mean a no-op, the phone behaves exactly as before.
final class WatchHandoff: NSObject, WCSessionDelegate {
    static let shared = WatchHandoff()
    private var last: [String: Any]?
    private var pending: [String: Any]?
    /// Run when the watch says hello: reconcile the shared live row so a workout started on the watch shows here.
    private var onHello: (@MainActor () -> Void)?
    static let helloKey = "jkWatchHello"

    /// Activate at app launch so the phone hears the watch even before any workout changes (two-way link).
    @MainActor static func start(onHello: @escaping @MainActor () -> Void) {
        guard WCSession.isSupported() else { return }
        shared.onHello = onHello
        let s = WCSession.default
        s.delegate = shared
        if s.activationState != .activated { s.activate() }
    }

    /// What the phone answers a watch hello with: the latest workout state it sent, or "no workout open".
    private func current() -> [String: Any] {
        last ?? WatchHandoffPayload.make(nil, nowMs: Date().timeIntervalSince1970 * 1000)
    }
    private func heard(_ message: [String: Any]) {
        guard message[Self.helloKey] != nil else { return }
        if let h = onHello { Task { @MainActor in h() } }
    }
    /// Watch -> phone: the watch app's hello (sent when it opens or becomes reachable). Reply with the open workout.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        heard(message)
        replyHandler(message[Self.helloKey] != nil ? current() : [:])
    }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { heard(message) }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { heard(applicationContext) }

    /// Called from WorkoutSession whenever `active` changes.
    @MainActor static func sync(_ a: ActiveWorkout?) {
        guard WCSession.isSupported() else { return }
        shared.push(WatchHandoffPayload.make(a, nowMs: Date().timeIntervalSince1970 * 1000))
    }

    private func push(_ payload: [String: Any]) {
        let s = WCSession.default
        if s.activationState != .activated {
            pending = payload
            s.delegate = self
            s.activate()   // the pending payload goes out from activationDidComplete
            return
        }
        send(payload, on: s)
    }

    private func send(_ payload: [String: Any], on s: WCSession) {
        guard s.isPaired, s.isWatchAppInstalled else { return }
        guard WatchHandoffPayload.differs(last, payload) else { return }
        last = payload
        try? s.updateApplicationContext(payload)
        if s.isReachable { s.sendMessage(payload, replyHandler: nil, errorHandler: nil) }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        guard state == .activated, let p = pending else { return }
        pending = nil
        send(p, on: session)
    }
    /// A watch that becomes reachable after the workout started gets the current state.
    func sessionReachabilityDidChange(_ session: WCSession) {
        guard session.isReachable, let p = last else { return }
        session.sendMessage(p, replyHandler: nil, errorHandler: nil)
    }
    /// Newly paired / watch app just installed: resend the current state.
    func sessionWatchStateDidChange(_ session: WCSession) {
        guard session.activationState == .activated, let p = last else { return }
        last = nil; send(p, on: session)
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
#else
enum WatchHandoff {
    @MainActor static func sync(_ a: ActiveWorkout?) {}
    @MainActor static func start(onHello: @escaping @MainActor () -> Void) {}
}
#endif
