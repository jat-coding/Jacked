import SwiftUI

/// #page-metrics: the hideable, reorderable cards (metricsOrdered): Overview, Body Weight, Muscle
/// Map, Workout Summary, Lifetime Stats, Monthly Recaps, Achievements. Numbers come from
/// MetricsMath (parity-checked against the PWA's own functions, Tests/parity/metrics-run.sh).
struct MetricsView: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    @EnvironmentObject private var friends: FriendsStore
    @EnvironmentObject private var session: WorkoutSession
    @State private var showOrder = false
    @State private var recap: MetricsMath.Recap?
    /// Flag f1797908859 (12/21): Monthly Recaps shows the 5 newest months, See more reveals the rest.
    @State private var recapsAll = false
    @State private var showScoring = false
    @State private var showAch = false
    @State private var devBadge: Badge?

    var body: some View {
        let _ = Perf.hit("Metrics")
        let raw = store.backup.raw
        let m = MetricsMath(raw: raw, lib: ExLib(db: catalog.db, raw: raw))
        let sraw = raw["jk_settings"]?.object ?? [:]
        let hidden = MetricsMath.hiddenCards(sraw)
        let cards = MetricsMath.orderedCards(sraw).filter { !hidden.contains($0) }
        NavigationStack {
          ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.tileGap) {   // one shared tile gap (flag 12/21)
                    ForEach(cards, id: \.self) { id in
                        VStack(alignment: .leading, spacing: 0) {
                            HStack(alignment: .top) {
                                BlockTitle(text: MetricsMath.cardTitles[id] ?? id)
                                Button { Task { await Self.toggleCard(id, store: store, auth: auth) } } label: {
                                    JIcon("close", 11).foregroundStyle(Theme.text2)
                                        .frame(width: 26, height: 26).background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radiusSM)).tapTarget(RoundedRectangle(cornerRadius: Theme.radiusSM), width: 26, height: 26)
                                }
                                .buttonStyle(.hapticPlain).accessibilityLabel("Hide card")
                            }
                            cardBody(id, m).environment(\.statTileRaised, true)
                        }
                        .cwCard().id(id)
                    }
                }
                .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 30)
            }
            .pinnedPageHeader("Metrics") {
                Button("Reorder") { showOrder = true }.buttonStyle(HeaderPillStyle())
            }
            .task {
                #if DEBUG
                if let o = DevHooks.open, o.hasPrefix("card:") {
                    try? await Task.sleep(nanoseconds: 1_500_000_000)
                    proxy.scrollTo(String(o.dropFirst(5)), anchor: .top)
                }
                #endif
            }
          }
            .background(Theme.bg.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
        }.blackNavBar()
        .jkSheet(isPresented: $showOrder) { CardOrderSheet().popup() }
        #if DEBUG
        .task { if ReelDev.mode == "tilt" { try? await Task.sleep(nanoseconds: 1_500_000_000); showOrder = true } }
        #endif
        .jkSheet(item: $recap) { RecapSheet(r: $0, settings: store.backup.settings).popup() }
        .jkSheet(isPresented: $showScoring) { MuscleScoringSheet(sex: m.sex).popup() }
        .onChange(of: showAch) { _, v in if v { Haptics.light() } }
        .fullScreenCover(isPresented: $showAch) { AchievementsSheet(result: m.computeBadges(), m: m, openBadge: devBadge, onStart: badgeStart) }
        .task(id: "\(store.loadedCode ?? "")|\(catalog.db.count)|\(store.backup.history.count)") {
            guard store.loadedCode != nil, store.lastSynced != nil else { return }
            let (st, au, db) = (store, auth, catalog.db)
            Task { await Self.saveMonthBadges(store: st, auth: au, db: db) }
        }
        .task(id: store.loadedCode) {
            #if DEBUG
            guard store.loadedCode != nil, !Self.devRan else { return }
            Self.devRan = true
            for _ in 0..<40 where store.lastSynced == nil { try? await Task.sleep(nanoseconds: 250_000_000) }   // like a real tap: after the first sync
            if let o = DevHooks.open, o.hasPrefix("recap:") {
                let p = o.dropFirst(6).split(separator: "-").compactMap { Int($0) }
                let fresh = MetricsMath(raw: store.backup.raw, lib: ExLib(db: catalog.db, raw: store.backup.raw))
                if p.count == 2 { recap = fresh.recapData(p[0], p[1] - 1) }
            }
            if let o = DevHooks.open, o == "ach" || o.hasPrefix("badge:") {
                for _ in 0..<40 where catalog.db.isEmpty { try? await Task.sleep(nanoseconds: 250_000_000) }
                let fresh = MetricsMath(raw: store.backup.raw, lib: ExLib(db: catalog.db, raw: store.backup.raw))
                devBadge = o.hasPrefix("badge:") ? fresh.computeBadges().list.first { $0.name == String(o.dropFirst(6)) } : nil
                showAch = true
            }
            // Unstructured, like the buttons: a view's own .task is cancelled with the view, and its write with it.
            let (st, au) = (store, auth)
            if let kg = DevHooks.logWeight { Task { DevHooks.log("dev weight logged=\(await Self.logWeight(kg, store: st, auth: au))") } }
            if DevHooks.open == "order" { showOrder = true }
            if let o = DevHooks.cardOrder {
                _ = await st.edit(auth: au) { raw in
                    var s = raw["jk_settings"]?.object ?? [:]
                    if o == "none" { s["cardOrder"] = nil } else { s["cardOrder"] = .array(o.split(separator: ",").map { JSONValue.string(String($0)) }) }
                    raw["jk_settings"] = .object(s)
                }
            }
            if let id = DevHooks.hideCard { Task { DevHooks.log("dev card toggled=\(await Self.toggleCard(id, store: st, auth: au))") } }
            #endif
        }
    }

    @ViewBuilder private func cardBody(_ id: String, _ m: MetricsMath) -> some View {
        let s = store.backup.settings
        switch id {
        case "overview":
            let o = m.overview()
            HStack(spacing: 8) { StatTile(v: "\(o.thisMonth)", l: "This Month"); StatTile(v: "\(o.allTime)", l: "All Time"); StatTile(v: "\(o.prs)", l: "PRs Set") }
        case "weight": WeightCard(m: m)
        case "body": MuscleMapCard(m: m) { showScoring = true }
        case "summary":
            if let x = m.summary() {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible())], spacing: 8) {
                    StatTile(v: "\(x.last7)", l: "Sessions / 7d", size: Theme.fs24); StatTile(v: "\(x.last30)", l: "Sessions / 30d", size: Theme.fs24)
                    StatTile(v: HomeMath.fmtV(s.display(x.avgVol)), l: "Avg \(s.unitLabel)/session", size: Theme.fs24); StatTile(v: "\(x.prs)", l: "Total PRs", size: Theme.fs24)
                }.padding(.bottom, 4.3)
                if x.last7 < 3 {
                    Insight(icon: "exclamationmark.triangle", color: Theme.orange, text: Text("Only \(x.last7) session\(x.last7 != 1 ? "s" : "") in 7 days \u{2014} aim for 3\u{2013}5."))
                } else {
                    Insight(icon: "checkmark.circle", color: Theme.green, text: Text("\(x.last7) sessions this week \u{2014} great consistency!"))
                }
                if let g = x.leastTrained {
                    Insight(icon: "target", color: Theme.blue,
                            text: Text("Least-trained group: ") + Text(MetricsMath.MGNAME[g] ?? g).font(Theme.body(Theme.fs13, .bold)) + Text(" \u{2014} consider a dedicated session."))
                }
            } else {
                Text("Log workouts to see a summary.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
            }
        case "lifetime":
            let l = m.lifetime()
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible())], spacing: 8) {
                StatTile(v: "\(l.workouts)", l: "Workouts"); StatTile(v: HomeMath.fmtV(s.display(l.volume)), l: "\(s.unitLabel) Lifted")
                StatTile(v: "\(l.sets)", l: "Total Sets"); StatTile(v: "\(l.avgMin)", l: "Avg min/session")
            }
            if let t = l.top {
                HStack(spacing: 10) {
                    JIcon("trophy", 22).foregroundStyle(Theme.gold)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("TOP PR").font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted)
                        Text(t.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                        Text("\(Self.dW(t.weight, s))\(s.unitLabel) \u{00D7} \(WorkoutMath.n(t.reps)) reps").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.accent)
                    }
                    Spacer()
                }
                .padding(12).background(TileSurface()).padding(.top, 8)
            }
        case "recaps":
            let rows = m.recaps()
            // recapData's crown (cardRecaps): last month's row only, when you topped last month's weight on your board.
            let now = Calendar.current.dateComponents([.year, .month], from: Date())
            let you = m.yourStats(code: auth.session?.code ?? "", badges: m.computeBadges().list)
            let crowned = m.crownCodes([you] + friends.friends.filter { !$0.pending }).contains(you.code)
            if rows.isEmpty {
                Text("Your first recap shows up after your first full month of workouts.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
            }
            ForEach(Array((recapsAll ? rows : Array(rows.prefix(5))).enumerated()), id: \.offset) { _, r in
                Button { recap = r } label: {
                    HStack(spacing: 12) {
                        JIcon("calendarCheck", 20).foregroundStyle(Theme.accent)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 5) {
                                Text("\(r.label) \(String(r.y))").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                                if crowned && r.y * 12 + (r.m + 1) == now.year! * 12 + now.month! - 1 {
                                    JIcon("crown", 12).foregroundStyle(Theme.gold)
                                }
                            }
                            Text(Self.recapLine(r, s)).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                        }
                        Spacer()
                        SFIcon("chevron.right").foregroundStyle(Theme.muted)
                    }
                    .padding(.vertical, 10).contentShape(Rectangle())
                }
                .buttonStyle(.hapticPlain)
                Divider().overlay(Theme.border)
            }
            if !recapsAll && rows.count > 5 {
                Button { withAnimation(.easeOut(duration: 0.2)) { recapsAll = true } } label: {
                    Text("See more").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.accent)
                        .frame(maxWidth: .infinity).padding(.vertical, 12).contentShape(Rectangle())
                }
                .buttonStyle(.hapticPlain).accessibilityHint("Shows \(rows.count - 5) more months")
            }
        case "badges":
            BadgesCardRow(badges: m.computeBadges().list) { devBadge = nil; showAch = true }
        default: EmptyView()
        }
    }

    #if DEBUG
    @MainActor static var devRan = false
    #endif
    static func dW(_ kg: Double, _ s: Settings) -> String { WorkoutMath.n(jsRound(s.display(kg) * 10) / 10) }
    static func recapLine(_ r: MetricsMath.Recap, _ s: Settings) -> String {
        "\(r.sessions) sessions \u{00B7} \(HomeMath.fmtV(s.display(r.vol))) \(s.unitLabel) \u{00B7} \(r.prs) PRs"
    }

    /// toggleCard(id): settings.hiddenCards, through the careful save layer.
    @discardableResult
    static func toggleCard(_ id: String, store: BackupStore, auth: AuthStore) async -> Bool {
        await store.edit(auth: auth) { raw in
            var s = raw["jk_settings"]?.object ?? [:]
            var h = (s["hiddenCards"]?.array ?? []).compactMap(\.string)
            if let i = h.firstIndex(of: id) { h.remove(at: i) } else { h.append(id) }
            s["hiddenCards"] = .array(h.map(JSONValue.string)); raw["jk_settings"] = .object(s)
        }
    }

    /// badgeStart(): close the badge pages first (a workout can't open over them), then go.
    private func badgeStart(_ plan: MetricsMath.BadgePlan) {
        showAch = false
        let (session, catalog, raw) = (session, catalog, store.backup.raw)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            if plan.page != nil { NotificationCenter.default.post(name: .jackedOpenTab, object: plan.page); return }
            if session.active == nil { session.start(name: plan.title, ids: plan.ids, catalog: catalog, raw: raw); return }
            let have = Set(session.active?.exercises.map(\.exId) ?? [])
            for id in plan.ids where !have.contains(id) { session.add(catalog.byId(id, raw: raw), raw: raw) }
            session.presented = true
        }
        DevHooks.log("dev badge start: \(plan.title) \(plan.ids)")
    }

    /// logWeight(kg): current body weight AND today's jk_bwlog entry, sorted by day.
    static func logWeight(_ kg: Double, store: BackupStore, auth: AuthStore) async -> Bool {
        guard kg > 0 else { return false }
        return await store.edit(auth: auth) { raw in
            raw["jk_bw"] = .number(kg)
            var log = (raw["jk_bwlog"]?.array ?? []).compactMap(\.object)
            let today = JackedDate.dayKey(Date())
            if let i = log.firstIndex(where: { $0["d"]?.string == today }) { log[i]["kg"] = .number(kg) } else { log.append(["d": .string(today), "kg": .number(kg)]) }
            log.sort { ($0["d"]?.string ?? "") < ($1["d"]?.string ?? "") }
            raw["jk_bwlog"] = .array(log.map(JSONValue.object))
        }
    }
}

