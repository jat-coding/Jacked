import Foundation
import UIKit
import UserNotifications

/// iPhone-only (not in the web app, which cannot): a local notification at the moment a rest timer ends, so a
/// rest that finishes while Jacked is in the background or the phone is locked still buzzes. WorkoutSession
/// calls sync() whenever the open workout changes, next to RestLiveActivity, so starting, nudging (+/-15),
/// skipping, finishing or cancelling a rest schedules or cancels it. Best effort: no permission, no alert.
/// With the app in front iOS shows nothing for it; the rest bar's own haptic covers that case.
@MainActor
enum RestNotifier {
    private static let id = "jacked.rest.end"
    private static var scheduledEnd: Double?

    /// endsAtMs is the PWA's restEndsAt (ms since 1970), nil when no rest is running.
    static func sync(endsAtMs: Double?) {
        guard endsAtMs != scheduledEnd else { return }
        scheduledEnd = endsAtMs
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [id])
        guard let ms = endsAtMs else { return }
        let secs = ms / 1000 - Date().timeIntervalSince1970
        guard secs > 1 else { return }
        Task {
            // Asks the first time a rest starts (the system remembers the answer); a no-op after that.
            if ProcessInfo.processInfo.environment["JACKED_DEV_USER"] != nil || ProcessInfo.processInfo.environment["JACKED_DEV_SESSION"] != nil { return }   // dev/simulator shots: never raise the system prompt
            let granted = (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
            guard granted, scheduledEnd == ms else { return }   // not allowed, or the rest changed while the prompt was up
            let c = UNMutableNotificationContent()
            c.title = "Rest is over"
            c.body = "Time for your next set."
            c.sound = .default
            let req = UNNotificationRequest(identifier: id, content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: max(1, ms / 1000 - Date().timeIntervalSince1970), repeats: false))
            try? await center.add(req)
        }
    }
}

/// D021: the screen stays on while a workout is open (the PWA has no wake lock; this is iPhone-only).
@MainActor
enum ScreenAwake {
    static func set(_ on: Bool) {
        if UIApplication.shared.isIdleTimerDisabled != on { UIApplication.shared.isIdleTimerDisabled = on }
    }
}
