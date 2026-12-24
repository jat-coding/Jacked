import SwiftUI
import UIKit

// Reel animations (Mr. Roni 12/16), ported from the PWA block "Reel animations" in jacked-pwa/index.html.
// Hold to confirm, skeleton loading, finish bar, origin-aware menus, search expand, toggle squash, tilt reorder.
// No liquid star (declined). Every control responds on touch-down: state flips first, motion follows.

#if DEBUG
/// SIMCTL_CHILD_JACKED_DEV_REEL=<mode>: screenshot hooks for the simulator. menu | hold | skeleton | search | finish | tilt.
enum ReelDev {
    static var mode: String { ProcessInfo.processInfo.environment["JACKED_DEV_REEL"] ?? "" }
}
#endif

private let reelSpring = Animation.spring(response: 0.34, dampingFraction: 0.72)

// MARK: - 1. Hold to confirm

/// The red "Hold to delete" button: fills over 0.65 s, drains back if released early, ticks when done.
struct HoldToConfirmButton: View {
    var title = "Hold to delete"
    let onConfirm: () -> Void
    @State private var progress: CGFloat = 0
    @State private var done = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    static let duration = 0.65

    var body: some View {
        ZStack(alignment: .leading) {
            Theme.red.opacity(0.14)
            GeometryReader { g in
                Theme.red.opacity(0.42).frame(width: g.size.width * progress)
            }
            if done {
                Theme.red
                SFIcon("checkmark", 16).foregroundStyle(Theme.onAccent).frame(maxWidth: .infinity).transition(.scale(scale: 0.4).combined(with: .opacity))
            } else {
                Text(title).font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.red).frame(maxWidth: .infinity)
            }
        }
        .frame(height: 46)
        .clipShape(RoundedRectangle(cornerRadius: Theme.radius))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.red, lineWidth: 1))
        .contentShape(RoundedRectangle(cornerRadius: Theme.radius))
        .onLongPressGesture(minimumDuration: Self.duration, maximumDistance: 60, perform: {
            guard !done else { return }
            Haptics.warning()
            withAnimation(.spring(response: 0.25, dampingFraction: 0.6)) { done = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.22) { onConfirm() }
        }, onPressingChanged: { down in
            guard !done else { return }
            if down { withAnimation(.linear(duration: Self.duration)) { progress = 1 } }
            else { withAnimation(.easeOut(duration: 0.28)) { progress = 0 } }
        })
        .accessibilityElement().accessibilityLabel(title).accessibilityAddTraits(.isButton)
        .accessibilityAction { if !done { done = true; onConfirm() } }
        #if DEBUG
        .onAppear { if ReelDev.mode == "hold" { progress = 0.55 } }
        #endif
    }
}

/// The destructive confirm: replaces confirmationDialog. A centred card over a dim backdrop with a hold button and Cancel.
private struct HoldConfirmCard: View {
    let title: String; let message: String?; let button: String
    let confirm: () -> Void; let cancel: () -> Void
    var fadeOnConfirm = false
    @State private var shown = false
    var body: some View {
        ConfirmCard(title: title, message: message) {
            HoldToConfirmButton(title: button, onConfirm: {
                // endsHost: the card melts away in place while the screen under it leaves, so no second screen shows between.
                if fadeOnConfirm { withAnimation(.easeOut(duration: 0.12)) { shown = false } }
                confirm()
            })
            Button("Cancel", action: cancel).buttonStyle(GhostButtonStyle())
        }
        .scaleEffect(shown ? 1 : 0.92).opacity(shown ? 1 : 0)
        .onAppear { withAnimation(reelSpring) { shown = true } }
    }
}

private struct HoldConfirmModifier: ViewModifier {
    @Binding var isPresented: Bool
    let title: String; let message: String?; let button: String; let endsHost: Bool; let action: () -> Void
    @State private var cover = false
    private func set(_ v: Bool) { var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { cover = v } }
    func body(content: Content) -> some View {
        content
            .onChange(of: isPresented) { _, v in if v != cover { set(v) } }
            .fullScreenCover(isPresented: $cover, onDismiss: { isPresented = false }) {
                HoldConfirmCard(title: title, message: message, button: button,
                                confirm: { if endsHost { action() } else { set(false); action() } }, cancel: { set(false) },
                                fadeOnConfirm: endsHost)
                    .presentationBackground(.clear)
            }
            #if DEBUG
            .task { if ReelDev.mode == "hold", title.hasPrefix("Delete this routine") { try? await Task.sleep(nanoseconds: 2_500_000_000); isPresented = true } }
            #endif
    }
}

