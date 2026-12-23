import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// Lock Screen banner + Dynamic Island for the whole workout: the current set with its step buttons and
/// check, and the rest countdown while resting. Colours are the app's Theme values (the extension does not
/// link Theme.swift); fonts are the system's, since the bundled Barlow / DM Sans files live in the app target.
private enum C {
    static let accent = Color(red: 0x20 / 255, green: 0xD3 / 255, blue: 0xC2 / 255)
    static let bg2 = Color(red: 0x16 / 255, green: 0x16 / 255, blue: 0x1C / 255)
    static let bg3 = Color(red: 0x1E / 255, green: 0x1E / 255, blue: 0x26 / 255)
    static let text = Color(red: 0xF3 / 255, green: 0xF3 / 255, blue: 0xF8 / 255)
    static let muted = Color(red: 0x70 / 255, green: 0x70 / 255, blue: 0x7F / 255)
    static let onAccent = Color(red: 0x04 / 255, green: 0x14 / 255, blue: 0x0A / 255)
    /// Locked check glyph (12/21 9:17 PM, build 52 "Still not right"): the FILL never changes, only the dark check eases
    /// a little lighter (onAccent at 70% over accent, flattened opaque #0C4D41). Same shape, same teal, same size.
    static let onAccentLocked = Color(red: 0x0C / 255, green: 0x4D / 255, blue: 0x41 / 255)
    /// The check's inside at rest (Mr. Roni 12/22 1:32 PM spec): black, inside a C.accent outline.
    static let checkInside = Color.black
    /// The ripple rings that leave the check mark over the teal fill.
    static let ripple = Color.white
}

/// Type tokens, same scale as Theme.swift (the widget target does not link the app's Theme).
private enum FS {
    static let fs11: CGFloat = 11, fs13: CGFloat = 13, fs16: CGFloat = 16, fs24: CGFloat = 24
}

private typealias S = RestActivityAttributes.ContentState

private func countdown(_ end: Date, size: CGFloat) -> some View {
    // timerInterval needs lower <= upper; an already-finished rest shows 0:00.
    Text(timerInterval: Date.now...max(end, Date.now), countsDown: true)
        .font(.system(size: size, weight: .heavy).monospacedDigit())
        .foregroundStyle(C.accent)
        .multilineTextAlignment(.trailing)
        .lineLimit(1)
}

private func bigStep(_ symbol: String, action: String, inWidget: Bool) -> some View {
    // inWidget: the card holds the raw number, so the press is stepped right here with no app wake (CardStepIntent).
    // Otherwise (hold, distance) it goes through the app as before. Same look either way.
    let label = Image(systemName: symbol).font(.system(size: FS.fs24, weight: .heavy)).foregroundStyle(C.accent)
        .frame(width: 48, height: 34).background(C.bg3, in: RoundedRectangle(cornerRadius: 11, style: .continuous))   // same continuous 11 pt corner as the check (build 52 check)
    // 12/21: ALWAYS the app-side LiveActivityIntent. The widget-process CardStepIntent (12/19) found no activity from
    // inside the extension (Activity.activities is empty there), so a real press changed nothing. The app process owns
    // the activity and updates it with the new ContentState. `inWidget` is kept only so call sites do not change.
    _ = inWidget
    return Button(intent: AdjustSetIntent(action: action)) { label }.buttonStyle(.plain)
}

/// The step lines: big minus far left, big plus far right, and between them the numbers in ONE column
/// (right-aligned, so 44 and 14 line up) with the unit words (lb, reps) in a column just right of them.
/// A Grid shares those two column widths across the lines; the two clear columns either side split the
/// spare width evenly, so the number+unit block stays centred between the buttons. No +5 / +1 chips.
/// Sized so the whole card stays under the 160 pt Lock Screen cap on every iPhone (see the budget below).
private struct StepRow: Identifiable {
    let unit: String, value: String, key: String
    var inWidget = false
    var id: String { key }
}