/// `.sc` / `.sv` / `.sl`: dark tile, teal condensed number, small uppercase label, left-aligned.
/// `centered` is the workout detail / finish summary variant (Mr. Roni: PWA look, but centred).
struct StatTile: View {
    @Environment(\.statTileRaised) private var raised
    let v: String; let l: String; var size: CGFloat = Theme.fs24; var color: Color = Theme.accent; var centered = false
    var body: some View {
        VStack(alignment: centered ? .center : .leading, spacing: 1) {
            Text(v).font(Theme.heading(size, .extraBold)).foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.6)
            Text(l.uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: centered ? .center : .leading).padding(12)
        .background { tileBackground }
    }

    /// Metrics cards: a flat tile one step lighter than its card (bg3), no gradient, edge or shadow
    /// (flag 12/19 "Don't make these glow"). PWA twin: .metric-card[data-id] .sc.
    /// Every other screen keeps the sunk (navBar) tile.
    @ViewBuilder private var tileBackground: some View {
        // ONE TILE LOOK 12/19: the same flat tile on every screen (was a sunk navBar well off Metrics).
        TileSurface()
    }
}

private struct StatTileRaisedKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    /// Set on the Metrics card bodies so their StatTiles draw raised (see StatTile.tileBackground).
    var statTileRaised: Bool {
        get { self[StatTileRaisedKey.self] }
        set { self[StatTileRaisedKey.self] = newValue }
    }
}