extension View {
    /// A destructive confirm that needs a hold. Stands in for `.confirmationDialog` + a destructive Button.
    func holdConfirm(_ title: String, message: String? = nil, button: String = "Hold to delete",
                     endsHost: Bool = false, isPresented: Binding<Bool>, action: @escaping () -> Void) -> some View {
        modifier(HoldConfirmModifier(isPresented: isPresented, title: title, message: message, button: button, endsHost: endsHost, action: action))
    }
}

/// A plain choice confirm (replaces `.confirmationDialog` for non-hold choices): the same centred card, springing in,
/// with one button per choice and Cancel. Destructive choices are red.
struct ChoiceButton: Identifiable {
    let id = UUID()
    let title: String
    var destructive = false
    let action: () -> Void
}
private struct ChoiceConfirmCard: View {
    let title: String; let message: String?; let choices: [ChoiceButton]; let cancelTitle: String
    let pick: (ChoiceButton) -> Void; let cancel: () -> Void
    @State private var shown = false
    var body: some View {
        ConfirmCard(title: title, message: message) {
            ForEach(choices) { c in
                if c.destructive { Button(c.title) { pick(c) }.buttonStyle(DestructiveGhostButtonStyle()) }
                else { Button(c.title) { pick(c) }.buttonStyle(AccentButtonStyle()) }
            }
            Button(cancelTitle, action: cancel).buttonStyle(GhostButtonStyle())
        }
        .scaleEffect(shown ? 1 : 0.92).opacity(shown ? 1 : 0)
        .onAppear { withAnimation(reelSpring) { shown = true } }
    }
}
private struct ChoiceConfirmModifier: ViewModifier {
    @Binding var isPresented: Bool
    let title: String; let message: String?; let choices: [ChoiceButton]; let cancelTitle: String
    @State private var cover = false
    private func set(_ v: Bool) { var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { cover = v } }
    func body(content: Content) -> some View {
        content
            .onChange(of: isPresented) { _, v in if v != cover { set(v) } }
            .fullScreenCover(isPresented: $cover, onDismiss: { isPresented = false }) {
                ChoiceConfirmCard(title: title, message: message, choices: choices, cancelTitle: cancelTitle,
                                  pick: { c in set(false); c.action() }, cancel: { set(false) })
                    .presentationBackground(.clear)
            }
    }
}
extension View {
    func choiceConfirm(_ title: String, message: String? = nil, cancel: String = "Cancel", isPresented: Binding<Bool>, choices: [ChoiceButton]) -> some View {
        modifier(ChoiceConfirmModifier(isPresented: isPresented, title: title, message: message, choices: choices, cancelTitle: cancel))
    }
}

// MARK: - 2. Skeleton loading

/// Shimmer sweep over a placeholder shape (.sk in the PWA). Reduce Motion = static.
private struct Shimmer: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func body(content: Content) -> some View {
        content.overlay {
            if !reduceMotion {
                TimelineView(.animation) { tl in
                    GeometryReader { g in
                        let t = tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.3) / 1.3
                        LinearGradient(colors: [.clear, Color.white.opacity(0.07), .clear], startPoint: .leading, endPoint: .trailing)
                            .frame(width: g.size.width * 0.5).offset(x: -g.size.width * 0.5 + t * g.size.width * 1.5)
                    }
                }.allowsHitTesting(false)
            }
        }.clipped()
    }
}

/// Placeholder Library rows (photo block, two text lines) while the exercise database loads.
struct SkeletonRows: View {
    var count = 8
    var body: some View {
        VStack(spacing: 0) {
            ForEach(0..<count, id: \.self) { i in
                HStack(spacing: 10) {
                    RoundedRectangle(cornerRadius: Theme.radiusSM).fill(Theme.bg3).frame(width: 52, height: 52)
                    VStack(alignment: .leading, spacing: 8) {
                        RoundedRectangle(cornerRadius: 4).fill(Theme.bg3).frame(width: 120 + CGFloat((i * 37) % 70), height: 12)
                        RoundedRectangle(cornerRadius: 4).fill(Theme.bg3).frame(width: 170 + CGFloat((i * 23) % 40), height: 9)
                    }
                    Spacer(minLength: 0)
                }
                .padding(.vertical, 9)
                Divider().overlay(Theme.border)
            }
        }
        .modifier(Shimmer())
        .accessibilityLabel("Loading exercises")
    }
}

