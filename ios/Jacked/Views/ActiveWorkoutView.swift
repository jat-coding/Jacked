import SwiftUI

/// The PWA's #page-active: running clock, exercise cards with set rows (weight / reps / done),
/// the rest bar, the plate calculator, add exercise, cancel and finish.
struct ActiveWorkoutView: View {
    @ObservedObject var live: WorkoutLive
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var showAdd = false
    @State private var confirmFinish = false
    @State private var confirmCancel = false
    @State private var finishing = false
    @State private var showPlates = false   // plate calculator, opened from the stats card (Mr. Roni flag 12/18)
    @State private var finishPhase = 0   // reel: 0 idle, 1 bar filling, 2 tick, then the save commits
    /// Option B (Mr. Roni pick 12/19): the stats strip is pinned on the header's bottom line the whole workout.
    private var miniShown: Bool { shown != nil }
    /// Mr. Roni 12/21 "The window closes twice when you cancel a workout": Cancel / Finish / auto-finish set session.active
    /// to nil a beat BEFORE the sheet slides away, so the workout emptied inside the sheet (close 1, a blank panel since
    /// f1797908473) and then the sheet slid down (close 2). The sheet now keeps drawing the last workout it showed until
    /// it is gone, so the only close he sees is the one slide down. Input is off once the workout has ended.
    @State private var lastShown: ActiveWorkout?
    private var shown: ActiveWorkout? { session.active ?? lastShown }
    @State private var plateTarget: PlateTarget?   // the lift in progress when the strip's plates button was tapped
    @State private var topInset: CGFloat = 0        // nav-bar height the scroll view extends under (0 if its frame starts below the bar)

    var body: some View {
        let _ = Perf.hit("ActiveWorkoutView")
        let settings = store.backup.settings
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if let a = shown {
                        // No big stats card any more (option B, 12/19): the pinned strip under the header carries them.
                        // Superset picking: the card the button was pressed on, and the cards already in its superset.
                        let pickSrc = session.pairFrom.flatMap { u in a.exercises.firstIndex { $0.uid == u } }
                        let pickBlock = pickSrc.map { WorkoutSession.supersetBlock(a.exercises, $0) }
                        ForEach(Array(a.exercises.enumerated()), id: \.element.uid) { ei, ex in
                            ExerciseCard(ei: ei, ex: ex, settings: settings,
                                         linkedAbove: ei > 0 && ex.supersetId != nil && a.exercises[ei - 1].supersetId == ex.supersetId,
                                         linkedBelow: ei + 1 < a.exercises.count && ex.supersetId != nil && a.exercises[ei + 1].supersetId == ex.supersetId,
                                         hasPrev: ei > 0, hasNext: ei + 1 < a.exercises.count,
                                         canSuperset: WorkoutSession.supersetBlock(a.exercises, ei).count < a.exercises.count,
                                         pick: pickSrc == nil ? .off : ei == pickSrc ? .source : pickBlock!.contains(ei) ? .member : .target).equatable()
                        }
                        if a.exercises.isEmpty {
                            Text("No exercises yet. Add one to start logging.")
                                .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).padding(.vertical, 30)
                        }
                    }
                    // web: centred inline button "+ Add Exercise" (padding 10/18), not a full width bar
                    Button { showAdd = true } label: { Text("+ Add Exercise").padding(.horizontal, 18) }
                        .buttonStyle(GhostButtonStyle())
                        .fixedSize()
                        .frame(maxWidth: .infinity)
                        .padding(.top, 16).padding(.bottom, 8)
                    Color.clear.frame(height: 120)   // web has no bottom Cancel button; the header X cancels
                }
                .padding(.horizontal, 16).padding(.top, 8 + LiveMiniBar.height)   // first card starts below the pinned strip
            }
            .coordinateSpace(name: "awScroll")
            .scrollDismissesKeyboard(.interactively)
            .background(Theme.sheetBg.ignoresSafeArea())   // one colour with the header strip: no black behind the scroll
            // wMini: once the big lifted / sets tile scrolls off the top, a slim bar keeps the two numbers in view.
            // The scroll space's origin is the top of the scroll view, which sits UNDER the nav bar, so "scrolled off"
            // means the tile's bottom passed the nav bar's bottom edge (topInset), not 0; the bar is pushed down by it too.
            .overlay(alignment: .top) {
                GeometryReader { g in
                    Color.clear.onAppear { topInset = g.safeAreaInsets.top }
                        .onChange(of: g.safeAreaInsets.top) { _, v in topInset = v }
                }.allowsHitTesting(false)
            }
            .animation(.easeOut(duration: 0.15), value: miniShown)
            .overlay(alignment: .top) {
                // PWA .wmini (mockup A): full-width strip attached directly under the header.
                if miniShown {   // not mounted while hidden: no per-set recompute of the totals
                    LiveMiniBar(workout: shown, settings: settings, bw: jsNum(store.backup.raw["jk_bw"])) {
                        plateTarget = session.active.flatMap { PlateTarget.current($0, raw: store.backup.raw, settings: settings) }
                        showPlates = true
                    }
                        // flush under the header: no side inset, no gap (overlay already starts at the nav bar's bottom edge)
                        .transition(.opacity.combined(with: .offset(y: -6)))
                }
            }
            // PWA .ab border-bottom: 1px --border2 under the header.
            // The global UINavigationBarAppearance (pure black) beats toolbarBackground(color), so this bar's own
            // fill is drawn here instead: the system bar background is hidden and this strip (rgba(10,10,11,.96) =
            // sampled 10,10,11) covers the nav bar's height, with the 1px --border2 line at its bottom edge.
            .overlay(alignment: .top) {
                Theme.sheetBg.frame(height: topInset)
                    .overlay(alignment: .bottom) { Rectangle().fill(Theme.border2).frame(height: 1).opacity(miniShown ? 0 : 1) }
                    .offset(y: -topInset)
                    .allowsHitTesting(false)
            }
            .toolbarBackground(.hidden, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .safeAreaInset(edge: .bottom) { RestBar(live: live) }
            .overlay(alignment: .top) { ToastView(text: $session.toast) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { confirmCancel = true } label: { SFIcon("xmark").foregroundStyle(Theme.text).frame(width: 36, height: 36).flatGlass(Circle()).fixedSize() }
                        .buttonStyle(.hapticPlain).accessibilityLabel("Cancel workout")
                }
                .noSystemGlass()
                // Title + timer pinned LEFT, right beside the X, so they never move (Mr. Roni flag 12/16: a centred
                // .principal title drifted to the middle or right with title length and button widths). The item
                // fills the whole gap between the X and Finish (maxWidth .infinity) and left-aligns inside it.
                // Same as the PWA .ab: title on the left.
                ToolbarItem(placement: .principal) {
                    // Timer sits centred and small under the title (Mr. Roni flag 12/18: was the big 34pt teal clock, left-aligned).
                    // Flag f1797727556 (12/19): title and timer on ONE axis, centred on the SCREEN. The item used to fill
                    // the uneven gap between the X (36) and the wider Finish pill and sat leading in it, so the title and
                    // the timer drifted apart. Now each line fills a fixed, symmetric width and centres inside it, and that
                    // width leaves room for the wider button on BOTH sides, so the bar centres the item on the screen.
                    VStack(alignment: .center, spacing: 2) {   // title yields first: it shrinks/truncates before any button does
                        Text(shown?.name ?? "Workout").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                            .lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, alignment: .center)
                        ElapsedClock(start: shown?.startedAt ?? 0, big: true).frame(maxWidth: .infinity, alignment: .center)
                        LiveStatsLine(live: session.share).frame(maxWidth: .infinity, alignment: .center)
                    }
                    .multilineTextAlignment(.center)
                    .frame(width: max(110, UIScreen.main.bounds.width - 2 * 124))
                }
                // No plate calculator button up here: it is the icon in the pinned stats strip under the header
                // (option B, Mr. Roni 12/19, same as the PWA). Finish keeps its own pill.
                ToolbarItem(placement: .topBarTrailing) {
                    Button { confirmFinish = true } label: {   // PWA: check + Finish. Never truncates (flag 12/13, regressed from 12/3): fixedSize + layout priority, the title gives way instead.
                        FinishPillLabel(phase: finishPhase).fixedSize().layoutPriority(1)
                    }
                        .accessibilityLabel("Finish workout")
                        .buttonStyle(.hapticPlain).allowsHitTesting(!(finishing || finishPhase != 0))
                }
                .noSystemGlass()
            }
            .navigationBarTitleDisplayMode(.inline)
        }
        .padding(.top, 22)   // flag f1798143001 (12/24): the shared pull tab (17pt down, 5pt tall) then the same 14pt gap to the title as the exercise info sheet
        .background(Theme.sheetBg.ignoresSafeArea())
        // Flag f1797908473 (12/21) drew a blank panel here once the workout ended, which read as a first close before the
        // slide (12/21 9:28 PM "closes twice"). Now the last workout stays drawn (lastShown) and only taps are blocked;
        // the blank panel is kept only for a sheet that never showed a workout at all.
        .onChange(of: session.active, initial: true) { _, a in if let a { lastShown = a } }
        .allowsHitTesting(session.active != nil)
        .overlay { if shown == nil { Theme.sheetBg.ignoresSafeArea().allowsHitTesting(true) } }
        .sheet(isPresented: $showAdd) { AddExerciseSheet().presentationDetents([.large]).popup() }
        .sheet(isPresented: $showPlates) { PlateCalcSheet(settings: settings, target: plateTarget).presentationDetents([.large]).popup() }
        .onAppear { Haptics.warm() }
        #if DEBUG
        .task { if ReelDev.mode.hasPrefix("finish") { try? await Task.sleep(nanoseconds: 3_000_000_000); finishPhase = ReelDev.mode == "finish2" ? 2 : 1 } }
        .task { if ReelDev.mode == "choice" { try? await Task.sleep(nanoseconds: 3_000_000_000); confirmFinish = true } }
        #endif
        #if DEBUG
        .task { if DevHooks.picker == "add" { try? await Task.sleep(nanoseconds: 1_200_000_000); showAdd = true } }
        #endif
        .alert(session.notice ?? "", isPresented: Binding(get: { session.notice != nil }, set: { if !$0 { session.notice = nil } })) {
            Button("OK", role: .cancel) {}
        }
        .choiceConfirm(finishPrompt, cancel: "Keep going", isPresented: $confirmFinish, choices: [ChoiceButton(title: "Finish and save") { runFinish() }])
        .holdConfirm("Cancel workout?", message: "All progress will be lost.", button: "Hold to cancel workout", endsHost: true, isPresented: $confirmCancel) { Haptics.warning(); session.cancel() }
    }

    /// Reel: the Finish pill fills as a bar, shrinks to a green tick, then the save commits.
    private func runFinish() {
        #if DEBUG
        let skip = ProcessInfo.processInfo.arguments.contains("-UITests")
        #else
        let skip = false
        #endif
        finishing = true
        Task {
            if !skip && !UIAccessibility.isReduceMotionEnabled {
                finishPhase = 1
                try? await Task.sleep(nanoseconds: 520_000_000)
                finishPhase = 2
                try? await Task.sleep(nanoseconds: 260_000_000)
            }
            await session.finish(store: store, auth: auth)
            // Saved: the sheet is already sliding away, keep the tick (snapping the pill back mid-slide read as another change).
            if session.active != nil { finishing = false; finishPhase = 0 }
        }
    }

    private var finishPrompt: String {
        let n = session.active?.exercises.reduce(0) { $0 + $1.sets.filter(\.done).count } ?? 0
        return n == 0 ? "No sets logged — finish anyway?" : "Finish and save this workout?"
    }
}