private struct StepGrid: View {
    let rows: [StepRow]
    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 4) {
            ForEach(rows) { r in
                GridRow {
                    bigStep("minus", action: r.key + "-", inWidget: r.inWidget)
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    // numericText rolls the digits to the new value the moment the app's update lands (it paints the
                    // stepped number first thing, with the haptic). 12/21 (Mr. Roni video, build 48): NO
                    // .invalidatableContent() here any more. It made iOS dim the number from the tap until the intent's
                    // perform() returned, so every press showed a grey number that changed late. Never put it back.
                    Text(r.value).font(.system(size: FS.fs24, weight: .heavy).monospacedDigit()).foregroundColor(C.text)
                        .contentTransition(.numericText())
                        .lineLimit(1).minimumScaleFactor(0.6)
                        .gridColumnAlignment(.trailing)
                    // The invisible 22 pt zero-width space gives the unit cell the number's line height, so the
                    // grid's vertical centring puts "lb" / "reps" on the number's baseline, as before.
                    (Text("\u{200B}").font(.system(size: FS.fs24, weight: .heavy))
                     + Text(r.unit).font(.system(size: FS.fs13, weight: .semibold)).foregroundColor(C.muted))
                        .lineLimit(1).fixedSize()
                        .padding(.leading, r.unit.isEmpty ? 0 : 4)
                        .gridColumnAlignment(.leading)
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    bigStep("plus", action: r.key + "+", inWidget: r.inWidget)
                }
            }
        }
    }
}

