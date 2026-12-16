// Apple Watch app shell. The watch screens live in Phil's JackedWatchKit package (pberry3452/jacked-watchos),
// pinned to Exact Version 1.0.0 in the project. See that repo's EMBEDDING.md.
// PhoneLink below is ours: the WatchConnectivity link to the iPhone app (WATCH_HANDOFF_SPEC.md steps 2 to 4), kept
// in the shell because JackedWatchKit 1.0.0 has no WCSession code. One WCSession delegate per process: this one.
import JackedWatchKit
import JackedWidgetKit
import SwiftUI
import UserNotifications
import WatchConnectivity
import WatchKit
import WidgetKit

@main
struct JackedWatchApp: App {
    @Environment(\.scenePhase) private var phase
    init() {
        JackedWatchRuntime.prepare()
        PhoneLink.shared.start()
    }
    var body: some Scene {
        WindowGroup {
            JackedWatchRootView()
                .onChange(of: phase) { _, p in if p == .active { PhoneLink.shared.hello() } }
        }
        // A context from the phone that arrives while the app is suspended wakes it here.
        .backgroundTask(.watchConnectivity) { await PhoneLink.shared.drain() }
    }
}

/// Phone <-> watch over WatchConnectivity.
/// Phone -> watch: the phone's `jkLiveWorkout` (application context + message). On "active" the watch shows the
/// workout in the complication and, when the app is not on screen, posts "Workout on iPhone" so a tap opens it; the
/// package's Home then offers "Resume workout from phone" from the shared live row. On "none" that is cleared.
/// Watch -> phone: a `jkWatchHello` when the app opens or the phone becomes reachable. The phone replies with the
/// open workout and re-reads the shared live row, so a workout started on the watch shows on the phone.
final class PhoneLink: NSObject, WCSessionDelegate {
    static let shared = PhoneLink()
    static let key = "jkLiveWorkout", helloKey = "jkWatchHello"
    private static let alertedKey = "jk_phoneLink_alertedId", ownNameKey = "jk_phoneLink_ownName"

    func start() {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        s.delegate = self
        s.activate()
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    /// Read what the phone last sent, then say hello so the phone answers with its current state.
    func hello() {
        let s = WCSession.default
        guard WCSession.isSupported(), s.activationState == .activated else { return }
        handle(s.receivedApplicationContext)
        guard s.isReachable else { return }
        s.sendMessage([Self.helloKey: ["v": 1, "sentAt": Date().timeIntervalSince1970 * 1000] as [String: Any]],
                      replyHandler: { [weak self] reply in self?.handle(reply) }, errorHandler: nil)
    }

    /// Background wake for WatchConnectivity: give pending content a moment to arrive, then read the latest context.
    func drain() async {
        let s = WCSession.default
        var n = 0
        while s.activationState == .activated && s.hasContentPending && n < 50 {
            try? await Task.sleep(nanoseconds: 100_000_000); n += 1
        }
        handle(s.receivedApplicationContext)
    }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        guard state == .activated else { return }
        handle(session.receivedApplicationContext)
        hello()
    }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { handle(applicationContext) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { handle(message) }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        handle(message); replyHandler([:])
    }
    func sessionReachabilityDidChange(_ session: WCSession) { if session.isReachable { hello() } }

    // MARK: payload
    private func handle(_ payload: [String: Any]) {
        guard let d = payload[Self.key] as? [String: Any] else { return }
        DispatchQueue.main.async { self.apply(d) }
    }

    private func apply(_ d: [String: Any]) {
        let defaults = UserDefaults.standard
        var st = ComplicationStatus.load() ?? ComplicationStatus()
        if (d["status"] as? String) == "active", let id = d["id"] as? String {
            let name = (d["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Workout"
            let since = (d["startedAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
            if st.activeName != name || st.activeSince != since {
                st.activeName = name; st.activeSince = since; st.save()
                defaults.set(name, forKey: Self.ownNameKey)
                WidgetCenter.shared.reloadTimelines(ofKind: ComplicationStatus.widgetKind)
            }
            // Once per workout, and only when the app is not already on screen (watchOS cannot open itself).
            if defaults.string(forKey: Self.alertedKey) != id {
                defaults.set(id, forKey: Self.alertedKey)
                if WKApplication.shared().applicationState != .active { alert(name) }
            }
        } else if (d["status"] as? String) == "none" {
            // Clear only what this link put there, never a workout the watch is running itself.
            if let mine = defaults.string(forKey: Self.ownNameKey), st.activeName == mine {
                st.activeName = nil; st.activeSince = nil; st.save()
                WidgetCenter.shared.reloadTimelines(ofKind: ComplicationStatus.widgetKind)
            }
            defaults.removeObject(forKey: Self.ownNameKey)
            UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["jk-phone-workout"])
        }
    }

    private func alert(_ name: String) {
        let c = UNMutableNotificationContent()
        c.title = "Workout on iPhone"
        c.body = "\(name) is running. Tap to follow along on your watch."
        c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "jk-phone-workout", content: c, trigger: nil))
    }
}
