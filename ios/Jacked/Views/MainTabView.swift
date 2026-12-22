import SwiftUI

private struct TabActiveKey: EnvironmentKey { static let defaultValue = true }
extension EnvironmentValues { var tabActive: Bool { get { self[TabActiveKey.self] } set { self[TabActiveKey.self] = newValue } } }

/// The PWA's bottom nav: Routines, Library, Home (centered, the default), Metrics, Friends.
struct MainTabView: View {
    @EnvironmentObject private var auth: AuthStore
    @StateObject private var store = BackupStore()
    @StateObject private var session = WorkoutSession()
    @StateObject private var catalog = ExerciseCatalog()
    @StateObject private var friends = FriendsStore()
    @State private var barH: CGFloat = 40
    /// Measured height of the floating bottom stack (resume bar spacer + capsule); tab scroll content is inset by it.
    @State private var stackH: CGFloat = 0
    @State private var bottomSafe: CGFloat = 0
    @State private var tab: Tab = Tab(rawValue: DevHooks.tab ?? "") ?? .home
    @ObservedObject private var invite = InviteLink.shared
    @Environment(\.scenePhase) private var scenePhase
    /// PULL ON FOCUS throttle (_lastFocusPull): at most one cloud pull a minute.
    @State private var lastFocusPull = Date.distantPast
    /// Hidden on-device bench (long-press the version line in Profile).
    @StateObject private var deviceBench = DeviceBench()

    /// Tabs opened at least once; unvisited ones are not built, so launch does no work for screens never opened.
    @State private var visited: Set<Tab> = []
    @State private var welcomeCode: String?

    enum Tab: String, Hashable { case routines, library, home, metrics, friends }

    @ViewBuilder private func tabPane<C: View>(_ t: Tab, @ViewBuilder _ content: () -> C) -> some View {
        if visited.contains(t) || tab == t {
            content()
                .environment(\.tabActive, tab == t)
                .opacity(tab == t ? 1 : 0)
                .allowsHitTesting(tab == t)
                .accessibilityHidden(tab != t)
                .zIndex(tab == t ? 1 : 0)
        }
    }

