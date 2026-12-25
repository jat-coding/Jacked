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
    var onCancel: (() -> Void)? = nil
    @State private var cover = false
    private func set(_ v: Bool) { var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { cover = v } }
    func body(content: Content) -> some View {
        content
            .onChange(of: isPresented) { _, v in if v != cover { set(v) } }
            .fullScreenCover(isPresented: $cover, onDismiss: { isPresented = false }) {
                ChoiceConfirmCard(title: title, message: message, choices: choices, cancelTitle: cancelTitle,
                                  pick: { c in set(false); c.action() }, cancel: { set(false); onCancel?() })
                    .presentationBackground(.clear)
            }
    }
}
extension View {
    func choiceConfirm(_ title: String, message: String? = nil, cancel: String = "Cancel", isPresented: Binding<Bool>, choices: [ChoiceButton],
                       onCancel: (() -> Void)? = nil) -> some View {
        modifier(ChoiceConfirmModifier(isPresented: isPresented, title: title, message: message, choices: choices, cancelTitle: cancel, onCancel: onCancel))
    }
}

// MARK: - Shared alert + text ask (flag f1798182720, 12/25: "Standardize ALL popup types ... one shared component")
// No system .alert anywhere: every info alert and every "Name this routine:" style ask is the same ConfirmCard the
// confirms use (card fill, radiusCard corners, border2 edge, 22pt padding, heading title, 0.55 dim, spring in).
// tests/popup-guard.sh fails the build check if a system .alert / .confirmationDialog / .popover / Menu comes back.
private struct NoticeCard: View {
    let title: String; let message: String?; let button: String; let close: () -> Void
    @State private var shown = false
    var body: some View {
        ConfirmCard(title: title, message: message) {
            Button(button, action: close).buttonStyle(AccentButtonStyle())
        }
        .scaleEffect(shown ? 1 : 0.92).opacity(shown ? 1 : 0)
        .onAppear { withAnimation(reelSpring) { shown = true } }
    }
}
private struct NoticeModifier: ViewModifier {
    @Binding var isPresented: Bool
    let title: String; let message: String?; let button: String
    @State private var cover = false
    private func set(_ v: Bool) { var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { cover = v } }
    func body(content: Content) -> some View {
        content
            .onChange(of: isPresented) { _, v in if v != cover { set(v) } }
            .onAppear { if isPresented && !cover { set(true) } }
            .fullScreenCover(isPresented: $cover, onDismiss: { isPresented = false }) {
                NoticeCard(title: title, message: message, button: button, close: { set(false) })
                    .presentationBackground(.clear)
            }
    }
}
private struct TextAskCard: View {
    let title: String; let placeholder: String; @Binding var text: String; let confirm: String
    let save: () -> Void; let cancel: () -> Void
    @State private var shown = false
    @FocusState private var focused: Bool
    var body: some View {
        ConfirmCard(title: title) {
            TextField(placeholder, text: $text).modifier(JackedFieldStyle(focused: focused)).focused($focused)
                .submitLabel(.done).onSubmit(save).padding(.bottom, 4)
            Button(confirm, action: save).buttonStyle(AccentButtonStyle())
            Button("Cancel", action: cancel).buttonStyle(GhostButtonStyle())
        }
        .scaleEffect(shown ? 1 : 0.92).opacity(shown ? 1 : 0)
        .onAppear { withAnimation(reelSpring) { shown = true }; DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { focused = true } }
    }
}
private struct TextAskModifier: ViewModifier {
    @Binding var isPresented: Bool
    let title: String; let placeholder: String; let text: Binding<String>; let confirm: String
    let onConfirm: () -> Void; let onCancel: (() -> Void)?
    @State private var cover = false
    private func set(_ v: Bool) { var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { cover = v } }
    func body(content: Content) -> some View {
        content
            .onChange(of: isPresented) { _, v in if v != cover { set(v) } }
            .fullScreenCover(isPresented: $cover, onDismiss: { isPresented = false }) {
                TextAskCard(title: title, placeholder: placeholder, text: text, confirm: confirm,
                            save: { set(false); onConfirm() }, cancel: { set(false); onCancel?() })
                    .presentationBackground(.clear)
            }
    }
}
extension View {
    /// The one info alert (replaces `.alert` with a single OK / Got it button).
    func noticeAlert(_ title: String, message: String? = nil, button: String = "Got it", isPresented: Binding<Bool>) -> some View {
        modifier(NoticeModifier(isPresented: isPresented, title: title, message: message, button: button))
    }
    /// The one text ask (replaces `.alert` + TextField): title, one field, accent confirm, ghost Cancel.
    func textAsk(_ title: String, placeholder: String, text: Binding<String>, confirm: String = "Save", isPresented: Binding<Bool>,
                 onCancel: (() -> Void)? = nil, onConfirm: @escaping () -> Void) -> some View {
        modifier(TextAskModifier(isPresented: isPresented, title: title, placeholder: placeholder, text: text, confirm: confirm, onConfirm: onConfirm, onCancel: onCancel))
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
    let item: OriginMenuItem; let tap: () -> Void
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
    }
}
private struct ReelRowPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(configuration.isPressed ? Theme.bg4 : Color.clear).pressHaptic(configuration.isPressed)
    }
}

