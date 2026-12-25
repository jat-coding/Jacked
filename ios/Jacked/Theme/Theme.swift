import SwiftUI

/// The PWA's palette and type, from the :root block at the top of jacked-pwa/index.html.
/// Change colors there and here together.
enum Theme {
    static let bg = Tokens.bg          // --bg
    static let navBar = Color(hex: 0x0A0A0B)      // PWA .ab / .wmini background rgba(10,10,11,.96) over #000 (sampled 10,10,11)
    // Glass surfaces (tab bar, workout header buttons). Sampled from the PWA tab bar photo: fill #111016 (CSS
    // rgba(22,22,30,.62) over black), hairline #2B2C30 (rgba(255,255,255,.12)). Solid colors on purpose: a system
    // material blurs whatever is behind it, and warm content behind it turned the bar brownish-gray.
    static let navTint = Color(hex: 0x08080C).opacity(0.6)  // PWA nav rgba(8,8,12,.6) over a blur (flag 12/16)
    static let navFill = Color(hex: 0x060609)      // PWA nav rgba(8,8,12,.78) over black (a5fe9ac, 2026-11-28; replaced the older .62 fill)
    static let glassFill = Color(hex: 0x111016)
    static let glassBorder = Color(hex: 0x2B2C30)
    static let bg2 = Tokens.bg2         // --bg2
    /// ONE curtain fill = PWA --sheet-bg (#1e1f26, Mr. Roni 12/22: grey, not black). Every sheet, the active workout sheet,
    /// its header strip and mini bar included (12/20: same shade everywhere). Change it here and in the PWA :root together.
    static let sheetBg = Color(hex: 0x1E1F26)
    static let sheetRadius: CGFloat = 24
    /// PWA --sheet-edge: the curtain's 1px outline on its top curve and sides (border2).
    static let sheetEdge = border2
    static let bg3 = Tokens.bg3         // --bg3  (inputs)
    static let bg4 = Tokens.bg4         // --bg4
    static let border = Tokens.border      // --border
    static let border2 = Tokens.border2     // --border2
    static let accent = Tokens.accent      // --accent (teal)
    static let accent2 = Tokens.accent2     // --accent2 (pressed)
    static let accentBright = accent              // merged into accent (type and color standard 12/16)
    static let onAccent = Tokens.onAccent    // --on-accent
    static let red = Tokens.red         // --red
    static let green = Tokens.green       // --green
    static let blue = Tokens.blue        // --blue
    static let orange = Tokens.orange      // --orange
    static let muted = Tokens.muted       // --muted
    static let text = Tokens.text        // --text
    static let text2 = Tokens.text2       // --text2

    // Extra colours the PWA hard-codes in its CSS (one name each, so screens stop retyping hex).
    static let gold = Color(hex: 0xFFD700)        // PR stars, crown, Jacked badge, gold tier
    static let goldSoft = Color(hex: 0xD9B84A)    // "suggested" PR tag and suggested-weight text
    static let purple = Color(hex: 0xB07CFF)      // --purple (muscle and avatar data color)

    // Type scale (12/16 standard, mirrors the PWA --fs-* tokens). Text 11/13/16/24, one big size 34
    // (page titles, workout timer, big stats), all buttons 16, tiny 9/10 only for tab bar, calendar and chart labels.
    // Weights: body .regular / .semibold, headings .bold / .extraBold.
    static let fs9: CGFloat = 9, fs10: CGFloat = 10
    static let fs11: CGFloat = 11, fs13: CGFloat = 13, fs16: CGFloat = 16, fs24: CGFloat = 24, fs34: CGFloat = 34
    static let fsButton: CGFloat = 16
    // Button standard (12/17), mirrored by the PWA --btn-lg/md/sm: Large 16pt 48 tall (the one main
    // action), Medium 13pt 36 tall, Small 11pt 28 tall.
    static let btnLarge: CGFloat = 48
    static let btnMedium: CGFloat = 36
    static let btnSmall: CGFloat = 28
    /// Outside the scale on purpose: sign-in logo mark and app-lock title.
    static let fsX44: CGFloat = 44, fsX64: CGFloat = 64
    static let amber = gold                       // merged into gold 12/16 (two golds only: gold, goldSoft)
    static let missed = red                       // merged into red 12/16
    static let alert = red                        // merged into red 12/16
    static let hairline = Color(hex: 0x23232B)    // .sec row dividers
    static let well = navBar                      // merged into sunk (--wk) 12/16