    var body: some View {
        // Not a TabView: its page container animates content whenever `tab` changes inside withAnimation, which
        // cross-blended the outgoing and incoming screens. Here every visited tab stays mounted (state and scroll
        // position survive) and a switch is an instant opacity flip; only the nav pill glides.
        ZStack {
            tabPane(.routines) { RoutinesView() }
            tabPane(.library) { LibraryView() }
            tabPane(.home) { HomeView() }
            tabPane(.metrics) { MetricsView() }
            tabPane(.friends) { FriendsView() }
        }
        .transaction { $0.animation = nil }
        .onAppear { LiveActivityControls.register(session: session, store: store, auth: auth) }
        .onChange(of: tab, initial: true) { _, t in visited.insert(t); FlagShake.shared.route = "tab/\(t.rawValue)" }
        // Tab content runs full-bleed under the floating stack (like the PWA); each ScrollView's content margin
        // is the stack height minus the home-indicator inset it already clears, so the last row ends just above it.
        .contentMargins(.bottom, max(0, stackH - bottomSafe), for: .scrollContent)
        .contentMargins(.bottom, max(0, stackH - bottomSafe), for: .scrollIndicators)
        .background(GeometryReader { g in Color.clear.onAppear { bottomSafe = g.safeAreaInsets.bottom }.onChange(of: g.safeAreaInsets.bottom) { _, v in bottomSafe = v } })
        .overlay(alignment: .bottom) {
            // The resume bar is an overlay on the capsule, not part of the inset: overlays add no layout
            // height, so the tab bar sits at the same y with or without an open workout. The bar's bottom
            // edge is lifted by its own measured height so it floats just above the capsule.
            VStack(spacing: 0) {
            // #restBar floats over every page while resting (the PWA's restTick); on the workout screen itself
            // the workout's own copy shows instead, so this one hides while that sheet is up.
            GlobalRestBar(live: session.live)
            // Reserve the resume bar's height so list content ends above it instead of sliding under it.
            if session.active != nil && !session.presented { Color.clear.frame(height: barH + 8) }
            NavCapsule(tab: $tab, requests: friends.friends.filter(\.pending).count)
                .overlay(alignment: .top) {
                    if session.active != nil && !session.presented {
                        Button { Haptics.light(); session.presented = true } label: {
                            HStack(spacing: 8) {
                                Label("Return to workout", systemImage: "arrow.uturn.left")
                                // updateResumeBar: the bar carries the running time.
                                ElapsedClock(start: session.active?.startedAt ?? 0, color: Theme.onAccent.opacity(0.8))
                            }
                                .font(Theme.body(Theme.fs13, .semibold))
                                .foregroundStyle(Theme.onAccent).padding(.horizontal, 18).padding(.vertical, 10)
                                .background(Theme.accent, in: Capsule())
                        }
                        .background(GeometryReader { g in Color.clear.onAppear { barH = g.size.height } })
                        .offset(y: -(barH + 8))
                        .transition(.identity)
                    }
                }
            }
            .background(GeometryReader { g in Color.clear.preference(key: BottomStackHKey.self, value: g.size.height) })
        }
        .onPreferenceChange(BottomStackHKey.self) { stackH = $0 }
        .ignoresSafeArea(.keyboard)
        .overlay { GoldEdgeGlow(bottom: max(0, stackH - bottomSafe)) }   // PWA: the glow stops above the tab bar
        // While the workout sheet is up, everything around it (status strip, island, bottom bars) is the header colour.
        .overlay { Theme.sheetBg.ignoresSafeArea().opacity(session.presented ? 1 : 0).allowsHitTesting(false).animation(.easeInOut(duration: 0.25), value: session.presented) }
        .overlay(alignment: .top) { ToastView(text: $session.toast) }
        .fullScreenCover(item: Binding(get: { welcomeCode.map(WelcomeID.init) }, set: { welcomeCode = $0?.id })) { w in
            WelcomeStep(code: w.id) { welcomeCode = nil }
        }
        .overlay {
            // D078: the app's own confirm card (teal Resume), not the grey system action sheet.
            if session.askResume {
                ConfirmCard(title: "Resume your unfinished workout?", message: "You left a workout open. Pick it up where you stopped, or throw it away.") {
                    Button("Resume") { session.askResume = false; session.presented = true }.buttonStyle(AccentButtonStyle())
                    Button("Discard") { Haptics.warning(); session.cancel() }.buttonStyle(DestructiveGhostButtonStyle())
                }
                .zIndex(10)
            }
        }
        .animation(.easeOut(duration: 0.2), value: session.askResume)   // outside the inset: the keyboard never lifts the tab bar (or the screens under it)
        .onChange(of: invite.pending, initial: true) { _, c in if c != nil { tab = .friends } }   // sp('leaderboard') for an invite link
        .onReceive(NotificationCenter.default.publisher(for: .jackedOpenTab)) { n in
            if let t = (n.object as? String).flatMap(Tab.init(rawValue:)) { tab = t }
        }
        .sheet(isPresented: $session.presented) {
            ActiveWorkoutView(live: session.live)
                .environmentObject(auth).environmentObject(store).environmentObject(session).environmentObject(catalog)
                .preferredColorScheme(.dark)
                .presentationDetents([.large]).popup()
                .presentationBackgroundInteraction(.enabled)   // no black dim over the strip above the sheet
                // minimize = swipe down; the workout lives in WorkoutSession, nothing is lost
        }
        .choiceConfirm(busyPrompt, cancel: "Keep it", isPresented: Binding(get: { session.busyStart != nil }, set: { if !$0 { session.busyStart = nil } }),
                       choices: [ChoiceButton(title: "Discard & start", destructive: true) { Haptics.warning(); let f = session.busyStart; session.busyStart = nil; f?() }])
        .onReceive(NotificationCenter.default.publisher(for: .jackedDeviceBench)) { _ in
            let (st, se, ca) = (store, session, catalog)
            Task { await deviceBench.run(store: st, session: se, catalog: ca) { t in withAnimation(.spring(response: 0.34, dampingFraction: 0.82)) { tab = t } } }
        }
        .overlay(alignment: .top) {
            if let s = deviceBench.status {
                Text(s + " \u{2014} please don't touch the screen").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.onAccent)
                    .padding(.horizontal, 12).padding(.vertical, 6).background(Theme.accent, in: Capsule()).padding(.top, 4).allowsHitTesting(false)
            }
        }
        .sheet(item: $deviceBench.report) { r in DeviceBenchReportSheet(report: r) }
        .sheet(item: $session.summary) { s in
            FinishSummarySheet(s: s)
                .environmentObject(auth).environmentObject(store).environmentObject(session).environmentObject(catalog)
        }
        .modifier(LivePromptModifier(live: session.share))
        .environmentObject(store)
        .environmentObject(session)
        .environmentObject(catalog)
        .environmentObject(friends)
        .environment(\.jkWrap, { [auth, store, session, catalog, friends] v in
            AnyView(v.environmentObject(auth).environmentObject(store).environmentObject(session).environmentObject(catalog).environmentObject(friends).preferredColorScheme(.dark))
        })
        .task {
            #if DEBUG
            if let dy = DevHooks.scroll {
                try? await Task.sleep(nanoseconds: 9_000_000_000)
                @MainActor func scrollViews(_ v: UIView) -> [UIScrollView] {
                    var out = (v as? UIScrollView).map { [$0] } ?? []
                    for c in v.subviews { out += scrollViews(c) }
                    return out
                }
                let win = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
                let onScreen = win.map(scrollViews)?.filter { $0.window != nil && $0.convert($0.bounds, to: nil).intersects(UIScreen.main.bounds) && $0.contentSize.height > $0.bounds.height } ?? []
                if let sv = onScreen.max(by: { $0.contentSize.height < $1.contentSize.height }) {
                    sv.setContentOffset(CGPoint(x: 0, y: -sv.adjustedContentInset.top + dy), animated: false)
                }
            }
            #endif
        }
        // hydrateAWFromLib: a workout started before the library loaded gets its real equipment (Bodyweight) now.
        .onChange(of: catalog.db.count) { _, _ in session.hydrateFromLibrary(catalog, raw: store.backup.raw) }
        .task(id: "\(store.updatedAt ?? "")|\(catalog.db.count)|\(store.backup.history.count)") {
            // syncMe(): publish this phone's stats for friends' boards once the server copy and the
            // exercise library are in, and again after every landed save (FriendsStore skips no-ops).
            guard let code = auth.session?.code, store.loadedCode == code, store.lastSynced != nil, !catalog.db.isEmpty else { return }
            let raw = store.backup.raw, m = MetricsMath(raw: raw, lib: ExLib(db: catalog.db, raw: raw))
            let (f, a, cols) = (friends, auth, m.publishColumns(badges: m.computeBadges().list))
            Task { await f.publish(cols, auth: a) }
        }
        .task(id: "gold|\(store.updatedAt ?? "")|\(catalog.db.count)|\(store.backup.history.count)") {
            // computeBadges flips data-jacked in the PWA: the gold look follows the Jacked badge, re-checked on every landed save.
            guard let code = auth.session?.code, store.loadedCode == code, !catalog.db.isEmpty else { return }
            let raw = store.backup.raw
            if let g = DevHooks.gold { GoldState.shared.preview(g); return }
            GoldState.shared.set(MetricsMath(raw: raw, lib: ExLib(db: catalog.db, raw: raw)).computeBadges().list.last { $0.name == "Jacked" }?.earned ?? false)
        }
        .task(id: session.active?.id) {
            // updWT's idle check: an open workout auto-completes 30 min after its last input even while the app stays
            // in front (the screen is kept awake during a workout, so scenePhase alone would never catch it).
            while !Task.isCancelled, session.active != nil {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                if !Task.isCancelled, scenePhase == .active, session.active != nil, session.isStale(), !session.askResume {
                    await session.autoFinishStale(store: store, auth: auth)
                }
            }
        }
        .onChange(of: scenePhase) { _, p in
            guard p == .active, auth.session != nil else { return }
            session.share.becameActive()   // visibilitychange: reconcile with the other device, settle finishes made offline
            // Coming back to the app (the PWA's visibilitychange handlers): unsent changes go out
            // again (drainSync), and outside a workout the cloud copy is pulled, at most once a
            // minute, so a workout logged on the watch or the web shows up (PULL ON FOCUS).
            // Friends refresh too when that tab is the one showing.
            if session.active != nil && session.isStale() && !session.askResume {
                Task { await session.autoFinishStale(store: store, auth: auth) }
            } else if session.active != nil {
                if store.dirty { Task { _ = await store.push(auth: auth) } }
            } else if Date().timeIntervalSince(lastFocusPull) >= 60 {
                lastFocusPull = Date()
                Task { await store.refresh(auth: auth) }
            }
            // Every return to the front refreshes friends so the icon badge stays current (not only on the tab).
            Task { await friends.refresh(auth: auth) }
        }
        .task(id: auth.session?.code) {
            Task { await prewarmTabs() }   // cancelled with nothing: it only ever inserts into `visited`
            session.share.attach(session: session, store: store, auth: auth, catalog: catalog)
            if let code = auth.session?.code {
                session.load(code: code)
                // onAuthed: friends + request dot ready before the Friends tab is ever opened.
                friends.loadCache(code: code)
                let (f, a) = (friends, auth)
                Task { await f.refresh(auth: a) }
                if WelcomeStep.pendingCode == code { WelcomeStep.pendingCode = nil; welcomeCode = code }
                await store.start(for: code, auth: auth)
                // ob0 "Restore from a backup file": the file picked before signing in is laid over this account.
                if let b = PendingRestore.take() {
                    var res: (written: [String], rejected: [String]) = ([], [])
                    _ = await store.edit(auth: auth) { raw in res = ImportMath.applyBundle(&raw, b) }
                    session.toast = res.written.isEmpty ? "Nothing importable in that backup file" : "Backup restored"
                }
                await session.resolveOnLaunch(store: store, auth: auth)
                session.share.boot()   // liveBoot: Realtime on this account's row, flush an offline finish, reconcile once
                // Listen to the watch from launch, not only after the first workout change: its hello gets the open workout
                // back, and a workout it started is pulled in through the shared live row.
                let liveShare = session.share
                WatchHandoff.start { liveShare.becameActive() }
                await catalog.load()
                await runDevLog()
                if let n = DevHooks.fakeBadge { try? await Task.sleep(nanoseconds: 5_000_000_000); AppBadge.set(n) }
                #if DEBUG
                if DevHooks.tapBench { await runTapBench() }
                if DevHooks.appBench { await runAppBench() }
                #endif
            } else { session.share.shutdown() }
        }
    }
}

