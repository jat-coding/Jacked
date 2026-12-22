import SwiftUI

/// The PWA's #page-home, read-only: streak banner, month calendar (tap a day), Start Workout,
/// recent workouts (tap for details). Everything is computed from the synced blob.
struct HomeView: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @State private var month = Calendar.current.dateComponents([.year, .month], from: Date())
    @State private var dayKey: DayKey?
    @State private var workout: Workout?
    @State private var showAccount = false
    @State private var showStartNote = false
    @Namespace private var zoomNS
    @State private var showGymYears = false

    struct DayKey: Identifiable { let id: String }

    var body: some View {
        let _ = Perf.hit("Home")
        let h = store.backup.history
        let settings = store.backup.settings
        ScrollViewReader { proxy in
        ScrollView {
            VStack(spacing: 0) {
                syncLine
                HomeRecapCard()
                StreakBanner(history: h).padding(.bottom, Theme.tileGap)
                CalendarCard(history: h, liveToday: liveToday, month: $month, onTitle: { showGymYears = true }) { dayKey = DayKey(id: $0) }
                    .padding(.bottom, Theme.tileGap)
                Button { if session.active != nil { session.presented = true } else { showStartNote = true } } label: {
                    HStack(spacing: 6) { JIcon("play", 15); Text("Start Workout") }.font(Theme.body(Theme.fs16, .semibold))
                }
                .buttonStyle(AccentButtonStyle())
                .zoomSource("start", in: zoomNS)
                .padding(.bottom, Theme.tileGap)
                SuggestCard().id("suggest")
                RecentWorkouts(history: h, settings: settings) { workout = $0 }
                // homeVersion: the build number at the bottom of Home.
                Text("Jacked " + (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""))
                    .font(Theme.body(Theme.fs11))
                    .foregroundStyle(Theme.muted)
                    .padding(.top, 22).padding(.bottom, 6)
            }
            // Spacing rule (Mr. Roni 12/19, decided): title to first card is equal on every tab, 8 + 14 like Library,
            // Metrics and Friends.
            // Flag f1797908771 (12/21): the version line sat under the floating tab bar at the bottom of Home. Same 30pt
            // bottom room as Routines, Library, Metrics and Friends, so the last line clears the nav bar.
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 30)
        }
        .scrollIndicators(.hidden)
        .pinnedPageHeader("JACKED", accentDot: true) {
            Button { showAccount = true } label: {
                AvatarBadge(name: store.backup.profileName, url: store.backup.avatarURL)
            }
            .zoomSource("profile", in: zoomNS)
            .accessibilityLabel("Profile")
        }
        .backdropBlur(workout != nil)   // D056: the page behind Workout Detail is blurred and darkened, like the PWA
        .task(id: store.lastSynced) {
            #if DEBUG
            if DevHooks.open == "suggest", store.lastSynced != nil { try? await Task.sleep(nanoseconds: 800_000_000); proxy.scrollTo("suggest", anchor: .center) }
            #endif
        }
        }
        .background(Theme.bg.ignoresSafeArea())
        .refreshable { await store.refresh(auth: auth) }
        .onChange(of: store.loadedCode) { _, code in
            guard code != nil else { return }
            if let r = DevHooks.rename {
                let rec = Array(h.reversed())
                if rec.indices.contains(r.index), let id = rec[r.index].rawId {
                    Task {
                        await store.renameWorkout(id: id, to: r.name, auth: auth)
                        workout = store.backup.history.reversed().dropFirst(r.index).first
                    }
                }
                return
            }
            guard let o = DevHooks.open else { return }
            if o == "profile" { showAccount = true }
            else if o.hasPrefix("start") { showStartNote = true }   // capture hook: Start Workout (start, start:<group>, start:new)
            else if o == "gymyears" { showGymYears = true }
            else if o.hasPrefix("day:") {
                let d = String(o.dropFirst(4)); dayKey = DayKey(id: d == "today" ? JackedDate.dayKey(Date()) : d)
            } else if o.hasPrefix("workout:"), let i = Int(o.dropFirst(8)) {
                let rec = Array(h.reversed()); if rec.indices.contains(i) { workout = rec[i] }
            }
        }
        .jkSheet(item: $dayKey) { d in
            DaySheet(dayKey: d.id, workouts: h.filter { $0.dayKey == d.id }, settings: settings, replay: PRReplay.map(raw: store.backup.raw), onOpen: { w in
                dayKey = nil
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { workout = w }
            }, onLog: {
                dayKey = nil
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { session.startEmpty(on: d.id) }
            }).popup()
        }
        .jkSheet(item: $workout) { WorkoutDetailSheet(workout: $0, settings: settings).popup() }
        .fullScreenCover(isPresented: $showAccount) { ProfileSheet() }
        .onChange(of: showGymYears) { _, v in if v { Haptics.light() } }
        .jkSheet(isPresented: $showGymYears) { GymYearsView(who: "You", days: Set(h.map(\.dayKey).filter { !$0.isEmpty })).popup() }
        .jkSheet(isPresented: $showStartNote) { StartWorkoutSheet().presentationDetents([.medium, .large]).popup() }
    }

    @ViewBuilder private var syncLine: some View {
        if case .failed(let msg) = store.state {
            Text(msg).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.orange)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.bottom, 10)
        } else if store.state == .syncing && store.loadedCode == nil {
            ProgressView().tint(Theme.accent).padding(.bottom, 10)
        }
    }

    private var liveToday: Bool {
        guard let a = session.active, a.exercises.contains(where: { $0.sets.contains(where: \.done) }) else { return false }
        return JackedDate.dayKey(JackedDate.parse(a.date) ?? Date()) == JackedDate.dayKey(Date())
    }
}

