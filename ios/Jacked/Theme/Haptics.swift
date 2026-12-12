import UIKit

/// haptic(kind): the PWA's one haptic entry point (index.html ~2131), through UIKit feedback generators.
/// light = tab change / set unticked / Add Set / resume bar, medium = set ticked / workout start,
/// success = rest over / workout finished / new PR, warning = discard or delete confirmed.
enum Haptics {
    // Shared, kept warm: a generator built fresh on every tap pays the Taptic engine spin-up on the main
    // thread right in the tap handler (the set check-mark lag). prepare() re-arms it for the next tap.
    private static let lightGen = UIImpactFeedbackGenerator(style: .light)
    private static let mediumGen = UIImpactFeedbackGenerator(style: .medium)
    static func light() { dbg("light"); lightGen.impactOccurred(); lightGen.prepare() }
    static func medium() { dbg("medium"); mediumGen.impactOccurred(); mediumGen.prepare() }
    private static let notifGen = UINotificationFeedbackGenerator()
    private static func dbg(_ k: String) {
        #if DEBUG
        DevHooks.log("[haptic] t=\(Date().timeIntervalSince1970) \(k)")
        #endif
    }
    static func warning() { notifGen.notificationOccurred(.warning); notifGen.prepare() }
    static func success() { notifGen.notificationOccurred(.success); notifGen.prepare() }
    /// Call when a screen with hot taps appears: builds and arms every generator before the first tap.
    static func warm() { lightGen.prepare(); mediumGen.prepare(); notifGen.prepare() }
}