extension MainTabView {
    /// Prewarm: a tab is built on its first open, which cost 80-370 ms on the tap (measured, Friends worst). Once the
    /// launch has settled, mount the other tabs one per beat while the user is idle, so every tap is only the opacity flip.
    func prewarmTabs() async {
        guard auth.session != nil else { return }
        try? await Task.sleep(nanoseconds: 2_500_000_000)
        for t in [Tab.routines, .library, .metrics, .friends] where !Task.isCancelled {
            if !visited.contains(t) { visited.insert(t) }
            try? await Task.sleep(nanoseconds: 700_000_000)
        }
    }
}

private struct BottomStackHKey: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

extension MainTabView {
    /// DEBUG DevHooks: log a scripted workout through the same session calls the buttons use,
    /// then (JACKED_DEV_FINISH) finish it through the real save path.
    func runDevLog() async {
        guard store.loadedCode != nil else { return }
        let raw = store.backup.raw
        if DevHooks.cancel, session.active != nil { session.cancel() }
        // TEST MODE (JACKED_DEV_SEEDWORKOUT=<n>): a ready n-exercise workout for the tap-speed test.
        if let n = DevHooks.seedWorkout, session.active == nil {
            session.startEmpty()
            for c in catalog.all(custom: raw).filter({ $0.tracking == "weight_reps" && !$0.custom }).prefix(n) { session.add(c, raw: raw) }
            for ei in 0..<(session.active?.exercises.count ?? 0) {
                while (session.active?.exercises[ei].sets.count ?? 0) < 3 { session.addSet(ei) }
            }
            session.presented = true
            DevHooks.log("dev seeded workout: \(session.active?.exercises.count ?? 0) exercises")
        }
        if let script = DevHooks.logScript, session.active == nil {
            if let rid = DevHooks.routine,
               let r = (raw["jk_routines"]?.array ?? []).compactMap(\.object).first(where: { $0["name"]?.string == rid }) {
                session.start(routine: r, catalog: catalog, raw: raw)
            } else if let day = DevHooks.logDay { session.startEmpty(on: day) } else { session.startEmpty() }
            for (i, part) in script.split(separator: ";").enumerated() {
                let kv = part.split(separator: "=", maxSplits: 1)
                guard kv.count == 2 else { continue }
                let exId = String(kv[0])
                var ei = session.active?.exercises.firstIndex { $0.exId == exId } ?? -1
                if ei < 0 { session.add(catalog.byId(exId, raw: raw), raw: raw); ei = (session.active?.exercises.count ?? 1) - 1 }
                for (si, st) in kv[1].split(separator: ",").enumerated() {
                    let wr = st.split(separator: "x").map { Double($0.trimmingCharacters(in: .whitespaces)) ?? 0 }
                    while (session.active?.exercises[ei].sets.count ?? 0) <= si { session.addSet(ei) }
                    let lb = store.backup.settings.isLb && WorkoutMath.isWT(session.active!.exercises[ei])
                    session.set(ei, si, weight: (wr.first ?? 0) / (lb ? 2.20462 : 1), reps: wr.count > 1 ? wr[1] : 0)
                    session.toggle(ei, si, raw: raw, settings: store.backup.settings)
                }
                _ = i
            }
            for i in DevHooks.superset { session.linkSuperset(i) }
            if let u = DevHooks.durUnit {
                for (i, e) in (session.active?.exercises ?? []).enumerated() where e.tracking == "duration" { session.setDurUnit(i, u) }
            }
            DevHooks.log("dev workout started: \(session.active?.exercises.count ?? 0) exercises")
        }
        #if DEBUG
        await runLAStress()
        #endif
        if let n = DevHooks.restDemo, session.active != nil { session.startRest(n); DevHooks.log("dev rest started: \(n)s, live activities \(RestLiveActivity.liveCount)") }
        if let out = DevHooks.shareCardOut {
            let card = WorkoutShareCard(name: "Push Day", dateLabel: Date().formatted(.dateTime.month(.abbreviated).day().year()),
                                        duration: "52:10", sets: 18, volume: HomeMath.fmtV(store.backup.settings.display(14230)), unit: store.backup.settings.unitLabel,
                                        prs: [("Bench Press", "185\(store.backup.settings.unitLabel) \u{00D7} 5"), ("Overhead Press", "115\(store.backup.settings.unitLabel) \u{00D7} 6")])
            if let png = card.render()?.pngData() { try? png.write(to: URL(fileURLWithPath: out)); DevHooks.log("share card written: \(out) \(png.count) bytes") }
        }
        if let n = DevHooks.note {
            let ok = await store.setExNote(n.exId, n.text, auth: auth)
            DevHooks.log("dev note saved=\(ok)")
        }
        if DevHooks.finish, session.active != nil {
            session.presented = true
            try? await Task.sleep(nanoseconds: 1_500_000_000)
            let t0 = Date()
            await session.finish(store: store, auth: auth)
            let shownMs = Int(Date().timeIntervalSince(t0) * 1000)
            let saved = await session.lastSave?.value ?? false
            DevHooks.log("dev workout finished, summary shown in \(shownMs)ms, saved to server: \(saved), prs \(session.summary?.prs.count ?? -1)")
        } else if session.active != nil && DevHooks.logScript != nil {
            session.presented = true
        }
    }
}