/// #streakBanner: only shown while a streak is live (Mr. Roni, 2026-09-26).
struct StreakBanner: View {
    let history: [Workout]

    var body: some View {
        let streak = HomeMath.streak(history)
        if streak > 0 {
            let best = max(HomeMath.bestStreak(history), streak)
            VStack(alignment: .leading, spacing: 0) {
                BlockTitle(text: "Streak")
                HStack(alignment: .center, spacing: 14) {
                    JIcon("flame", 30).foregroundStyle(Theme.orange)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(streak) day\(streak == 1 ? "" : "s")")
                            .font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                            .frame(height: Theme.fs24, alignment: .center)
                        Text("CURRENT \u{2014} KEEP IT ALIVE").font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted)
                    }
                    Spacer(minLength: 0)
                    Text("Best \(best)d")
                        .font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
                        .padding(.horizontal, 9).padding(.vertical, 3)
                        .overlay(Capsule().stroke(Theme.border2, lineWidth: 1))
                        .frame(maxHeight: .infinity, alignment: .top)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .cwCard()
        }
    }
}

/// .cw calendar: month label, prev/next, a 7-column grid. Trained days teal with a dot,
/// missed past days faint red, today outlined, future days muted (index.html renderCal).
struct CalendarCard: View {
    let history: [Workout]
    /// renderCal: today lights as soon as the open workout dated today has one ticked set.
    var liveToday = false
    @Binding var month: DateComponents
    var onTitle: () -> Void = {}
    var onDay: (String) -> Void

    private let cal = Calendar.current
    private static let months = ["January", "February", "March", "April", "May", "June", "July",
                                 "August", "September", "October", "November", "December"]