/// Weight line stacked above the reps line, then the check as a full-width bar under them.
/// Height budget (Lock Screen, same on every iPhone): 12 pad + 26 header (fits the 24 pt rest timer) + 4 + 34 + 4 + 34 + 4 + 28 check
/// + 12 pad = 158 pt, under Apple's 160 pt cap. Width: everything flexes, the smallest card (iPhone SE,
/// 375 pt screen) still leaves ~200 pt between the buttons. Keep it under 160 when changing anything here.
private struct Controls: View {
    let s: S
    /// Check locked after a press until the next set landed and its animation played (Mr. Roni 12/21). isStale = the
    /// lock's safety cap passed with no unlock update from the app: draw it live again.
    let locked: Bool
    var body: some View {
        if s.allDone {
            Button(intent: FinishWorkoutIntent()) {
                Text("Finish workout").font(.system(size: FS.fs16, weight: .semibold)).foregroundStyle(C.onAccent)
                    .frame(maxWidth: .infinity).frame(height: 40).background(C.accent, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            }.buttonStyle(.plain)
        } else {
            VStack(spacing: 4) {
                // weightText is "135 lb": number big, unit small and muted, like the reps line.
                let w = s.weightText.split(separator: " ", maxSplits: 1).map(String.init)
                let rows: [StepRow] = (s.canWeight ? [StepRow(unit: w.count > 1 ? w[1] : "", value: w.first ?? "", key: "w", inWidget: s.wDisp != nil)] : [])
                    + (s.canReps ? [StepRow(unit: "reps", value: s.repsText, key: "r", inWidget: s.reps != nil)] : [])
                if !rows.isEmpty { StepGrid(rows: rows) }
                if !s.canWeight && !s.canReps {
                    Text([s.weightText, s.repsText].filter { !$0.isEmpty }.joined(separator: " \u{00D7} "))
                        .font(.system(size: FS.fs24, weight: .heavy).monospacedDigit()).foregroundStyle(C.text)
                }
                // 12/22 (build 57, "not immediate", "no animation"): the check is a Toggle, not a Button. iOS flips an
                // interactive widget Toggle's isOn the moment it is touched, in the card itself, before the intent runs and
                // without waiting for the app to wake. So the teal fill, the ripple and the dot flight play on touch.
                // isOn = the app's one-press lock (checkLocked): it stays filled while locked and goes back to the outlined
                // rest look when the app unlocks it (or the lock cap makes the card stale). No .disabled, no dark sweep.
                // 12/22 1:32 PM (Mr. Roni: "must NOT be pressable" during the animation): while locked, a clear button
                // sits on top of the Toggle and swallows the touch (CheckLockedIntent does nothing), so a press while
                // locked never flips the Toggle back to the rest look, never buzzes and never reaches the app.
                ZStack {
                    Toggle(isOn: locked, intent: CompleteSetIntent()) { Text("Log set") }
                        .toggleStyle(CheckToggleStyle(s: s))
                    if locked {
                        Button(intent: CheckLockedIntent()) {
                            Color.clear.frame(maxWidth: .infinity).frame(height: Lock.checkH)
                                .contentShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .accessibilityHidden(true)
                    }
                }
            }
        }
    }
}

/// The check, Mr. Roni's exact spec (12/22 1:32 PM, screen recording of build 61):
/// - rest: OUTLINED in the accent teal (C.accent #20D3C2), BLACK inside, teal check mark.
/// - tap: it FILLS with that same teal (a teal disc grows out of the check mark to the corners; the mark stays teal, its dark rim draws it on the fill),
///   no green and no other shade.
/// - AT THE SAME TIME (12/22 1:48 PM, one motion, not one after the other): a ripple (two rings) leaves the check
///   mark and runs out past the bar's ends, and the dot flies out of the check mark to its slot in the set dots, top
///   right. Fill, splash and dot all start on the touch (SetDoneFX.splashDelay = 0).
/// - then, when the app unlocks it (CheckLock.hold after the next set landed), only the inside dims back to black: the
///   teal outline and the teal check mark stay put, fully visible, the whole time (12/22 2:13 + 2:18 PM). The mark is
///   teal in every state (dark rim on the fill), so no color ever flips on it. Same 11 pt continuous shape in
///   every state, the outline never changes, nothing dark wipes across.
/// Drawn from the Toggle's own isOn, so it plays on touch with no app round trip.
private struct CheckToggleStyle: ToggleStyle {
    let s: S
    func makeBody(configuration: Configuration) -> some View {
        let on = configuration.isOn
        let shape = RoundedRectangle(cornerRadius: 11, style: .continuous)
        return GeometryReader { g in
            let to = dotTarget(rowWidth: g.size.width)
            // Wide enough that the ring at rest size is wholly outside the bar (past the half-diagonal), so the ripple
            // runs out through the bar's ends and is gone; drawn nowhere in the still (locked) frame.
            let ringD = (g.size.width * g.size.width + g.size.height * g.size.height).squareRoot() + 24
            ZStack {
                C.checkInside
                // Fill: teal disc from the check mark out past the corners. Going back to rest it fades as a whole
                // (the disc only shrinks back once it is invisible), so the black never wipes in from one side.
                Circle().fill(C.accent)
                    .frame(width: 28, height: 28)
                    .scaleEffect(on ? max(2, g.size.width / 14) : 0.01)
                    .animation(on ? .easeOut(duration: SetDoneFX.flood) : .linear(duration: 0.01).delay(SetDoneFX.unfill + 0.05), value: on)
                    .opacity(on ? 1 : 0)
                    .animation(on ? .linear(duration: 0.01) : .easeOut(duration: SetDoneFX.unfill), value: on)
                // Ripple: rings born on the check mark on the touch (with the fill and the dot), then out through the ends.
                // (The animation sits on a wrapper that is always there, so it drives each ring's insertion.)
                // Round 3 (12/22, his phone recording of build 63): the rings were a scale TRANSITION, which scales the
                // stroke too, so each ring started 0.1 pt thin and was still under 1 pt while it crossed the bar: no
                // splash showed on his phone at all. Now the ring's SIZE animates (like the fill disc, which does
                // play on his phone) on the same isOn flip, so the line stays a solid 2.5 pt from the check mark out.
                // Going back to rest it vanishes at once (no animation), so it never shrinks back across the bar.
                ForEach(0..<SetDoneFX.rings, id: \.self) { k in
                    let ring = on ? ringD : CGFloat(SetDoneFX.ringStart)
                    Circle().strokeBorder(C.ripple.opacity(0.85), lineWidth: CGFloat(SetDoneFX.ringLine) / 2)
                        .frame(width: ring, height: ring)
                        .opacity(on ? 1 : 0)
                        .animation(on ? .easeOut(duration: SetDoneFX.ring).delay(SetDoneFX.splashDelay + Double(k) * SetDoneFX.ringGap) : nil,
                                   value: on)
                }
                // ONE teal check mark in every state (Mr. Roni 12/22 2:13 PM + 2:18 PM: "keep the check mark teal the
                // whole time, no color flip on the check"; during the fade "only the INSIDE fill fades to black, the teal
                // outline and the teal check mark stay fully visible and unchanged"). It used to be a dark mark on the
                // fill that swapped to the teal one: the first swap (b56fc6f) put a teal mark on the still-teal fill, so
                // the check vanished at the start of the fade and only reappeared as the fill dimmed. Now the mark is
                // always teal with a thin dark rim (the same trick as the flying dot): on the teal fill the rim draws
                // it, on the black inside the rim melts into the black. No color ever changes on the check, so the fade
                // is the fill alone. The touch keeps its pop.
                CheckGlyph()
                    .scaleEffect(on ? 1.25 : 1)
                    // Pop on the touch. Going back to rest the mark holds its size through the whole fade and only
                    // settles once the inside is black, so nothing on the check moves while the fill dims.
                    .animation(on ? .spring(response: SetDoneFX.checkPop, dampingFraction: 0.45)
                                  : .easeOut(duration: 0.2).delay(SetDoneFX.unfill + 0.05), value: on)
                // 12/22 2:05 PM (round 3, Mr. Roni's phone recording of build 63): the glyph used to be keyed to the set
                // (.id(fxKey)) with its own pop-in transition. fxKey only changes when the APP's update lands, which on
                // his phone was 785 ms after the touch (fill at 1.933 s, dot leaving at 1.967 s, check torn down and
                // popped back in 2.717 to 3.133 s), so the check animated well after the dot. The check now has ONE
                // animation, the crossfade + pop above, driven by the Toggle's isOn on the same touch tick as the fill,
                // the ripple and the dot. Never key it to fxKey (or any app-side state) again.
            }
            .frame(width: g.size.width, height: g.size.height)
            .clipShape(shape)
            // The teal outline: the same in every state (at rest it is the button's edge, filled it melts into the fill).
            .overlay { shape.strokeBorder(C.accent, lineWidth: 1.5) }
            .overlay {
                // The dot leaves the check mark for the top right (its slot in the dot row) on the touch, with the splash.
                // A thin dark rim keeps it visible while it crosses the teal fill (so it reads as coming out of the
                // check mark); on the dark header the rim disappears. Only until
                // the app's update lands (checkLocked on the card): then the real dot fills that slot and this one fades,
                // so it never sits on the NEXT empty slot after setsDone went up (render check 12/22).
                if on && s.checkLocked != true && s.setCount >= 1 && s.setCount <= 10 && !s.allDone {
                    let d: CGFloat = s.setCount > 6 ? 5 : 7
                    Circle().fill(C.accent).frame(width: d, height: d)
                        .background(Circle().fill(C.onAccent).frame(width: d + 2, height: d + 2))
                        .offset(x: to.width, y: to.height)
                        .transition(.asymmetric(
                            insertion: AnyTransition.scale(scale: 1.6).combined(with: .offset(x: -to.width, y: -to.height))
                                // fades in fast as it leaves (12/22: seen on the check mark from the first frames, with the splash)
                                .combined(with: AnyTransition.opacity.animation(.easeOut(duration: SetDoneFX.dotFadeIn))),
                            removal: .opacity))
                }
            }
            .animation(.spring(response: SetDoneFX.dotResponse, dampingFraction: SetDoneFX.dotDamping)
                .delay(SetDoneFX.splashDelay), value: on)
        }
        .frame(maxWidth: .infinity).frame(height: Lock.checkH)
        .contentShape(shape)
    }

    /// From the check's centre to the slot the newly logged dot takes in the header (dot index setsDone). The check bar
    /// is as wide as the header row, so its width is the row width ProgressDots measures.
    private func dotTarget(rowWidth: CGFloat) -> CGSize {
        let count = s.setCount, dot: CGFloat = count > 6 ? 5 : 7, gap: CGFloat = count > 6 ? 3 : 5
        let i = min(max(s.setsDone, 0), max(count - 1, 0))
        let dotMidX = -(CGFloat(count - 1 - i) * (dot + gap) + dot / 2)
        let fromEnd = checkFromDotsEnd(s, rowWidth: rowWidth)
        return CGSize(width: dotMidX - fromEnd.width, height: -fromEnd.height)
    }
}

private func headerSub(_ s: S) -> some View {
    // Lock-in C, step 3: "Set N of M" rolls up to the next number (value-aware, so it rolls upward as N grows).
    // 12/19: no delay, the number lands with the update; the set-done animation plays around it.
    Text(s.allDone ? "Workout complete" : "Set \(s.setNo) of \(s.setCount)")
        .font(.system(size: FS.fs13, weight: .semibold)).foregroundStyle(C.muted).lineLimit(1)
        .contentTransition(.numericText(value: Double(s.setNo)))
        // No .invalidatableContent() (12/21): it greyed "Set N of M" for as long as the check press was in flight.
        .animation(.easeOut(duration: 0.35), value: s.setNo)
}

/// Lock-in animation C (Mr. Roni picked it 12/15): one dot per set of the current exercise in the header, the
/// logged ones filled. When a set is logged the new filled dot is inserted at 1.6x exactly on the centre of the
/// check (the checkmark glyph sits in the middle of the full-width check bar) and springs up into its slot.
/// Only drawn for 1 to 10 sets. 7 pt dots, 5 pt gaps up to 6 sets (4 sets = 43 pt); 5 pt dots, 3 pt gaps from 7 sets
/// (10 sets = 77 pt, was 115) so a long name still reads on the iPhone SE (12/16 render: "Inc..." at 10 sets).
/// 12/16 fix (his flag: "fly up from the exact center of the checkmark, not from its left side"): the start
/// point was a fixed 110 pt left / 100 pt down, so it only matched one card width. It is now worked out from the
/// real header row width (measured), so it is the check's centre on every iPhone, and the scale is applied
/// under the offset so the 1.6x pop no longer stretches the travel distance.
private enum Lock {
    static let restW: CGFloat = FS.fs24 * 3.3, rowGap: CGFloat = 8, headerH: CGFloat = 26, vGap: CGFloat = 4
    static let stepH: CGFloat = 34, stepGap: CGFloat = 4, plainLineH: CGFloat = 24, checkH: CGFloat = 28
}

/// From the dot row's trailing end (vertical middle of the header) to the centre of the check bar.
/// Mirrors the card layout: the dots sit flush right of the header row (left of the rest timer when it shows),
/// the check bar is full width, under the step lines (34 pt each, 4 pt apart) or the plain "w x r" line.
private func checkFromDotsEnd(_ s: S, rowWidth: CGFloat) -> CGSize {
    let trailing = s.endsAt != nil ? Lock.restW + Lock.rowGap : 0
    let lines = (s.canWeight ? 1 : 0) + (s.canReps ? 1 : 0)
    let stepsH = lines > 0 ? CGFloat(lines) * Lock.stepH + CGFloat(lines - 1) * Lock.stepGap : Lock.plainLineH
    let checkMidY = Lock.headerH + Lock.vGap + stepsH + Lock.stepGap + Lock.checkH / 2
    return CGSize(width: trailing - rowWidth / 2, height: checkMidY - Lock.headerH / 2)
}

private struct ProgressDots: View {
    let done: Int, count: Int
    /// checkFromDotsEnd for this card (zero = no fly-in).
    var checkFromEnd: CGSize = .zero
    var dot: CGFloat { count > 6 ? 5 : 7 }
    var gap: CGFloat { count > 6 ? 3 : 5 }
    /// Offset that puts dot i's centre on the check's centre.
    func flyStart(_ i: Int) -> CGSize {
        let dotMidX = -(CGFloat(count - 1 - i) * (dot + gap) + dot / 2)
        return CGSize(width: checkFromEnd.width - dotMidX, height: checkFromEnd.height)
    }
    var body: some View {
        HStack(spacing: gap) {
            ForEach(0..<count, id: \.self) { i in
                ZStack {
                    Circle().fill(C.accent.opacity(0.25))
                    if i < done {
                        // Scale first, offset last (combined applies the second one outermost), so the
                        // offset is not multiplied by the 1.6x and the dot starts dead on the check's centre.
                        Circle().fill(C.accent)
                            // 12/22: the check's Toggle already flew a dot here on touch; the logged dot (app update, ~0.8 s
                            // later on his phone) only crossfades with it in place: no second pop at the slot (round 3).
                            .transition(.opacity)
                    }
                }
                .frame(width: dot, height: dot)
            }
        }
        .animation(.spring(response: SetDoneFX.dotResponse, dampingFraction: SetDoneFX.dotDamping), value: done)
        .fixedSize()
    }
}

@ViewBuilder private func progressDots(_ s: S, rowWidth: CGFloat) -> some View {
    if s.setCount >= 1 && s.setCount <= 10 {
        // A new exercise gets a fresh row (no fly-in replay of its already logged sets).
        ProgressDots(done: s.allDone ? s.setCount : min(s.setsDone, s.setCount), count: s.setCount,
                     checkFromEnd: s.allDone ? .zero : checkFromDotsEnd(s, rowWidth: rowWidth))
            .id(s.exercise)
            .layoutPriority(1)
    }
}

/// Lock Screen: one line, exercise name (truncates first on narrow phones) then "Set N of M" (never truncates).
/// Dynamic Island leading region is narrow, so there the two parts stack.
@ViewBuilder private func header(_ s: S, size: CGFloat = FS.fs16, stacked: Bool = false) -> some View {
    if stacked {
        VStack(alignment: .leading, spacing: 1) {
            Text(s.exercise).font(.system(size: size, weight: .bold)).foregroundStyle(C.text).lineLimit(1)
            headerSub(s)
        }
    } else {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(s.exercise).font(.system(size: size, weight: .bold)).foregroundStyle(C.text).lineLimit(1)
            headerSub(s).fixedSize().layoutPriority(1)
        }
    }
}

/// The rest countdown, fixed width so Text(timerInterval:) cannot grab the whole row ("59:59" at 22 pt fits).
private func restBlock(_ end: Date, size: CGFloat) -> some View {
    countdown(end, size: size).frame(width: size * 3.3, alignment: .trailing)
}

/// The check mark: teal, with a thin dark rim so it reads on the teal fill too (12/22 2:18 PM: the mark stays teal
/// in every state). The rim is eight dark copies nudged 1 pt around it; on the black inside they are invisible.
private struct CheckGlyph: View {
    var body: some View {
        let mark = Image(systemName: "checkmark").font(.system(size: FS.fs16, weight: .heavy))
        ZStack {
            ForEach(0..<8, id: \.self) { k in
                let a = Double(k) * .pi / 4
                mark.foregroundStyle(C.onAccent).offset(x: 1.2 * cos(a), y: 1.2 * sin(a))
            }
            mark.foregroundStyle(C.accent)
        }
    }
}

/// The rest end to draw. The app sets the card's staleDate to the rest end, so iOS redraws the card on its own
/// right when the rest runs out (isStale turns true) even if the app is asleep and cannot send an update:
/// the countdown then drops off at once instead of sitting on 0:00 until the next button press.
private func restEnd(_ ctx: ActivityViewContext<RestActivityAttributes>) -> Date? {
    guard let end = ctx.state.endsAt else { return nil }
    return ctx.isStale && end <= Date.now ? nil : end
}

#if DEBUG
/// PROBE (Dev only): tiny label inside the existing 26 pt header row, so the card height does not change.
/// 12/23: while the extension's probe note is on the card (a few seconds) the label reads e.g. "sees 1" instead.
private struct ProbeButton: View {
    var note: String? = nil
    var body: some View {
        Button(intent: LiveActivityProbeIntent()) {
            Text(note ?? "probe").font(.system(size: 10, weight: .medium)).foregroundStyle(note == nil ? C.muted : C.accent)
                .lineLimit(1)
                .padding(.horizontal, 6).frame(height: 18)
                .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(C.muted, lineWidth: 1))
        }.buttonStyle(.plain)
    }
}
#endif