/// The two numbers both stat views show: volume lifted so far and sets done.
private func liveTotals(_ workout: ActiveWorkout, bw: Double) -> (done: Int, vol: Double) {
    let exs = workout.exercises
    let done = exs.reduce(0) { $0 + $1.sets.filter(\.done).count }
    let vol = exs.reduce(0.0) { acc, e in
        WorkoutMath.isWT(e) ? acc + e.sets.filter(\.done).reduce(0.0) { $0 + WorkoutMath.volWeight(e, $1, workoutId: workout.id, bw: bw) * $1.reps } : acc
    }
    return (done, vol)
}

/// #wMini, option B (Mr. Roni pick 12/19): a small borderless strip pinned on the header's bottom line the whole
/// workout. LB LIFTED and SETS DONE centred; an icon-only plate calculator button at the right (same as the PWA .wm-b).
struct LiveMiniBar: View {
    static let height: CGFloat = 26
    let workout: ActiveWorkout?
    let settings: Settings
    let bw: Double
    var onPlates: () -> Void = {}
    var body: some View {
        let _ = Perf.hit("MiniStatBar")
        let t = workout.map { liveTotals($0, bw: bw) } ?? (done: 0, vol: 0)
        HStack(spacing: 10) {
            (Text(HomeMath.fmtV(settings.display(t.vol))).font(Theme.body(Theme.fs13, .bold)).foregroundColor(Theme.accent)
             + Text(" \(settings.unitLabel.uppercased()) LIFTED"))
            Rectangle().fill(Theme.border).frame(width: 1, height: 12)
            (Text("\(t.done)").font(Theme.body(Theme.fs13, .bold)).foregroundColor(Theme.accent) + Text(" SETS DONE"))
        }
        .font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
        .frame(maxWidth: .infinity).frame(height: Self.height)
        .overlay(alignment: .trailing) {
            Button(action: onPlates) {
                SFIcon("plus.forwardslash.minus", 15).foregroundStyle(Theme.accent)
                    .frame(width: 34, height: Self.height).contentShape(Rectangle())
            }
            .buttonStyle(.hapticPlain).padding(.trailing, 6)
            .accessibilityLabel("Plate calculator").accessibilityHint("Opens the plate calculator for the lift in progress")
        }
        .background(Theme.sheetBg)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.border2).frame(height: 1).allowsHitTesting(false) }
    }
}

/// The lift in progress for the plate calculator: the first weight lift with a set still open, at its typed weight
/// (else the greyed suggestion), in the user's unit. Same rule as the PWA pcCurrentLift.
struct PlateTarget: Equatable {
    let name: String
    let set: Int
    let weight: Double
    var machine = false
    static func current(_ w: ActiveWorkout, raw: [String: JSONValue], settings: Settings) -> PlateTarget? {
        for e in w.exercises where WorkoutMath.isWT(e) {
            guard let si = e.sets.firstIndex(where: { !$0.done }) else { continue }
            let kg = e.sets[si].weight > 0 ? e.sets[si].weight : WorkoutMath.suggestion(e, si, raw: raw).w
            let d = kg > 0 ? (settings.display(kg) * 10).rounded() / 10 : 0
            return PlateTarget(name: e.name, set: si + 1, weight: d,
                               machine: (e.equip + " " + e.name).range(of: "machine|sled|smith", options: [.regularExpression, .caseInsensitive]) != nil)
        }
        return nil
    }
}

/// evaluateProgress walks saved history (decoding workouts until it has three sightings of the lift) and
/// saved history cannot change while a workout is open, so it is computed once per lift, not once per
/// keystroke per card. Keyed on everything it reads: history length, bodyweight, rep range.
@MainActor final class ProgressCache {
    static let shared = ProgressCache()
    private var memo: [String: WorkoutMath.Progress] = [:]
    func progress(exId: String, raw: [String: JSONValue], settings: Settings) -> WorkoutMath.Progress {
        let hist = raw["jk_hist"]?.array ?? []
        let bw = jsNum(raw["jk_bw"])
        let key = "\(exId)|\(hist.count)|\(hist.last?["id"]?.string ?? "")|\(bw)|\(settings.repMin)|\(settings.repMax)"
        if let m = memo[key] { return m }
        let p = WorkoutMath.evaluateProgress(exId: exId, history: hist, settings: settings, bw: bw)
        if memo.count > 200 { memo.removeAll() }
        memo[key] = p
        return p
    }
}

/// awLive: the watch's heart rate / calories under the timer, while fresh (< 30 s old).
struct LiveStatsLine: View {
    @ObservedObject var live: LiveSync
    var body: some View {
        if let s = live.stats, !s.text.isEmpty {
            HStack(spacing: 4) { JIcon("heart", 11); Text(s.text).font(Theme.body(Theme.fs11, .semibold)) }
                .foregroundStyle(Theme.red)
        }
    }
}

struct ElapsedClock: View {
    let start: Double
    var color: Color = Theme.accent
    /// Big = the active workout header timer under the title (16, flag 12/18: was 34, "a lot smaller"); small = the mini bar.
    var big = false
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            let s = max(0, Int(ctx.date.timeIntervalSince1970 - start / 1000))
            Text(s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%02d:%02d", s / 60, s % 60))
                .font(big ? Theme.heading(Theme.fs16, .bold) : Theme.body(Theme.fs13, .semibold)).monospacedDigit().foregroundStyle(color)
                .lineLimit(1).minimumScaleFactor(0.6)
        }
    }
}

/// metricBadgeInfo(): the tap popup on a live tier chip. Tier, badge, which exercise, the exact number that crossed the line, the rule.
struct LiveTierSheet: View {
    let tier: LiveTier
    let exName: String
    let m: MetricsMath
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        let i = m.liveTierInfo(tier, exName: exName), c = BadgeUI.tierColor[tier.tier] ?? Theme.gold
        VStack(spacing: 8) {
            JIcon(tier.key == "cardio" ? "heart" : "dumbbell", 48).foregroundStyle(c).padding(.top, 8)
            Text(tier.tier.prefix(1).uppercased() + tier.tier.dropFirst()).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(c)
            Text(i.title).font(Theme.heading(Theme.fs24, .bold)).foregroundStyle(Theme.text)
            if !i.forLine.isEmpty { Text(i.forLine).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted) }
            (Text(i.achieved).bold().foregroundColor(c) + Text(" \u{2014} that's what just crossed the \(tier.tier.capitalized) line."))
                .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text).multilineTextAlignment(.center).padding(.top, 6)
            Text(i.rule).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
            Spacer(minLength: 0)
            Button("OK") { dismiss() }.buttonStyle(AccentButtonStyle())
        }
        .padding(20).frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.sheetBg.ignoresSafeArea())
    }
}
extension LiveTier: Identifiable { var id: String { key + tier } }