    var body: some View {
        let y = month.year!, m = month.month!
        let today = JackedDate.dayKey(Date())
        let trained = Set(history.map(\.dayKey)).union(liveToday ? [today] : [])
        let first = cal.date(from: DateComponents(year: y, month: m, day: 1))!
        let lead = cal.component(.weekday, from: first) - 1
        let dim = cal.range(of: .day, in: .month, for: first)!.count
        VStack(spacing: 10) {
            HStack {
                navButton("chevron.left") { shift(-1) }
                Spacer()
                // #calLabel: tapping the month name opens Gym years, like the web app.
                Button(action: onTitle) {
                    Text("\(Self.months[m - 1]) \(String(y))").font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.text)
                        .padding(.vertical, 8).contentShape(Rectangle()).padding(.vertical, -8)
                }
                .buttonStyle(.hapticPlain).accessibilityHint("Opens Gym years")
                Spacer()
                navButton("chevron.right") { shift(1) }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 3), count: 7), spacing: 3) {
                ForEach(Array(["S", "M", "T", "W", "T", "F", "S"].enumerated()), id: \.offset) { i, d in
                    Text(d).font(Theme.body(Theme.fs9, .semibold)).foregroundStyle(Theme.muted).padding(.vertical, 3)
                        .id("h\(i)")
                }
                // One ForEach with unique ids: separate ForEach blocks keyed by overlapping
                // integers made the grid drop the first days of the month.
                ForEach(-lead..<dim, id: \.self) { i in
                    if i < 0 {
                        Color.clear.aspectRatio(1, contentMode: .fit)
                    } else {
                        let d = i + 1
                        let ds = String(format: "%04d-%02d-%02d", y, m, d)
                        dayCell(d, isToday: ds == today, isFuture: ds > today, worked: trained.contains(ds))
                            .contentShape(Rectangle())
                            .onTapGesture { Haptics.light(); onDay(ds) }
                    }
                }
            }
        }
        .cwCard()
    }

    private func dayCell(_ d: Int, isToday: Bool, isFuture: Bool, worked: Bool) -> some View {
        let bg: Color = isFuture ? .clear : worked ? Theme.accent.opacity(0.2) : isToday ? .clear : Theme.red.opacity(0.07)
        let fg: Color = isFuture ? Theme.muted : worked || isToday ? Theme.accent : Theme.red.opacity(0.4)
        return ZStack(alignment: .bottom) {
            RoundedRectangle(cornerRadius: Theme.radiusXS).fill(bg)
            if isToday { RoundedRectangle(cornerRadius: Theme.radiusXS).stroke(Theme.accent, lineWidth: 1.5) }
            Text("\(d)")
                .font(Theme.body(Theme.fs11, worked && !isFuture ? .semibold : .regular))
                .foregroundStyle(fg)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            if worked && !isFuture { Circle().fill(Theme.accent).frame(width: 3, height: 3).padding(.bottom, 2) }
        }
        .aspectRatio(1, contentMode: .fit)
    }

    private func navButton(_ icon: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            SFIcon(icon, 13).foregroundStyle(Theme.text2)
                .frame(width: 30, height: 30).background(Theme.bg4, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
                .tapTarget(RoundedRectangle(cornerRadius: Theme.radiusSM), width: 30, height: 30)
        }
    }

    private func shift(_ by: Int) {
        let d = cal.date(byAdding: .month, value: by, to: cal.date(from: month)!)!
        month = cal.dateComponents([.year, .month], from: d)
    }
}

/// #recentW: the last 6 workouts, newest first.
struct RecentWorkouts: View {
    let history: [Workout]
    let settings: Settings
    var onTap: (Workout) -> Void

    var body: some View {
        VStack(spacing: 0) {
            BlockTitle(text: "Recent workouts")
            let rec = Array(history.reversed().prefix(6))
            if rec.isEmpty {
                EmptyState(title: "No workouts yet", subtitle: "Tap Log to start your first session.")
            } else {
                ForEach(rec) { w in
                    Button { onTap(w) } label: { WorkoutRow(workout: w, settings: settings).contentShape(Rectangle()) }
                        .buttonStyle(.hapticPlain)
                        .padding(.bottom, 8)
                }
            }
        }
    }
}

/// .wli row: first exercise's photo, name, "date · duration · N sets", volume on the right.
/// A run (no lifting volume, some distance) shows miles and pace instead.
struct WorkoutRow: View {
    let workout: Workout
    let settings: Settings

    var body: some View {
        let w = workout
        let isRun = w.totalVolume <= 0 && w.distance > 0
        let meta = isRun && w.pace > 0
            ? "\(JackedDate.short(w.date)) \u{00B7} \(w.duration) \u{00B7} \(HomeMath.fmtPace(w.pace))"
            : "\(JackedDate.short(w.date)) \u{00B7} \(w.duration) \u{00B7} \(w.sets) \(w.sets == 1 ? "set" : "sets")"
        HStack(spacing: 12) {
            ExerciseThumb(exercise: w.exercises.first, size: 46)
            VStack(alignment: .leading, spacing: 2) {
                Text(w.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(1)
                Text(meta).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).lineLimit(1)
            }
            Spacer(minLength: 4)
            // Flag 12/19: number and unit on ONE line, unit small and muted beside it (was stacked below).
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(isRun ? HomeMath.miles(w.distance) : HomeMath.fmtV(settings.display(w.totalVolume)))
                    .font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.text2)
                Text(isRun ? "mi" : settings.unitLabel).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
            }
            .lineLimit(1).fixedSize()
        }
        .padding(12)
        .card(fill: Theme.bg3, radius: Theme.radius)
        .contentShape(Rectangle())
    }
}