extension MainTabView {
    var busyPrompt: String {
        let n = session.busySets
        return "You have a workout in progress\(n > 0 ? " (\(n) set\(n > 1 ? "s" : "") logged)" : ""). Discard it and start a new one?"
    }
}

struct PlaceholderTab: View {
    let title: String
    let note: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            PageHeader(title: title, accentDot: false)
            Spacer()
            Text(note)
                .font(Theme.body(Theme.fs13))
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
            Spacer()
        }
        .padding(.horizontal, 16)
        .background(Theme.bg.ignoresSafeArea())
    }
}

/// `.ph` / `.pt`: the big condensed page title at the top of every tab.
struct PageHeader<Trailing: View>: View {
    @ObservedObject private var gold = GoldState.shared
    let title: String
    /// Only Home's "JACKED." carries the teal dot (index.html:744); every other tab title is plain.
    var accentDot = false
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack {
            // Held Jacked: the whole title incl. the dot is shimmering gold (`.pt` / `.pt span`).
            (Text(title) + Text(accentDot ? "." : "").foregroundColor(gold.held ? Theme.gold : Theme.accent))
                .font(Theme.heading(Theme.fs34, accentDot ? .black : .extraBold))   // JACKED wordmark keeps the original Black (900)
                .tracking(1)
                .foregroundStyle(Theme.text)
                .titleGoldShimmer()
            Spacer()
            trailing()
        }
        .frame(height: 62)
        .padding(.bottom, 8)   // a little air between the title row and the first card, on every tab
    }
}

