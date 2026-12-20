import Foundation
import os

/// The workout being logged right now (the PWA's aw / awStart, `jk_activeWorkout`). Kept on the
/// phone after every change, one file per account, so closing the app never loses a workout in
/// progress. Like the PWA, it is not part of the synced blob (SYNC_SKIP): only Finish writes,
/// once, through BackupStore's merge + compare-and-swap save.
@MainActor
final class WorkoutSession: ObservableObject {
    /// Every change to the open workout (each check, each number) publishes on `live`, which only the workout sheet
    /// observes. `objectWillChange` of the session itself fires only when something the OTHER screens show changes
    /// (a workout opened/closed, its name or start, whether any set is done yet): checking a set no longer makes
    /// Home, Metrics, Routines, the suggestion card etc. rebuild behind the sheet.
    let live = WorkoutLive()
    private struct Coarse: Equatable { let open: Bool; let anyDone: Bool; let name: String; let startedAt: Double; let date: String }
    private static func coarse(_ a: ActiveWorkout?) -> Coarse {
        Coarse(open: a != nil, anyDone: a?.exercises.contains { $0.sets.contains(where: \.done) } ?? false,
               name: a?.name ?? "", startedAt: a?.startedAt ?? 0, date: a?.date ?? "")
    }
    var active: ActiveWorkout? {
        willSet {
            live.objectWillChange.send()
            let was = Self.coarse(active), now = Self.coarse(newValue)
            if was != now {
                var w = was; w = Coarse(open: w.open, anyDone: now.anyDone, name: w.name, startedAt: w.startedAt, date: w.date)
                if w == now {
                    // Only "the first set got checked": Home's live-today flag. Let the tap's frame commit first
                    // (rebuilding Home's suggestion card behind the sheet cost ~150 ms on the first check).
                    Task { @MainActor [weak self] in
                        try? await Task.sleep(nanoseconds: 1_000_000_000)
                        self?.objectWillChange.send()
                    }
                } else { objectWillChange.send() }
            }
        }
        didSet {
        if active != oldValue {
            if !loading && !quiet {
                // awTouch = the LAST INPUT only (12/19): a weight or reps typed, or a set checked (PWA markInput).
                // A new workout's idle clock starts at its start; renames, reorders, rest timer etc. are not input.
                if oldValue?.id != active?.id { touchedAt = active?.startedAt ?? 0 }
                else if Self.inputChanged(oldValue, active) { touchedAt = Double(Self.nowMs) }
                // saveAW -> liveStamp: whatever changed gets its change stamp, then the shared copy is scheduled.
                if oldValue?.id != active?.id { share.shadow = nil }
                if var a = active, share.stamp(&a) { active = a; share.schedule() }
            }
            if active == nil { share.reset() }
            save()
            // Live Activity request/update is ActivityKit IPC: let the tap's render commit first.
            let snap = active
            Task { @MainActor in RestLiveActivity.sync(snap) }
            WatchHandoff.sync(active)   // paired Apple Watch picks the workout up (WATCH_HANDOFF_SPEC.md)
            RestNotifier.sync(endsAtMs: active?.restEndsAt)   // rest-end alert while backgrounded; cancelled on skip / adjust / finish
            ScreenAwake.set(active != nil)            // no auto-lock while a workout is open
        }
    } }
    /// The live shared workout (D011): phone <-> watch, the other devices' copy of what is open here.
    let share = LiveSync()
    /// True while a change that came from ANOTHER device is applied: it is neither activity here nor something to re-stamp.
    private var quiet = false
    /// awTouch (ms): the open workout's last input (weight/reps typed or a set checked). Kept beside the workout on disk.
    private(set) var touchedAt: Double = 0
    private var loading = false
    /// maybeResumeAW: a workout found at launch waits for "Resume your unfinished workout?".
    @Published var askResume = false
    @Published var toast: String?
    @Published var summary: Summary?
    @Published var presented = false
    /// The background server write started by the last finish(); true once the server has it.
    private(set) var lastSave: Task<Bool, Never>?

    struct Summary: Identifiable {
        let id = UUID()
        let name: String; let duration: String; let sets: Int; let volume: Double
        var startedAt: Double?
        let prs: [WorkoutMath.PRHit]; let suggested: [WorkoutMath.PRHit]
        let exerciseIds: [String]
        /// The routine the workout came from, when its exercise list ended up different.
        let routine: (id: String, name: String)?
        var notes: [WorkoutMath.Note] = []
        var savedToServer: Bool
        /// History id of the saved workout, for the Achievement unlocked card (nil on a summary built from another device's finish).
        var recId: String?
    }

    private(set) var code: String?