struct ExerciseThumb: View {
    let exercise: WorkoutExercise?
    let size: CGFloat

    var body: some View { ExPhoto(url: exercise?.imageURL, muscle: exercise?.muscle ?? "", size: size) }
}

/// The header photo button: profile photo, else initials on teal like the PWA's setHomeAv().
struct AvatarBadge: View {
    let name: String?
    let url: URL?

    var body: some View {
        ZStack {
            Circle().fill(Color(hex: FriendsMath.avc(name ?? "You")))
            Text(FriendsMath.avi(name ?? "You")).font(Theme.heading(Theme.fs13, .extraBold)).foregroundStyle(Theme.onAccent)
            if let url {
                CachedImage(url: url) { Color.clear }
                    .clipShape(Circle())
            }
        }
        .frame(width: 30, height: 30)
    }

    private var initials: String {
        let parts = (name ?? "").split(separator: " ").prefix(2)
        let s = parts.compactMap(\.first).map { String($0).uppercased() }.joined()
        return s.isEmpty ? "?" : s
    }
}

/// #gymYears (openGymYears / gymYearsHtml): every day since the first workout, one square per day, lit when
/// trained. One flat 18-column grid per year that has any training, newest first, no month breakout.
/// Binary on purpose, no volume shading. Yours from the history, a friend's from their synced days.
struct GymYearsView: View {
    let who: String
    let days: Set<String>
    @Environment(\.dismiss) private var dismiss

    private static let months = ["January", "February", "March", "April", "May", "June", "July",
                                 "August", "September", "October", "November", "December"]

    var body: some View {
        let today = JackedDate.dayKey(Date())
        let years = Array(Set(days.compactMap { Int($0.prefix(4)) })).sorted(by: >)
        let first = days.sorted().first
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                VStack(spacing: 0) {
                Text(who.uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(2.5).foregroundStyle(Theme.accent).padding(.bottom, 2)
                Text("Gym years").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text).padding(.bottom, 4)
                if let f = first, let mo = Int(f.dropFirst(5).prefix(2)) {
                    Text("\(days.count) day\(days.count == 1 ? "" : "s") trained since \(Self.months[mo - 1]) \(String(f.prefix(4)))")
                        .font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text2).padding(.bottom, 16)
                }
                }
                .frame(maxWidth: .infinity).multilineTextAlignment(.center)
                if years.isEmpty {
                    EmptyState(title: "No training days yet")
                }
                ForEach(years, id: \.self) { y in
                    let n = days.filter { $0.hasPrefix("\(y)-") }.count
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(String(y)).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                            Spacer()
                            Text("\(n) day\(n == 1 ? "" : "s")".uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.5).foregroundStyle(Theme.muted)
                        }
                        .padding(.top, 12)
                        .overlay(alignment: .top) { Rectangle().fill(Theme.border).frame(height: 1) }
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 2), count: 18), spacing: 2) {
                            ForEach(Self.dayKeys(y), id: \.self) { ds in
                                RoundedRectangle(cornerRadius: 2)
                                    .fill(days.contains(ds) ? Theme.accent : ds > today ? Color.clear : Theme.bg3)
                                    .aspectRatio(1, contentMode: .fit)
                            }
                        }
                    }
                    .padding(.bottom, 18)
                }
            }
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 30)
        }
        .scrollIndicators(.hidden)
        .background(Theme.bg.ignoresSafeArea())
    }

    /// Jan 1 .. Dec 31 of year y as YYYY-MM-DD keys (366 in a leap year).
    static func dayKeys(_ y: Int) -> [String] {
        var g = Calendar(identifier: .gregorian); g.timeZone = TimeZone(identifier: "UTC")!
        let start = g.date(from: DateComponents(year: y, month: 1, day: 1))!
        let n = g.range(of: .day, in: .year, for: start)!.count
        return (0..<n).map { i in
            let c = g.dateComponents([.year, .month, .day], from: g.date(byAdding: .day, value: i, to: start)!)
            return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
        }
    }
}