/// One exercise and its sets (renderWS).
struct ExerciseCard: View, Equatable {
    static func == (a: ExerciseCard, b: ExerciseCard) -> Bool { a.ei == b.ei && a.ex == b.ex && a.settings == b.settings && a.linkedAbove == b.linkedAbove && a.linkedBelow == b.linkedBelow && a.hasPrev == b.hasPrev && a.hasNext == b.hasNext && a.pick == b.pick && a.canSuperset == b.canSuperset }
    /// Superset picking state of this card: the card the Superset button was pressed on, a card that can be
    /// picked as its partner, or one already in its superset.
    enum Pick { case off, source, target, member }
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var infoEx: CatalogExercise?
    let ei: Int
    let ex: LogExercise
    let settings: Settings
    /// Superset chain: this card is joined to the neighbour above / below (adjacent pairs only).
    var linkedAbove = false
    var linkedBelow = false
    var hasPrev = false
    var hasNext = false
    /// Some exercise is not in this card's superset yet, so there is a partner to pick.
    var canSuperset = false
    var pick: Pick = .off
    @State private var confirmRemove = false
    @State private var showSwitch = false
    @State private var showReorder = false
    /// The reorder window pops in place (no slide-up sheet).
    private func setReorder(_ v: Bool) { var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { showReorder = v } }
    @State private var info: String?
    @State private var liveTierInfo: LiveTier?