    // Corner radii. One scale; screens use these names, not bare numbers.
    static let radiusXS: CGFloat = 6              // calendar day cell, segmented-control inner pill
    static let radiusSM: CGFloat = 8              // .ic / small pills, set boxes, thumbnails
    static let radius: CGFloat = Tokens.radius_r               // --r  (buttons, inputs, inner cards)
    static let radiusLarge: CGFloat = Tokens.radius_rl          // --rl (legacy: outlined sub-panels)
    static let radiusTile: CGFloat = 14           // THE tile radius (every gray box inside a card or sheet)
    /// ONE TILE LOOK (Mr. Roni 12/19 "ONE tile design everywhere"): every inner gray box is a flat bg3 fill,
    /// 14 radius, no edge, no shadow, 12 padding. Size may vary, style may not. PWA twin: --tile-* in index.html.
    /// 12/22 Mr. Roni ("All the tiles should have this shade", Metrics screenshot): ONE card/tile fill #16161c on the #000 page,
    /// border2 #363642 edge. Every card, tile and panel routes through cardFill; inputs and chips keep their own colors.
    static let cardFill = bg2
    static let tileFill = cardFill
    static let tilePad: CGFloat = 12
    static var tileShape: RoundedRectangle { RoundedRectangle(cornerRadius: radiusTile) }
    /// 12/20 5:06 PM (Mr. Roni: tiles on the lighter card "their outline cannot be seen"): every tile and card carries the
    /// curtain's always-on 1px edge (border2, the PWA --sheet-edge / --tile-edge). PWA twin: .tile/.card inset 1px edge.
    static let tileEdge = border2
    static let radiusCard: CGFloat = 20           // .cw / .sec: the one card radius

    /// Card inner padding (.cw padding:18) and the gap between two blocks (22).
    static let cardPad: CGFloat = 18
    static let blockGap: CGFloat = 22
    /// THE gap between two cards/tiles on every tab page (flag f1797908953, 12/21: "Spacing between tiles should all be
    /// the same"). Home used 22 while Routines used 12 and Metrics/Friends 14. Now one value: 14, the tighter Metrics
    /// spacing (Mr. Roni 12/21 answer: Metrics 14, not Home 22). PWA twin: --page-gap.
    static let tileGap: CGFloat = 14
    /// Title-to-first-content gap inside every card on every tab (Metrics reference: 12 title margin + 4 row inset = 16). PWA: --title-gap.
    static let cardTitleGap: CGFloat = 16

    /// --fh: Barlow Condensed (bundled, OFL). Falls back to the system font if missing.
    static func heading(_ size: CGFloat, _ weight: HeadingWeight = .bold) -> Font {
        .custom(weight.postScriptName, size: size)
    }

    enum HeadingWeight {
        case regular, semibold, bold, extraBold, black
        var postScriptName: String {
            switch self {
            case .regular: return "BarlowCondensed-Regular"
            case .semibold: return "BarlowCondensed-SemiBold"
            case .bold: return "BarlowCondensed-Bold"
            case .extraBold: return "BarlowCondensed-ExtraBold"
            case .black: return "BarlowCondensed-Black"
            }
        }
    }

    /// --fb: DM Sans (bundled, OFL), weights 300/400/500/600 like the PWA's Google Fonts link.
    static func body(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        let name: String
        switch weight {
        case .semibold, .bold, .heavy, .black: name = "DMSans-SemiBold"
        default: name = "DMSans-Regular"
        }
        return .custom(name, size: size)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: 1)
    }
}

