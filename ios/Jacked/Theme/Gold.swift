import SwiftUI

/// D018: the gold "while you hold Jacked" look (index.html:7, 225-254; `data-jacked` on the root).
/// The PWA flips the attribute from computeBadges (Jacked badge earned) and remembers it in localStorage
/// `jkui_gold` so the first paint is already gold. This is the same: a persisted flag, set from the badge math.
@MainActor final class GoldState: ObservableObject {
    static let shared = GoldState()
    private static let key = "jkui_gold"
    @Published private(set) var held: Bool
    private init() { held = UserDefaults.standard.bool(forKey: Self.key) }
    func set(_ earned: Bool) {
        guard earned != held else { return }
        held = earned
        UserDefaults.standard.set(earned, forKey: Self.key)
    }
    /// DEBUG hook: force the look without earning the badge (screenshots). Does not persist.
    func preview(_ on: Bool) { held = on }
}

enum GoldLook {
    /// Seconds per cycle for the title glint (ptSweep 3.6s) and the edge glow (jGlow 4.5s alternate).
    static let sweepSeconds = 3.6, glowSeconds = 4.5
    static let gold = Color(hex: 0xFFD700), deep = Color(hex: 0xC99700), pale = Color(hex: 0xFFF6C2)

    /// ptSweep: 0-45% rests, then 45-100% the glint travels right to left; ease-in-out. Returns the 0...2 shift of a 300%-wide gradient.
    static func sweepShift(_ t: TimeInterval) -> Double {
        let p = t.truncatingRemainder(dividingBy: sweepSeconds) / sweepSeconds
        let q = p < 0.45 ? 0 : (p - 0.45) / 0.55
        return 2 * (1 - q * q * (3 - 2 * q))
    }
    /// jGlow: opacity .6 -> .95 -> .6 over 4.5s, ease-in-out.
    static func glowOpacity(_ t: TimeInterval) -> Double {
        let p = t.truncatingRemainder(dividingBy: glowSeconds) / glowSeconds
        return 0.6 + 0.35 * (0.5 - 0.5 * cos(p * 2 * .pi))
    }
    static func shimmer(shift: Double) -> LinearGradient {
        LinearGradient(stops: [.init(color: deep, location: 0), .init(color: gold, location: 0.36), .init(color: pale, location: 0.5),
                               .init(color: gold, location: 0.64), .init(color: deep, location: 1)],
                       startPoint: UnitPoint(x: -shift, y: 0.5), endPoint: UnitPoint(x: 3 - shift, y: 0.5))
    }
}

/// `:root[data-jacked] .pt`: while Jacked is held the text is shimmering gold with a soft glow.
struct TitleGoldShimmer: ViewModifier {
    @ObservedObject private var gold = GoldState.shared
    @Environment(\.accessibilityReduceMotion) private var still
    func body(content: Content) -> some View {
        if gold.held {
            if still {
                content.foregroundStyle(GoldLook.shimmer(shift: 2)).shadow(color: GoldLook.gold.opacity(0.35), radius: 6)
            } else {
                TimelineView(.animation) { ctx in
                    content.foregroundStyle(GoldLook.shimmer(shift: GoldLook.sweepShift(ctx.date.timeIntervalSinceReferenceDate)))
                        .shadow(color: GoldLook.gold.opacity(0.35), radius: 6)
                }
            }
        } else { content }
    }
}

/// `:root[data-jacked] body::before`: a soft gold glow from the screen edges, pulsing; static under Reduce Motion.
struct GoldEdgeGlow: View {
    /// Height of the floating tab stack above the home indicator: the glow ends there, like the web app's.
    var bottom: CGFloat = 0
    @ObservedObject private var gold = GoldState.shared
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        if gold.held {
            TimelineView(.animation(paused: still)) { ctx in
                ZStack {
                    Rectangle().strokeBorder(Color(hex: 0xFFB400).opacity(0.09), lineWidth: 10).blur(radius: 32)
                    Rectangle().strokeBorder(GoldLook.gold.opacity(0.26), lineWidth: 4).blur(radius: 13)
                }
                .opacity(still ? 0.8 : GoldLook.glowOpacity(ctx.date.timeIntervalSinceReferenceDate))
                .clipped()
            }
            .padding(.bottom, bottom)
            .ignoresSafeArea(edges: [.top, .horizontal]).allowsHitTesting(false).accessibilityHidden(true)
        }
    }
}

extension View {
    func titleGoldShimmer() -> some View { modifier(TitleGoldShimmer()) }
}
