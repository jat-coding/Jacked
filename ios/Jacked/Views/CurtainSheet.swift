import SwiftUI

/// ONE shared custom curtain (replaces system .sheet). Port of the PWA's SheetPhysics + sheet CSS:
/// ease cubic-bezier(.2,.9,.25,1) .34s in, .26s out; backdrop rgba(0,0,0,.82); always-on 1px outline; grabber;
/// snaps default / full; release decided by CurtainPhysics.decide (same numbers as index.html SheetPhysics).
enum CurtainPhysics {
    enum Snap { case dismiss, full, `default` }
    /// p: top edge now, pDef: top at default snap, pFull: top at full (== pDef when it cannot expand),
    /// v: px/ms (+ = down), natH: default height, fromFull: drag began at full snap.
    static func decide(p: CGFloat, pDef: CGFloat, pFull: CGFloat, v: CGFloat, natH: CGFloat, fromFull: Bool = false) -> Snap {
        if p > pDef {
            let down = p - pDef
            if down > min(120, natH * 0.3) || (v > 0.5 && down > 12) { return .dismiss }
            return (v < -0.5 && pFull < pDef) ? .full : .default
        }
        if pFull >= pDef { return .default }
        if v < -0.5 { return .full }
        if v > 0.5 { return .default }
        let need = min(120, (pDef - pFull) * 0.3)
        return fromFull ? ((p - pFull) > need ? .default : .full) : ((pDef - p) > need ? .full : .default)
    }
    /// last-100ms velocity from (ms, y) samples
    static func velocity(_ s: [(Double, CGFloat)]) -> CGFloat {
        guard let a = s.first, let b = s.last, b.0 > a.0 else { return 0 }
        return (b.1 - a.1) / CGFloat(b.0 - a.0)
    }
}

enum CurtainStyle {
    static let easeIn = Animation.timingCurve(0.2, 0.9, 0.25, 1, duration: 0.34)
    static let easeOut = Animation.timingCurve(0.4, 0, 0.9, 0.6, duration: 0.26)
    static let backdrop = Color.black.opacity(0.82)
}

struct CurtainEntry: Identifiable {
    let id: UUID
    let view: AnyView
    let dismiss: () -> Void
}

/// Root-level stack so every curtain covers the bottom nav and later ones sit above earlier ones.
final class CurtainCenter: ObservableObject {
    static let shared = CurtainCenter()
    @Published var stack: [CurtainEntry] = []
    func present(_ e: CurtainEntry) { if !stack.contains(where: { $0.id == e.id }) { stack.append(e) } }
    func remove(_ id: UUID) { stack.removeAll { $0.id == id } }
}

/// Put once at the app root, above the tab bar.
struct CurtainHost: ViewModifier {
    @ObservedObject var center = CurtainCenter.shared
    func body(content: Content) -> some View {
        content.overlay {
            ZStack { ForEach(center.stack) { e in CurtainFrame(entry: e).zIndex(Double(center.stack.firstIndex { $0.id == e.id } ?? 0)) } }
        }
    }
}

struct CurtainFrame: View {
    let entry: CurtainEntry
    @State private var shown = false
    @State private var expanded = false
    @State private var dy: CGFloat = 0
    @State private var nat: CGFloat = 0
    @State private var samples: [(Double, CGFloat)] = []
    @State private var fromFull = false