/// Real rows hand off from the skeleton with a staggered blur-in (.sk-reveal).
private struct StaggerIn: ViewModifier {
    let index: Int; let active: Bool
    @State private var shown = false
    func body(content: Content) -> some View {
        let hide = active && !shown
        content
            .opacity(hide ? 0 : 1).blur(radius: hide ? 8 : 0).offset(y: hide ? 8 : 0)
            .onAppear { guard active else { return }; withAnimation(.easeOut(duration: 0.42).delay(Double(min(index, 12)) * 0.04)) { shown = true } }
    }
}
extension View {
    func reelStagger(_ index: Int, active: Bool) -> some View { modifier(StaggerIn(index: index, active: active && index < 14)) }
}

// MARK: - 3. Finish button: bar, then tick

/// 0 idle, 1 bar filling, 2 shrunk to a tick. The save commits when it reaches 2.
/// Looks exactly like the web's `.btn.ba.sm#finBtn` (flag f1797526285: Finish is the WEB size/look on
/// iOS too): 13pt semibold "check Finish" in on-accent text on the teal gradient, 7 x 14 padding,
/// 12pt radius (--r), 33pt tall, with the accent glow. Saving keeps the width; the tick is the web's
/// 44 wide green pill.
struct FinishPillLabel: View {
    let phase: Int
    private let shape = RoundedRectangle(cornerRadius: Theme.radius, style: .continuous)
    var body: some View {
        ZStack {
            HStack(spacing: 6) {
                Text(phase == 0 ? "\u{2713} Finish" : "Saving").font(Theme.body(Theme.fs13, .semibold)).lineLimit(1).fixedSize(horizontal: true, vertical: false)
            }
            .foregroundStyle(Theme.onAccent).padding(.horizontal, 14).fixedSize()
            .opacity(phase == 2 ? 0 : 1)
            if phase == 2 { SFIcon("checkmark", 16).foregroundStyle(Theme.onAccent).transition(.scale(scale: 0.3).combined(with: .opacity)) }
        }
        .frame(width: phase == 2 ? 44 : nil, height: 33)
        .background {
            if phase == 2 { Capsule().fill(Theme.green) }
            else { Color.clear.accentFill(shape) }
        }
        .animation(.spring(response: 0.3, dampingFraction: 0.65), value: phase == 2)
    }
}

// MARK: - 4. Origin-aware menus

struct OriginMenuItem: Identifiable {
    let id = UUID()
    let title: String
    var image: String? = nil      // bundled "ic-*" asset
    var system: String? = nil     // SF Symbol
    var destructive = false
    let action: () -> Void
}

private struct OriginMenuRow: View {
    let item: OriginMenuItem; let index: Int; let tap: () -> Void
    @State private var shown = false
    var body: some View {
        Button(action: tap) {
            HStack(spacing: 12) {
                Group {
                    if let i = item.image { Image(i).renderingMode(.template).resizable().scaledToFit().frame(width: 18, height: 18) }
                    else if let s = item.system { Image(systemName: s).font(.system(size: Theme.fs16)).frame(width: 18, height: 18) }
                }
                Text(item.title).font(Theme.body(Theme.fs13, .semibold))
                Spacer(minLength: 0)
            }
            .foregroundStyle(item.destructive ? Theme.red : Theme.text)
            .padding(.horizontal, 14).frame(minHeight: 46)
            .contentShape(Rectangle())
        }
        .buttonStyle(ReelRowPress())
        .opacity(shown ? 1 : 0).offset(y: shown ? 0 : -6)
        .onAppear { withAnimation(.spring(response: 0.3, dampingFraction: 0.8).delay(0.03 + Double(index) * 0.035)) { shown = true } }
    }
}
private struct ReelRowPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(configuration.isPressed ? Theme.bg4 : Color.clear).pressHaptic(configuration.isPressed)
    }
}

