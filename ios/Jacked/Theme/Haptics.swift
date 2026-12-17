import SwiftUI
import UIKit

/// haptic(kind): the PWA's one haptic entry point (index.html ~2426), through UIKit feedback generators.
/// light = tab change / set unticked / Add Set / resume bar, medium = set ticked / workout start,
/// success = rest over / workout finished / new PR, warning = discard or delete confirmed.
/// press() = the tick every tappable control gives the moment a finger lands on it (Mr. Roni 12/16: "No haptic
/// feedback on any press"). It comes from the button styles (pressHaptic) and the toggle style, so every
/// styled button in the app buzzes without each action having to remember to.
enum Haptics {
    // Shared, kept warm: a generator built fresh on every tap pays the Taptic engine spin-up on the main
    // thread right in the tap handler (the set check-mark lag). prepare() re-arms it for the next tap.
    private static let lightGen = UIImpactFeedbackGenerator(style: .light)
    private static let mediumGen = UIImpactFeedbackGenerator(style: .medium)
    private static let notifGen = UINotificationFeedbackGenerator()
    /// When the last press tick fired. An action's own light() right after its press tick is the same tap: skip it
    /// so one tap is one buzz. medium / success / warning still fire: they mean something more than "pressed".
    private static var lastPress: CFTimeInterval = 0
    static func press() { dbg("press"); lastPress = CACurrentMediaTime(); lightGen.impactOccurred(intensity: 0.7); lightGen.prepare() }
    static func light() {
        if CACurrentMediaTime() - lastPress < 0.35 { return }
        dbg("light"); lightGen.impactOccurred(); lightGen.prepare()
    }
    static func medium() { dbg("medium"); mediumGen.impactOccurred(); mediumGen.prepare() }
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

extension View {
    /// The press tick for a ButtonStyle: fires on touch-down (isPressed false -> true), so it lands with the finger,
    /// not after the action. Put on every custom ButtonStyle's body: `.pressHaptic(configuration.isPressed)`.
    func pressHaptic(_ pressed: Bool) -> some View {
        onChange(of: pressed) { _, now in if now { Haptics.press() } }
    }
}

/// `.plain` with the press tick. Same look as .plain (no decoration, slight dim while held).
struct HapticPlainButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.75 : 1)
            .pressHaptic(configuration.isPressed)
    }
}

extension ButtonStyle where Self == HapticPlainButtonStyle {
    /// Use instead of `.plain` everywhere in the app (not in the widget extension: no haptics there).
    static var hapticPlain: HapticPlainButtonStyle { HapticPlainButtonStyle() }
}