extension View {
    /// PWA `.ph{position:sticky;top:0}`: the page title row (and its trailing button / avatar) stays pinned at the top
    /// of the tab while the content scrolls beneath it. Fixed 62pt row under the status bar on an opaque Theme.bg band
    /// (the PWA's header is flat --bg, no blur), identical on every tab. Apply to the tab's ScrollView.
    func pinnedPageHeader<T: View>(_ title: String, accentDot: Bool = false, @ViewBuilder trailing: @escaping () -> T) -> some View {
        safeAreaInset(edge: .top, spacing: 0) {
            PageHeader(title: title, accentDot: accentDot, trailing: trailing)
                .padding(.horizontal, 16)
                .frame(maxWidth: .infinity)
                .background(Theme.bg.ignoresSafeArea(edges: .top))
        }
    }
}

extension PageHeader where Trailing == EmptyView {
    init(title: String, accentDot: Bool = false) {
        self.init(title: title, accentDot: accentDot, trailing: { EmptyView() })
    }
}

/// `.es`: the one empty state. Centred, 44pt above and below, condensed 22pt title in text2, muted line under it.
struct EmptyState: View {
    let title: String
    var subtitle: String? = nil
    var body: some View {
        VStack(spacing: 6) {
            Text(title).font(Theme.heading(Theme.fs24, .bold)).foregroundStyle(Theme.text2)
            if let subtitle { Text(subtitle).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted) }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity).padding(.vertical, 44).padding(.horizontal, 20)
    }
}

/// `.blk-t`: uppercase condensed section title.
struct BlockTitle: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(Theme.heading(Theme.fs24, .extraBold))
            .tracking(0.6)
            .foregroundStyle(Theme.text)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.bottom, Theme.cardTitleGap)
    }
}

/// `.sec` / `.cw` (the PWA's "hybrid layout" card, index.html:619): soft top-to-bottom gradient
/// #1a1a21 -> #131318, 20pt radius, no border, a 1px top highlight and a deep drop shadow.
/// Pass `fill` for a flat inner card (stat well, list row) instead; those keep a 1px border.
struct CardBackground: ViewModifier {
    @ObservedObject private var gold = GoldState.shared
    var fill: Color? = nil
    var radius: CGFloat = Theme.radiusCard
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius)
        if fill != nil {
            // ONE TILE LOOK 12/19: any flat inner card is the shared tile (bg3, 14 radius, no edge), whatever fill was asked.
            content.background(TileSurface())
        } else {
            content
                .background(
                    shape.fill(Theme.cardFill)   // one card shade #16161c (Metrics), flat
                        .shadow(color: .black.opacity(0.55), radius: 15, x: 0, y: 12)
                )
                .overlay(shape.strokeBorder(Theme.tileEdge, lineWidth: 1))   // always-on card edge (12/20 5:06 PM), PWA .card inset 1px --tile-edge
                // :root[data-jacked] .sec/.cw/...: gold outline inside the radius, adds no layout.
                .overlay { if gold.held { shape.strokeBorder(Theme.gold.opacity(0.5), lineWidth: 1.5) } }
        }
    }
}

extension View {
    /// `fill: nil` = the PWA gradient card; `fill:` = a flat inner card with a hairline border.
    func card(fill: Color? = nil, radius: CGFloat? = nil) -> some View {
        modifier(CardBackground(fill: fill, radius: radius ?? (fill == nil ? Theme.radiusCard : Theme.radius)))
    }
    /// The one tile look: flat bg3, 14 radius, always-on 1px tileEdge, no shadow. `pad: false` when the caller sets its own padding.
    func tile(pad: Bool = true) -> some View {
        padding(pad ? Theme.tilePad : 0).background(TileSurface())
    }
    /// The standard top-level card: `.cw` padding (18) + the card background.
    func cwCard() -> some View { padding(Theme.cardPad).card() }
}

/// The PWA's floating bottom nav: a frosted capsule (nav, index.html:99/535), five buttons, and a teal pill
/// (#navInd) that glides to the selected one. Icons 20pt, labels 9pt semibold uppercase.
struct NavCapsule: View {
    @ObservedObject private var gold = GoldState.shared
    @Binding var tab: MainTabView.Tab
    let requests: Int
    @Namespace private var ind
    private let items: [(MainTabView.Tab, String, String)] = [
        (.routines, "tab-routines", "Routines"), (.library, "tab-library", "Library"), (.home, "tab-home", "Home"),
        (.metrics, "tab-metrics", "Metrics"), (.friends, "tab-friends", "Friends")]

