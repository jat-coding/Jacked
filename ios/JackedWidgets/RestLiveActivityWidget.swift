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
}

private typealias S = RestActivityAttributes.ContentState

private func countdown(_ end: Date, size: CGFloat) -> some View {
    // timerInterval needs lower <= upper; an already-finished rest shows 0:00.
    Text(timerInterval: Date.now...max(end, Date.now), countsDown: true)
        .font(.system(size: size, weight: .black).monospacedDigit())
        .foregroundStyle(C.accent)
        .multilineTextAlignment(.trailing)
        .lineLimit(1)
}

private func bigStep(_ symbol: String, action: String) -> some View {
    Button(intent: AdjustSetIntent(action: action)) {
        Image(systemName: symbol).font(.system(size: 20, weight: .black)).foregroundStyle(C.accent)
            .frame(width: 48, height: 34).background(C.bg3, in: RoundedRectangle(cornerRadius: 11))
    }.buttonStyle(.plain)
}

/// The step lines: big minus far left, big plus far right, and between them the numbers in ONE column
/// (right-aligned, so 44 and 14 line up) with the unit words (lb, reps) in a column just right of them.
/// A Grid shares those two column widths across the lines; the two clear columns either side split the
/// spare width evenly, so the number+unit block stays centred between the buttons. No +5 / +1 chips.
/// Sized so the whole card stays under the 160 pt Lock Screen cap on every iPhone (see the budget below).
private struct StepRow: Identifiable {
    let unit: String, value: String, key: String
    var id: String { key }
}

private struct StepGrid: View {
    let rows: [StepRow]
    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 4) {
            ForEach(rows) { r in
                GridRow {
                    bigStep("minus", action: r.key + "-")
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    // Reacts on the tap itself: invalidatableContent makes iOS dim/shimmer the number the moment a
                    // button is pressed, before the app has even woken up, and numericText rolls the digits to the
                    // new value when it lands. The wake-up + redraw wait is iOS's; this is what the card can show meanwhile.
                    Text(r.value).font(.system(size: 22, weight: .black).monospacedDigit()).foregroundColor(C.text)
                        .contentTransition(.numericText())
                        .invalidatableContent()
                        .lineLimit(1).minimumScaleFactor(0.6)
                        .gridColumnAlignment(.trailing)
                    // The invisible 22 pt zero-width space gives the unit cell the number's line height, so the
                    // grid's vertical centring puts "lb" / "reps" on the number's baseline, as before.
                    (Text("\u{200B}").font(.system(size: 22, weight: .black))
                     + Text(r.unit).font(.system(size: 12, weight: .bold)).foregroundColor(C.muted))
                        .lineLimit(1).fixedSize()
                        .padding(.leading, r.unit.isEmpty ? 0 : 4)
                        .gridColumnAlignment(.leading)
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    bigStep("plus", action: r.key + "+")
                }
            }
        }
    }
}

/// Weight line stacked above the reps line, then the check as a full-width bar under them.
/// Height budget (Lock Screen, same on every iPhone): 12 pad + 22 header + 6 + 34 + 4 + 34 + 4 + 28 check
/// + 12 pad = 156 pt, under Apple's 160 pt cap. Width: everything flexes, the smallest card (iPhone SE,
/// 375 pt screen) still leaves ~200 pt between the buttons. Keep it under 160 when changing anything here.
private struct Controls: View {
    let s: S
    var body: some View {
        if s.allDone {
            Button(intent: FinishWorkoutIntent()) {
                Text("Finish workout").font(.system(size: 16, weight: .black)).foregroundStyle(Color.black)
                    .frame(maxWidth: .infinity).frame(height: 40).background(C.accent, in: RoundedRectangle(cornerRadius: 11))
            }.buttonStyle(.plain)
        } else {
            VStack(spacing: 4) {
                // weightText is "135 lb": number big, unit small and muted, like the reps line.
                let w = s.weightText.split(separator: " ", maxSplits: 1).map(String.init)
                let rows: [StepRow] = (s.canWeight ? [StepRow(unit: w.count > 1 ? w[1] : "", value: w.first ?? "", key: "w")] : [])
                    + (s.canReps ? [StepRow(unit: "reps", value: s.repsText, key: "r")] : [])
                if !rows.isEmpty { StepGrid(rows: rows) }
                if !s.canWeight && !s.canReps {
                    Text([s.weightText, s.repsText].filter { !$0.isEmpty }.joined(separator: " \u{00D7} "))
                        .font(.system(size: 20, weight: .black).monospacedDigit()).foregroundStyle(C.text)
                }
                Button(intent: CompleteSetIntent()) {
                    // Lock-in C, step 1: the check pops. A new id per logged set re-inserts the mark, so it springs in
                    // from 1.4x when the card gets the next set (setsDone went up).
                    Image(systemName: "checkmark").font(.system(size: 18, weight: .black)).foregroundStyle(Color.black)
                        .id(s.setsDone)
                        .transition(.asymmetric(insertion: .scale(scale: 1.4).combined(with: .opacity), removal: .opacity))
                        .frame(maxWidth: .infinity).frame(height: 28).background(C.accent, in: RoundedRectangle(cornerRadius: 11))
                        .animation(.spring(response: 0.35, dampingFraction: 0.5), value: s.setsDone)
                }.buttonStyle(.plain)
            }
        }
    }
}