    func load(code: String) {
        self.code = code
        loading = true
        let a = (try? Data(contentsOf: Self.fileURL(code))).flatMap { try? JSONDecoder().decode(ActiveWorkout.self, from: $0) }
        let t = UserDefaults.standard.double(forKey: Self.touchKey(code))
        touchedAt = t > 0 ? t : (a?.startedAt ?? 0)
        active = a
        loading = false
    }

    // MARK: live shared workout (D011) hooks

    /// liveStamp() on demand (before a read / write / finish), applied without counting as input.
    func restamp() { if var a = active, share.stamp(&a) { applyQuiet(a) } }
    /// Set the open workout without it counting as input here or being re-stamped.
    func applyQuiet(_ a: ActiveWorkout) { quiet = true; active = a; quiet = false }
    /// liveAdopt: another device's change merged in. Its activity is not activity HERE (the idle clock follows liveTouch).
    func adoptRemote(_ a: ActiveWorkout, touch: Double, orderChanged: Bool) {
        applyQuiet(a)

        touchedAt = max(touchedAt, touch)
        if let code { UserDefaults.standard.set(touchedAt, forKey: Self.touchKey(code)) }
    }
    /// The other device ended this session: close the local copy, nothing is saved from here.
    func closeFromRemote() {
        loading = true; active = nil; loading = false
        presented = false; askResume = false
    }
    /// liveResumeRemote: open the workout another device has live.
    func resumeFromRemote(_ a: ActiveWorkout, touch: Double) {
        guard active == nil else { return }
        quiet = true; active = a; quiet = false
        touchedAt = touch
        if let code { UserDefaults.standard.set(touchedAt, forKey: Self.touchKey(code)) }
        presented = true
        Haptics.medium()
    }
    /// finishUnsaved(): the phone could not store the finished workout.
    func finishUnsaved() {
        share.finLock = nil
        toast = "Couldn't save the workout on this phone. It is still open: try Finish again."
    }
    /// Finish lock: one commit per workout, whichever trigger or device gets there first (PWA _finLock).
    var finishing: Bool { share.finLock != nil }

    // MARK: forgotten workouts (awIsStale / autoFinishStale / maybeResumeAW)

    /// ONE rule (Mr. Roni, 2026-12-19, replaces "30 min idle or 90 min total"): 30 min since the last input
    /// auto-completes the workout and the clock stops at that input. No total-length cap.
    static let staleIdleMs = 30.0 * 60 * 1000
    /// awIsStale: more than 30 min since the last input (or since the start, if nothing was entered yet).
    func isStale(now nowArg: Double? = nil) -> Bool {
        let now = nowArg ?? Double(Self.nowMs)
        guard let a = active, a.startedAt > 0 else { return false }
        return now - (touchedAt > 0 ? touchedAt : a.startedAt) > Self.staleIdleMs
    }
    /// True when a set that exists in both copies (same exercise, same position, same set count) had its
    /// weight, reps or check changed: that is input. Adding or removing a set is not.
    static func inputChanged(_ old: ActiveWorkout?, _ new: ActiveWorkout?) -> Bool {
        guard let old, let new else { return false }
        var was: [String: [LogSet]] = [:]
        for e in old.exercises { was[e.uid] = e.sets }
        let sameShape = old.exercises.count == new.exercises.count
        for (i, e) in new.exercises.enumerated() {
            // By the exercise's local id; a copy rebuilt with fresh ids falls back to the same position.
            guard let o = was[e.uid] ?? (sameShape ? old.exercises[i].sets : nil), o.count == e.sets.count else { continue }
            for (a, b) in zip(o, e.sets) where a.weight != b.weight || a.reps != b.reps || a.done != b.done { return true }
        }
        return false
    }

    /// maybeResumeAW, once the saved data is in: a workout with no sets is dropped, a forgotten one is
    /// finished (or discarded) now, anything else asks Resume / Discard.
    func resolveOnLaunch(store: BackupStore, auth: AuthStore) async {
        guard let a = active else { return }
        if !a.exercises.contains(where: { !$0.sets.isEmpty }) { active = nil; presented = false; return }
        if isStale() { await autoFinishStale(store: store, auth: auth); return }
        askResume = true
    }