    var body: some View {
        HStack(spacing: 0) {
            ForEach(items, id: \.0) { it in
                let on = tab == it.0
                let hue = gold.held ? Theme.gold : Theme.accent   // :root[data-jacked] .nb.active / #navInd
                Button { Haptics.light(); withAnimation(.spring(response: 0.34, dampingFraction: 0.82)) { tab = it.0 } } label: {
                    VStack(spacing: 3) {
                        JIcon(it.1, 20).shadow(color: on ? hue.opacity(0.7) : .clear, radius: gold.held ? 9 : 5)
                        Text(it.2.uppercased()).font(Theme.body(Theme.fs9, .semibold)).tracking(0.3).lineLimit(1)
                    }
                    .foregroundStyle(on ? hue : Theme.muted)
                    .padding(.top, 8).padding(.bottom, 9).frame(maxWidth: .infinity)
                    .background {
                        // Same as the PWA's #navInd: fills the whole button (no inset), radius 24, so the pill is as wide
                        // and as tall as the tab. Teal .16 fill with a .28 teal inner border.
                        if on {
                            RoundedRectangle(cornerRadius: 24, style: .circular).fill(hue.opacity(0.16))
                                .overlay { RoundedRectangle(cornerRadius: 24, style: .circular).strokeBorder(gold.held ? Theme.gold.opacity(0.5) : hue.opacity(0.28), lineWidth: 1) }
                                .matchedGeometryEffect(id: "ind", in: ind)
                        }
                    }
                    .overlay(alignment: .top) {
                        if it.0 == .friends && requests > 0 {
                            Text(requests > 99 ? "99+" : "\(requests)")
                                .font(.system(size: Theme.fs10, weight: .semibold)).foregroundStyle(Theme.text)
                                .padding(.horizontal, 4).frame(minWidth: 16, minHeight: 16)
                                .background(Theme.red, in: Capsule())
                                .overlay(Capsule().stroke(Theme.bg, lineWidth: 2))
                                .offset(x: 14, y: 2)
                                .accessibilityLabel("\(requests) friend requests")
                        }
                    }
                    .contentShape(Capsule())
                }
                .buttonStyle(.hapticPlain)
                .accessibilityLabel(it.2).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(5)
        // Flag 12/16: translucent black like the PWA (rgba(8,8,12,.6) + blur(8px)): content scrolls faintly
        // through. No system material: its own tint picked up warm content and read brownish (Mr. Roni,
        // 2026-11-30), so this is a plain Gaussian blur of what is behind plus the same dark tint as the web.
        .background { ZStack { NavBackdropBlur(radius: 8); Theme.navTint }.clipShape(Capsule()) }
        .environment(\.colorScheme, .dark)
        .overlay(Capsule().strokeBorder(gold.held ? Theme.gold.opacity(0.5) : Theme.glassBorder, lineWidth: 1))
        .shadow(color: .black.opacity(0.6), radius: 15, x: 0, y: 10)
        .padding(.horizontal, 12).padding(.bottom, -14)   // parity r6: web nav sits 20pt above the screen bottom, 62pt tall
    }
}

#if DEBUG
import QuartzCore
extension MainTabView {
    /// JACKED_DEV_TAPBENCH=1: a 6 x 4 workout, then every set's check is tapped the way SetRow's button does it
    /// (the deferred session.toggle). Prints the main-thread time of the toggle itself, the time until the last
    /// runloop turn that still rendered anything, and body evaluations per view type.
    func runTapBench() async {
        guard store.loadedCode != nil else { return }
        if session.active != nil { session.cancel() }
        let raw = store.backup.raw
        let cats = catalog.all(custom: raw).filter { $0.tracking == "weight_reps" && !$0.name.isEmpty }.prefix(6)
        session.startEmpty()
        for c in cats { session.add(c, raw: raw) }
        for ei in 0..<(session.active?.exercises.count ?? 0) { while (session.active?.exercises[ei].sets.count ?? 0) < 4 { session.addSet(ei) } }
        session.presented = true
        try? await Task.sleep(nanoseconds: 3_000_000_000)
        DevHooks.log("tapbench: \((raw["jk_hist"]?.array ?? []).count) history workouts, \(session.active?.exercises.count ?? 0) exercises")
        var lastRender: CFAbsoluteTime = 0
        let obs = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, Int.max) { _, _ in
            if Perf.total > 0 { lastRender = CFAbsoluteTimeGetCurrent(); Perf.total = 0 }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), obs, .commonModes)
        var rows: [(sync: Double, frame: Double, counts: [String: Int])] = []
        var ei = 0, si = 0
        let nEx = session.active?.exercises.count ?? 0
        for k in 0..<(nEx * 4) {
            ei = k / 4; si = k % 4
            try? await Task.sleep(nanoseconds: 400_000_000)
            Perf.reset(); lastRender = 0
            let t0 = CFAbsoluteTimeGetCurrent()
            let s = store.backup.settings
            session.toggle(ei, si, raw: store.backup.raw, settings: s, to: true)
            let t1 = CFAbsoluteTimeGetCurrent()
            try? await Task.sleep(nanoseconds: 300_000_000)
            rows.append(((t1 - t0) * 1000, lastRender > 0 ? (lastRender - t0) * 1000 : -1, Perf.counts))
            DevHooks.log(String(format: "tapbench tap %d: toggle() %.1f ms, tap-to-last-render %.1f ms | bodies %@", k, (t1 - t0) * 1000, lastRender > 0 ? (lastRender - t0) * 1000 : -1, Perf.counts.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: " ")))
        }
        CFRunLoopRemoveObserver(CFRunLoopGetMain(), obs, .commonModes)
        let syncs = rows.map(\.sync).sorted(), frames = rows.map(\.frame).sorted()
        DevHooks.log(String(format: "tapbench SUMMARY n=%d toggle() median %.1f max %.1f ms; tap-to-last-render median %.1f max %.1f ms",
                            rows.count, syncs[syncs.count / 2], syncs.last ?? 0, frames[frames.count / 2], frames.last ?? 0))
    }
}
#endif