/// Holds the anchor's UIKit view; its real on-screen frame is read at the moment the menu opens.
/// (SwiftUI's .global frame inside a sheet is not screen space on every iOS version: the 12/24 simulator shot put the card
/// in the top-left corner. UIKit's convert(_:to: screen) is.)
private final class OriginFrameBox {
    weak var view: UIView?
    var rect: CGRect {
        guard let v = view, let w = v.window else { return .zero }
        return w.convert(v.convert(v.bounds, to: w), to: w.screen.coordinateSpace)
    }
}
private struct OriginAnchorProbe: UIViewRepresentable {
    let box: OriginFrameBox
    func makeUIView(context: Context) -> UIView { let v = UIView(); v.isUserInteractionEnabled = false; v.backgroundColor = .clear; box.view = v; return v }
    func updateUIView(_ v: UIView, context: Context) { box.view = v }
}

/// The menu card and its arrow as ONE path, so the fill, the hairline edge and the shadow have no seam at the arrow.
/// `arrowX` is the arrow tip's x inside the card; `up` = arrow on the top edge (menu below the button).
private struct OriginCalloutShape: Shape {
    var arrowX: CGFloat; var up: Bool
    let radius: CGFloat = 14, aw: CGFloat = 18, ah: CGFloat = 8
    func path(in rect: CGRect) -> Path {
        let body = up ? CGRect(x: rect.minX, y: rect.minY + ah, width: rect.width, height: rect.height - ah)
                      : CGRect(x: rect.minX, y: rect.minY, width: rect.width, height: rect.height - ah)
        let ax = min(max(arrowX, radius + aw / 2), rect.width - radius - aw / 2)
        var p = Path()
        let r = radius
        p.move(to: CGPoint(x: body.minX + r, y: body.minY))
        if up {
            p.addLine(to: CGPoint(x: ax - aw / 2, y: body.minY))
            p.addQuadCurve(to: CGPoint(x: ax, y: rect.minY), control: CGPoint(x: ax - 2, y: rect.minY))
            p.addQuadCurve(to: CGPoint(x: ax + aw / 2, y: body.minY), control: CGPoint(x: ax + 2, y: rect.minY))
        }
        p.addLine(to: CGPoint(x: body.maxX - r, y: body.minY))
        p.addArc(center: CGPoint(x: body.maxX - r, y: body.minY + r), radius: r, startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false)
        p.addLine(to: CGPoint(x: body.maxX, y: body.maxY - r))
        p.addArc(center: CGPoint(x: body.maxX - r, y: body.maxY - r), radius: r, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
        if !up {
            p.addLine(to: CGPoint(x: ax + aw / 2, y: body.maxY))
            p.addQuadCurve(to: CGPoint(x: ax, y: rect.maxY), control: CGPoint(x: ax + 2, y: rect.maxY))
            p.addQuadCurve(to: CGPoint(x: ax - aw / 2, y: body.maxY), control: CGPoint(x: ax - 2, y: rect.maxY))
        }
        p.addLine(to: CGPoint(x: body.minX + r, y: body.maxY))
        p.addArc(center: CGPoint(x: body.minX + r, y: body.maxY - r), radius: r, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false)
        p.addLine(to: CGPoint(x: body.minX, y: body.minY + r))
        p.addArc(center: CGPoint(x: body.minX + r, y: body.minY + r), radius: r, startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        return p
    }
}

/// What the overlay window is showing right now (one menu at a time, app-wide).
@MainActor @Observable private final class OriginMenuModel {
    var items: [OriginMenuItem] = []
    var anchor: CGRect = .zero
    var below = true
    var visible = false
    var token = 0
    var onClose: (() -> Void)?
}

/// Flag f1798143558 (Mr. Roni 12/24): the system popover drew as see-through iOS 26 glass, the sheet showed through it
/// and its arrow smeared while it morphed open. Every origin menu now draws its OWN card: solid Theme.bg3 (the web menu's
/// --bg3), a hairline --border2 edge, a crisp shadow, a clean arrow on the button, and a short fade + scale from the arrow
/// tip. It lives in a small overlay window above the app's own window, so it is still above every sheet and card, never
/// clipped by a sheet edge, and only one is open at a time (flags 12/22 A, f1798139430, f1798139470 keep holding).
@MainActor private enum OriginMenuWindow {
    static let model = OriginMenuModel()
    static var window: UIWindow?
    static let width: CGFloat = 214
    static let arrowH: CGFloat = 8

    static func show(items: [OriginMenuItem], anchor: CGRect, below: Bool, onClose: @escaping () -> Void) {
        if model.visible, let prev = model.onClose { model.onClose = nil; prev() }   // one menu at a time
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }) ?? UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first
        else { onClose(); return }
        if window == nil || window?.windowScene !== scene {
            let w = PassWindow(windowScene: scene)
            w.windowLevel = .normal + 1          // above the app and its sheets, below the app-lock window (.alert + 1)
            let host = UIHostingController(rootView: OriginMenuOverlay(model: model).preferredColorScheme(.dark))
            host.view.backgroundColor = .clear
            w.rootViewController = host
            window = w
        }
        model.items = items; model.anchor = anchor; model.below = below; model.onClose = onClose
        model.token &+= 1
        window?.isHidden = false                 // shown but never key: the keyboard and focus stay where they were
        withAnimation(.easeOut(duration: 0.16)) { model.visible = true }
    }