    var body: some View {
        let _ = Perf.hit("ExerciseCard")
        let prIdx = WorkoutMath.prIndex(ex, raw: store.backup.raw)
                VStack(alignment: .leading, spacing: 8) {
            if pick == .source {
                HStack(spacing: 8) {
                    JIcon("link", 13).foregroundStyle(Theme.accent)
                    Text("Pick the exercise to superset with").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.accent)
                    Spacer()
                    Button("Cancel") { session.cancelSupersetPick() }.buttonStyle(SmallPill(fill: Theme.bg3, fg: Theme.text2))
                }
            } else if pick == .target {
                Button { session.supersetPick(ei) } label: {
                    HStack(spacing: 6) { JIcon("link", 14); Text("Superset with this") }
                }
                .buttonStyle(AccentButtonStyle(vertical: 10))
                .accessibilityHint("Links this exercise as a superset with the one you picked")
            }
            HStack(spacing: 10) {
                LogThumb(url: ExPhotoStore.url(ex.exId) ?? ex.imgUrl.map(ExerciseImages.rewrite).flatMap(URL.init(string:)), muscle: ex.muscle)
                VStack(alignment: .leading, spacing: 2) {
                    // openExInfo: tap the name for the exercise's info page.
                    Button { infoEx = catalog.byId(ex.exId, raw: store.backup.raw) } label: {
                        Text(ex.name).font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text).multilineTextAlignment(.leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.hapticPlain).accessibilityHint("Opens the exercise info")
                    // Badges (PR, tier, Go up to / Lighter) sit in the empty space right of the PR line, never on a
                    // row of their own (Mr. Roni flag f1798140279, 12/24): one appearing must not push the Arm/Cable
                    // row, the note or the sets down. The name keeps its full line, so it never wraps because of a
                    // badge; the badge strip's zero-height frame adds no height (it draws centred on the PR line), and
                    // the PR text gives way with "..." only if the badges need its room.
                    let chips = makeChips(prIdx: prIdx)
                    if chips.isEmpty {
                        if let pr = prLine {
                            // Plain PR / Suggested line again: the plate calculator moved into the stats card (Mr. Roni flag 12/18).
                            Text(pr).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).multilineTextAlignment(.leading)
                        }
                    } else {
                        HStack(spacing: 6) {
                            Text(prLine ?? " ").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).lineLimit(1).truncationMode(.tail)
                            Spacer(minLength: 0)
                            HStack(spacing: 4) { ForEach(chips, id: \.text) { chipView($0) } }
                                .fixedSize()
                                .frame(height: 0)
                                .layoutPriority(1)
                        }
                    }
                }
                Spacer(minLength: 0)
                OriginMenu(items: exerciseMenuItems, devKey: "ex\(ei)") { SFIcon("ellipsis").foregroundStyle(Theme.text2).frame(width: 32, height: 32).contentShape(Rectangle()) }
            }
            if ex.equip.lowercased().contains("cable") {
                OptionRow(label: "Cable", options: [("Pulley", "pulley"), ("Single", "single")], selected: ex.cable ?? "pulley") { session.setCable(ei, $0, history: store.backup.raw["jk_hist"]?.array ?? []) }
            }
            if PWATables.SINGLE_BOTH_IDS.contains(ex.exId) && ex.tracking == "weight_reps" {
                OptionRow(label: "Arm", options: [("Single", true), ("Both", false)], selected: WorkoutMath.exSingleUI(ex)) {
                    session.setSingle(ei, $0, history: store.backup.raw["jk_hist"]?.array ?? [])
                }
            }
            if WorkoutMath.bwCapable(ex) {
                OptionRow(label: "Load", options: [("Bodyweight", "body"), ("+ Added", "added"), ("− Assist", "assist")],
                          selected: WorkoutMath.bwMode(ex)) { session.setBWMode(ei, $0, history: store.backup.raw["jk_hist"]?.array ?? []) }
            }
            if ex.tracking == "duration" {
                OptionRow(label: "Unit", options: [("Sec", "sec"), ("Min", "min"), ("Hr", "hr")], selected: WorkoutMath.durUnit(ex)) {
                    session.setDurUnit(ei, $0)
                }
            }
            NoteField(exId: ex.exId)
            HStack {
                Text("SET").padding(.leading, 10).frame(width: 34, alignment: .leading)
                Text("PREV").frame(width: 62)
                Text(col1).frame(maxWidth: .infinity)
                Text(col2).frame(maxWidth: .infinity)
                SFIcon("checkmark").frame(width: 40)
            }
            .font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
            ForEach(Array(ex.sets.enumerated()), id: \.offset) { si, s in
                Group {
                    SetRow(ei: ei, si: si, ex: ex, set: s, settings: settings, star: prIdx == si).equatable()
                    if ex.tracking == "distance" && s.weight > 0 && s.reps > 0 {
                        Text("Pace \(WorkoutMath.fmtPace(WorkoutMath.pacePerMile(s.weight, s.reps)))")
                            .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.accent)
                            .frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 44)
                    }
                }
                .transition(SetCountMotion.rowTransition)
            }
            SetCountButtons(canRemove: ex.sets.count > 1, add: tapAddSet, remove: tapRemoveSet)
        }
        .cwCard()
        // Superset = a chain between the two cards: accent on the facing edges + a link on the seam.
        .overlay(alignment: .top) {
            if linkedAbove { Capsule().fill(Theme.accent).frame(height: 3).padding(.horizontal, 14) }
        }
        .overlay(alignment: .bottom) {
            if linkedBelow { Capsule().fill(Theme.accent).frame(height: 3).padding(.horizontal, 14) }
        }
        .overlay(alignment: .top) {
            if linkedAbove {
                JIcon("link", 14).foregroundStyle(Theme.accent)
                    .frame(width: 26, height: 26)
                    .background(Circle().fill(Theme.bg))
                    .overlay(Circle().stroke(Theme.accent, lineWidth: 1.5))
                    .offset(y: -20)   // centred on the 14pt gap between the cards
                    .onTapGesture { Haptics.light(); session.unlinkSuperset(ei - 1) }
                    .accessibilityLabel("Unlink superset").accessibilityAddTraits(.isButton)
            }
        }
        .fullScreenCover(isPresented: $showReorder) { ReorderSheet(live: session.live, close: { setReorder(false) }) }
        #if DEBUG
        .task { await DevHooks.driveSetButtons(ei: ei, add: tapAddSet, remove: tapRemoveSet) }
        #endif
        .holdConfirm(removePrompt, button: "Hold to remove", isPresented: $confirmRemove) { Haptics.warning(); session.removeExercise(ei) }
        .alert(info ?? "", isPresented: Binding(get: { info != nil }, set: { if !$0 { info = nil } })) {
            Button("Got it", role: .cancel) {}
        }
        .sheet(isPresented: $showSwitch) { AddExerciseSheet(replacing: ei).presentationDetents([.large]).popup() }
        #if DEBUG
        .task { if DevHooks.picker == "switch" && ei == 0 { try? await Task.sleep(nanoseconds: 1_200_000_000); showSwitch = true } }
        .task { if DevHooks.picker == "reorder" && ei == 0 { try? await Task.sleep(nanoseconds: 1_200_000_000); setReorder(true) } }
        #endif
        .sheet(item: $infoEx) { ExerciseInfoSheet(ex: $0).popup() }
        .sheet(item: $liveTierInfo) { t in
            LiveTierSheet(tier: t, exName: ex.name, m: MetricsMath(raw: store.backup.raw, lib: ExLib(db: catalog.db, raw: store.backup.raw)))
                .presentationDetents([.height(330)]).popup()
        }
    }

    private func tapAddSet() { SetCountMotion.perform { session.addSet(ei) } }
    private func tapRemoveSet() { SetCountMotion.perform { session.removeSet(ei, ex.sets.count - 1) } }

    private var exerciseMenuItems: [OriginMenuItem] {
        var items: [OriginMenuItem] = []
        // One Superset button (Mr. Roni 12/11): press it here, then pick the exercise to superset with.
        if canSuperset { items.append(OriginMenuItem(title: "Superset", system: "link") { session.startSupersetPick(ei) }) }
        if linkedAbove || linkedBelow { items.append(OriginMenuItem(title: "Remove from superset", system: "link.badge.plus") { session.leaveSuperset(ei) }) }
        items.append(OriginMenuItem(title: "Reorder exercises", image: "ic-sort") { setReorder(true) })
        items.append(OriginMenuItem(title: "Switch exercise", image: "ic-replace") { showSwitch = true })
        items.append(OriginMenuItem(title: "Remove exercise", image: "ic-trash", destructive: true) {
            if ex.sets.contains(where: \.done) { confirmRemove = true } else { session.removeExercise(ei) }
        })
        return items
    }

    private var removePrompt: String {
        let n = ex.sets.filter(\.done).count
        return "Remove \(ex.name) and its \(n) logged set\(n != 1 ? "s" : "") from this workout?"
    }

    private struct Chip { let text: String; let color: Color; let info: String?; var tier: LiveTier? = nil }

    /// One exercise-card badge (PR, tier, Go up to / Lighter), sized to sit two rows high beside the name.
    @ViewBuilder private func chipView(_ c: Chip) -> some View {
        Button { if let t = c.tier { liveTierInfo = t } else if let m = c.info { info = m } } label: {
            HStack(spacing: 3) {
                if c.tier != nil { JIcon("trophy", 11) }
                Text(c.text)
            }
            .font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(c.color).lineLimit(1)
                .padding(.horizontal, 8).padding(.vertical, 2)
                .background(c.color.opacity(0.12), in: Capsule())
                .overlay(Capsule().stroke(c.color.opacity(0.4), lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(.hapticPlain).allowsHitTesting(c.info != nil || c.tier != nil)   // not .disabled: that dimmed the gold PR chip to bronze
    }

    /// The badge row: ★ PR once a set beats the record, then Go up / Lighter from saved history
    /// (never tonight's numbers). A PR tonight hides Lighter, like the PWA.
    private func makeChips(prIdx: Int?) -> [Chip] {
        let raw = store.backup.raw
        let gotPR = prIdx != nil
        var out: [Chip] = []
        if gotPR { out.append(Chip(text: "★ PR", color: Theme.gold, info: nil)) }
        // D019 mTierBadge: the Maxing tier this exercise's ticked sets just pushed up (Bronze / Silver / Gold).
        if let t = LiveTierCache.shared.tier(for: ex, raw: raw, db: catalog.db) {
            out.append(Chip(text: t.tier.prefix(1).uppercased() + t.tier.dropFirst(), color: BadgeUI.tierColor[t.tier] ?? Theme.gold, info: nil, tier: t))
        }
        guard WorkoutMath.progressTrackable(ex.tracking) else { return out }
        let p = ProgressCache.shared.progress(exId: ex.exId, raw: raw, settings: settings)
        if p.up {
            let nx = WorkoutMath.n(p.next) + settings.unitLabel
            out.append(Chip(text: "▲ Go up to \(nx)", color: Theme.accent,
                            info: "Ready to go up: last workout every set at your top weight hit \(settings.repMax)+ reps. Try \(nx) next."))
        } else if p.down && !gotPR {
            out.append(Chip(text: "▼ Lighter", color: Theme.orange,
                            info: "Consider lighter: no set reached \(settings.repMin) reps in your last workout. If you can't hit the minimum, the weight is too heavy."))
        }
        return out
    }

    private var col1: String {
        switch ex.tracking {
        case "distance": return "MILES"
        case "duration": return ["sec": "SECS", "min": "MINS", "hr": "HRS"][WorkoutMath.durUnit(ex)] ?? "SECS"
        case "reps_only": return "—"
        default:
            guard WorkoutMath.bwCapable(ex) else { return settings.unitLabel.uppercased() }
            switch WorkoutMath.bwMode(ex) {
            case "added": return "+ " + settings.unitLabel.uppercased()
            case "assist": return "− " + settings.unitLabel.uppercased()
            default: return "BODY"
            }
        }
    }
    private var col2: String { ex.tracking == "distance" ? "MIN" : ex.tracking == "duration" ? "—" : "REPS" }

    /// "PR: 205lb × 5 · Suggested 239.2lb" (sugStands / sugText), or "No PR yet".
    private var prLine: String? {
        let raw = store.backup.raw
        if WorkoutMath.isCardio(ex) {
            guard let c = raw["jk_cardioPR"]?[WorkoutMath.vId(ex)]?.object, jsNum(c["time"]) > 0 else { return "No cardio PR yet" }
            let longest = jsNum(c["maxDist"])
            return "Best \(WorkoutMath.fmtPace(WorkoutMath.pacePerMile(jsNum(c["dist"]), jsNum(c["time"]))))"
                + (longest > 0 ? " · Longest \(WorkoutMath.n(longest)) mi" : "")
        }
        let pr = raw["jk_prs"]?[WorkoutMath.vId(ex)]?.object, sug = raw["jk_prSug"]?[WorkoutMath.vId(ex)]?.object
        var t = pr.map { "PR: \(dW($0["weight"]))\(settings.unitLabel) × \(WorkoutMath.n(jsNum($0["reps"])))" } ?? "No PR yet"
        if WorkoutMath.isWT(ex), let sug, WorkoutMath.prE1rm(sug) > jsNum(pr?["weight"]) + WorkoutMath.sugEps {
            t += " · Est. 1RM \(WorkoutMath.n((settings.display(WorkoutMath.prE1rm(sug)) * 10).rounded() / 10))\(settings.unitLabel)"
        }
        return t
    }
    private func dW(_ v: JSONValue?) -> String { WorkoutMath.n((settings.display(jsNum(v)) * 10).rounded() / 10) }

}

/// One set: number fields in the display unit, greyed with the suggestion, and the done check.
struct SetRow: View, Equatable {
    static func == (a: SetRow, b: SetRow) -> Bool {
        a.ei == b.ei && a.si == b.si && a.ex == b.ex && a.set == b.set && a.settings == b.settings && a.star == b.star
    }
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    let ei: Int, si: Int
    let ex: LogExercise
    let set: LogSet
    let settings: Settings
    let star: Bool
    /// The check's own look, flipped synchronously in the tap; the model write follows a runloop turn later.
    @State private var localDone: Bool?
    @State private var setMenu = false
    private var shownDone: Bool { localDone ?? set.done }

    var body: some View {
        let _ = Perf.hit("SetRow")
        let sug = WorkoutMath.suggestion(ex, si, raw: store.backup.raw)
        HStack {
            HStack {
                HStack(spacing: 2) {
                    Text("\(si + 1)").font(Theme.body(Theme.fs13, .semibold))
                    if star { JIcon("starfill", 9).foregroundStyle(Theme.gold) }
                }
                .padding(.leading, 10)  // breathing room from the done-row highlight's left edge
                .frame(width: 34, alignment: .leading).foregroundStyle(set.done ? Theme.accent : Theme.text2)
                Text(prev).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).lineLimit(1).minimumScaleFactor(0.7).frame(width: 62)
                if WorkoutMath.bwCapable(ex) && WorkoutMath.bwMode(ex) == "body" {
                    let bw = jsNum(store.backup.raw["jk_bw"])
                    Text(bw > 0 ? "\(WorkoutMath.n(settings.display(bw).rounded()))\(settings.unitLabel)" : "set BW")
                        .font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2).frame(maxWidth: .infinity)
                } else if ex.tracking != "reps_only" {
                    if ex.tracking == "duration" {
                        let u = WorkoutMath.durUnit(ex)
                        NumberField(value: set.weight, placeholder: sug.w, format: { WorkoutMath.toDispDur($0, u) },
                                    parse: { WorkoutMath.fromDispDur($0, u) }, done: set.done, live: true) { session.set(ei, si, weight: $0) }
                            .id(u)
                    } else {
                        NumberField(value: shown(set.weight, weightLike: true), placeholder: shown(sug.w, weightLike: true), done: set.done, live: true) {
                            session.set(ei, si, weight: stored($0, weightLike: true))
                        }
                        .accessibilityIdentifier("set-weight-\(ei)-\(si)")
                    }
                } else { Text("—").frame(maxWidth: .infinity).foregroundStyle(set.done ? Theme.text : Theme.muted) }
                if ex.tracking != "duration" {
                    if ex.tracking == "distance" {
                        NumberField(value: set.reps, placeholder: sug.r, format: WorkoutMath.minToClock, parse: WorkoutMath.clockToMin, done: set.done, live: true) {
                            session.set(ei, si, reps: $0)
                        }
                    } else {
                        NumberField(value: set.reps, placeholder: sug.r, keyboard: .numberPad, done: set.done, live: true) { session.set(ei, si, reps: $0) }
                    }
                } else { Text("—").frame(maxWidth: .infinity).foregroundStyle(set.done ? Theme.text : Theme.muted) }
            }
            .padding(.vertical, 2)
            .background(set.done ? Theme.accent.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
            Button {
                // Haptic first, then the local flip; everything heavy (flush, suggestion, PR line, rest timer,
                // autosave, other rows' re-render) runs after the tap has been drawn.
                let target = !shownDone
                if target { Haptics.medium() } else { Haptics.light() }
                // Checking a set drops the keypad: no focused field left for shake-to-undo to act on.
                UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                localDone = target
                let raw = store.backup.raw, ei = ei, si = si, settings = settings
                DispatchQueue.main.async { session.toggle(ei, si, raw: raw, settings: settings, to: target) }
            } label: {
                JIcon("tick", 14)
                    .foregroundStyle(shownDone ? Theme.onAccent : Theme.muted)
                    .frame(width: 40, height: 34)
                    .background(shownDone ? Theme.accent : Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
            }
            .transaction { $0.animation = nil }
            .onChange(of: set.done) { _, d in if localDone == d { localDone = nil } }
            .accessibilityLabel(shownDone ? "Set \(si + 1) done" : "Mark set \(si + 1) done")
        }
        .frame(maxWidth: .infinity)
        .onLongPressGesture(minimumDuration: 0.45) { Haptics.medium(); withAnimation(.spring(response: 0.34, dampingFraction: 0.72)) { setMenu = true } }
        #if DEBUG
        .task { if ReelDev.mode == "setmenu", ei == 0, si == 0 { try? await Task.sleep(nanoseconds: 3_000_000_000); withAnimation(.spring(response: 0.34, dampingFraction: 0.72)) { setMenu = true } } }
        #endif
        .originPopover(isPresented: $setMenu, items: [OriginMenuItem(title: "Delete set", image: "ic-trash", destructive: true) { SetCountMotion.perform { session.removeSet(ei, si) } }])
    }

    /// The PREV column: last session's numbers for this set, else the PR, else a dash.
    private var prev: String {
        let isW = WorkoutMath.isWT(ex)
        func w(_ v: Double) -> String {
            if ex.tracking == "duration" { let t = WorkoutMath.toDispDur(v, WorkoutMath.durUnit(ex)); return t.isEmpty ? "0" : t }
            return isW ? WorkoutMath.n((settings.display(v) * 10).rounded() / 10) : WorkoutMath.n(v)
        }
        func r(_ v: Double) -> String {
            guard ex.tracking == "distance" else { return WorkoutMath.n(v) }
            guard v > 0 else { return "" }
            let m = Int(v.rounded(.down)), sec = Int(((v - Double(m)) * 60).rounded())
            return sec > 0 ? "\(m).\(String(format: "%02d", sec))" : "\(m)"
        }
        let sw = set.pw ?? 0, sr = set.pr ?? 0
        if sw > 0 || sr > 0 { return "\(w(sw))×\(r(sr))" }
        if let pr = store.backup.raw["jk_prs"]?[ex.exId]?.object { return "\(w(jsNum(pr["weight"])))×\(r(jsNum(pr["reps"])))" }
        return "—"
    }

    /// Weight is kg on disk and lb/kg on screen; miles and seconds are shown as stored.
    private func shown(_ v: Double, weightLike: Bool) -> Double {
        weightLike && WorkoutMath.isWT(ex) ? settings.display(v) : v
    }
    private func stored(_ v: Double, weightLike: Bool) -> Double {
        weightLike && WorkoutMath.isWT(ex) && settings.isLb ? v / 2.20462 : v
    }
}

/// Typed-but-not-yet-committed set fields. toggle()/finish() flush these first so a tick right after typing
/// sees the number.
@MainActor final class InputFlush {
    static let shared = InputFlush()
    private var pending: [UUID: () -> Void] = [:]
    func register(_ k: UUID, _ f: @escaping () -> Void) { pending[k] = f }
    @discardableResult func unregister(_ k: UUID) -> Bool { pending.removeValue(forKey: k) != nil }
    func flushAll() { for f in Array(pending.values) { f() } }
}

struct NumberField: View {
    let value: Double
    let placeholder: Double
    var format: ((Double) -> String)? = nil
    var parse: ((String) -> Double)? = nil
    var keyboard: UIKeyboardType = .decimalPad
    var done = false
    /// Live workout only (Mr. Roni flag 12/11): an unticked set's numbers stay grey, like the hint,
    /// until the set is checked. The history editor leaves this off and keeps white numbers.
    var live = false
    let commit: (Double) -> Void
    @State private var text = ""
    @FocusState private var focused: Bool
    /// The PWA's focusin/focusout on input.si: tapping a box clears it, the old number becomes the
    /// grey hint, and it comes back on leaving if nothing was typed. `held` is that old text;
    /// `skipClear` swallows the programmatic clear so the stored set keeps its value.
    @State private var held: String?
    @State private var skipClear = false

    var body: some View {
        // The hint gets its own explicit grey: a nil colour inherited the field's white foregroundStyle,
        // so the old number looked unchanged after a tap (Mr. Roni flag 12/11).
        TextField("", text: $text, prompt: Text(held ?? fmt(placeholder)).foregroundColor(done ? Theme.text : Theme.muted))
            .keyboardType(keyboard)
            .multilineTextAlignment(.center)
            .font(Theme.body(Theme.fs16, .semibold)).monospacedDigit()
            .foregroundStyle(live && !done && !focused ? Theme.muted : Theme.text)
            .padding(.vertical, 7)
            .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
            .frame(maxWidth: .infinity)
            .focused($focused)
            .onAppear { text = value > 0 ? fmt(value) : "" }
            .onChange(of: value) { _, v in if !focused { text = v > 0 ? fmt(v) : "" } }
            .onChange(of: focused) { _, f in
                if f {
                    if !text.isEmpty { held = text; skipClear = true; text = "" }
                } else {
                    if let h = held {
                        held = nil
                        if text.isEmpty { text = h }
                    }
                    commitNow()
                }
            }
            .onChange(of: text) { _, t in
                if skipClear { skipClear = false; return }
                if focused { scheduleCommit() }
            }
    }

    /// Typing only touches this field's own @State. Pushing every keystroke into the shared workout
    /// republished it to ActiveWorkoutView, every ExerciseCard and every SetRow (suggestions, PR walk,
    /// chips, stats) before the keypad could draw the next digit. Now the workout hears about it 350ms
    /// after the last key, on blur, or the instant anything else needs it (tick, finish: InputFlush).
    @State private var pending: Task<Void, Never>?
    @State private var flushKey = UUID()
    @MainActor private func scheduleCommit() {
        pending?.cancel()
        InputFlush.shared.register(flushKey) { commitNow() }
        pending = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 350_000_000)
            if !Task.isCancelled { commitNow() }
        }
    }
    @MainActor private func commitNow() {
        pending?.cancel(); pending = nil
        guard InputFlush.shared.unregister(flushKey) else { return }
        commit(value(text))
    }

    private func value(_ t: String) -> Double { parse?(t) ?? (Double(t.replacingOccurrences(of: ",", with: ".")) ?? 0) }

    private func fmt(_ v: Double) -> String {
        if let format { return v > 0 ? format(v) : "—" }
        guard v > 0 else { return "0" }
        let r = (v * 10).rounded() / 10
        return r == r.rounded() ? String(Int(r)) : String(format: "%.1f", r)
    }
}