private struct Insight: View {
    let icon: String; let color: Color; let text: Text
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            SFIcon(icon, 16).foregroundStyle(color).frame(width: 24, height: 28.4)
            text.font(Theme.body(Theme.fs13)).foregroundStyle(color).lineSpacing(2.9).frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 12).padding(.vertical, 13.3).background(TileSurface()).padding(.top, 10)   // web: 19.5pt line height
    }
}

/// cardWeight(): log today's weight, current weight, the last 14 entries as a line.
private struct WeightCard: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    let m: MetricsMath
    @State private var text = ""
    @State private var msg: String?

    var body: some View {
        let s = store.backup.settings, pts = m.weightLog()
        VStack(alignment: .leading, spacing: 8) {
            Text("TODAY'S WEIGHT (\(s.unitLabel.uppercased()))").font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted)
            HStack(spacing: 8) {
                TextField(m.bw > 0 ? MetricsView.dW(m.bw, s) : "175", text: $text).keyboardType(.decimalPad)
                    .padding(12).background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius)).foregroundStyle(Theme.text)
                Button("Log") {
                    let v = Double(text.replacingOccurrences(of: ",", with: ".")) ?? 0
                    guard v > 0 else { msg = "Enter your weight"; return }
                    Task {
                        let ok = await MetricsView.logWeight(s.isLb ? v / 2.20462 : v, store: store, auth: auth)
                        msg = ok ? "Weight logged" : "Saved on this phone, will sync"; text = ""
                    }
                }
                .font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.onAccent).padding(.horizontal, 20).padding(.vertical, 12)
                .accentFill(RoundedRectangle(cornerRadius: Theme.radius))
            }
            if let msg { Text(msg).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.accent) }
            if m.bw > 0 {
                (Text("Current: ") + Text("\(MetricsView.dW(m.bw, s)) \(s.unitLabel)").bold().foregroundColor(Theme.text) + Text(" \u{00B7} synced with Profile"))
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
            }
            if pts.count >= 2 {
                let vals = pts.map { s.display($0.kg) }
                let mn = vals.min()!, mx = vals.max()!, rng = (mx - mn) == 0 ? 1 : mx - mn
                GeometryReader { g in
                    let W = g.size.width, H = g.size.height
                    let x: (Int) -> CGFloat = { CGFloat($0) / CGFloat(pts.count - 1) * (W - 8) + 4 }
                    let y: (Double) -> CGFloat = { H - 10 - CGFloat(($0 - mn) / rng) * (H - 20) }
                    Path { p in for (i, v) in vals.enumerated() { i == 0 ? p.move(to: CGPoint(x: x(i), y: y(v))) : p.addLine(to: CGPoint(x: x(i), y: y(v))) } }
                        .stroke(Theme.accent, lineWidth: 2)
                    ForEach(Array(vals.enumerated()), id: \.offset) { i, v in
                        Circle().fill(Theme.accent).frame(width: 5.2, height: 5.2).position(x: x(i), y: y(v))
                    }
                }
                .frame(height: 100).padding(.vertical, 6)
                HStack {
                    Text("\(JackedDate.short(JackedDate.parse(pts.first!.d))) \u{00B7} \(MetricsView.dW(pts.first!.kg, s))\(s.unitLabel)")
                    Spacer()
                    Text("\(JackedDate.short(JackedDate.parse(pts.last!.d))) \u{00B7} \(MetricsView.dW(pts.last!.kg, s))\(s.unitLabel)")
                }
                .font(Theme.body(Theme.fs9)).foregroundStyle(Theme.muted)
            } else {
                Text("Log your weight on a few days to see the trend.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
            }
        }
    }
}