    /// autoFinishStale: sets with a number typed in count as done; the clock stops at the last input.
    /// Nothing logged at all: the workout is discarded.
    func autoFinishStale(store: BackupStore, auth: AuthStore) async {
        guard !finishing, let id = active?.id else { return }
        // Shared with another device: re-read the live row first, so its newest sets count and its activity can show the
        // workout is not idle after all (Phil's review, BOARD.md cd9895b 2a/2d).
        if share.on, !share.isSolo(id) {
            await share.sync()
            guard let now = active, now.id == id, !finishing, isStale() else { return }
        }
        guard var a = active else { return }
        // Lock in only sets typed HERE: on a shared workout the watch's pre-filled rows are not his (2c).
        let me = share.device
        let shared = a.exercises.contains { ($0.ud != nil && $0.ud != me) || $0.sets.contains { $0.ud != nil && $0.ud != me } }
        for i in a.exercises.indices {
            for j in a.exercises[i].sets.indices where !a.exercises[i].sets[j].done
                && (a.exercises[i].sets[j].weight > 0 || a.exercises[i].sets[j].reps > 0)
                && (!shared || a.exercises[i].sets[j].ud == nil || a.exercises[i].sets[j].ud == me) { a.exercises[i].sets[j].done = true }
        }
        let end = touchedAt > 0 ? min(touchedAt, Double(Self.nowMs)) : Double(Self.nowMs)
        loading = true; active = a; loading = false
        if a.exercises.contains(where: { $0.sets.contains(where: \.done) }) {
            await finish(store: store, auth: auth, endMs: end)
            toast = "Workout auto-finished after inactivity"
        } else {
            let id = a.id
            active = nil; presented = false
            Task { await share.discard(id) }
            toast = "Inactive workout discarded"
        }
    }

    // MARK: start (startEmpty / startEmptyOn / startRW)

    /// awBusy: a start while another workout is open waits for "Discard & start" (busyStart).
    @Published var busyStart: (() -> Void)?
    var busySets: Int { active?.exercises.reduce(0) { $0 + $1.sets.filter(\.done).count } ?? 0 }
    private func ifFree(_ f: @escaping () -> Void) -> Bool {
        guard active != nil else { return true }
        busyStart = { [weak self] in self?.cancel(); f() }
        return false
    }

    func startEmpty() {
        guard ifFree({ [weak self] in self?.startEmpty() }) else { return }
        active = ActiveWorkout(id: "w\(Self.nowMs)", routineId: nil, name: "Quick Workout", date: Self.isoNow(),
                               exercises: [], startedAt: Double(Self.nowMs))
        presented = true
        Haptics.medium()
    }