#if DEBUG
extension MainTabView {
    /// JACKED_DEV_APPBENCH=1: app-wide responsiveness. Phase A idle (nothing open), B idle with a minimized workout open,
    /// C tab-switch taps through NavCapsule's own state change, with and without that workout. Reports main-thread stalls
    /// over 50 ms, main-queue latency, and tap-to-last-render per tap.
    func runAppBench() async {
        guard store.loadedCode != nil else { return }
        HangWatch.start()
        if session.active != nil { session.cancel() }
        DevHooks.log("appbench: \((store.backup.raw["jk_hist"]?.array ?? []).count) history workouts")
        var lastRender: CFAbsoluteTime = 0
        let obs = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, Int.max) { _, _ in
            if Perf.total > 0 { lastRender = CFAbsoluteTimeGetCurrent(); Perf.total = 0 }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), obs, .commonModes)
        func idle(_ label: String, secs: Double) async {
            let m = HangWatch.mark(); Perf.reset()
            try? await Task.sleep(nanoseconds: UInt64(secs * 1e9))
            DevHooks.log("appbench idle \(label) \(Int(secs))s: \(HangWatch.summary(since: m)) | bodies \(Perf.counts.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: " "))")
        }
        func switches(_ label: String) async {
            let order: [Tab] = [.routines, .library, .metrics, .friends, .home, .metrics, .routines, .home, .library, .friends, .home, .routines]
            var ms: [Double] = []; let m = HangWatch.mark()
            for t in order {
                try? await Task.sleep(nanoseconds: 700_000_000)
                Perf.reset(); lastRender = 0
                let t0 = CFAbsoluteTimeGetCurrent()
                withAnimation(.spring(response: 0.34, dampingFraction: 0.82)) { tab = t }   // exactly NavCapsule's handler
                let t1 = CFAbsoluteTimeGetCurrent()
                try? await Task.sleep(nanoseconds: 500_000_000)
                ms.append(lastRender > 0 ? (lastRender - t0) * 1000 : -1)
                DevHooks.log(String(format: "appbench %@ switch->%@: handler %.1f ms, tap-to-last-render %.1f ms | bodies %@", label, t.rawValue, (t1 - t0) * 1000, ms.last!, Perf.counts.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: " ")))
            }
            let s = ms.sorted()
            DevHooks.log(String(format: "appbench SUMMARY %@ switches n=%d tap-to-last-render median %.1f max %.1f ms | %@", label, s.count, s[s.count / 2], s.last ?? 0, HangWatch.summary(since: m)))
        }
        tab = .home
        await idle("no workout", secs: 6)
        await switches("no-workout")
        session.startEmpty()
        let raw = store.backup.raw
        for c in catalog.all(custom: raw).filter({ $0.tracking == "weight_reps" && !$0.name.isEmpty }).prefix(6) { session.add(c, raw: raw) }
        for ei in 0..<(session.active?.exercises.count ?? 0) { while (session.active?.exercises[ei].sets.count ?? 0) < 4 { session.addSet(ei) } }
        session.presented = false
        tab = .home
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        await idle("minimized workout", secs: 6)
        await switches("minimized-workout")
        CFRunLoopRemoveObserver(CFRunLoopGetMain(), obs, .commonModes)
        session.cancel()
        DevHooks.log("appbench DONE")
    }
}
#endif

/// fullScreenCover item for the ob3 "You're all set" step.
private struct WelcomeID: Identifiable { let id: String }