/// cardBody(): the front/back body figure, tier key + every group ranked by musclePerf().
struct MuscleMapCard: View {
    let m: MetricsMath
    let info: () -> Void
    static let TIER_DEF: [String: Color] = ["Untrained": Theme.muted, "Needs Work": Theme.red, "Building": Theme.green,
                                            "Strong": Theme.blue, "Elite": Theme.gold]
    /// PWA applyTierCols(): per-user tier colours from jk_settings.tierColors (label -> "#rrggbb"), Mr. Roni flag 12/16.
    static var custom: [String: String] = [:]
    static let SWATCH: [String] = ["#ffd24d", "#4da3ff", "#3ddc97", "#ff5d6c", "#5ee7d0", "#ff9f43", "#b18cff", "#ff7ac6"]
    static let TIER_DEF_HEX: [String: String] = ["Needs Work": "#ff5d6c", "Building": "#3ddc97", "Strong": "#4da3ff", "Elite": "#ffd24d"]
    static func hexColor(_ h: String) -> Color? {
        guard h.count == 7, h.hasPrefix("#"), let v = UInt32(h.dropFirst(), radix: 16) else { return nil }
        return Color(hex: v)
    }
    static func load(_ raw: [String: JSONValue]) {
        var c: [String: String] = [:]
        for (k, v) in raw["jk_settings"]?.object?["tierColors"]?.object ?? [:] { if let h = v.string, hexColor(h) != nil { c[k] = h.lowercased() } }
        custom = c
    }
    static func hex(_ label: String) -> String { custom[label] ?? TIER_DEF_HEX[label] ?? "#6b6b7a" }
    static var TIER_COL: [String: Color] {
        var d = TIER_DEF
        for (k, v) in custom { if let c = hexColor(v) { d[k] = c } }
        return d
    }