/// .btn.ba: solid teal, dark text, darker teal and a slight shrink while pressed.
struct AccentButtonStyle: ButtonStyle {
    var vertical: CGFloat = 13
    var fontSize: CGFloat = Theme.fsButton
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.body(fontSize, .semibold))
            .foregroundStyle(Theme.onAccent)
            .frame(maxWidth: .infinity)
            .padding(.vertical, vertical)
            .accentFill(RoundedRectangle(cornerRadius: Theme.radius), pressed: configuration.isPressed)
            .contentShape(RoundedRectangle(cornerRadius: Theme.radius))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.18), value: configuration.isPressed)
            .pressHaptic(configuration.isPressed)
    }
}

/// .btn.bg: outlined, transparent fill, 1px border, 12pt radius. Every outlined button is this
/// one shape; `tint` only changes the text and border colour (secondary text vs destructive red).
struct OutlinedButtonStyle: ButtonStyle {
    var text: Color = Theme.text2
    var border: Color = Theme.border2
    var pressedFill: Color = Theme.bg3
    var fontSize: CGFloat = Theme.fsButton
    var vertical: CGFloat = 11
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.body(fontSize, .semibold))
            .foregroundStyle(text)
            .frame(maxWidth: .infinity)
            .padding(.vertical, vertical)
            .background(configuration.isPressed ? pressedFill : Color.clear,
                        in: RoundedRectangle(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(border, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: Theme.radius))   // the whole rectangle taps, not just the lettering
            .pressHaptic(configuration.isPressed)
    }
}

/// .btn.bg: outlined, secondary text.
struct GhostButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        OutlinedButtonStyle().makeBody(configuration: configuration)
    }
}

/// Destructive outlined: identical to GhostButtonStyle, red text and red border, transparent fill.
struct DestructiveGhostButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        OutlinedButtonStyle(text: Theme.red, border: Theme.red, pressedFill: Theme.red.opacity(0.1))
            .makeBody(configuration: configuration)
    }
}

/// Destructive confirm: solid red with the primary button's metrics (dimmed while not armed).
struct DestructiveFilledButtonStyle: ButtonStyle {
    var armed: Bool = true
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.body(Theme.fs16, .semibold))
            .foregroundStyle(Theme.text)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 13)
            .background(Theme.red.opacity(armed ? (configuration.isPressed ? 0.8 : 1) : 0.35),
                        in: RoundedRectangle(cornerRadius: Theme.radius))
            .contentShape(RoundedRectangle(cornerRadius: Theme.radius))
            .pressHaptic(configuration.isPressed)
    }
}

/// Page-header action (+ Custom, Reorder, + New, + Friend, Back): the PWA's `.btn.bg.sm`, an outlined
/// 12pt-radius button (not a capsule), 12pt semibold text, 7x14 padding.
struct HeaderPillStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.body(Theme.fs13, .semibold))
            .foregroundStyle(Theme.text2)
            .padding(.horizontal, 14).padding(.vertical, 7)
            .frame(minHeight: 32)
            .background(configuration.isPressed ? Theme.bg3 : Color.clear, in: RoundedRectangle(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border2, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: Theme.radius))
            .pressHaptic(configuration.isPressed)
    }
}

/// .chip / .chip.on: 11pt 600, 6x13 padding, 1px border; selected is solid accent.
struct ChipButtonStyle: ButtonStyle {
    var on: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.body(Theme.fs11, .semibold))
            .foregroundStyle(on ? Theme.onAccent : Theme.muted)
            .padding(.horizontal, 13).padding(.vertical, 6)
            .background(on ? Theme.accent : Color.clear, in: Capsule())
            .overlay(Capsule().stroke(on ? Theme.accent : Theme.border, lineWidth: 1))
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.7 : 1)
            .pressHaptic(configuration.isPressed)
    }
}