    var body: some View {
        GeometryReader { geo in
            let topInset = geo.safeAreaInsets.top
            let fullH = geo.size.height + geo.safeAreaInsets.top + geo.safeAreaInsets.bottom - topInset
            let h = max(nat, 1)
            let base = expanded ? fullH : h
            let grown = dy < 0 ? min(fullH, base - dy) : base
            let slide = dy > 0 ? dy : 0
            ZStack(alignment: .bottom) {
                CurtainStyle.backdrop.opacity(shown ? 1 : 0).ignoresSafeArea()
                    .contentShape(Rectangle()).onTapGesture { close() }
                    .accessibilityHidden(true)
                VStack(spacing: 0) {
                    entry.view
                        .frame(maxWidth: .infinity)
                        .background(GeometryReader { g in Color.clear.preference(key: CurtainNatKey.self, value: g.size.height) })
                }
                .frame(height: nat > 0 && (expanded || dy < 0) ? grown : nil, alignment: .top)
                .frame(maxHeight: fullH, alignment: .top)
                .background(Theme.sheetBg)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: Theme.sheetRadius, topTrailingRadius: Theme.sheetRadius))
                .overlay(UnevenRoundedRectangle(topLeadingRadius: Theme.sheetRadius, topTrailingRadius: Theme.sheetRadius)
                    .strokeBorder(Color.white.opacity(0.14), lineWidth: 1).allowsHitTesting(false))   // always-on outline
                .overlay(alignment: .top) {
                    Capsule().fill(Color.white.opacity(0.3)).frame(width: 36, height: 5).padding(.top, 14)
                        .allowsHitTesting(false).accessibilityHidden(true)
                }
                .offset(y: shown ? slide : geo.size.height)
                .gesture(drag(fullH: fullH, h: h))
                .accessibilityAddTraits(.isModal)
                .accessibilityAction(.escape) { close() }
            }
            .onPreferenceChange(CurtainNatKey.self) { v in if !expanded && dy == 0 { nat = v } }
            .onAppear { withAnimation(CurtainStyle.easeIn) { shown = true } }
        }
        .ignoresSafeArea()
    }

    private func close() {
        withAnimation(CurtainStyle.easeOut) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.26) { entry.dismiss(); CurtainCenter.shared.remove(entry.id) }
    }

    private func drag(fullH: CGFloat, h: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 6, coordinateSpace: .global)
            .onChanged { v in
                if samples.isEmpty { fromFull = expanded }
                let t = Date().timeIntervalSinceReferenceDate * 1000
                samples.append((t, v.location.y)); while samples.count > 2, t - samples[0].0 > 100 { samples.removeFirst() }
                dy = v.translation.height
            }
            .onEnded { v in
                let vel = CurtainPhysics.velocity(samples); samples = []
                let pDef = fullH - h, pFull: CGFloat = 0
                let cur = expanded ? pFull : pDef
                let p = cur + v.translation.height
                let to = CurtainPhysics.decide(p: p, pDef: pDef, pFull: pFull, v: vel, natH: h, fromFull: fromFull)
                if to == .dismiss { dy = max(dy, 0); close(); return }
                withAnimation(CurtainStyle.easeIn) { expanded = (to == .full); dy = 0 }
            }
    }
}
private struct CurtainNatKey: PreferenceKey { static var defaultValue: CGFloat = 0; static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) } }

private struct CurtainBool<C: View>: ViewModifier {
    @Binding var on: Bool
    @State private var id = UUID()
    let c: () -> C
    func body(content: Content) -> some View {
        content.onChange(of: on) { _, v in
            if v { CurtainCenter.shared.present(CurtainEntry(id: id, view: AnyView(c()), dismiss: { on = false })) }
            else { CurtainCenter.shared.remove(id) }
        }
    }
}
private struct CurtainItem<I: Identifiable, C: View>: ViewModifier {
    @Binding var item: I?
    @State private var id = UUID()
    let c: (I) -> C
    func body(content: Content) -> some View {
        content.onChange(of: item?.id) { _, _ in
            if let it = item { CurtainCenter.shared.present(CurtainEntry(id: id, view: AnyView(c(it)), dismiss: { item = nil })) }
            else { CurtainCenter.shared.remove(id) }
        }
    }
}
extension View {
    /// Drop-in for `.sheet(isPresented:)`.
    func curtain<C: View>(isPresented: Binding<Bool>, @ViewBuilder content: @escaping () -> C) -> some View { modifier(CurtainBool(on: isPresented, c: content)) }
    /// Drop-in for `.sheet(item:)`.
    func curtain<I: Identifiable, C: View>(item: Binding<I?>, @ViewBuilder content: @escaping (I) -> C) -> some View { modifier(CurtainItem(item: item, c: content)) }
    func curtainHost() -> some View { modifier(CurtainHost()) }
}