    var body: some View {
        let _ = Self.load(m.raw)
        let r = m.ranking(), has = !m.hist.isEmpty
        VStack(alignment: .leading, spacing: 0) {
            if !has {
                Text("Log or import workouts to map your training.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity).padding(.vertical, 20)
            } else {
                BodyFigure(score: Dictionary(r.rows.map { ($0.group, $0.score) }, uniquingKeysWith: { a, _ in a }), female: m.sex == "female")
                HStack(spacing: 10) {
                    ForEach(["Needs Work", "Building", "Strong", "Elite"], id: \.self) { n in
                        HStack(spacing: 4) { Circle().fill(Self.TIER_COL[n]!).frame(width: 8, height: 8); Text(n) }
                    }
                }
                .font(Theme.body(Theme.fs10)).foregroundStyle(Theme.muted).padding(.top, 8)
            }
            HStack(spacing: 10) {
                Text(r.mode == "strength" ? "Estimated strength vs. your body weight, per muscle group"
                     : "Completed sets per muscle group \u{2014} log your body weight in Profile for strength-based rankings")
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                Spacer(minLength: 0)
                if r.mode == "strength" {
                    Button(action: info) { JIcon("info", 16).foregroundStyle(Theme.text2).frame(width: 16, height: 16).tapTarget(Rectangle(), width: 16, height: 16) }
                        .buttonStyle(.hapticPlain).accessibilityLabel("How the muscle rankings are scored")
                }
            }
            .padding(.top, 14).padding(.bottom, 10)
            ForEach(Array(r.rows.enumerated()), id: \.offset) { i, row in
                let label = MetricsMath.strengthLabel(row.score), col = Self.TIER_COL[label]!
                HStack(spacing: 10) {
                    Text("#\(i + 1)").font(Theme.heading(Theme.fs13, .bold)).foregroundStyle(i < 3 ? Theme.accent : Theme.muted).frame(width: 26, alignment: .leading)
                    Text(MetricsMath.MGNAME[row.group]!).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).frame(maxWidth: .infinity, alignment: .leading)
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Theme.bg4)
                            Capsule().fill(Self.heat(row.score)).frame(width: g.size.width * CGFloat(min(1, max(0, row.score))))
                        }
                    }
                    .frame(width: 70, height: 6)
                    Text(label).font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(col).frame(width: 78)
                        .padding(.vertical, 4).background(col.opacity(0.14), in: Capsule())
                }
                .padding(.vertical, 7)
            }
        }
    }

    /// heatColor(p): the tier colour for a 0..1 score.
    static func heat(_ p: Double) -> Color { TIER_COL[MetricsMath.strengthLabel(p)]! }
}