/// A tint-free backdrop blur: UIVisualEffectView's blur with its colour/saturation filter layers removed,
/// so only the Gaussian blur of what is behind remains (the system materials add a grey/saturated wash).
struct NavBackdropBlur: UIViewRepresentable {
    var radius: CGFloat
    func makeUIView(context: Context) -> UIVisualEffectView {
        let v = UIVisualEffectView(effect: UIBlurEffect(style: .systemUltraThinMaterialDark))
        v.isUserInteractionEnabled = false
        strip(v); return v
    }
    func updateUIView(_ v: UIVisualEffectView, context: Context) { strip(v) }
    private func strip(_ v: UIVisualEffectView) {
        DispatchQueue.main.async {
            for sub in v.subviews {
                let n = String(describing: type(of: sub))
                if n.contains("VisualEffectSubview") { sub.backgroundColor = .clear; sub.isHidden = true }
                if n.contains("Backdrop") {
                    sub.layer.filters = (sub.layer.filters ?? []).filter { "\($0)".contains("gaussianBlur") }
                    if let f = sub.layer.filters, !f.isEmpty { sub.layer.setValue(radius, forKeyPath: "filters.gaussianBlur.inputRadius") }
                }
            }
        }
    }
}

#if DEBUG
import ActivityKit
/// DEBUG test hook (12/20 lock screen duplicate-set check): JACKED_DEV_LASTRESS=<from>-<to> completes those sets of
/// exercise 1 (4 sets) through a different real path each, racing the app's own card refresh against it, and logs
/// "[lastress] ... count=N" (live Activity count) after each. Paths: set 1 in-app check, set 2 Lock Screen button
/// handler, set 3 CompleteSetIntent.perform(), set 4 watch relay (adoptRemote). JACKED_DEV_LAORPHAN=1 first requests a
/// stray card (a leftover from a killed launch). JACKED_DEV_LAPAUSE=<s> waits after set 1 (lock screen shot).
/// JACKED_DEV_LAFINISH=1 finishes the workout through the real save path and logs the count after.
extension MainTabView {
    func runLAStress() async {
        let env = ProcessInfo.processInfo.environment
        func count() -> Int { Activity<RestActivityAttributes>.activities.filter { $0.activityState == .active }.count }
        func say(_ s: String) { DevHooks.log("[lastress] \(s) count=\(count()) all=\(RestLiveActivity.liveCount)") }
        if env["JACKED_DEV_LAORPHAN"] == "1" {
            let st = RestActivityAttributes.ContentState(endsAt: nil, exercise: "Stale", setNo: 9, setCount: 9, weightText: "1 lb",
                repsText: "1", canWeight: true, canReps: true, weightStep: "5", allDone: false, setsDone: 8)
            _ = try? Activity.request(attributes: RestActivityAttributes(workoutName: "Stale"), content: ActivityContent(state: st, staleDate: nil), pushType: nil)
            say("orphan requested")
        }
        guard let spec = env["JACKED_DEV_LASTRESS"] else { return }
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        say("launch active=\(session.active != nil)")
        let raw = store.backup.raw, settings = store.backup.settings
        if session.active == nil {
            session.startEmpty()
            if let c = catalog.all(custom: raw).first(where: { $0.tracking == "weight_reps" && !$0.custom }) { session.add(c, raw: raw) }
            session.presented = true
        }
        while (session.active?.exercises.first?.sets.count ?? 4) < 4 { session.addSet(0) }
        for si in 0..<4 where session.active?.exercises[0].sets[si].done == false { session.set(0, si, weight: 60, reps: 8) }
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        say("workout ready")
        let parts = spec.split(separator: "-").compactMap { Int($0) }
        let from = parts.first ?? 1, to = parts.last ?? 4
        if from >= 1 {
        for n in from...to {
            let echo = { RestLiveActivity.sync(self.session.active) }
            switch n {
            case 1:   // in-app check, plus a rest-expiry style syncNow landing at the same moment
                session.toggle(0, 0, raw: raw, settings: settings)
                async let x: Void = RestLiveActivity.syncNow(session.active, raw: raw)
                echo(); await x
            case 2:   // Lock Screen check button (LiveActivityBridge handler) racing the app echo
                async let x: Void = LiveActivityControls.handle("done")
                echo(); await x; echo()
            case 3:   // the AppIntent itself, as iOS runs it
                async let x: Void = { _ = try? await CompleteSetIntent().perform() }()
                echo(); await x; echo()
            default:  // watch relay: the watch's done set arrives as a remote change
                if var a = session.active, a.exercises[0].sets.count > n - 1 {
                    a.exercises[0].sets[n - 1].done = true
                    session.adoptRemote(a, touch: Double(WorkoutSession.nowMs), orderChanged: false)
                    async let x: Void = RestLiveActivity.syncNow(session.active, raw: raw)
                    echo(); await x
                }
            }
            try? await Task.sleep(nanoseconds: 2_500_000_000)
            let done = session.active?.exercises[0].sets.filter(\.done).count ?? -1
            say("set \(n) complete (done sets \(done), card set \(RestLiveActivity.cardState()?.setNo ?? -1) of \(RestLiveActivity.cardState()?.setCount ?? -1))")
            if n == 1, let p = env["JACKED_DEV_LAPAUSE"].flatMap(Double.init) {
                say("pause \(Int(p))s"); try? await Task.sleep(nanoseconds: UInt64(p * 1e9)); say("pause over")
            }
        }
        }
        if env["JACKED_DEV_LAFINISH"] == "1", session.active != nil {
            await session.finish(store: store, auth: auth)
            try? await Task.sleep(nanoseconds: 2_500_000_000)
            say("finished active=\(session.active != nil)")
        }
        say("done")
    }
}
#endif
