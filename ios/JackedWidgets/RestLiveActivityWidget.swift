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
}

private func bigStep(_ symbol: String, action: String) -> some View {
    Button(intent: AdjustSetIntent(action: action)) {
        Image(systemName: symbol).font(.system(size: 20, weight: .black)).foregroundStyle(C.text)
            .frame(width: 52, height: 40).background(C.bg3, in: RoundedRectangle(cornerRadius: 11))
    }.buttonStyle(.plain)
}

/// One line: big minus far left, the value and its label centred, big plus far right. No +5 / +1 chips.
private struct StepLine: View {
    let label: String, value: String, key: String, enabled: Bool
    var body: some View {
        if enabled {
            HStack(spacing: 0) {
                bigStep("minus", action: key + "-")
                Spacer(minLength: 0)
                VStack(spacing: 0) {
                    Text(value).font(.system(size: 20, weight: .black).monospacedDigit()).foregroundStyle(C.text).lineLimit(1).minimumScaleFactor(0.6)
                    Text(label).font(.system(size: 9, weight: .bold)).tracking(0.5).foregroundStyle(C.muted)
                }
                Spacer(minLength: 0)
                bigStep("plus", action: key + "+")
            }
        }
    }
}

/// Weight line stacked above the reps line, then the check as a full-width bar under them.
private struct Controls: View {
    let s: S
    var body: some View {
        if s.allDone {
            Button(intent: FinishWorkoutIntent()) {
                Text("Finish workout").font(.system(size: 16, weight: .black)).foregroundStyle(Color.black)
                    .frame(maxWidth: .infinity).frame(height: 44).background(C.accent, in: RoundedRectangle(cornerRadius: 11))
            }.buttonStyle(.plain)
        } else {
            VStack(spacing: 8) {
                StepLine(label: "WEIGHT", value: s.weightText, key: "w", enabled: s.canWeight)
                StepLine(label: "REPS", value: s.repsText, key: "r", enabled: s.canReps)
                if !s.canWeight && !s.canReps {
                    Text([s.weightText, s.repsText].filter { !$0.isEmpty }.joined(separator: " \u{00D7} "))
                        .font(.system(size: 20, weight: .black).monospacedDigit()).foregroundStyle(C.text)
                }
                Button(intent: CompleteSetIntent()) {
                    Image(systemName: "checkmark").font(.system(size: 18, weight: .black)).foregroundStyle(Color.black)
                        .frame(maxWidth: .infinity).frame(height: 40).background(C.accent, in: RoundedRectangle(cornerRadius: 11))
                }.buttonStyle(.plain)
            }
        }
    }
}

private func header(_ s: S, size: CGFloat = 16) -> some View {
    VStack(alignment: .leading, spacing: 1) {
        Text(s.exercise).font(.system(size: size, weight: .bold)).foregroundStyle(C.text).lineLimit(1)
        Text(s.allDone ? "Workout complete" : "Set \(s.setNo) of \(s.setCount)")
            .font(.system(size: 12, weight: .semibold)).foregroundStyle(C.muted)
    }
}

private func restBlock(_ end: Date, size: CGFloat) -> some View {
    VStack(alignment: .trailing, spacing: 0) {
        Text("REST").font(.system(size: 10, weight: .bold)).tracking(0.6).foregroundStyle(C.muted)
        countdown(end, size: size)
    }
}

struct RestLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestActivityAttributes.self) { ctx in
            VStack(spacing: 10) {
                HStack(alignment: .center) {
                    header(ctx.state)
                    Spacer()
                    if let end = ctx.state.endsAt { restBlock(end, size: 34) }
                }
                Controls(s: ctx.state)
            }
            .padding(.horizontal, 16).padding(.vertical, 12)
            .activityBackgroundTint(C.bg2)
            .activitySystemActionForegroundColor(C.accent)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { header(ctx.state, size: 14).padding(.leading, 4) }
                DynamicIslandExpandedRegion(.trailing) {
                    if let end = ctx.state.endsAt { restBlock(end, size: 26).padding(.trailing, 4) }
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