/// muscleMapInfo(): how the rankings are scored.
private struct MuscleScoringSheet: View {
    let sex: String
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @State private var picks: [String: String] = [:]
    static let LIFT = ["chest": "Bench press", "shoulders": "Overhead press", "legs": "Squat", "back": "Barbell row", "glutes": "Hip thrust",
                       "biceps": "Barbell curl", "triceps": "Close-grip bench", "core": "Cable crunch"]
    /// Our tier -> Strength Level's tier.
    static let TIERS = [("Needs Work", "Below Novice"), ("Building", "Novice"), ("Strong", "Intermediate"), ("Elite", "Advanced")]
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("MUSCLE MAP").font(Theme.body(Theme.fs11, .semibold)).tracking(2.5).foregroundStyle(Theme.blue)
                Text("How it's scored").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                Text("How strong each muscle group is for your size, measured against real lifters.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2)
                section("Your colors", "Pick the color for each rating. It changes the body map, the key, the bars and the rating pills.")
                ForEach(["Elite", "Strong", "Building", "Needs Work"], id: \.self) { t in
                    let cur = picks[t] ?? MuscleMapCard.hex(t)
                    VStack(alignment: .leading, spacing: 10) {
                        Text(t).font(Theme.body(Theme.fs13, .semibold)).tracking(0.5).foregroundStyle(MuscleMapCard.hexColor(cur) ?? Theme.text)
                        HStack(spacing: 10) {
                            ForEach(MuscleMapCard.SWATCH, id: \.self) { h in
                                Button { pick(t, h) } label: {
                                    Circle().fill(MuscleMapCard.hexColor(h)!).frame(width: 28, height: 28)
                                        .overlay(Circle().stroke(Color.white, lineWidth: 2).padding(-4).opacity(cur == h ? 1 : 0))
                                        .frame(width: 34, height: 34).contentShape(Rectangle())
                                }.buttonStyle(.hapticPlain).accessibilityLabel("\(t) color")
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 12)
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.border, lineWidth: 1))
                }
                Button { pick(nil, nil) } label: {
                    Text("Reset to default").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2)
                        .padding(.horizontal, 12).frame(height: 32).overlay(Capsule().stroke(Theme.border, lineWidth: 1))
                }.buttonStyle(.hapticPlain)
                section("What it measures", "Your heaviest lift for each muscle group, divided by your body weight. Benching 1.25 times your body weight scores the same whether you weigh 150 lb or 220 lb. You never have to test a true max: it's estimated from the weight and reps you logged.")
                section("Your best, not your average", "Each group looks at your best few exercises for that muscle (your top 3, using the best set of each), not every set you've done. Warm-ups and light days never drag it down. Triceps and core use your single strongest exercise, and a big compound lift also gives credit to the other muscles it works.")
                section("Last 90 days only", "Only workouts from the last 90 days count. Stop training a group and its rank slides back down; train it again and it comes back.")
                section("Adjusted for you", "Men and women have separate standards, and the targets get easier for lifters under 18 and 40 or older. Set your sex, birthday and body weight in Profile to get yours.")
                section("Where the numbers come from", "The cutoffs are the published strength standards from Strength Level (strengthlevel.com), built from millions of lifts logged by real lifters. Their tiers map onto ours like this:")
                ForEach(Self.TIERS, id: \.0) { t in
                    HStack {
                        Text(t.0).font(Theme.body(Theme.fs13, .semibold)).tracking(0.5).foregroundStyle(MuscleMapCard.hexColor(picks[t.0] ?? MuscleMapCard.hex(t.0)) ?? Theme.text)
                        Spacer()
                        Text(t.1).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2)
                    }
                    .padding(.vertical, 6)
                    Divider().overlay(Theme.border)
                }
                section("Strong starts at", "Your one-rep max on each group's benchmark lift, as a multiple of body weight (\(sex == "female" ? "women" : "men")'s standard, before any age adjustment):")
                ForEach(MetricsMath.MGROUPS, id: \.self) { g in
                    HStack {
                        Text(MetricsMath.MGNAME[g]!).font(Theme.body(Theme.fs13, .semibold))
                        Text(Self.LIFT[g] ?? "").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                        Spacer()
                        Text(WorkoutMath.n(MetricsMath.STRENGTH_STD[g]![sex]![2]) + "\u{00D7}").font(Theme.body(Theme.fs13, .semibold))
                    }
                    .foregroundStyle(Theme.text).padding(.vertical, 6)
                    Divider().overlay(Theme.border)
                }
            }
            .padding(20).padding(.top, 10)
        }
        .background(Theme.sheetBg.ignoresSafeArea())
        .sheetChrome()
    }
    /// setTierCol(k, hex): flip the colour on screen first, then save to jk_settings.tierColors (nil, nil = reset all).
    private func pick(_ tier: String?, _ h: String?) {
        if let tier, let h { picks[tier] = h } else { picks = MuscleMapCard.TIER_DEF_HEX }
        var c = MuscleMapCard.custom
        if let tier, let h { c[tier] = h } else { c = [:] }
        MuscleMapCard.custom = c
        Task {
            _ = await store.edit(auth: auth) { raw in
                var s = raw["jk_settings"]?.object ?? [:]
                s["tierColors"] = .object(c.mapValues(JSONValue.string)); raw["jk_settings"] = .object(s)
            }
        }
    }
    private func section(_ h: String, _ b: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(h).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
            Text(b).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, 6)
    }
}

/// #cardOrderModal: drag to reorder the visible sections; hidden ones come back from here.
private struct CardOrderSheet: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @Environment(\.dismiss) private var dismiss
    @State private var ids: [String] = []

    var body: some View {
        let sraw = store.backup.raw["jk_settings"]?.object ?? [:]
        let hidden = MetricsMath.orderedCards(sraw).filter { MetricsMath.hiddenCards(sraw).contains($0) }
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    TiltReorderList(items: ids.map(ReelID.init), onMove: { f, t in ids.move(fromOffsets: IndexSet(integer: f), toOffset: t); save() }) { it in
                        Text(MetricsMath.cardTitles[it.id] ?? it.id).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                    }
                    if !hidden.isEmpty {
                        SheetSectionTitle(text: "Hidden sections")
                        VStack(spacing: 8) {
                            ForEach(hidden, id: \.self) { id in
                                Button { Task { await MetricsView.toggleCard(id, store: store, auth: auth); reload() } } label: {
                                    Text("+ " + (MetricsMath.cardTitles[id] ?? id)).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.accent)
                                        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).frame(height: 48)
                                        .background(TileSurface())
                                        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
                                }.buttonStyle(.hapticPlain)
                            }
                        }
                    }
                }.padding(16)
            }
            .background(Theme.sheetBg)
            .sheetScreen("Reorder Sections") { SheetButton(title: "Done", primary: true) { dismiss() } }
        }.sheetNavBar()
        .onAppear(perform: reload)
    }
    private func reload() {
        let sraw = store.backup.raw["jk_settings"]?.object ?? [:]
        let h = MetricsMath.hiddenCards(sraw)
        ids = MetricsMath.orderedCards(sraw).filter { !h.contains($0) }
    }
    /// cardDragEnd: the visible order first, then any older saved ids not in it.
    private func save() {
        let order = ids
        Task {
            await store.edit(auth: auth) { raw in
                var s = raw["jk_settings"]?.object ?? [:]
                let old = (s["cardOrder"]?.array ?? []).compactMap(\.string).filter { !order.contains($0) }
                s["cardOrder"] = .array((order + old).map(JSONValue.string)); raw["jk_settings"] = .object(s)
            }
        }
    }
}