/// D034: #restBar floats over every page while resting (the PWA's restTick). The tabs are deliberately not rebuilt
/// on every workout change, so this small view alone watches the workout's own channel; it shows only while a rest
/// is running and the workout sheet is closed (the sheet carries its own copy).
struct GlobalRestBar: View {
    @ObservedObject var live: WorkoutLive
    @EnvironmentObject private var session: WorkoutSession
    var body: some View {
        if session.active?.restEndsAt != nil && !session.presented { RestBar(live: live) }
    }
}

/// #restBar: counts down, -15 / +15 / skip.
struct RestBar: View {
    @ObservedObject var live: WorkoutLive
    @EnvironmentObject private var session: WorkoutSession

    var body: some View {
        let _ = Perf.hit("RestBar")
        if let end = session.active?.restEndsAt {
            TimelineView(.periodic(from: .now, by: 0.25)) { ctx in
                let left = max(0, Int(((end / 1000) - ctx.date.timeIntervalSince1970).rounded()))
                HStack(spacing: 14) {
                    Text("REST").font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
                    Text(left >= 60 ? "\(left / 60):\(String(format: "%02d", left % 60))" : "\(left)")
                        .font(Theme.heading(Theme.fs24, .extraBold)).monospacedDigit().foregroundStyle(Theme.accent)
                    Spacer()
                    Button("−15") { Haptics.light(); session.adjustRest(-15) }
                    Button("+15") { Haptics.light(); session.adjustRest(15) }
                    Button("Skip") { session.skipRest() }.foregroundStyle(Theme.text2)
                }
                .font(Theme.body(Theme.fs13, .semibold))
                .padding(.horizontal, 18).padding(.vertical, 12)
                .background(Theme.navBar)
                .overlay(alignment: .top) { Rectangle().fill(Theme.border2).frame(height: 1) }
                .onChange(of: left == 0) { _, done in if done { Haptics.success(); session.skipRest() } }
            }
        }
    }
}

/// Add an exercise (the picker over allEx()), searchable.
/// .ex-note: the per-exercise note, shown as the placeholder; typing a new one replaces it.
struct NoteField: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    let exId: String
    @State private var text = ""
    var body: some View {
        let _ = Perf.hit("NoteField")
        let note = store.backup.raw["jk_exNotes"]?[exId]?.string ?? ""
        TextField(note.isEmpty ? "Add note (remembered next time)…" : note, text: $text)
            .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
            .submitLabel(.done)
            .onSubmit {
                let v = text.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !v.isEmpty else { return }
                text = ""
                Task { await store.setExNote(exId, v, auth: auth) }
            }
    }
}

/// #reorderModal: drag exercises into a new order. A static centred window, not a pull-down sheet (Mr. Roni flags
/// 12/19 and 12/21: "there shouldn't be a curtain window... It should be a static window"): no swipe-to-dismiss, no
/// grabber and no X, Done closes it, so a grip drag never moves the window. Shown through a clear full-screen cover.
struct ReorderSheet: View {
    @ObservedObject var live: WorkoutLive
    var close: () -> Void
    @EnvironmentObject private var session: WorkoutSession
    @State private var shown = false
    var body: some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea().onTapGesture { close() }
            VStack(alignment: .leading, spacing: 12) {
                Text("Reorder Exercises").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                Text("Drag the grip to set the order.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                ScrollView {
                    TiltReorderList(items: session.active?.exercises ?? [], onMove: { f, t in session.moveExercises(from: IndexSet(integer: f), to: t) }) { e in
                        Text(e.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(1)
                    }
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(maxHeight: 420).fixedSize(horizontal: false, vertical: true)
                Button("Done") { close() }.buttonStyle(AccentButtonStyle())
            }
            .padding(24).frame(maxWidth: 400)
            .background(Theme.sheetBg, in: RoundedRectangle(cornerRadius: Theme.radiusCard))
            .overlay(RoundedRectangle(cornerRadius: Theme.radiusCard).stroke(Theme.border2, lineWidth: 1))
            .padding(.horizontal, 20)
            .scaleEffect(shown ? 1 : 0.92).opacity(shown ? 1 : 0)
            .onAppear { withAnimation(.spring(response: 0.34, dampingFraction: 0.72)) { shown = true } }
        }
        .presentationBackground(.clear)
        .interactiveDismissDisabled()
    }
}