private func headerSub(_ s: S) -> some View {
    // Lock-in C, step 3: "Set N of M" rolls up to the next number (value-aware, so it rolls upward as N grows).
    Text(s.allDone ? "Workout complete" : "Set \(s.setNo) of \(s.setCount)")
        .font(.system(size: 12, weight: .semibold)).foregroundStyle(C.muted).lineLimit(1)
        .contentTransition(.numericText(value: Double(s.setNo)))
        .invalidatableContent()
        .animation(.easeOut(duration: 0.35).delay(0.3), value: s.setNo)
}

/// Lock-in animation C (Mr. Roni picked it 12/15): one dot per set of the current exercise in the header, the
/// logged ones filled. When a set is logged the new filled dot is inserted far below and to the left, where the
/// check is, at 1.6x, and springs up into its slot (the dot "flies up" from the check and lands with a bounce).
/// Only drawn for 1 to 10 sets. 7 pt dots, 5 pt gaps up to 6 sets (4 sets = 43 pt); 5 pt dots, 3 pt gaps from 7 sets
/// (10 sets = 77 pt, was 115) so a long name still reads on the iPhone SE (12/16 render: "Inc..." at 10 sets).
private struct ProgressDots: View {
    let done: Int, count: Int
    var body: some View {
        let dot: CGFloat = count > 6 ? 5 : 7, gap: CGFloat = count > 6 ? 3 : 5
        HStack(spacing: gap) {
            ForEach(0..<count, id: \.self) { i in
                ZStack {
                    Circle().fill(C.accent.opacity(0.25))
                    if i < done {
                        Circle().fill(C.accent)
                            .transition(.asymmetric(
                                insertion: .offset(x: -(110 - CGFloat(count - 1 - i) * (dot + gap)), y: 100)
                                    .combined(with: .scale(scale: 1.6)),
                                removal: .opacity))
                    }
                }
                .frame(width: dot, height: dot)
            }
        }
        .animation(.spring(response: 0.45, dampingFraction: 0.55).delay(0.1), value: done)
        .fixedSize()
    }
}

@ViewBuilder private func progressDots(_ s: S) -> some View {
    if s.setCount >= 1 && s.setCount <= 10 {
        // A new exercise gets a fresh row (no fly-in replay of its already logged sets).
        ProgressDots(done: s.allDone ? s.setCount : min(s.setsDone, s.setCount), count: s.setCount)
            .id(s.exercise)
            .layoutPriority(1)
    }
}

/// Lock Screen: one line, exercise name (truncates first on narrow phones) then "Set N of M" (never truncates).
/// Dynamic Island leading region is narrow, so there the two parts stack.
@ViewBuilder private func header(_ s: S, size: CGFloat = 15, stacked: Bool = false) -> some View {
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

struct RestLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestActivityAttributes.self) { ctx in
            VStack(spacing: 6) {
                HStack(alignment: .center, spacing: 8) {
                    header(ctx.state)
                    Spacer(minLength: 0)
                    progressDots(ctx.state)
                    if let end = ctx.state.endsAt { restBlock(end, size: 22) }
                }
                .frame(height: 22)
                Controls(s: ctx.state)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .activityBackgroundTint(C.bg2)
            .activitySystemActionForegroundColor(C.accent)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { header(ctx.state, size: 14, stacked: true).padding(.leading, 4) }
                DynamicIslandExpandedRegion(.trailing) {
                    if let end = ctx.state.endsAt { restBlock(end, size: 20).padding(.trailing, 4) }
                }
                DynamicIslandExpandedRegion(.bottom) { Controls(s: ctx.state) }
            } compactLeading: {
                Text(ctx.state.allDone ? "DONE" : "\(ctx.state.setNo)/\(ctx.state.setCount)")
                    .font(.system(size: 12, weight: .bold).monospacedDigit()).foregroundStyle(C.accent)
            } compactTrailing: {
                if let end = ctx.state.endsAt { countdown(end, size: 13).frame(width: 44) }
                else { Image(systemName: "checkmark").foregroundStyle(C.accent) }
            } minimal: {
                if let end = ctx.state.endsAt { countdown(end, size: 11).frame(width: 36) }
                else { Image(systemName: "dumbbell.fill").foregroundStyle(C.accent) }
            }
            .keylineTint(C.accent)
        }
    }
}
