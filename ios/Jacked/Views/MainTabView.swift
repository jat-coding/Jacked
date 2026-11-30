import SwiftUI

/// The PWA's bottom nav: Routines, Library, Home (centered, the default), Metrics, Friends.
struct MainTabView: View {
    @EnvironmentObject private var auth: AuthStore
    @StateObject private var store = BackupStore()
    @StateObject private var session = WorkoutSession()
    @StateObject private var catalog = ExerciseCatalog()
    @StateObject private var friends = FriendsStore()
    @State private var barH: CGFloat = 40
    @State private var tab: Tab = Tab(rawValue: DevHooks.tab ?? "") ?? .home
    @Environment(\.scenePhase) private var scenePhase
    /// PULL ON FOCUS throttle (_lastFocusPull): at most one cloud pull a minute.
    @State private var lastFocusPull = Date.distantPast

    enum Tab: String, Hashable { case routines, library, home, metrics, friends }

    var body: some View {
        TabView(selection: $tab) {
            RoutinesView().toolbar(.hidden, for: .tabBar).tag(Tab.routines)
            LibraryView().toolbar(.hidden, for: .tabBar).tag(Tab.library)
            HomeView().toolbar(.hidden, for: .tabBar).tag(Tab.home)
            MetricsView().toolbar(.hidden, for: .tabBar).tag(Tab.metrics)
            FriendsView().toolbar(.hidden, for: .tabBar).tag(Tab.friends)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            // The resume bar is an overlay on the capsule, not part of the inset: overlays add no layout
            // height, so the tab bar sits at the same y with or without an open workout. The bar's bottom
            // edge is lifted by its own measured height so it floats just above the capsule.
            VStack(spacing: 0) {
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
                                .font(Theme.body(14, .bold))
                                .foregroundStyle(Theme.onAccent).padding(.horizontal, 18).padding(.vertical, 10)
                                .background(Theme.accent, in: Capsule())
                        }
                        .background(GeometryReader { g in Color.clear.onAppear { barH = g.size.height } })
                        .offset(y: -(barH + 8))
                    }
                }
            }
            // Solid floor under the return bar + tab bar: lists end at its top edge instead of scrolling behind it.
            .background(Theme.bg.ignoresSafeArea(edges: .bottom))
        }
        .ignoresSafeArea(.keyboard)
        .overlay { GoldEdgeGlow() }
        .overlay(alignment: .top) { ToastView(text: $session.toast) }
        .confirmationDialog("Resume your unfinished workout?", isPresented: $session.askResume, titleVisibility: .visible) {
            Button("Resume") { session.presented = true }
            Button("Discard", role: .destructive) { Haptics.warning(); session.cancel() }
        }   // outside the inset: the keyboard never lifts the tab bar (or the screens under it)
        .onReceive(NotificationCenter.default.publisher(for: .jackedOpenTab)) { n in
            if let t = (n.object as? String).flatMap(Tab.init(rawValue:)) { tab = t }
        }
        .sheet(isPresented: $session.presented) {
            ActiveWorkoutView()
                .environmentObject(auth).environmentObject(store).environmentObject(session).environmentObject(catalog)
                .preferredColorScheme(.dark)
                .presentationDetents([.large]).popup()   // minimize = swipe down; the workout lives in WorkoutSession, nothing is lost
        }
        .confirmationDialog(busyPrompt, isPresented: Binding(get: { session.busyStart != nil }, set: { if !$0 { session.busyStart = nil } }),
                            titleVisibility: .visible) {
            Button("Discard & start", role: .destructive) { Haptics.warning(); let f = session.busyStart; session.busyStart = nil; f?() }
            Button("Keep it", role: .cancel) { session.busyStart = nil }
        }
        .sheet(item: $session.summary) { s in
            FinishSummarySheet(s: s)
                .environmentObject(auth).environmentObject(store).environmentObject(session).environmentObject(catalog)
                .popup()
        }
        .modifier(LivePromptModifier(live: session.live))
        .environmentObject(store)
        .environmentObject(session)
        .environmentObject(catalog)
        .environmentObject(friends)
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
        .onChange(of: scenePhase) { _, p in
            guard p == .active, auth.session != nil else { return }
            session.live.becameActive()   // visibilitychange: reconcile with the other device, settle finishes made offline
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
            if tab == .friends { Task { await friends.refresh(auth: auth) } }
        }
        .task(id: auth.session?.code) {
            session.live.attach(session: session, store: store, auth: auth, catalog: catalog)
            if let code = auth.session?.code {
                session.load(code: code)
                // onAuthed: friends + request dot ready before the Friends tab is ever opened.
                friends.loadCache(code: code)
                let (f, a) = (friends, auth)
                Task { await f.refresh(auth: a) }
                await store.start(for: code, auth: auth)
                await session.resolveOnLaunch(store: store, auth: auth)
                session.live.boot()   // liveBoot: Realtime on this account's row, flush an offline finish, reconcile once
                await catalog.load()
                await runDevLog()
            } else { session.live.shutdown() }
        }
    }
}