    static func close(token: Int? = nil) {
        if let t = token, t != model.token { return }
        guard model.visible else { return }
        let cb = model.onClose; model.onClose = nil
        let t = model.token
        withAnimation(.easeIn(duration: 0.12)) { model.visible = false }
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 140_000_000)
            if t == model.token && !model.visible { window?.isHidden = true }
        }
        cb?()
    }
}

private final class PassWindow: UIWindow {}

private struct OriginMenuOverlay: View {
    let model: OriginMenuModel
    var body: some View {
        GeometryReader { g in
            let W = OriginMenuWindow.width
            let screen = g.size
            let a = model.anchor
            // Button on the right half: card's right edge just past the button. Left half: card starts at the button.
            let left = min(max(a.midX > screen.width / 2 ? a.midX - W + 30 : a.midX - 30, 10), screen.width - W - 10)
            let arrowX = a.midX - left
            Color.black.opacity(model.visible ? 0.22 : 0)
                .contentShape(Rectangle())
                .onTapGesture { OriginMenuWindow.close() }
                .accessibilityLabel("Close menu").accessibilityAddTraits(.isButton)
                .overlay(alignment: .topLeading) {
                if model.visible {
                    card(arrowX: arrowX)
                        .frame(width: W)
                        .fixedSize(horizontal: false, vertical: true)
                        // Below: a box from the button's bottom edge down, card pinned to its top. Above: a box from the
                        // screen top to the button, card pinned to its bottom. Plain offsets, no measured height needed.
                        .frame(width: W, height: max(0, model.below ? screen.height - a.maxY - 2 : a.minY - 2), alignment: model.below ? .top : .bottom)
                        .offset(x: left, y: model.below ? a.maxY + 2 : 0)
                        .transition(.scale(scale: 0.9, anchor: UnitPoint(x: min(max(arrowX / W, 0), 1), y: model.below ? 0 : 1)).combined(with: .opacity))
                }
                }
                .frame(width: screen.width, height: screen.height)
        }
        .ignoresSafeArea()
    }