    /// startEmptyOn: a workout dated noon local time on a past calendar day ("YYYY-MM-DD").
    func startEmpty(on dayKey: String) {
        guard ifFree({ [weak self] in self?.startEmpty(on: dayKey) }) else { return }
        let p = dayKey.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3, let d = Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: 12)) else { return }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        active = ActiveWorkout(id: "w\(Self.nowMs)", routineId: nil, name: "Workout", date: f.string(from: d),
                               exercises: [], startedAt: Double(Self.nowMs))
        presented = true
        Haptics.medium()
    }

    func start(routine r: [String: JSONValue], catalog: ExerciseCatalog, raw: [String: JSONValue]) {
        guard ifFree({ [weak self] in self?.start(routine: r, catalog: catalog, raw: raw) }) else { return }
        let ids = (r["exercises"]?.array ?? []).compactMap(\.string)
        active = ActiveWorkout(id: "w\(Self.nowMs)", routineId: r["id"]?.string, name: r["name"]?.string ?? "Workout",
                               date: Self.isoNow(), exercises: ids.map { exercise(for: catalog.byId($0, raw: raw), raw: raw) },
                               startedAt: Double(Self.nowMs))
        presented = true
        Haptics.medium()
    }

    /// startGroupWorkout / startCuratedRoutine's ad-hoc path: a named workout from exercise ids, not saved as a routine.
    func start(name: String, ids: [String], catalog: ExerciseCatalog, raw: [String: JSONValue]) {
        guard ifFree({ [weak self] in self?.start(name: name, ids: ids, catalog: catalog, raw: raw) }) else { return }
        active = ActiveWorkout(id: "w\(Self.nowMs)", routineId: nil, name: name, date: Self.isoNow(),
                               exercises: ids.map { exercise(for: catalog.byId($0, raw: raw), raw: raw) }, startedAt: Double(Self.nowMs))
        presented = true
        Haptics.medium()
    }

    /// copyFriendWorkout (PWA): a friend's shared workout saved as a NEW ROUTINE (no live workout).
    /// Each exercise resolves against your library (resolveSharedEx: by id, else by name). One you don't
    /// have is recreated as a custom exercise from the shared payload (name + tracking only, createCEFromShared),
    /// deduped by name within the copy. Returns the toast text, or nil when there was nothing to copy.
    func saveCopyAsRoutine(_ w: SharedWorkout, name: String, from who: String, catalog: ExerciseCatalog,
                           store: BackupStore, auth: AuthStore) async -> String? {
        guard !w.ex.isEmpty else { return nil }
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        var created = 0
        let ok = await store.edit(auth: auth) { raw in
            created = 0
            let all = catalog.all(custom: raw)
            var cex = raw["jk_cex"]?.array ?? []
            var ids: [String] = [], seen = Set<String>(), byName: [String: String] = [:]
            for (k, e) in w.ex.enumerated() {
                var id = all.first(where: { !e.id.isEmpty && $0.id == e.id })?.id
                    ?? all.first(where: { !e.n.isEmpty && $0.name.lowercased() == e.n.lowercased() })?.id
                if id == nil {
                    let key = e.n.lowercased()
                    if let made = byName[key] { id = made } else {
                        let t = e.t.isEmpty ? "weight_reps" : e.t
                        let nid = "cex\(Self.nowMs)\(k)\(String(Int.random(in: 10_000...99_999), radix: 36))"
                        cex.append(.object(["id": .string(nid), "name": .string(e.n.isEmpty ? "Exercise" : e.n), "muscle": .string(""),
                                            "equip": .string("other"), "tracking": .string(t),
                                            "category": .string(t == "duration" || t == "distance" ? "cardio" : "strength"),
                                            "notes": .string(""), "assist": .bool(false), "durUnit": .string("sec"),
                                            "images": .array([]), "_c": .bool(true)]))
                        byName[key] = nid; id = nid; created += 1
                    }
                }
                if let id, seen.insert(id).inserted { ids.append(id) }
            }
            if created > 0 { raw["jk_cex"] = .array(cex) }
            var rs = raw["jk_routines"]?.array ?? []
            rs.append(.object(["id": .string("r\(Self.nowMs)"), "name": .string(n.isEmpty ? "My Routine" : n),
                               "desc": .string("Copied from " + (who.isEmpty ? "a friend" : who)),
                               "exercises": .array(ids.map(JSONValue.string)), "updatedAt": .number(BackupMerge.nowMs)]))
            raw["jk_routines"] = .array(rs)
        }
        let base = created > 0 ? "Saved as routine \u{2713} \u{00B7} \(created) exercise\(created > 1 ? "s" : "") added to your library" : "Saved as routine \u{2713}"
        return ok ? base : base + " (on this phone, will sync when online)"
    }

    func exercise(for c: CatalogExercise, raw: [String: JSONValue]) -> LogExercise {
        var e = LogExercise(exId: c.id, name: c.name, muscle: c.muscle, equip: c.equip, assist: c.assist, tracking: c.tracking,
                    imgUrl: c.image.map { ExerciseImages.base + $0 },
                    sets: WorkoutMath.seedSets(exId: c.id, tracking: c.tracking, equip: c.equip, history: raw["jk_hist"]?.array ?? []))
        // durUnit: a hold opens in the unit saved on the exercise (set when creating or editing it).
        if c.tracking == "duration",
           let u = (raw["jk_cex"]?.array ?? []).compactMap(\.object).first(where: { $0["id"]?.string == c.id })?["durUnit"]?.string,
           ["sec", "min", "hr"].contains(u) { e.durUnit = u }
        // stampSingle: a Single / Both lift's sets carry an explicit choice from the moment they are drawn.
        if PWATables.SINGLE_BOTH_IDS.contains(c.id) {
            for i in e.sets.indices where e.sets[i].single == nil { e.sets[i].single = PWATables.SINGLE_DEFAULT_IDS.contains(c.id) }
        }
        return e
    }

    /// hydrateAWFromLib (PARITY row 34): a workout started before the exercise library arrived was built from
    /// byId's blank fallback (equip ""), so dips, pull-ups, push-ups showed a weight box instead of Bodyweight.
    /// Once the library is here, fill those blanks. An exercise with a typed weight is left exactly as logged.
    /// Returns how many exercises were filled.
    @discardableResult
    func hydrateFromLibrary(_ catalog: ExerciseCatalog, raw: [String: JSONValue]) -> Int {
        guard var a = active, !catalog.db.isEmpty else { return 0 }
        var n = 0
        for i in a.exercises.indices {
            let e = a.exercises[i]
            guard !e.exId.isEmpty, e.equip.isEmpty else { continue }
            let lib = catalog.byId(e.exId, raw: raw)
            guard !lib.equip.isEmpty else { continue }   // not in the library: nothing to fill
            guard !e.sets.contains(where: { $0.weight > 0 }) else { continue }
            a.exercises[i].equip = lib.equip
            if lib.assist && !e.assist { a.exercises[i].assist = true }
            if e.muscle.isEmpty && !lib.muscle.isEmpty { a.exercises[i].muscle = lib.muscle }
            if e.imgUrl == nil, let img = lib.image { a.exercises[i].imgUrl = ExerciseImages.base + img }
            let slug = e.exId.replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ")
            if e.name == slug { a.exercises[i].name = lib.name }
            if e.tracking != lib.tracking && !e.sets.contains(where: { $0.done }) { a.exercises[i].tracking = lib.tracking }
            n += 1
        }
        if n > 0 { active = a }
        return n
    }

    // MARK: edits (addSet / togSet / uSet / rmEx)

    /// addExToWorkout: an exercise already in the workout is refused (returns false).
    @discardableResult
    func add(_ c: CatalogExercise, raw: [String: JSONValue]) -> Bool {
        guard active?.exercises.contains(where: { $0.exId == c.id }) != true else { return false }
        active?.exercises.append(exercise(for: c, raw: raw)); return true
    }

    func addSet(_ ei: Int) {
        guard var a = active, a.exercises.indices.contains(ei) else { return }
        let ex = a.exercises[ei]
        // The exercise's own choice, else the lift's default (addSet + stampSingle).
        let single = ex.single
            ?? (PWATables.SINGLE_BOTH_IDS.contains(ex.exId) ? PWATables.SINGLE_DEFAULT_IDS.contains(ex.exId) : nil)
        a.exercises[ei].sets.append(LogSet(single: single))
        active = a
    }

    /// replaceExAt: switch an exercise for another (its logged sets go, like the PWA).
    @discardableResult
    func replace(_ ei: Int, with c: CatalogExercise, raw: [String: JSONValue]) -> Bool {
        guard var a = active, a.exercises.indices.contains(ei), a.exercises[ei].exId != c.id else { return true }
        if a.exercises.indices.contains(where: { $0 != ei && a.exercises[$0].exId == c.id }) { return false }
        a.exercises[ei] = exercise(for: c, raw: raw)
        active = a
        return true
    }

    /// setCable: Pulley / Single on a cable lift.
    func setCable(_ ei: Int, _ v: String, history: [JSONValue]) {
        guard var a = active, a.exercises.indices.contains(ei) else { return }
        a.exercises[ei].cable = v; WorkoutMath.vReseed(&a.exercises[ei], history: history); Haptics.light(); active = a
    }

    /// setSingleArmEx: the Single / Both pair applies to the exercise and every set on it.
    func setSingle(_ ei: Int, _ v: Bool, history: [JSONValue]) {
        guard var a = active, a.exercises.indices.contains(ei) else { return }
        a.exercises[ei].single = v; Haptics.light()
        for j in a.exercises[ei].sets.indices { a.exercises[ei].sets[j].single = v }
        WorkoutMath.vReseed(&a.exercises[ei], history: history)
        active = a
    }

    /// setDurUnit: Sec / Min / Hr for a hold.
    func setDurUnit(_ ei: Int, _ u: String) { if active?.exercises.indices.contains(ei) == true { active!.exercises[ei].durUnit = u } }

    /// setBWMode: Bodyweight / + Added / - Assist.
    func setBWMode(_ ei: Int, _ m: String, history: [JSONValue]) {
        guard active?.exercises.indices.contains(ei) == true else { return }
        active!.exercises[ei].bwMode = m
        WorkoutMath.vReseed(&active!.exercises[ei], history: history)
    }

    // MARK: supersets + order (tapSuperset / unlinkSuperset / reorder)

    @Published var notice: String?

    /// Chain exercise `ei` to the one right below it (adjacent pairs; 3+ chains share one id).
    func linkSuperset(_ ei: Int) {
        guard var a = active, a.exercises.indices.contains(ei), a.exercises.indices.contains(ei + 1) else { return }
        let up = a.exercises[ei].supersetId, dn = a.exercises[ei + 1].supersetId
        let id = up ?? dn ?? "ss\(Self.nowMs)"
        if let dn, dn != id { for i in a.exercises.indices where a.exercises[i].supersetId == dn { a.exercises[i].supersetId = id } }
        a.exercises[ei].supersetId = id; a.exercises[ei + 1].supersetId = id
        active = a
        toast = "Linked as a superset"
    }

    /// Break the link between `ei` and the exercise below it; the rest of a longer chain stays chained.
    func unlinkSuperset(_ ei: Int) {
        guard var a = active, a.exercises.indices.contains(ei), a.exercises.indices.contains(ei + 1),
              let id = a.exercises[ei].supersetId, a.exercises[ei + 1].supersetId == id else { return }
        var j = ei + 1
        let fresh = "ss\(Self.nowMs)"
        while j < a.exercises.count, a.exercises[j].supersetId == id { a.exercises[j].supersetId = fresh; j += 1 }
        // A chain segment of one exercise is not a superset.
        for g in [id, fresh] {
            let m = a.exercises.indices.filter { a.exercises[$0].supersetId == g }
            if m.count == 1 { a.exercises[m[0]].supersetId = nil }
        }
        active = a
    }

    /// One Superset button (Mr. Roni 12/11): tap it on one exercise, then pick the exercise to superset with.
    /// `pairFrom` is the uid of the exercise the button was pressed on while the user picks a partner.
    @Published var pairFrom: String?

    /// The run of adjacent cards sharing `ei`'s superset id (just `ei` when it is not in one).
    static func supersetBlock(_ ex: [LogExercise], _ ei: Int) -> ClosedRange<Int> {
        guard ex.indices.contains(ei), let id = ex[ei].supersetId else { return ei...ei }
        var lo = ei, hi = ei
        while lo > 0, ex[lo - 1].supersetId == id { lo -= 1 }
        while hi + 1 < ex.count, ex[hi + 1].supersetId == id { hi += 1 }
        return lo...hi
    }

    func startSupersetPick(_ ei: Int) {
        guard let a = active, a.exercises.indices.contains(ei) else { return }
        pairFrom = pairFrom == a.exercises[ei].uid ? nil : a.exercises[ei].uid
    }
    func cancelSupersetPick() { pairFrom = nil }

    /// The partner was picked: its superset (or just it) moves to sit right under the first exercise's
    /// superset (or just it), and all of them become one superset.
    func supersetPick(_ dst: Int) {
        defer { pairFrom = nil }
        guard var a = active, let from = pairFrom, let src = a.exercises.firstIndex(where: { $0.uid == from }),
              a.exercises.indices.contains(dst), dst != src else { return }
        let g1 = Self.supersetBlock(a.exercises, src), g2 = Self.supersetBlock(a.exercises, dst)
        if g1.contains(dst) { return }
        let id = a.exercises[src].supersetId ?? a.exercises[dst].supersetId ?? "ss\(Self.nowMs)"
        let members = Set(a.exercises[g1].map(\.uid)).union(a.exercises[g2].map(\.uid))
        let moving = Array(a.exercises[g2])
        a.exercises.removeSubrange(g2)
        let end = g1.upperBound < g2.lowerBound ? g1.upperBound : g1.upperBound - moving.count
        a.exercises.insert(contentsOf: moving, at: end + 1)
        for i in a.exercises.indices where members.contains(a.exercises[i].uid) { a.exercises[i].supersetId = id }
        active = a
        Haptics.light()
        toast = "Linked as a superset"
    }

    /// Take `ei` out of its superset; the cards above and below it stay supersets of their own if 2+ remain.
    func leaveSuperset(_ ei: Int) {
        guard var a = active, a.exercises.indices.contains(ei), let id = a.exercises[ei].supersetId else { return }
        let g = Self.supersetBlock(a.exercises, ei)
        a.exercises[ei].supersetId = nil
        let fresh = "ss\(Self.nowMs)"
        if ei < g.upperBound { for j in (ei + 1)...g.upperBound { a.exercises[j].supersetId = fresh } }
        for grp in [id, fresh] {
            let m = a.exercises.indices.filter { a.exercises[$0].supersetId == grp }
            if m.count == 1 { a.exercises[m[0]].supersetId = nil }
        }
        active = a
    }

    func moveExercises(from: IndexSet, to: Int) { active?.exercises.move(fromOffsets: from, toOffset: to) }

    func removeExercise(_ ei: Int) { if active?.exercises.indices.contains(ei) == true { active?.exercises.remove(at: ei) } }

    func removeSet(_ ei: Int, _ si: Int) {
        guard active?.exercises.indices.contains(ei) == true, active!.exercises[ei].sets.indices.contains(si) else { return }
        active!.exercises[ei].sets.remove(at: si)
    }

    func set(_ ei: Int, _ si: Int, weight: Double? = nil, reps: Double? = nil) {
        guard active?.exercises.indices.contains(ei) == true, active!.exercises[ei].sets.indices.contains(si) else { return }
        if let weight { active!.exercises[ei].sets[si].weight = max(0, weight) }
        if let reps { active!.exercises[ei].sets[si].reps = max(0, reps) }
    }

    /// togSet: checking a blank set adopts the greyed suggestion; starts the rest timer if auto rest is on.
    /// `to`: the state the tap already showed (and buzzed for); nil flips whatever is stored. No haptic here: the
    /// tap handler fires it first, before any of this runs.
    func toggle(_ ei: Int, _ si: Int, raw: [String: JSONValue], settings: Settings, to: Bool? = nil) {
        InputFlush.shared.flushAll()
        guard var a = active, a.exercises.indices.contains(ei), a.exercises[ei].sets.indices.contains(si) else { return }
        if let to, a.exercises[ei].sets[si].done == to { return }
        let nowDone = WorkoutMath.applyToggle(&a, ei, si, raw: raw, settings: settings)
        if nowDone && settings.autoRest { var l = a.live ?? LiveMeta(); l.restDur = Double(settings.restDefault); a.live = l }
        active = a          // state first, so the check fill renders before the haptic
        if nowDone { Haptics.medium() } else { Haptics.light() }
    }

    func startRest(_ seconds: Int) {
        active?.restEndsAt = Double(Self.nowMs) + Double(seconds) * 1000
        var l = active?.live ?? LiveMeta(); l.restDur = Double(seconds); active?.live = l
    }
    func adjustRest(_ by: Int) {
        guard let e = active?.restEndsAt else { return }
        active?.restEndsAt = max(Double(Self.nowMs) + 5000, e + Double(by) * 1000)
    }
    func skipRest() { active?.restEndsAt = nil }

    /// Discard ends it on every device (Mr. Roni's #3).
    func cancel() {
        guard !finishing else { return }
        let id = active?.id
        active = nil; presented = false; askResume = false
        if let id { Task { await share.discard(id) } }
    }

    // MARK: finish (_commitFinish)

    /// Builds the history record exactly like the PWA, commits PRs, inserts it into jk_hist and
    /// saves through the merge + compare-and-swap path. Offline it stays on the phone and goes out
    /// on the next sync (BackupStore keeps it dirty on disk).
    func finish(store: BackupStore, auth: AuthStore, endMs: Double? = nil) async {
        InputFlush.shared.flushAll()
        // Finish lock + CAS (live shared workout): one commit per workout, whichever trigger or device gets there first.
        // A second trigger on this device (a manual Finish while auto-finish already ran, a double tap) finds the lock or
        // the entry already in history and commits nothing; another device's Finish loses the server CAS and commits nothing.
        guard !finishing, active != nil else { return }
        restamp()
        guard var a = active else { return }
        let id = a.id
        // Already in history (a double tap): nothing more to commit.
        if store.backup.history.contains(where: { $0.id == id }) { share.noteDuplicateFinish(); active = nil; presented = false; return }
        share.finLock = id
        defer { share.finLock = nil }
        share.cancelPush()
        var rev = 0
        if share.on, !share.isSolo(id) {
            // Finish nonce (doc.finishedBy): if the winning CAS's reply is lost, the retry recognises its own win in the row.
            var meta = a.live ?? LiveMeta(); meta.finishedBy = share.device + ":" + String(UUID().uuidString.lowercased().prefix(8)); a.live = meta
            applyQuiet(a)
            await share.settleInFlight()
            guard let still = active, still.id == id else { return }   // a sync that was in flight closed it (ended on the other device)
            a = still
            switch await share.claimFinish(LiveWire.doc(a)) {
            case .lost:
                share.finLock = nil
                await share.sync()   // already finished elsewhere: close here, merging in any sets it lacks
                return
            case .won(let doc, let r):
                guard active?.id == id else { return }
                if let doc { a = LiveWire.workout(from: doc, local: a, now: Double(Self.nowMs), img: { _ in nil }) }   // includes the other device's last sets
                rev = r
            }
        }
        var result: WorkoutMath.Finished?
        var routine: (id: String, name: String)?
        let settings = store.backup.settings
        var pre: [String: WorkoutMath.Progress] = [:]
        for e in a.exercises where WorkoutMath.progressTrackable(e.tracking) {
            pre[e.exId] = WorkoutMath.evaluateProgress(exId: e.exId, history: store.backup.raw["jk_hist"]?.array ?? [],
                                                       settings: settings, bw: jsNum(store.backup.raw["jk_bw"]))
        }
        // Kept on the phone first (on disk, dirty), then the summary shows straight away; the server
        // write (fresh read + merge + compare-and-swap, up to 4 rounds) goes out behind it instead of
        // holding the summary back (Mr. Roni's 12/5 flag: "Slow save" after Finish).
        let kept = store.editLocal { raw in
            var f = WorkoutMath.buildFinishRec(a, endMs: endMs ?? Double(Self.nowMs), raw: &raw, now: Self.isoNow())
            if rev > 0 { f = WorkoutMath.Finished(rec: f.rec.merging(["lrev": .number(Double(rev))]) { _, n in n }, prs: f.prs, suggested: f.suggested,
                                                  volume: f.volume, duration: f.duration, sets: f.sets) }   // the live row's rev this entry was built from
            raw["jk_hist"] = .array(WorkoutMath.histInsert(raw["jk_hist"]?.array ?? [], f.rec))
            result = f
            if let rid = a.routineId,
               let r = (raw["jk_routines"]?.array ?? []).first(where: { $0["id"]?.string == rid }) {
                let was = (r["exercises"]?.array ?? []).compactMap(\.string)
                if was != a.exercises.map(\.exId) { routine = (rid, r["name"]?.string ?? "Routine") }
            }
        }
        guard kept != .noAccount, let f = result else { finishUnsaved(); return }
        let notes = WorkoutMath.progressNotes(exercises: a.exercises, pre: pre, postHistory: store.backup.raw["jk_hist"]?.array ?? [],
                                              prNames: Set(f.prs.map(\.name)), settings: settings, bw: jsNum(store.backup.raw["jk_bw"]))
        summary = Summary(name: f.rec["name"]?.string ?? a.name, duration: f.duration, sets: f.sets, volume: f.volume, startedAt: f.rec["startedAt"]?.double,
                          prs: f.prs, suggested: f.suggested, exerciseIds: a.exercises.map(\.exId), routine: routine,
                          notes: notes, savedToServer: true, recId: f.rec["id"]?.string)
        active = nil
        presented = false
        Haptics.success()
        let sid = summary?.id
        lastSave = Task { @MainActor [weak self] in
            var ok = true
            if kept == .saved { ok = await store.push(auth: auth) }
            // Didn't reach the server: say so on the summary if it is still up (the workout stays on
            // this phone, dirty on disk, and goes out on the next sync).
            if !ok, let self, self.summary?.id == sid { self.summary?.savedToServer = false }
            return ok
        }
        // Apple Health (write only, never blocks, silent when denied). Backdated workouts are not written:
        // Health would stamp them with today's clock times.
        let endD = Date(timeIntervalSince1970: (endMs ?? Double(Self.nowMs)) / 1000)
        let startD = Date(timeIntervalSince1970: (a.startedAt > 0 ? a.startedAt : (endMs ?? Double(Self.nowMs))) / 1000)
        let isoF = ISO8601DateFormatter(); isoF.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if isoF.date(from: a.date).map({ Calendar.current.isDateInToday($0) }) ?? true { HealthLog.record(id: a.id, start: startD, end: endD) }
    }

    // MARK: routines (saveAsNewRoutine / updateRoutineFromWorkout)

    @discardableResult
    func saveAsRoutine(name: String, ids: [String], store: BackupStore, auth: AuthStore) async -> Bool {
        let ids = ids.filter { !$0.isEmpty }
        guard !ids.isEmpty else { return false }
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return await store.edit(auth: auth) { raw in
            var rs = raw["jk_routines"]?.array ?? []
            rs.append(.object(["id": .string("r\(Self.nowMs)"), "name": .string(n.isEmpty ? "My Routine" : n), "desc": .string(""),
                               "exercises": .array(ids.map(JSONValue.string)), "updatedAt": .number(BackupMerge.nowMs)]))
            raw["jk_routines"] = .array(rs)
        }
    }

    @discardableResult
    func updateRoutine(id: String, ids: [String], store: BackupStore, auth: AuthStore) async -> Bool {
        await store.edit(auth: auth) { raw in
            guard var rs = raw["jk_routines"]?.array else { return }
            for i in rs.indices where rs[i]["id"]?.string == id {
                guard var o = rs[i].object else { continue }
                o["exercises"] = .array(ids.filter { !$0.isEmpty && $0 != "?" }.map(JSONValue.string)); BackupMerge.stamp(&o); rs[i] = .object(o)
            }
            raw["jk_routines"] = .array(rs)
        }
    }

    // MARK: disk

    static var nowMs: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
    static func isoNow() -> String {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: Date())
    }

    /// A username change: an open workout follows the account to its new name.
    static func moveFile(from old: String, to new: String) {
        let a = fileURL(old), b = fileURL(new)
        guard a != b, FileManager.default.fileExists(atPath: a.path) else { return }
        try? FileManager.default.removeItem(at: b)
        try? FileManager.default.moveItem(at: a, to: b)
    }

    nonisolated static func fileURL(_ code: String) -> URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("JackedBackup", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let safe = code.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == "_" }
        return dir.appendingPathComponent("active-\(String(String.UnicodeScalarView(safe))).json")
    }

    static func touchKey(_ code: String) -> String { "jk_awTouch_" + code }

    /// Persist off the main thread. Every keystroke used to JSON-encode the whole workout and do an atomic
    /// file write (plus a createDirectory) inside the property observer, before the UI could redraw.
    /// Now the main thread only hands over a snapshot; see ActiveFileWriter.
    private func save() {
        guard let code else { return }
        UserDefaults.standard.set(touchedAt, forKey: Self.touchKey(code))
        ActiveFileWriter.write(active) { Self.fileURL(code) }
    }
}

/// Fires on every change to the open workout; observed by the workout sheet only (see WorkoutSession.live).
final class WorkoutLive: ObservableObject {}

/// One serial queue writes the newest snapshot (older ones queued behind it are dropped), in order, so a
/// later nil (finish / cancel removes the file) can never be overtaken by an earlier write.
private enum ActiveFileWriter {
    private static let pending = OSAllocatedUnfairLock<(url: @Sendable () -> URL, workout: ActiveWorkout?)?>(initialState: nil)
    private static let queue = DispatchQueue(label: "jacked.active-workout.save", qos: .utility)
    static func write(_ w: ActiveWorkout?, url: @escaping @Sendable () -> URL) {
        pending.withLock { $0 = (url, w) }
        queue.async {
            guard let job = pending.withLock({ p -> (url: @Sendable () -> URL, workout: ActiveWorkout?)? in defer { p = nil }; return p }) else { return }
            let u = job.url()
            if let a = job.workout { if let d = try? JSONEncoder().encode(a) { try? d.write(to: u, options: .atomic) } }
            else { try? FileManager.default.removeItem(at: u) }
        }
    }
}