extension MainTabView {
    /// DEBUG DevHooks: log a scripted workout through the same session calls the buttons use,
    /// then (JACKED_DEV_FINISH) finish it through the real save path.
    func runDevLog() async {
        guard store.loadedCode != nil else { return }
        let raw = store.backup.raw
        if DevHooks.cancel, session.active != nil { session.cancel() }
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
            for i in DevHooks.superset { session.tapSuperset(i) }
            if let u = DevHooks.durUnit {
                for (i, e) in (session.active?.exercises ?? []).enumerated() where e.tracking == "duration" { session.setDurUnit(i, u) }
            }
            DevHooks.log("dev workout started: \(session.active?.exercises.count ?? 0) exercises")
        }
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
            await session.finish(store: store, auth: auth)
            DevHooks.log("dev workout finished, saved to server: \(session.summary?.savedToServer ?? false), prs \(session.summary?.prs.count ?? -1)")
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
                .font(Theme.body(14))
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
                .font(Theme.heading(36, .black))
                .tracking(1)
                .foregroundStyle(Theme.text)
                .goldShimmer()
            Spacer()
            trailing()
        }
        .frame(height: 62)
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
            Text(title).font(Theme.heading(22, .bold)).foregroundStyle(Theme.text2)
            if let subtitle { Text(subtitle).font(Theme.body(13)).foregroundStyle(Theme.muted) }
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
            .font(Theme.heading(24, .extraBold))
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
        if let fill {
            content
                .background(fill, in: shape)
                .overlay(shape.stroke(Theme.border, lineWidth: 1))
        } else {
            content
                .background(
                    shape.fill(LinearGradient(colors: [Color(hex: 0x1A1A21), Color(hex: 0x131318)], startPoint: .top, endPoint: .bottom))
                        .shadow(color: .black.opacity(0.55), radius: 15, x: 0, y: 12)
                )
                .overlay(shape.strokeBorder(LinearGradient(colors: [Color.white.opacity(0.05), .clear], startPoint: .top, endPoint: .center), lineWidth: 1))
                // :root[data-jacked] .sec/.cw/...: gold outline inside the radius, adds no layout.
                .overlay { if gold.held { shape.strokeBorder(Color(hex: 0xFFD700).opacity(0.5), lineWidth: 1.5) } }
        }
    }
}

extension View {
    /// `fill: nil` = the PWA gradient card; `fill:` = a flat inner card with a hairline border.
    func card(fill: Color? = nil, radius: CGFloat? = nil) -> some View {
        modifier(CardBackground(fill: fill, radius: radius ?? (fill == nil ? Theme.radiusCard : Theme.radius)))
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
                        Text(it.2.uppercased()).font(Theme.body(9, .semibold)).tracking(0.3).lineLimit(1)
                    }
                    .foregroundStyle(on ? hue : Theme.muted)
                    .padding(.top, 8).padding(.bottom, 7).frame(maxWidth: .infinity)
                    .background {
                        // iPhone-style selection: a smaller, softer pill that slides on a spring. It is inset from the
                        // button on every side so it reads as a highlight behind the icon, not a second capsule.
                        if on {
                            Capsule().fill(hue.opacity(gold.held ? 0.16 : 0.12))
                                .overlay { if gold.held { Capsule().strokeBorder(Theme.gold.opacity(0.5), lineWidth: 1) } }
                                .padding(.horizontal, 7).padding(.vertical, 3)
                                .matchedGeometryEffect(id: "ind", in: ind)
                        }
                    }
                    .overlay(alignment: .top) {
                        if it.0 == .friends && requests > 0 {
                            Circle().fill(Theme.alert).frame(width: 8, height: 8)
                                .overlay(Circle().stroke(Theme.bg, lineWidth: 2)).offset(x: 12, y: 5)
                        }
                    }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(it.2).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(5)
        .background(.ultraThinMaterial, in: Capsule())
        .environment(\.colorScheme, .dark)
        .background(Color.black.opacity(0.6), in: Capsule())   // near-black tint: dark frosted glass, no blue-grey
        .overlay(Capsule().strokeBorder(gold.held ? Theme.gold.opacity(0.5) : Color.white.opacity(0.10), lineWidth: 1))
        .shadow(color: .black.opacity(0.6), radius: 15, x: 0, y: 10)
        .padding(.horizontal, 12).padding(.bottom, 4)
    }
}