/// Holds the anchor's on-screen frame without re-rendering on every scroll tick.
private final class OriginFrameBox { var rect: CGRect = .zero }

private struct OriginPopover: ViewModifier {
    @Binding var isPresented: Bool
    let items: [OriginMenuItem]
    var leading = false
    var forceBelow = false
    /// Mr. Roni flag 12/22 (A): a menu opened inside a curtain was clipped by the sheet's edge (top and sides). It is now a
    /// real system popover: it is hosted above the sheet (never clipped by it, drawn over every card, opaque, one at a time).
    /// Flags f1798139430 + f1798139470 (12/24): it must drop DOWN from the 3 dots, anchored to the button, and flip upward
    /// only when there is no room below. The arrow edge used to be fixed (.bottom = the menu sat above the button over the
    /// sets). Now it is picked at the moment the menu opens from the button's real frame: below if the whole menu fits
    /// above the home bar, else above if it fits under the status bar, else the roomier side. Every origin menu shares this.
    /// Edge mapping (seen on the simulator 12/22): .top = arrow on the menu's top edge = menu BELOW the button.
    @State private var box = OriginFrameBox()
    @State private var shown = false
    @State private var edge: Edge = .top

    private var menuHeight: CGFloat {
        CGFloat(items.count) * 46 + CGFloat(max(0, items.count - 1)) * Theme.hairlineWidth + 8 + 13 + 12   // rows + hairlines + padding + arrow + margin
    }
    private func pickEdge() -> Edge {
        let win = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).first(where: \.isKeyWindow)
        let screenH = win?.bounds.height ?? UIScreen.main.bounds.height
        let r = box.rect
        guard r.height > 0 else { return .top }
        let below = screenH - (win?.safeAreaInsets.bottom ?? 0) - r.maxY
        let above = r.minY - (win?.safeAreaInsets.top ?? 0)
        if below >= menuHeight { return .top }        // room below: drop down
        if above >= menuHeight { return .bottom }     // no room below, room above: flip up
        return below >= above ? .top : .bottom        // neither fits: the roomier side
    }
    private func sync(_ open: Bool) {
        if open { edge = pickEdge() }
        if shown != open { shown = open }
    }

    func body(content: Content) -> some View {
        content
            .background(GeometryReader { g in
                Color.clear
                    .onAppear { box.rect = g.frame(in: .global) }
                    .onChange(of: g.frame(in: .global)) { _, f in box.rect = f }
            })
            .onChange(of: isPresented) { _, v in sync(v) }
            .onAppear { if isPresented { sync(true) } }
            .popover(isPresented: Binding(get: { shown }, set: { v in shown = v; if !v && isPresented { isPresented = false } }),
                     attachmentAnchor: .rect(.bounds), arrowEdge: edge) {
                VStack(spacing: 0) {
                    ForEach(Array(items.enumerated()), id: \.element.id) { i, it in
                        OriginMenuRow(item: it, index: i) { isPresented = false; it.action() }
                        if i < items.count - 1 { Rectangle().fill(Theme.hairline).frame(height: Theme.hairlineWidth) }
                    }
                }
                .padding(.vertical, 4)
                .frame(width: 214)
                .background(Theme.bg3)
                .presentationCompactAdaptation(.popover)
                .presentationBackground(Theme.bg3)
            }
    }
}

extension View {
    /// A popover that drops down from this view, anchored to it; it flips above only when there is no room below.
    func originPopover(isPresented: Binding<Bool>, items: [OriginMenuItem], leading: Bool = false, forceBelow: Bool = false) -> some View {
        modifier(OriginPopover(isPresented: isPresented, items: items, leading: leading, forceBelow: forceBelow))
    }
}

/// A 3-dot (or any) button whose menu springs out of the control itself.
struct OriginMenu<Label: View>: View {
    let items: [OriginMenuItem]
    var devKey = ""
    var forceBelow = false
    @ViewBuilder var label: () -> Label
    @State private var open = false
    var body: some View {
        Button { withAnimation(reelSpring) { open.toggle() } } label: { label() }
            .buttonStyle(.hapticPlain)
            .originPopover(isPresented: $open, items: items, forceBelow: forceBelow)
            #if DEBUG
            .task { if !devKey.isEmpty, (ReelDev.mode == "menu" && devKey == "routine") || ReelDev.mode == "menu:" + devKey { try? await Task.sleep(nanoseconds: 2_500_000_000); withAnimation(reelSpring) { open = true } } }
            #endif
    }
}

