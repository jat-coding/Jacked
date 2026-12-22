import SwiftUI

/// index.html #suggestCard (renderSuggest): "Suggested today" under Start Workout, or "Let's get started"
/// with no history yet, plus the trusted pick of the day. ✕ hides it until tomorrow (jk_suggestDismiss).
struct SuggestCard: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var pickFor: String? = nil

    var body: some View {
        let _ = Perf.hit("SuggestCard")
        let raw = store.backup.raw, today = JackedDate.dayKey(Date())
        let m = MetricsMath(raw: raw, lib: ExLib(db: catalog.db, raw: raw))
        if raw["jk_suggestDismiss"]?.string != today {
            let sug = m.suggestions(today: today), pick = m.todaysCuratedPick(today: today)
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text((sug == nil ? "Let's get started" : "Suggested today").uppercased())
                        .font(Theme.heading(Theme.fs24, .extraBold)).tracking(0.6).foregroundStyle(Theme.text)
                    Spacer()
                    // D065: outlined rounded-square dismiss (a card dismiss, not a sheet close)
                    Button { dismiss(today) } label: { JIcon("close", 11) }
                        .buttonStyle(SquareIconButtonStyle(size: 28)).accessibilityLabel("Dismiss")
                }
                .padding(.bottom, Theme.cardTitleGap)
                Text(sug == nil ? "Pick a routine, or start an empty workout." : "A few good options \u{2014} mix it up.")
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).padding(.bottom, 2)
                ForEach(sug ?? []) { s in
                    row(divider: true) {
                        (Text(s.label.capitalized).font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text)
                         + Text(" \u{00B7} " + s.sub).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted))
                    } button: {
                        let rs = m.routinesFor(s.label)
                        startButton("Start") {
                            if rs.count > 1 { withAnimation(.spring(response: 0.34, dampingFraction: 0.72)) { pickFor = s.label } } else { start(s, m, raw: raw) }
                        }
                        // Flag 12/16: several routines for this group -> pick one from a small popover; one starts directly.
                        .originPopover(isPresented: Binding(get: { pickFor == s.label }, set: { if !$0 { pickFor = nil } }),
                                       items: rs.map { r in
                                           OriginMenuItem(title: r["name"]?.string ?? "Routine", image: "ic-dumbbell") {
                                               session.start(routine: r, catalog: catalog, raw: raw)
                                           }
                                       })
                    }
                }
                if let p = pick.pick {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("TRUSTED PICK OF THE DAY").font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted)
                        row(divider: false) {
                            (Text(p.name).font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text)
                             + Text(" \u{00B7} \(p.program) (\(p.source))").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted))
                        } button: { startButton("Start") { startCurated(p, raw: raw) } }
                    }
                    .padding(.top, 8).padding(.top, 2)
                    .overlay(alignment: .top) { Rectangle().fill(Theme.border).frame(height: 1) }
                    .padding(.top, 10)
                }
            }
            .cwCard()
            // Flag f1797908573 (12/21): no extra blue-grey outline; the card keeps the one shared card edge like the
            // calendar and every other card (PWA #suggestCard gets the same --tile-edge).
            .padding(.bottom, Theme.tileGap)
            .task(id: "\(today)|\(store.loadedCode ?? "")|\(store.freshThisLaunch)") {
                // todaysCuratedPick caches the pick per day in the synced blob, like the web app.
                // Only after this launch's server read: a pick made from an old disk copy could disagree with
                // the one another device already cached for today.
                guard store.freshThisLaunch else { return }
                #if DEBUG
                DevHooks.log("suggest: " + (sug ?? []).map { "\($0.label) \($0.sub) [\($0.routine?["name"]?.string ?? "-")]" }.joined(separator: " | ") + " pick=\(pick.pick?.name ?? "-") write=\(pick.write != nil)")
                if let hook = DevHooks.suggest, sug != nil, !Self.hookDone {
                    Self.hookDone = true
                    try? await Task.sleep(nanoseconds: 1_500_000_000)
                    if hook == "dismiss" { dismiss(today) }
                    else if hook == "pick", let p = pick.pick { startCurated(p, raw: raw) }
                    else if let s = (sug ?? []).first(where: { $0.label == hook.lowercased() }) { start(s, m, raw: raw) }
                }
                #endif
                // Recomputed against the merged server copy inside the save, so a pick made from a stale
                // local copy can never overwrite one another device already cached for today.
                if pick.write != nil {
                    let db = catalog.db
                    await store.edit(auth: auth) { r in MetricsMath(raw: r, lib: ExLib(db: db, raw: r)).todaysCuratedPick(today: today).write?(&r) }
                }
            }
        }
    }

    #if DEBUG
    private static var hookDone = false
    #endif

    private func row<L: View, B: View>(divider: Bool, @ViewBuilder label: () -> L, @ViewBuilder button: () -> B) -> some View {
        HStack(spacing: 8) { label().lineLimit(2); Spacer(minLength: 4); button() }
            .padding(.vertical, 8)
            .overlay(alignment: .top) { if divider { Rectangle().fill(Theme.border).frame(height: 1) } }
    }

    private func startButton(_ title: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            // Flag f1797585944: every row's Start is one size (Medium 13pt text, 72 x 36), so a long
            // routine name never widens the button into the row text. Same as the web .btn.sgst.
            Text(title).lineLimit(1).frame(width: 48, height: Theme.btnMedium)
        }
        .buttonStyle(SmallAccentButtonStyle(fontSize: Theme.fs13, vertical: 0))
    }

    /// dismissSuggest(): hidden until tomorrow, saved through the careful save layer.
    private func dismiss(_ today: String) {
        Task { await store.edit(auth: auth) { $0["jk_suggestDismiss"] = .string(today) } }
    }

    /// The row's Start: startRW on the matching routine, else startGroupWorkout(lbl).
    private func start(_ s: MetricsMath.Suggestion, _ m: MetricsMath, raw: [String: JSONValue]) {
        if let r = s.routine { session.start(routine: r, catalog: catalog, raw: raw); return }
        let ids = m.groupWorkoutIds(s.label)
        if ids.isEmpty { session.startEmpty() } else { session.start(name: s.label.prefix(1).uppercased() + s.label.dropFirst(), ids: ids, catalog: catalog, raw: raw) }
    }

    /// startCuratedRoutine: your saved copy if you added the program, else the routine ad hoc (nothing saved).
    private func startCurated(_ p: MetricsMath.CuratedPick, raw: [String: JSONValue]) {
        guard Curated.programs.indices.contains(p.pi), Curated.programs[p.pi].routines.indices.contains(p.ri) else { return }
        let prog = Curated.programs[p.pi], rt = prog.routines[p.ri], tag = prog.name + " \u{00B7} " + prog.source
        if let existing = (raw["jk_routines"]?.array ?? []).compactMap(\.object).first(where: { $0["name"]?.string == rt.name && $0["desc"]?.string == tag }) {
            session.start(routine: existing, catalog: catalog, raw: raw)
        } else {
            session.start(name: rt.name, ids: rt.ids, catalog: catalog, raw: raw)
        }
    }
}