struct RestLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestActivityAttributes.self) { ctx in
            VStack(spacing: 6) {
                // GeometryReader only to know the row width, so the new dot can start on the check's centre.
                GeometryReader { g in
                    HStack(alignment: .center, spacing: Lock.rowGap) {
                        header(ctx.state)
                        Spacer(minLength: 0)
                        progressDots(ctx.state, rowWidth: g.size.width)
                        #if DEBUG
                        ProbeButton(note: ctx.state.probeNote)   // PROBE (Dev only)
                        #endif
                        if let end = restEnd(ctx) { restBlock(end, size: FS.fs24) }
                    }
                    .frame(width: g.size.width, height: Lock.headerH)
                }
                .frame(height: Lock.headerH)
                Controls(s: ctx.state, locked: ctx.state.checkLocked == true && !ctx.isStale)
                    .zIndex(1)   // the check's flying dot crosses the header: draw it on top
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .activityBackgroundTint(C.bg2)
            .activitySystemActionForegroundColor(C.accent)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { header(ctx.state, size: FS.fs13, stacked: true).padding(.leading, 4) }
                DynamicIslandExpandedRegion(.trailing) {
                    if let end = restEnd(ctx) { restBlock(end, size: FS.fs24).padding(.trailing, 4) }
                }
                DynamicIslandExpandedRegion(.bottom) { Controls(s: ctx.state, locked: ctx.state.checkLocked == true && !ctx.isStale) }
            } compactLeading: {
                Text(ctx.state.allDone ? "DONE" : "\(ctx.state.setNo)/\(ctx.state.setCount)")
                    .font(.system(size: FS.fs13, weight: .semibold).monospacedDigit()).foregroundStyle(C.accent)
            } compactTrailing: {
                if let end = restEnd(ctx) { countdown(end, size: FS.fs13).frame(width: 44) }
                else { Image(systemName: "checkmark").foregroundStyle(C.accent) }
            } minimal: {
                if let end = restEnd(ctx) { countdown(end, size: FS.fs11).frame(width: 36) }
                else { Image(systemName: "dumbbell.fill").foregroundStyle(C.accent) }
            }
            .keylineTint(C.accent)
        }
    }
}