/// openRecap(y, m): one month's tiles, best lift, best week and challenge / comeback chips.
struct RecapSheet: View {
    static let md: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US"); f.dateFormat = "MMM d"; return f }()
    let r: MetricsMath.Recap
    let settings: Settings
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    @EnvironmentObject private var friends: FriendsStore
    @State private var recapH: CGFloat = 0
    static let tierShort = ["Bench-Maxing": "Bench", "Shoulder-Maxing": "Shoulder", "Leg-Maxing": "Leg", "Pull-up-Maxing": "Pull-up",
                            "Push-up-Maxing": "Push-up", "Cardio-Maxing": "Cardio"]

    var body: some View {
        let s = settings
        let raw = store.backup.raw, m = MetricsMath(raw: raw, lib: ExLib(db: catalog.db, raw: raw))
        let badges = m.computeBadges().list
        let tiered = badges.filter(\.tiered)
        // recapData's crown: only on last month's recap, when you topped last month's weight on your board.
        let now = Calendar.current.dateComponents([.year, .month], from: Date())
        let isPrev = r.y * 12 + (r.m + 1) == now.year! * 12 + now.month! - 1
        let you = m.yourStats(code: auth.session?.code ?? "", badges: badges)
        let crown = isPrev && m.crownCodes([you] + friends.friends.filter { !$0.pending }).contains(you.code)
        // PARITY row 50: the recap fits one phone screen, no scrolling (PWA d7a7ef5 / f391ee5). The card is laid
        // out at its natural height and shrunk from the top only when that is taller than the sheet.
        GeometryReader { g in
            VStack(spacing: 0) {
                content(crown: crown, tiered: tiered).padding(20).padding(.top, 10)
                // shareRecap: the recap as a picture plus a one-line caption, through the share sheet.
                if let img = ImageRenderer(content: content(crown: crown, tiered: tiered).padding(24).frame(width: 400).background(Theme.bg)
                                            .environment(\.colorScheme, .dark)).uiImage.map(Image.init(uiImage:)) {
                    ShareLink(item: img, message: Text(shareText), preview: SharePreview("\(r.label) recap", image: img)) {
                        Text("Share").font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.bg).frame(maxWidth: 220).padding(.vertical, 12)
                            .background(Theme.text, in: RoundedRectangle(cornerRadius: Theme.radius))
                    }
                    .padding(.bottom, 24)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .background(GeometryReader { c in Color.clear.onAppear { recapH = c.size.height }.onChange(of: c.size.height) { _, v in recapH = v } })
            .scaleEffect(recapH > g.size.height && recapH > 0 ? g.size.height / recapH : 1, anchor: .top)
            .frame(width: g.size.width, height: g.size.height, alignment: .top)
        }
        .background(Theme.sheetBg.ignoresSafeArea())
        .sheetChrome()
    }

    /// shareRecap's caption.
    private var shareText: String {
        let s = settings
        var t = "My \(r.label) on Jacked: \(r.sessions) sessions, \(HomeMath.fmtV(s.display(r.vol))) \(s.unitLabel) lifted, \(r.prs) PRs."
        if let b = r.best { t += " Best lift: \(b.name) \(MetricsView.dW(b.w, s)) \(s.unitLabel) x \(WorkoutMath.n(b.r))." }
        return t
    }

    private func content(crown: Bool, tiered: [Badge]) -> some View {
        let s = settings
        return VStack(alignment: .leading, spacing: 10) {
                VStack(spacing: 2) {
                    Text("MONTHLY RECAP").font(Theme.body(Theme.fs11, .semibold)).tracking(2.5).foregroundStyle(Theme.accent)
                    Text("\(r.label) \(String(r.y))").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                }
                .frame(maxWidth: .infinity)
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible())], spacing: 8) {
                    StatTile(v: "\(r.sessions)", l: "Sessions", color: Theme.text); StatTile(v: "\(HomeMath.fmtV(s.display(r.vol))) \(s.unitLabel)", l: "Weight lifted", color: Theme.text)
                    StatTile(v: "\(r.prs)", l: "PRs", color: Theme.text); StatTile(v: "\(r.days)", l: "Days trained", color: Theme.text)
                }
                if let b = r.best {
                    row("trophy.fill", Theme.gold, "Best lift", "\(b.name) \u{2014} \(MetricsView.dW(b.w, s)) \(s.unitLabel) \u{00D7} \(WorkoutMath.n(b.r))")
                }
                if let w = r.bestWeek {
                    row("calendar", Theme.accent, "Best week", "Week of \(Self.md.string(from: w.start)) \u{2014} \(HomeMath.fmtV(s.display(w.vol))) \(s.unitLabel) in \(w.n) session\(w.n != 1 ? "s" : "")")
                }
                let chips: [(String, String)] = [crown ? ("crown.fill", "Leaderboard crown") : nil,
                    r.challenge.flatMap { $0.done ? ("dumbbell.fill", "Challenge: " + (MetricsMath.MGNAME[$0.group] ?? $0.group)) : nil },
                    r.comeback ? ("arrow.up.circle.fill", "Comeback") : nil].compactMap { $0 }
                if !chips.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(chips, id: \.1) { c in
                            HStack(spacing: 5) { SFIcon(c.0, 12); Text(c.1.uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.5) }
                                .foregroundStyle(Theme.gold).padding(.horizontal, 10).padding(.vertical, 4)
                                .background(Theme.gold.opacity(0.08), in: Capsule())
                                .overlay(Capsule().stroke(Theme.gold.opacity(0.4), lineWidth: 1))
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                // .rc-grid: the tiered badges as they stand now, three across.
                Text("TIERED BADGES").font(Theme.heading(Theme.fs13, .extraBold)).tracking(1.5).foregroundStyle(Theme.muted).padding(.top, 6)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                    ForEach(tiered) { b in
                        let tc = b.tier.flatMap { BadgeUI.tierColor[$0] }
                        VStack(spacing: 2) {
                            // The recap colours every tiered badge's icon (uic(b.icon, b.color)), earned or not.
                            SFIcon(BadgeUI.symbols[b.icon] ?? "rosette", 18)
                                .foregroundStyle(BadgeUI.color(b.color)).frame(width: 22, height: 22)
                            Text(Self.tierShort[b.name] ?? b.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(1).padding(.top, 2)
                            Text((b.tier ?? "\u{2014}").uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.8).foregroundStyle(tc ?? Theme.muted)
                            Text(b.curV ?? " ").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).lineLimit(1)
                        }
                        .frame(maxWidth: .infinity).padding(.vertical, 8).padding(.horizontal, 4)
                        .background(TileSurface())
                        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(tc.map { $0.opacity(0.4) } ?? Theme.border2, lineWidth: 1))
                    }
                }
            }
    }
    private func row(_ icon: String, _ c: Color, _ t: String, _ sub: String) -> some View {
        HStack(spacing: 12) {
            SFIcon(icon, 20).foregroundStyle(c)
            VStack(alignment: .leading, spacing: 1) {
                Text(t).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                Text(sub).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).lineLimit(1)
            }
            Spacer()
        }
        .padding(12).background(TileSurface())
    }
}