/// Small solid pill (Accept / Decline / Cancel request): 12pt bold, 8pt radius.
struct SmallPill: ButtonStyle {
    let fill: Color; let fg: Color
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(fg).padding(.horizontal, 10).padding(.vertical, 6)
            .background(fill, in: RoundedRectangle(cornerRadius: Theme.radius)).contentShape(RoundedRectangle(cornerRadius: Theme.radius)).opacity(configuration.isPressed ? 0.7 : 1)
            .pressHaptic(configuration.isPressed)
    }
}

/// Small primary (+ Add to Routines, Start): the gradient fill at pill size.
struct SmallAccentButtonStyle: ButtonStyle {
    var fontSize: CGFloat = Theme.fsButton
    var vertical: CGFloat = 6
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(Theme.body(fontSize, .semibold)).foregroundStyle(Theme.onAccent)
            .padding(.horizontal, 12).padding(.vertical, vertical)
            .accentFill(RoundedRectangle(cornerRadius: Theme.radius), pressed: configuration.isPressed)
            .contentShape(RoundedRectangle(cornerRadius: Theme.radius))
            .pressHaptic(configuration.isPressed)
    }
}

/// The web's .rsb exactly (+ Add to Routines, flag f1797526285): 13pt semibold, 9 x 18 padding, 9pt radius,
/// gradient fill with the accent glow. Stays the web size on iOS, outside the 3-size standard.
struct WebRsbButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.onAccent).lineLimit(1)
            .padding(.horizontal, 18).padding(.vertical, 9)
            .accentFill(RoundedRectangle(cornerRadius: 9), pressed: configuration.isPressed)
            .contentShape(RoundedRectangle(cornerRadius: 9))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.18), value: configuration.isPressed)
            .pressHaptic(configuration.isPressed)
    }
}

/// The PWA's input: bg3 fill, 1px border that turns teal on focus.
struct JackedFieldStyle: ViewModifier {
    var focused: Bool
    func body(content: Content) -> some View {
        content
            .font(Theme.body(Theme.fs16))
            .foregroundStyle(Theme.text)
            .tint(Theme.accent)
            .padding(.horizontal, 13)
            .padding(.vertical, 12)
            .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius)
                .stroke(focused ? Theme.accent : Theme.border, lineWidth: 1))
            .animation(.easeOut(duration: 0.2), value: focused)
    }
}

extension View {
    /// .ba / .rsb: vertical accent-bright to accent gradient with a soft teal glow; flat accent2 and no glow while pressed.
    func accentFill<S: Shape>(_ shape: S, pressed: Bool = false) -> some View {
        background(shape.fill(pressed ? AnyShapeStyle(Theme.accent2)
                                      : AnyShapeStyle(LinearGradient(colors: [Theme.accentBright, Theme.accent], startPoint: .top, endPoint: .bottom)))
            .shadow(color: pressed ? .clear : Theme.accent.opacity(0.4), radius: 9, x: 0, y: 8))
    }
}

extension View {
    /// Tap area at least 44x44pt around a small control without changing layout or visuals:
    /// pad out, set the hit shape, pad back in (negative padding keeps the layout footprint).
    func tapTarget<S: Shape>(_ shape: S, width w: CGFloat, height h: CGFloat) -> some View {
        let px = max(0, (44 - w) / 2), py = max(0, (44 - h) / 2)
        return self.padding(.horizontal, px).padding(.vertical, py)
            .contentShape(shape)
            .padding(.horizontal, -px).padding(.vertical, -py)
    }
}

// MARK: - Shared components (one look app-wide; screens use these, not their own copies)

extension Theme {
    /// A real hairline: one device pixel, for the thin dividers between rows (.sec row dividers).
    static let hairlineWidth: CGFloat = 1 / UIScreen.main.scale
}

/// Outlined rounded-square icon button (the PWA's `.btn.bg.ic.xs`): Home card dismiss, close-buddy star.
struct SquareIconButtonStyle: ButtonStyle {
    var tint: Color = Theme.text2
    var border: Color = Theme.border2
    var size: CGFloat = 28
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(configuration.isPressed ? Theme.bg3 : Color.clear, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
            .overlay(RoundedRectangle(cornerRadius: Theme.radiusSM).stroke(border, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: Theme.radiusSM))
            .pressHaptic(configuration.isPressed)
    }
}