/// The PWA's .cable-row: a small label and a pill per option (Single / Both, Load).
struct OptionRow<V: Equatable>: View {
    let label: String
    let options: [(String, V)]
    let selected: V
    let pick: (V) -> Void
    var body: some View {
        HStack(spacing: 6) {
            Text(label.uppercased()).font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted).frame(width: 40, alignment: .leading)
            ForEach(options.indices, id: \.self) { i in
                let on = options[i].1 == selected
                Button { pick(options[i].1) } label: {
                    Text(options[i].0).font(Theme.body(Theme.fs13, .semibold))
                        .foregroundStyle(on ? Theme.onAccent : Theme.text2)
                        .padding(.horizontal, 10).padding(.vertical, 5)
                        .background(on ? Theme.accent : Theme.bg3, in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(.hapticPlain)
            }
            Spacer(minLength: 0)
        }
    }
}

struct AddExerciseSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var q = ""
    @State private var already = false
    @State private var chip: String?
    @State private var chipSet = false
    @State private var showCreate = false
    /// Switch mode (switchEx): the index of the exercise being replaced.
    var replacing: Int? = nil

    var body: some View {
        let raw = store.backup.raw
        let all = catalog.all(custom: raw)
        let l = LibraryMath.pickerList(all, raw: raw, query: q, chip: chip)
        NavigationStack {
            List {
                Section {
                    MuscleChipRow(chip: $chip)
                        .listRowInsets(EdgeInsets(top: 4, leading: 12, bottom: 4, trailing: 12)).listRowBackground(Color.clear)
                }
                if replacing == nil {
                    // aeModal's "+ Create new exercise": a small card of its own, set apart from the chips; it goes
                    // straight into the workout once saved.
                    Section {
                        Button { showCreate = true } label: {
                            HStack(spacing: 8) {
                                SFIcon("plus", 14).foregroundStyle(Theme.accent)
                                Text("Create new exercise").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.accent)
                                Spacer(minLength: 0)
                            }
                            .contentShape(Rectangle())
                        }
                        .sheetRowCard()
                    }
                    .listSectionSpacing(14)
                }
                if !l.recent.isEmpty {
                    Section { ForEach(l.recent) { row($0) } } header: { groupTitle("\u{21BA} Used before") }
                }
                Section {
                    ForEach(l.rest) { row($0) }
                    if l.more > 0 {
                        Text("+\(l.more) more \u{2014} search to narrow results").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity).listRowBackground(Color.clear)
                    }
                    if l.recent.isEmpty && l.rest.isEmpty {
                        EmptyState(title: "No results").listRowBackground(Color.clear)
                    }
                } header: { if !l.recent.isEmpty { groupTitle("All exercises") } }
            }
            .sheetList()
            .listSectionSpacing(.compact)
            .contentMargins(.top, 0, for: .scrollContent)
            .safeAreaInset(edge: .top, spacing: 0) {
                // Flag 12/16: an opaque strip of the sheet colour around and under the pinned search, so rows vanish under it.
                SearchBox(text: $q, prompt: "Search exercises").padding(.horizontal, 18).padding(.top, 2).padding(.bottom, 10)
                    .frame(maxWidth: .infinity).background(Theme.sheetBg)
            }
            .sheetScreen(replacing == nil ? "Add Exercise" : "Switch Exercise") { EmptyView() }   // no Close, no X: swipe down (standing rule 11/30)
            .alert("Already in workout", isPresented: $already) { Button("OK", role: .cancel) {} }
            .overlay { if all.count <= PWATables.builtIns.count { ProgressView().tint(Theme.accent) } }
        }.sheetNavBar()
        .onAppear {
            // openAEModal: Switch opens pre-filtered to the old exercise's own muscle group.
            guard !chipSet else { return }
            chipSet = true
            if let ei = replacing, let a = session.active, a.exercises.indices.contains(ei) {
                chip = LibraryMath.chipOf(catalog.byId(a.exercises[ei].exId, raw: raw))
            }
        }
        .sheet(isPresented: $showCreate) {
            CreateExerciseSheet(onCreated: { id in
                Task { @MainActor in
                    session.add(catalog.byId(id, raw: store.backup.raw), raw: store.backup.raw)
                    dismiss()
                }
            })
        }
        .task { await catalog.load() }
    }

    private func groupTitle(_ t: String) -> some View {
        SheetSectionTitle(text: t)
    }

    private func row(_ e: CatalogExercise) -> some View {
        Button {
            if let ei = replacing {
                if session.replace(ei, with: e, raw: store.backup.raw) { dismiss() } else { already = true }
            } else if session.add(e, raw: store.backup.raw) { dismiss() } else { already = true }
        } label: {
            HStack(spacing: 10) {
                LogThumb(url: (e.custom ? ExPhotoStore.url(e.id) : nil) ?? e.image.map { URL(string: ExerciseImages.base + $0) } ?? nil, muscle: e.muscle)
                VStack(alignment: .leading, spacing: 2) {
                    Text(e.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                    Text([LibraryMath.capW(e.muscle), LibraryMath.capW(e.equip)].filter { !$0.isEmpty }.joined(separator: " \u{00B7} "))
                        .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                }
            }
        }
        .sheetRowCard()
    }
}

/// buildMuscleChips: the 10 group chips, swipeable; the picked one jumps to the front, highlighted
/// and the row scrolls back to the start. Tap it again to clear.
struct MuscleChipRow: View {
    @Binding var chip: String?
    @State private var rowH: CGFloat = 0
    @State private var devChipDone = false
    var body: some View {
        let cats = chip.map { c in LibraryMath.chipCats.filter { $0.0 == c } + LibraryMath.chipCats.filter { $0.0 != c } } ?? LibraryMath.chipCats
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6.6) {
                    ForEach(cats, id: \.0) { c in
                        let on = chip == c.0
                        // Highlight only, no tick (flag f1797728550, 12/19): the shared ChipButtonStyle fill is the
                        // selected look; tapping it again still clears it.
                        Button { withAnimation(.easeOut(duration: 0.2)) { chip = on ? nil : c.0 } } label: { Text(c.1).padding(.horizontal, 0.7) }   // web library chip pill is ~1.4pt wider
                        .buttonStyle(ChipButtonStyle(on: on)).id(c.0)
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                .padding(.vertical, 1)   // room for the 1pt chip outline
                .background(GeometryReader { g in Color.clear.onAppear { rowH = g.size.height }.onChange(of: g.size.height) { _, v in rowH = v } })
            }
            // Library black band (Mr. Roni flags 12/18, repeat): MainTabView's .contentMargins(.bottom, stack height)
            // reaches every ScrollView below it, this horizontal chip row too, so the row grew by the tab bar's height
            // (more with the Return to workout bar up). Zero it here and hold the row to its chips' own height.
            .contentMargins(.vertical, 0, for: .scrollContent)
            .contentMargins(.vertical, 0, for: .scrollIndicators)
            .frame(height: rowH > 0 ? rowH : nil)
            .onChange(of: chip) { _, _ in withAnimation { proxy.scrollTo(cats.first?.0, anchor: .leading) } }
            #if DEBUG
            // Look checks: JACKED_DEV_CHIP=legs opens every chip row with that chip picked (simulator renders only).
            .onAppear { if chip == nil, !devChipDone, let c = ProcessInfo.processInfo.environment["JACKED_DEV_CHIP"], !c.isEmpty { devChipDone = true; chip = c } }
            #endif
        }
    }
}

/// #pcModal: tap plates to load one side of the bar; the total is the bar plus both sides.
struct PlateCalcSheet: View {
    let settings: Settings
    var target: PlateTarget? = nil
    @AppStorage("jk_plateBar") private var bar = ""
    @AppStorage("jk_plateUnit") private var plateUnit = ""
    @State private var perSide: [Double] = []