extension View {
    /// Sheet-from-a-control: iOS 18 zoom transition out of the tapped button. Earlier iOS keeps the normal sheet.
    @ViewBuilder func zoomSource(_ id: String, in ns: Namespace.ID) -> some View {
        if #available(iOS 18.0, *) { matchedTransitionSource(id: id, in: ns) } else { self }
    }
    @ViewBuilder func zoomSheet(_ id: String, in ns: Namespace.ID) -> some View {
        if #available(iOS 18.0, *) { navigationTransition(.zoom(sourceID: id, in: ns)) } else { self }
    }
}

// MARK: - 5. Search expand

/// The Library header: a magnifier that unrolls into the field while the title slides aside.
struct ExpandingSearchHeader: View {
    let title: String
    @Binding var text: String
    var trailing: AnyView
    @State private var open = false
    @FocusState private var focused: Bool
    private let expand = Animation.spring(response: 0.36, dampingFraction: 0.82)

    var body: some View {
        HStack(spacing: 8) {
            Text(title).font(Theme.heading(Theme.fs34, .extraBold)).tracking(1).foregroundStyle(Theme.text)
                .lineLimit(1).fixedSize()
                .offset(x: open ? -30 : 0).opacity(open ? 0 : 1)
                .frame(maxWidth: open ? 0 : nil, alignment: .leading)
            Spacer(minLength: 0).frame(maxWidth: open ? 0 : .infinity)
            HStack(spacing: 8) {
                SFIcon("magnifyingglass", 15).foregroundStyle(open ? Theme.muted : Theme.text2).frame(width: 18)
                if open {
                    TextField("Search exercises\u{2026}", text: $text).font(Theme.body(Theme.fs16)).foregroundStyle(Theme.text)
                        .autocorrectionDisabled().textInputAutocapitalization(.never).focused($focused).submitLabel(.search)
                        .transition(.opacity)
                    if !text.isEmpty { Button { text = "" } label: { SFIcon("xmark.circle.fill").foregroundStyle(Theme.muted) } }
                }
            }
            .padding(.horizontal, open ? 12 : 0).frame(maxWidth: open ? .infinity : 34, minHeight: 34, maxHeight: 34)
            .background(open ? Theme.bg3 : Color.clear, in: RoundedRectangle(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(open ? (focused ? Theme.accent : Theme.border) : Theme.border2, lineWidth: 1))   // inside the edge: .clipped() below never cuts the outline (flag f1797727839)
            .contentShape(RoundedRectangle(cornerRadius: Theme.radius))
            .onTapGesture { if !open { Haptics.light(); withAnimation(expand) { open = true }; focused = true } }
            .accessibilityLabel("Search exercises").accessibilityAddTraits(.isButton)
            trailing.offset(x: open ? 24 : 0).opacity(open ? 0 : 1).frame(maxWidth: open ? 0 : nil)
        }
        .clipped()
        .frame(height: 62).padding(.bottom, 8)
        .onChange(of: focused) { _, f in if !f && text.isEmpty && open { withAnimation(expand) { open = false } } }
        .onAppear {
            if !text.isEmpty { open = true }
            #if DEBUG
            if ReelDev.mode == "search" { Task { try? await Task.sleep(nanoseconds: 2_500_000_000); withAnimation(expand) { open = true } } }
            #endif
        }
    }
}

// MARK: - 7. Toggle squash

/// A switch whose knob stretches on touch and lands round (.tog sqA).
struct JackedToggleStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle(); Haptics.light() } label: {
            HStack {
                configuration.label.frame(maxWidth: .infinity, alignment: .leading)
                SwitchTrack(isOn: configuration.isOn)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.hapticPlain)
        .accessibilityRepresentation { Toggle(isOn: configuration.$isOn) { configuration.label } }
    }
}