/// Form label above a field: 12pt semibold, secondary text, caps (the PWA's global `label`).
struct FieldLabel: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased()).font(Theme.body(Theme.fs13, .semibold)).tracking(0.4).foregroundStyle(Theme.text2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The gold glint: a bright band sweeps across the content every 3.6s (PWA .jh::after / jhSweep).
/// Only ever applied while Jacked is held; the unheld state stays grey and still. Reduce Motion = no sweep.
struct GoldShimmer: ViewModifier {
    var active: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func body(content: Content) -> some View {
        content.overlay {
            if active && !reduceMotion {
                TimelineView(.animation) { tl in
                    GeometryReader { g in
                        let t = tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 3.6) / 3.6
                        let p = min(1, max(0, (t - 0.0) / 0.45))      // sweep during the first 45% of each cycle, then rest
                        LinearGradient(colors: [.clear, Color(hex: 0xFFF6C2).opacity(0.55), .clear], startPoint: .leading, endPoint: .trailing)
                            .frame(width: g.size.width * 0.38)
                            .offset(x: -g.size.width * 0.45 + p * g.size.width * 1.75)
                    }
                    .allowsHitTesting(false)
                }
                .clipped()
                .allowsHitTesting(false)
            }
        }
    }
}
extension View {
    func goldShimmer(_ active: Bool) -> some View { modifier(GoldShimmer(active: active)) }
    /// A PWA-style backdrop for a sheet: while `active`, the page behind is blurred as well as darkened.
    func backdropBlur(_ active: Bool) -> some View {
        blur(radius: active ? 7 : 0).brightness(active ? -0.12 : 0).animation(.easeOut(duration: 0.25), value: active)
    }
}

/// The app's own confirm card (PWA #confirm): dimmed backdrop, centred bg2 card, title, message, stacked buttons.
/// Used instead of the grey system action sheet where a decision should look like the rest of the app.
/// THE centred window (PWA `.mo.ctr .md`, flag f1798182720 12/25: one shared component per popup type): 0.55 dim,
/// sheet fill, 20pt corners, border2 hairline, 24pt padding. ConfirmCard (alerts, confirms, text asks) and the
/// Reorder Exercises window both draw through it; tests/popup-guard.py fails if a window draws its own card.
struct WindowCard<Content: View>: View {
    var maxWidth: CGFloat = 400
    var onBackdrop: (() -> Void)? = nil
    @ViewBuilder var content: () -> Content
    var body: some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea().onTapGesture { onBackdrop?() }
            content()
                .padding(24).frame(maxWidth: maxWidth)
                .background(Theme.sheetBg, in: RoundedRectangle(cornerRadius: Theme.radiusCard))
                .overlay(RoundedRectangle(cornerRadius: Theme.radiusCard).stroke(Theme.border2, lineWidth: 1))
                .padding(.horizontal, 20)
        }
    }
}

struct ConfirmCard<Buttons: View>: View {
    let title: String
    var message: String? = nil
    @ViewBuilder var buttons: () -> Buttons
    var body: some View {
        WindowCard(maxWidth: 340) {
            VStack(spacing: 14) {
                Text(title).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text).multilineTextAlignment(.center)
                if let message { Text(message).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).multilineTextAlignment(.center) }
                VStack(spacing: 8) { buttons() }.padding(.top, 2)
            }
        }
        .transition(.opacity)
    }
}

/// THE tile surface: flat bg3 fill, 14 radius, and the always-on 1px tileEdge drawn inside the shape under the content
/// (PWA .tile: box-shadow inset 0 0 0 1px var(--tile-edge)). Use as .background(TileSurface()).
struct TileSurface: View {
    var body: some View {
        Theme.tileShape.fill(Theme.tileFill)
            .overlay(Theme.tileShape.strokeBorder(Theme.tileEdge, lineWidth: 1))
    }
}