    var body: some View {
        let lb = settings.isLb, u = settings.unitLabel
        let b = Double(bar) ?? (lb ? 45 : 20)
        let plates: [Double] = lb ? [45, 35, 25, 10, 5, 2.5] : [25, 20, 15, 10, 5, 2.5, 1.25]
        let side = perSide.reduce(0, +)
        VStack(spacing: 16) {
            VStack(spacing: 2) {
                Text("PLATE CALCULATOR").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                if let t = target {
                    Text("\(t.name) · set \(t.set)\(t.weight > 0 ? " · \(WorkoutMath.n(t.weight)) \(u)" : "")")
                        .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).lineLimit(1)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(target?.machine == true ? "Machine start weight (\(u))" : "Bar (\(u))").font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
                TextField(lb ? "45" : "20", text: $bar).keyboardType(.decimalPad).modifier(JackedFieldStyle(focused: false))
            }
            // The whole bar across the box, plates mirrored on both sleeves, heaviest against the collars (flag 12/19:
            // "show the whole bar in the space and whenever added it adds to both sides"). PWA pcBarSvg.
            let pw: CGFloat = perSide.count > 6 ? max(5, (84 / CGFloat(perSide.count)).rounded(.down) - 3) : 12
            let plate = { (p: Double) in RoundedRectangle(cornerRadius: 4).fill(Theme.accent)
                .frame(width: pw, height: 34 + min(46, CGFloat(p / (plates.first ?? 1)) * 46)) }
            ZStack {
                RoundedRectangle(cornerRadius: 3).fill(Theme.muted).frame(height: 10).padding(.horizontal, 8)
                RoundedRectangle(cornerRadius: 3).fill(Theme.text2.opacity(0.35)).frame(width: 92, height: 12)
                HStack(spacing: 0) {
                    HStack(spacing: 3) { Spacer(minLength: 0); ForEach(Array(perSide.reversed().enumerated()), id: \.offset) { _, p in plate(p) } }
                    RoundedRectangle(cornerRadius: 2).fill(Theme.text2).frame(width: 6, height: 22).padding(.leading, 2)
                    Spacer().frame(width: 100)
                    RoundedRectangle(cornerRadius: 2).fill(Theme.text2).frame(width: 6, height: 22).padding(.trailing, 2)
                    HStack(spacing: 3) { ForEach(Array(perSide.enumerated()), id: \.offset) { _, p in plate(p) }; Spacer(minLength: 0) }
                }
            }
            .frame(maxWidth: .infinity).frame(height: 96).clipped()
            .background(TileSurface())   // one tile look (12/20 audit; PWA #pcBarViz)
            Text("TAP PLATES TO ADD TO EACH SIDE").font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 76), spacing: 8)], spacing: 8) {
                ForEach(plates, id: \.self) { p in
                    Button { Haptics.light(); perSide.append(p); perSide.sort(by: >) } label: {
                        Text(WorkoutMath.n(p)).font(Theme.heading(Theme.fs24, .bold)).foregroundStyle(Theme.accent)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(Theme.accent.opacity(0.15), in: RoundedRectangle(cornerRadius: Theme.radius))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.hapticPlain)
                }
            }
            VStack(spacing: 2) {
                Text("\(WorkoutMath.n(b + side * 2)) \(u)").font(Theme.heading(Theme.fs34, .extraBold)).foregroundStyle(Theme.text)
                Text(perSide.isEmpty ? "Just the bar" : "\(WorkoutMath.n(side)) \(u) each side")
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2)
            }
            HStack(spacing: 10) {
                Button { if !perSide.isEmpty { Haptics.light(); perSide.removeLast() } } label: { Label("Undo", systemImage: "arrow.uturn.backward") }
                    .buttonStyle(GhostButtonStyle()).disabled(perSide.isEmpty)
                Button { perSide = [] } label: { Text("Clear") }
                    .buttonStyle(GhostButtonStyle()).disabled(perSide.isEmpty)
            }
            Spacer()
        }
        .padding(20)
        .background(Theme.sheetBg.ignoresSafeArea())
        .onAppear {
            if plateUnit != u { bar = ""; plateUnit = u }
            // A plate-loaded machine (calf press, leg press, Smith) has no 45 lb bar: count just the plates.
            if target?.machine == true { bar = "0" } else if bar == "0" { bar = "" }
            // Load the bar for the lift in progress: heaviest plates first, per side (PWA openPlate(true)).
            if let t = target, t.weight > 0 {
                let plates: [Double] = settings.isLb ? [45, 35, 25, 10, 5, 2.5] : [25, 20, 15, 10, 5, 2.5, 1.25]
                var left = ((t.weight - (Double(bar) ?? (settings.isLb ? 45 : 20))) / 2 * 100).rounded() / 100
                var side: [Double] = []
                for p in plates { while left >= p - 1e-9 { side.append(p); left = ((left - p) * 100).rounded() / 100 } }
                perSide = side
            }
        }
    }
}

/// Achievements drop-down at the top of the finish summary (approved preview, Mr. Roni 12/23). One unlock: the card,
/// tap to open why it was earned (the 1000lb Club lists the three lifts and the total). Several: "N ACHIEVEMENTS
/// UNLOCKED" with the first shown, tap to open the rest. No "See all achievements" link (his amendment 12/23).
/// Same look as the PWA's .fs-ach.
struct AchievementUnlockedCard: View {
    let unlocks: [(tier: LiveTier, title: String, detail: String)]
    @State private var open = false
    /// Icon + colour per unlock: tiers use the tier colour, the untiered badges (12/23) their own icon and colour.
    static let flatIcon = ["variety": "target", "pr": "flame", "consistency": "calendarCheck", "challenge": "dumbbell", "comeback": "arrowUp", "jacked": "crown"]
    static func icon(_ t: LiveTier) -> String { t.key == "cardio" ? "heart" : t.key == "club" ? "trophy" : flatIcon[t.key] ?? "dumbbell" }
    static func color(_ t: LiveTier) -> Color { t.color.map(BadgeUI.color) ?? BadgeUI.tierColor[t.tier] ?? Theme.gold }
    private var divider: some View { Rectangle().fill(Theme.gold.opacity(0.15)).frame(height: 1) }
    var body: some View {
        if let top = unlocks.first {
            let n = unlocks.count
            let c = Self.color(top.tier)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 12) {
                    JIcon(Self.icon(top.tier), 22).foregroundStyle(c)
                        .frame(width: 40, height: 40).overlay(Circle().stroke(c, lineWidth: 2))
                    VStack(alignment: .leading, spacing: 1) {
                        Text(n > 1 ? "\(n) ACHIEVEMENTS UNLOCKED" : "ACHIEVEMENT UNLOCKED").font(Theme.body(Theme.fs11, .semibold)).tracking(0.8).foregroundStyle(Theme.goldSoft).lineLimit(1)
                        Text(top.title).font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.text).lineLimit(1).minimumScaleFactor(0.8)
                        Text(top.detail).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.down").font(.system(size: Theme.fs11, weight: .semibold))
                        .rotationEffect(.degrees(open ? 180 : 0))
                        .foregroundStyle(Theme.gold)
                        .frame(width: 26, height: 26)
                        .background(Theme.gold.opacity(0.1), in: Circle()).overlay(Circle().stroke(Theme.gold.opacity(0.35), lineWidth: 1))
                }
                .padding(.vertical, 10)
                .contentShape(Rectangle())
                .onTapGesture { Haptics.light(); withAnimation(.easeInOut(duration: 0.22)) { open.toggle() } }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isButton)
                .accessibilityValue(open ? "expanded" : "collapsed")
                .accessibilityHint(open ? "Collapses the details" : "Shows the details")
                if open {
                    VStack(alignment: .leading, spacing: 0) {
                        if n > 1 {
                            ForEach(Array(unlocks.dropFirst().enumerated()), id: \.offset) { _, u in
                                let rc = Self.color(u.tier)
                                VStack(spacing: 0) {
                                    divider
                                    HStack(spacing: 10) {
                                        JIcon(Self.icon(u.tier), 15).foregroundStyle(rc)
                                            .frame(width: 30, height: 30).overlay(Circle().stroke(rc, lineWidth: 1.5))
                                        VStack(alignment: .leading, spacing: 1) {
                                            Text(u.title).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(1)
                                            Text(u.detail).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).lineLimit(1)
                                        }
                                        Spacer(minLength: 0)
                                        if !u.tier.tier.isEmpty && u.tier.key != "club" {
                                            Text(u.tier.tier.uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(rc)
                                                .padding(.horizontal, 8).padding(.vertical, 2).overlay(Capsule().stroke(rc, lineWidth: 1))
                                        }
                                    }
                                    .padding(.vertical, 9)
                                }
                            }
                        } else {
                            divider
                            Text(top.tier.why).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                                .fixedSize(horizontal: false, vertical: true).padding(.top, 10).padding(.bottom, top.tier.lines.isEmpty ? 2 : 4)
                            ForEach(Array(top.tier.lines.enumerated()), id: \.offset) { i, l in
                                let parts = l.components(separatedBy: "\t"), last = i == top.tier.lines.count - 1
                                HStack(alignment: .firstTextBaseline) {
                                    if last {
                                        Text((parts.first ?? "").uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.8).foregroundStyle(Theme.goldSoft)
                                        Spacer()
                                        Text((parts.last ?? "").uppercased()).font(Theme.heading(20, .extraBold)).foregroundStyle(Theme.gold)
                                    } else {
                                        Text(parts.first ?? "").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text)
                                        Spacer()
                                        Text(parts.last ?? "").font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.text)
                                    }
                                }
                                .padding(.vertical, 7)
                                .overlay(alignment: .bottom) { if !last { Rectangle().fill(Color.white.opacity(0.06)).frame(height: 1) } }
                            }
                        }
                    }
                    .padding(.bottom, 4)
                    .transition(.opacity.combined(with: .move(edge: .top)))
                }
            }
            .padding(.leading, 14).padding(.trailing, 12)
            .background(Theme.gold.opacity(0.08), in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.gold.opacity(0.3), lineWidth: 1))
            .overlay(alignment: .leading) { Capsule().fill(Theme.gold).frame(width: 3).padding(.vertical, 1) }
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .accessibilityElement(children: .contain)
        }
    }
}