    private func card(arrowX: CGFloat) -> some View {
        let shape = OriginCalloutShape(arrowX: arrowX, up: model.below)
        let items = model.items
        return VStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { i, it in
                OriginMenuRow(item: it) { OriginMenuWindow.close(); it.action() }
                if i < items.count - 1 { Rectangle().fill(Theme.hairline).frame(height: Theme.hairlineWidth) }
            }
        }
        .padding(.vertical, 4)
        .padding(.top, model.below ? OriginMenuWindow.arrowH : 0)
        .padding(.bottom, model.below ? 0 : OriginMenuWindow.arrowH)
        .clipShape(shape)                                     // row press highlight stays inside the rounded card
        .background(shape.fill(Theme.bg3).shadow(color: .black.opacity(0.55), radius: 16, x: 0, y: 10).shadow(color: .black.opacity(0.35), radius: 2, x: 0, y: 1))
        .overlay(shape.stroke(Theme.border2, lineWidth: 1))
    }
}

private struct OriginPopover: ViewModifier {
    @Binding var isPresented: Bool
    let items: [OriginMenuItem]
    var leading = false
    var forceBelow = false
    /// Mr. Roni flag 12/22 (A): never clipped by a sheet edge, over every card, opaque, one at a time.
    /// Flags f1798139430 + f1798139470 (12/24): it drops DOWN from the 3 dots and flips up only when there is no room below,
    /// picked from the button's real frame when it opens. Flag f1798143558 (12/24): drawn by OriginMenuWindow, a solid card
    /// (no system popover, so no iOS 26 glass show-through and no warped arrow).
    @State private var box = OriginFrameBox()

    private var menuHeight: CGFloat {
        CGFloat(items.count) * 46 + CGFloat(max(0, items.count - 1)) * Theme.hairlineWidth + 8 + OriginMenuWindow.arrowH + 12
    }
    private func pickBelow() -> Bool {
        let win = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).first(where: \.isKeyWindow)
        let screenH = win?.bounds.height ?? UIScreen.main.bounds.height
        let r = box.rect
        guard r.height > 0 else { return true }
        let below = screenH - (win?.safeAreaInsets.bottom ?? 0) - r.maxY
        let above = r.minY - (win?.safeAreaInsets.top ?? 0)
        if below >= menuHeight { return true }       // room below: drop down
        if above >= menuHeight { return false }      // no room below, room above: flip up
        return below >= above                        // neither fits: the roomier side
    }
    @State private var myToken: Int?
    private func sync(_ open: Bool) {
        if open {
            OriginMenuWindow.show(items: items, anchor: box.rect, below: pickBelow()) { if isPresented { isPresented = false } }
            myToken = OriginMenuWindow.model.token
        } else if let t = myToken {
            myToken = nil
            OriginMenuWindow.close(token: t)
        }
    }

    func body(content: Content) -> some View {
        content
            .background(OriginAnchorProbe(box: box))
            .onChange(of: isPresented) { _, v in sync(v) }
            .onAppear { if isPresented { sync(true) } }
            .onDisappear { if let t = myToken { myToken = nil; OriginMenuWindow.close(token: t) } }
    }
}

extension View {
    /// A solid menu card that drops down from this view, anchored to it; it flips above only when there is no room below.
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