private struct SwitchTrack: View {
    let isOn: Bool
    @State private var squash = false
    var body: some View {
        let knob: CGFloat = 27, stretch: CGFloat = squash ? 34 : 27
        ZStack(alignment: isOn ? .trailing : .leading) {
            Capsule().fill(isOn ? Theme.accent : Theme.bg4)
            Capsule().fill(.white).frame(width: stretch, height: knob - (squash ? 3 : 0)).padding(2)
                .shadow(color: .black.opacity(0.3), radius: 2, y: 1)
        }
        .frame(width: 51, height: 31)
        .animation(.spring(response: 0.32, dampingFraction: 0.58), value: isOn)
        .animation(.spring(response: 0.2, dampingFraction: 0.6), value: squash)
        .onChange(of: isOn) { _, _ in squash = true; DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { squash = false } }
    }
}

// MARK: - 8. Velocity tilt reorder

struct ReelID: Identifiable { let id: String; var label: String = ""; init(_ id: String) { self.id = id; label = id }; init(id: String, label: String) { self.id = id; self.label = label } }


/// Drag a row by its grip: it lifts, tilts against the drag speed and settles level as it slows.
struct TiltReorderList<Item: Identifiable, Row: View>: View {
    let items: [Item]
    var rowHeight: CGFloat = 50
    var spacing: CGFloat = 8
    let onMove: (_ from: Int, _ toOffset: Int) -> Void   // same convention as List.onMove
    @ViewBuilder let row: (Item) -> Row

    @State private var dragging: Item.ID?
    @State private var startIndex = 0
    @State private var dy: CGFloat = 0
    @State private var tilt: Double = 0
    @State private var settle: Task<Void, Never>?

    private var step: CGFloat { rowHeight + spacing }
    private var target: Int { max(0, min(items.count - 1, startIndex + Int((dy / step).rounded()))) }

    var body: some View {
        VStack(spacing: spacing) {
            ForEach(Array(items.enumerated()), id: \.element.id) { i, it in
                let isDrag = dragging == it.id
                HStack(spacing: 10) {
                    row(it).frame(maxWidth: .infinity, alignment: .leading)
                    SFIcon("line.3.horizontal", 16).foregroundStyle(Theme.muted)
                        .frame(width: 44, height: rowHeight).contentShape(Rectangle())
                        .highPriorityGesture(drag(it, i))
                        .accessibilityLabel("Reorder").accessibilityHint("Drag to move")
                }
                .padding(.leading, 14).padding(.trailing, 2)
                .frame(height: rowHeight)
                .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(isDrag ? Theme.accent : Theme.border, lineWidth: 1))
                .scaleEffect(isDrag ? 1.02 : 1)
                .rotationEffect(.degrees(isDrag ? tilt : 0), anchor: UnitPoint(x: 0.08, y: 0.5))
                .shadow(color: .black.opacity(isDrag ? 0.5 : 0), radius: 14, y: 8)
                .offset(y: isDrag ? dy : shift(i))
                .zIndex(isDrag ? 1 : 0)
                .animation(isDrag ? nil : .spring(response: 0.28, dampingFraction: 0.82), value: shift(i))
            }
        }
        #if DEBUG
        .task(id: items.count) { if ReelDev.mode == "tilt", let f = items.first { try? await Task.sleep(nanoseconds: 2_500_000_000); dragging = f.id; startIndex = 0; dy = rowHeight; tilt = -5 } }
        #endif
    }

    private func shift(_ i: Int) -> CGFloat {
        guard dragging != nil else { return 0 }
        if startIndex < i && i <= target { return -step }
        if target <= i && i < startIndex { return step }
        return 0
    }

    private func drag(_ it: Item, _ i: Int) -> some Gesture {
        DragGesture(minimumDistance: 2, coordinateSpace: .global)
            .onChanged { v in
                if dragging == nil { dragging = it.id; startIndex = i; Haptics.light() }
                dy = v.translation.height
                let want = max(-7, min(7, Double(-v.velocity.height) / 180))
                withAnimation(.interactiveSpring(response: 0.18, dampingFraction: 0.8)) { tilt = want }
                settle?.cancel()
                settle = Task { try? await Task.sleep(nanoseconds: 90_000_000); if !Task.isCancelled { withAnimation(.spring(response: 0.3, dampingFraction: 0.7)) { tilt = 0 } } }
            }
            .onEnded { _ in
                settle?.cancel()
                let from = startIndex, to = target
                withAnimation(.spring(response: 0.3, dampingFraction: 0.75)) { dragging = nil; dy = 0; tilt = 0 }
                if to != from { onMove(from, to > from ? to + 1 : to) }
            }
    }
}