extension MetricsMath.Recap: Identifiable { var id: String { "\(y)-\(m)" } }

/// #recapCard on Home: the month just ended, shown on the 1st to the 7th until dismissed
/// (recapMonthToShow); tap opens the full recap.
struct HomeRecapCard: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @State private var open: MetricsMath.Recap?

    var body: some View {
        let raw = store.backup.raw, s = store.backup.settings
        let cal = Calendar.current, now = Date()
        let p = cal.date(byAdding: .month, value: -1, to: cal.date(from: cal.dateComponents([.year, .month], from: now))!)!
        let pc = cal.dateComponents([.year, .month], from: p)
        let key = String(format: "%d-%02d", pc.year!, pc.month!)
        let show = cal.component(.day, from: now) <= 7 && raw["jk_recapDismissed"]?.string != key
        if show, let d = MetricsMath(raw: raw, lib: ExLib(db: [], raw: raw)).recapData(pc.year!, pc.month! - 1) {
            HStack(spacing: 11) {
                JIcon("calendarCheck", 24).foregroundStyle(Theme.accent)
                VStack(alignment: .leading, spacing: 5) {
                    Text("\(d.label) recap".uppercased()).font(Theme.heading(Theme.fs24, .extraBold)).tracking(0.6).foregroundStyle(Theme.text)
                    Text(MetricsView.recapLine(d, s).uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted)
                }
                Spacer()
                SFIcon("chevron.right").foregroundStyle(Theme.muted)
                Button {
                    Task { await store.edit(auth: auth) { $0["jk_recapDismissed"] = .string(key) } }
                } label: {
                    JIcon("close", 11).foregroundStyle(Theme.text2)
                        .frame(width: 26, height: 26).background(Theme.bg3, in: Circle()).tapTarget(Circle(), width: 26, height: 26)
                }
                .buttonStyle(.hapticPlain).accessibilityLabel("Dismiss")
            }
            .cwCard().contentShape(Rectangle())
            .onTapGesture { Haptics.light(); open = d }
            .padding(.bottom, Theme.tileGap)   // one shared tile gap (12/21)
            .jkSheet(item: $open) { RecapSheet(r: $0, settings: s).popup() }
        }
    }
}

extension Notification.Name {
    /// Asks MainTabView to switch tabs (object: the tab's raw value), e.g. Variety-Maxing's Browse the library.
    static let jackedOpenTab = Notification.Name("jackedOpenTab")
}