/// #fsModal: the finish summary, plus save-as-routine / update-routine.
struct FinishSummarySheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    let s: WorkoutSession.Summary
    @State private var naming = false
    @State private var routineName = ""
    @State private var done: String?
    @State private var unlocks: [(tier: LiveTier, title: String, detail: String)] = []
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var contentH: CGFloat = 520
    /// Sheet height = content + the bottom safe area, never taller than the screen below the status bar.
    private var fitHeight: CGFloat {
        let win = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
        let screen = win?.bounds.height ?? UIScreen.main.bounds.height
        let top = win?.safeAreaInsets.top ?? 59, bottom = win?.safeAreaInsets.bottom ?? 34
        return min(max(contentH + bottom + 8, 320), screen - top - 12)
    }

    /// The changes against the saved routine: switches (A \u{2192} B), adds, removes, and a new order.
    private func routineChanges(_ rid: String) -> [String] {
        let raw = store.backup.raw
        let was = ((raw["jk_routines"]?.array ?? []).first { $0["id"]?.string == rid }?["exercises"]?.array ?? []).compactMap(\.string)
        let now = s.exerciseIds
        let name = { (id: String) in catalog.byId(id, raw: raw).name }
        let removed = was.filter { !now.contains($0) }, added = now.filter { !was.contains($0) }
        var out: [String] = []
        for (a, b) in zip(removed, added) { out.append("\(name(a)) \u{2192} \(name(b))") }
        for a in added.dropFirst(min(removed.count, added.count)) { out.append("Added \(name(a))") }
        for r in removed.dropFirst(min(removed.count, added.count)) { out.append("Removed \(name(r))") }
        if was.filter(now.contains) != now.filter(was.contains) { out.append("New exercise order") }
        return out.isEmpty ? ["Exercise list changed"] : out
    }

    var body: some View {
        let settings = store.backup.settings
        ScrollView {
            VStack(spacing: 12) {
                if !unlocks.isEmpty { AchievementUnlockedCard(unlocks: unlocks).padding(.top, 18) }
                SFIcon(s.prs.isEmpty ? "dumbbell" : "trophy.fill", 38)
                    .foregroundStyle(s.prs.isEmpty ? Theme.muted : Theme.gold).padding(.top, unlocks.isEmpty ? 24 : 6)
                Text(s.name).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                Text((s.savedToServer ? "Workout complete" : "Workout complete · saved on this phone, will sync when online") + (JackedDate.startedLabel(s.startedAt).map { " · " + $0 } ?? ""))
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                HStack(spacing: 8) {
                    StatTile(v: Self.clock(s.duration), l: "Time", size: Theme.fs24, centered: true); StatTile(v: "\(s.sets)", l: "Sets", size: Theme.fs24, centered: true)
                    StatTile(v: HomeMath.fmtV(settings.display(s.volume)), l: "\(settings.unitLabel) Lifted", size: Theme.fs24, centered: true)
                }
                StatTile(v: "\(s.prs.count)", l: "Personal Records", size: Theme.fs24, color: Theme.gold, centered: true)
                if !s.prs.isEmpty { BlockTitle(text: "New PRs").padding(.top, 6) }
                ForEach(Array(s.prs.enumerated()), id: \.offset) { _, p in
                    VStack(spacing: 2) {
                        Text("★ \(p.name)").font(Theme.body(Theme.fs13, .semibold)).multilineTextAlignment(.center)
                        Text(p.label ?? "\(WorkoutMath.n(settings.display(p.weight)))\(settings.unitLabel) × \(Int(p.reps))")
                            .font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.accent)
                    }
                    .frame(maxWidth: .infinity).padding(12).background(TileSurface())
                }
                if !s.suggested.isEmpty { BlockTitle(text: "Suggested PRs").padding(.top, 6) }
                ForEach(Array(s.suggested.enumerated()), id: \.offset) { _, p in
                    let implied = WorkoutMath.e1rm(p.weight, p.reps)
                    VStack(spacing: 3) {
                        Text(p.name).font(Theme.body(Theme.fs13, .semibold))
                        Text("\(WorkoutMath.n((settings.display(implied) * 10).rounded() / 10))\(settings.unitLabel)")
                            .font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.goldSoft)
                        Text("Estimated from \(WorkoutMath.n(settings.display(p.weight)))\(settings.unitLabel) × \(Int(p.reps)). Becomes your PR once you lift \(WorkoutMath.n((settings.display(implied) * 10).rounded() / 10))\(settings.unitLabel).")
                            .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity).padding(12).background(TileSurface())
                }
                ForEach(Array(s.notes.enumerated()), id: \.offset) { _, n in
                    HStack(alignment: .top, spacing: 8) {
                        Text(n.up ? "▲" : "▼"); Text(n.text).frame(maxWidth: .infinity, alignment: .center).multilineTextAlignment(.center)
                    }
                    .font(Theme.body(Theme.fs13)).foregroundStyle(n.up ? Theme.accent : Theme.muted)
                    .padding(.horizontal, 12).padding(.vertical, 9)
                    .background(TileSurface())
                }
                if let done { Text(done).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.accent) }
                if let r = s.routine, done == nil {
                    // maybeUpdateRoutine: one question listing what changed against the routine.
                    VStack(spacing: 8) {
                        Text("Update \"\(r.name)\"?").font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text)
                        ForEach(routineChanges(r.id), id: \.self) { line in
                            Text(line).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2)
                        }
                        HStack(spacing: 8) {
                            Button("Keep original") { done = "Routine kept as it was" }.buttonStyle(GhostButtonStyle())
                            Button("Update routine") {
                                Task { await session.updateRoutine(id: r.id, ids: s.exerciseIds, store: store, auth: auth); done = "Routine updated" }
                            }.buttonStyle(AccentButtonStyle())
                        }
                    }
                    .padding(14).frame(maxWidth: .infinity)
                    .background(TileSurface())
                }
                if done == nil {
                    Button("Save as a new routine…") { naming = true }.buttonStyle(GhostButtonStyle())
                }
                Button("Done") { dismiss() }.buttonStyle(AccentButtonStyle()).padding(.top, 4)
            }
            .padding(.horizontal, 18).padding(.bottom, 20)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { contentH = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
        // Flag 12/18: the sheet itself is the one card (it already floats clear of the screen edges on
        // iOS 26). No second card drawn inside it, and the height fits the content, capped below the
        // status bar, so the Done button never sits low or under the screen edge on any iPhone size.
        .presentationDetents([.height(fitHeight)])
        .sheetChrome(grabber: false)   // the finish summary has no pull tab (fit card, Done closes)
        .task {
            if unlocks.isEmpty, let id = s.recId {
                unlocks = MetricsMath.summaryUnlocks(raw: store.backup.raw, excluding: id, db: catalog.db)
            }
        }
        .onAppear {
            // New-PR moment: a second, distinct success tap just after the finish one.
            if !s.prs.isEmpty { DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { Haptics.success() } }
        }
        .alert("Name this routine:", isPresented: $naming) {
            TextField("My Routine", text: $routineName)
            Button("Save") {
                Task {
                    await session.saveAsRoutine(name: routineName, ids: s.exerciseIds, store: store, auth: auth)
                    done = "Routine \"\(routineName.isEmpty ? "My Routine" : routineName)\" saved"
                }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// D063: the stored "00:42" shows as "0:42" (minutes unpadded; hours keep their own colon).
    static func clock(_ d: String) -> String {
        var parts = d.split(separator: ":").map(String.init)
        guard parts.count >= 2, let first = parts.first, let n = Int(first) else { return d }
        parts[0] = String(n)
        return parts.joined(separator: ":")
    }
}

/// Exercise photo for the logging screens, the line icon when there is none.
struct LogThumb: View {
    let url: URL?
    let muscle: String
    var size: CGFloat = 40
    var body: some View { ExPhoto(url: url, muscle: muscle, size: size) }
}

/// The one behaviour of the Add Set / minus Set pair, in both directions and in both places that have
/// the pair (the live workout card and the Edit Workout sheet): the same light haptic, the same press
/// style, and the same animation for the layout and for the set row coming in or going out.
enum SetCountMotion {
    static let animation = Animation.easeInOut(duration: 0.22)
    /// Symmetric: a row fades and scales in from the top edge on add and does the reverse on remove.
    static let rowTransition = AnyTransition.opacity.combined(with: .scale(scale: 0.96, anchor: .top))
    @MainActor static func perform(_ change: () -> Void) {
        Haptics.light()
        withAnimation(animation) { change() }
    }
}

/// The Add Set / minus Set pair. Both buttons come from one function, so label, style, size and
/// dimming cannot drift apart; the minus button is always laid out and dimmed at one set.
struct SetCountButtons: View {
    let canRemove: Bool
    let add: () -> Void
    let remove: () -> Void
    var body: some View {
        HStack(spacing: 8) {
            button("+ Add Set", enabled: true, add).frame(maxWidth: .infinity)
            button("\u{2212} Set", enabled: canRemove, remove).frame(width: 90)
        }
        .frame(height: 44)   // PWA .setbtns: one 44pt row, always-present - Set (dimmed at one set)
    }
    private func button(_ title: String, enabled: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(title) }
            .buttonStyle(GhostButtonStyle()).frame(height: 44)
            .disabled(!enabled).opacity(enabled ? 1 : 0.35)
    }
}

// Header buttons used to be iOS 26 system glass, which samples the content behind it and went warm gray. These are
// the flat PWA glass colors (Theme.glassFill / glassBorder) instead, with the system pill switched off.
extension View {
    func flatGlass<S: InsettableShape>(_ shape: S) -> some View {
        background(Theme.glassFill, in: shape).overlay(shape.strokeBorder(Theme.glassBorder, lineWidth: 1)).contentShape(shape)
    }
}
extension ToolbarContent {
    @ToolbarContentBuilder func noSystemGlass() -> some ToolbarContent {
        // sharedBackgroundVisibility only exists in the iOS 26 SDK (Swift 6.2+); older Xcodes build without it.
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { self.sharedBackgroundVisibility(.hidden) } else { self }
        #else
        self
        #endif
    }
}
