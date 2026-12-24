import SwiftUI

/// Teasing third-person rest-day notes. The pick is a pure function of the yyyy-mm-dd key
/// (FNV-1a over UTF-8, modulo count), so a given day always shows the same line, across taps and launches.
/// Never use Swift's Hasher here: it is seeded per launch.
enum RestDayMessages {
    static let all: [String] = [
        "sorry little baby didn't workout this day",
        "little baby was far too tired this day",
        "little baby couldn't hack it this day",
        "little baby could not get out of bed this day",
        "little baby felt a tiny bit lazy this day",
        "little baby had a sore tummy this day",
        "little baby decided the couch needed company this day",
        "little baby got comfy and just never left the blanket this day",
        "little baby hit snooze one too many times this day",
        "little baby said maybe tomorrow this day",
        "little baby had a very busy nap schedule this day",
        "little baby's legs filed a formal complaint this day",
        "little baby was just not feeling it this day",
        "little baby stared at the weights and walked away this day",
        "little baby needed a snack and a long sit this day",
        "little baby woke up on the wrong side of the pillow this day",
        "little baby claimed rest day was a real thing this day",
        "little baby got distracted by the couch this day",
        "little baby's gym bag never made it out the door this day",
        "little baby had big plans and zero energy this day",
        "little baby decided today was a cuddle-the-bed kind of day",
    ]

    /// 32-bit FNV-1a, stable across launches and platforms.
    static func stableHash(_ s: String) -> UInt32 {
        var h: UInt32 = 2166136261
        for b in s.utf8 { h ^= UInt32(b); h = h &* 16777619 }
        return h
    }

    static func message(for dayKey: String) -> String {
        all[Int(stableHash(dayKey) % UInt32(all.count))]
    }
}

/// #dayModal: the workouts on one calendar day, or the PWA's cheeky rest-day note.
struct DaySheet: View {
    let dayKey: String
    let workouts: [Workout]
    let settings: Settings
    /// PRReplay.map over the whole history, for workouts saved before finish kept prSets.
    var replay: [String: PRReplay.Entry] = [:]
    var onOpen: (Workout) -> Void
    var onLog: () -> Void = {}
    @State private var sugInfo = false

    var body: some View {
        SheetScaffold(title: JackedDate.dayTitle(dayKey)) {
            if workouts.isEmpty {
                VStack(spacing: 8) {
                    JIcon("bed", 36).foregroundStyle(Theme.muted)
                    Text(RestDayMessages.message(for: dayKey))
                        .font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text2).multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity).padding(.vertical, 14)
            } else {
                ForEach(workouts) { w in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(w.name).font(Theme.heading(Theme.fs16, .extraBold)).foregroundStyle(Theme.accent)
                                if w.prCount > 0 {
                                    Text("\u{2605} \(w.prCount) PR\(w.prCount > 1 ? "s" : "")")
                                        .font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.gold).padding(.bottom, 4)
                                }
                            }
                            Spacer()
                            Text(summary(w)).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                        }
                        let pr = w.shownPRs(replay: replay)
                        ForEach(Array(w.exercises.enumerated()), id: \.offset) { ei, e in
                            // Gold star line on an exercise that set a PR; a suggested PR shows its set and the tag.
                            let p = pr.list.first { $0.ei == ei }
                            let g = p == nil ? pr.sug.first { $0.ei == ei } : nil
                            HStack(spacing: 8) {
                                Text((p != nil ? "\u{2605} " : "") + e.name).font(Theme.body(Theme.fs13, .semibold))
                                    .foregroundStyle(p != nil ? Self.gold : Theme.text2)
                                Spacer(minLength: 4)
                                if let p {
                                    Text(Workout.prSetText(p, settings: settings)).font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Self.gold)
                                } else if let g {
                                    Text(Workout.prSetText(g, settings: settings)).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                                    Button { sugInfo = true } label: {
                                        Text("SUGGESTED").font(Theme.body(Theme.fs11, .semibold)).tracking(0.4).foregroundStyle(Theme.goldSoft)
                                            .padding(.horizontal, 6).padding(.vertical, 1)
                                            .overlay(Capsule().stroke(Theme.goldSoft.opacity(0.6), style: StrokeStyle(lineWidth: 1, dash: [2, 2])))
                                    }
                                    .buttonStyle(.hapticPlain).accessibilityHint("Explains suggested PRs")
                                } else {
                                    let n = e.sets.filter(\.done).count
                                    let c = n > 0 ? n : e.sets.count
                                    Text("\(c) set\(c == 1 ? "" : "s")").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                                }
                            }
                            .lineLimit(1)
                            .padding(.vertical, 6)
                            Divider().overlay(Theme.border)
                        }
                        Button("View details") { onOpen(w) }
                            .buttonStyle(GhostButtonStyle()).padding(.top, 4)
                    }
                    .padding(14)
                    .card(fill: Theme.bg3, radius: Theme.radius)
                }
            }
            Button("+ Log a workout for this day") { onLog() }
                .buttonStyle(AccentButtonStyle()).padding(.top, 10)
        }
        .alert("Suggested PR", isPresented: $sugInfo) { Button("Got it", role: .cancel) {} } message: {
            Text("Estimated PR from a higher-rep set. It won\u{2019}t count as a real PR until you lift this exact weight for this rep count.")
        }
    }

    private static let gold = Theme.gold

    private func summary(_ w: Workout) -> String {
        let load = w.totalVolume > 0 || w.distance <= 0
            ? "\(HomeMath.fmtV(settings.display(w.totalVolume))) \(settings.unitLabel)"
            : "\(HomeMath.miles(w.distance)) mi"
        return "\(w.duration) \u{00B7} \(w.sets) sets \u{00B7} \(load)"
    }
}

/// #wdModal: every exercise and set of one finished workout, plus Edit Workout (saveWE), Save as
/// Routine and Delete Workout (delW, behind the menu like the web app's 3-dot), all through
/// merge+CAS. Edit and Delete rebuild the PR records of the exercises they touch (HistRepair).
struct WorkoutDetailSheet: View {
    let opened: Workout
    let settings: Settings
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @State private var editing = false
    @State private var confirmDelete = false
    @Environment(\.dismiss) private var dismiss
    @State private var saveNote: String?
    @State private var savingRoutine = false
    @State private var routineName = ""
    @State private var sugInfo = false
    private static let gold = Theme.gold

    /// The run summary under a distance exercise's name: total miles, then the best pace.
    private func runLine(_ sets: [WorkoutSet]) -> String {
        let td = sets.reduce(0) { $0 + $1.weight }
        let best = sets.map { WorkoutMath.pacePerMile($0.weight, $0.reps) }.filter { $0 > 0 }.min()
        return WorkoutMath.n((td * 100).rounded() / 100) + " mi" + (best.map { " \u{00B7} best " + WorkoutMath.fmtPace($0) } ?? "")
    }

    init(workout: Workout, settings: Settings) { opened = workout; self.settings = settings }

    /// Re-read from the store so a rename (or a sync) shows straight away.
    private var workout: Workout { store.backup.history.first { $0.rawId == opened.rawId && $0.id == opened.id } ?? opened }

    var body: some View {
        SheetScaffold(title: workout.name, showClose: false, trailing: AnyView(optionsMenu), detents: [.large], fit: true) {
            if let saveNote {
                Text(saveNote).font(Theme.body(Theme.fs13)).foregroundStyle(store.dirty ? Theme.orange : Theme.muted)
                    .frame(maxWidth: .infinity, alignment: .center)
            }
            // openWD: Sets / Volume (miles for a run-only workout) / Exercises, and a gold PRs tile when it set some.
            let pr = workout.shownPRs(replay: PRReplay.map(raw: store.backup.raw))
            let prAt = Set(pr.list.map { "\($0.ei):\($0.si)" }), sugAt = Set(pr.sug.map { "\($0.ei):\($0.si)" })
            let prN = max(pr.list.count, workout.prCount)
            Text(JackedDate.short(workout.date) + (workout.duration.isEmpty ? "" : "  \u{00B7}  " + workout.duration)
                 + (JackedDate.startedLabel(workout.startedAt).map { "  \u{00B7}  " + $0 } ?? ""))
                .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                .frame(maxWidth: .infinity, alignment: .leading)   // PWA .wd meta line is left aligned under the title
                .padding(.bottom, 8)
            HStack(spacing: 8) {
                stat("\(workout.sets)", "Sets")
                if workout.totalVolume > 0 || workout.distance <= 0 {
                    stat(HomeMath.fmtV(settings.display(workout.totalVolume)), settings.unitLabel + " Vol")
                } else {
                    stat(WorkoutMath.n((workout.distance * 100).rounded() / 100), "mi run")
                }
                stat("\(workout.exercises.count)", "Exercises")
                if prN > 0 { stat("\(prN)", "PRs", color: Self.gold) }
            }
            .padding(.bottom, 4)   // PWA .stats-g margin-bottom 14 (stack gap is 10)
            ForEach(Array(workout.exercises.enumerated()), id: \.element.id) { ei, e in
                let done = e.sets.filter(\.done)
                let shown = done.isEmpty ? e.sets : done   // only ticked sets, all of them if none were ticked
                VStack(alignment: .leading, spacing: 0) {   // PWA .card-dark: header margin-bottom 10, rows touch
                    HStack(spacing: 10) {
                        ExerciseThumb(exercise: e, size: 44)
                        VStack(alignment: .leading, spacing: 2) {
                            (Text(e.name).font(Theme.heading(Theme.fs16, .extraBold)).foregroundStyle(Theme.accent)
                                + Text(e.cable.map { " \u{00B7} \($0)" } ?? "").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted))
                            if e.tracking == "distance" { Text(runLine(shown)).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.accent) }
                        }
                    }
                    .padding(.bottom, 14)   // measured against the PWA shot: 10 margin plus the web row line box
                    if !e.note.isEmpty {
                        Text(e.note).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2)
                            .padding(.horizontal, 9).padding(.vertical, 7).frame(maxWidth: .infinity, alignment: .leading)
                            .background(Theme.bg2, in: RoundedRectangle(cornerRadius: Theme.radiusSM)).padding(.bottom, 8)
                    }
                    ForEach(Array(shown.enumerated()), id: \.element.id) { i, s in
                        let si = e.sets.firstIndex { $0.id == s.id } ?? i
                        let isPR = prAt.contains("\(ei):\(si)"), isSug = !isPR && sugAt.contains("\(ei):\(si)")
                        HStack(spacing: 6) {
                            Text("Set \(i + 1)" + (isPR ? " \u{2605}" : "")).font(Theme.body(Theme.fs13, .semibold))
                                .foregroundStyle(isPR ? Self.gold : Theme.muted)
                            if isSug {
                                // SUG_EXPLAIN: tap the tag to see what a suggested PR is.
                                Button { sugInfo = true } label: {
                                    Text("SUGGESTED").font(Theme.body(Theme.fs11, .semibold)).tracking(0.4).foregroundStyle(Theme.goldSoft)
                                        .padding(.horizontal, 6).padding(.vertical, 1)
                                        .overlay(Capsule().stroke(Theme.goldSoft.opacity(0.6), style: StrokeStyle(lineWidth: 1, dash: [2, 2])))
                                        .contentShape(Capsule())
                                }
                                .buttonStyle(.hapticPlain).accessibilityHint("Explains suggested PRs")
                            }
                            Spacer()
                            Text(SetText.describe(s, exercise: e, settings: settings))
                                .font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(isPR ? Self.gold : Theme.text2)
                        }
                        .padding(.vertical, 5).padding(.horizontal, 2)
                        .overlay(alignment: .bottom) { Rectangle().fill(Theme.border).frame(height: 1) }   // PWA set row border-bottom
                    }
                    if shown.isEmpty { Text("No sets logged").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted) }
                }
                .padding(.horizontal, 14).padding(.top, 14).padding(.bottom, 20)
                .card(fill: Theme.bg3, radius: Theme.radius)
            }
            // PWA #wdModal: .sep, then Edit Workout (.btn.ba.sm) and Save as Routine (.btn.bg.sm) under the sets.
            Rectangle().fill(Theme.border).frame(height: 1).padding(.top, 7).padding(.bottom, 1)
            Button("Edit Workout") { editing = true }
                .buttonStyle(AccentButtonStyle(vertical: 7, fontSize: Theme.fs13)).disabled(rawWorkout == nil)
            Button("Save as Routine") { routineName = workout.name; savingRoutine = true }
                .buttonStyle(OutlinedButtonStyle(fontSize: Theme.fs13, vertical: 7))
        }
        .alert("Suggested PR", isPresented: $sugInfo) { Button("Got it", role: .cancel) {} } message: {
            Text("Estimated PR from a higher-rep set. It won\u{2019}t count as a real PR until you lift this exact weight for this rep count.")
        }
        .alert("Name this routine:", isPresented: $savingRoutine) {
            TextField("Name", text: $routineName)
            Button("Cancel", role: .cancel) {}
            Button("Save") { Task { await saveAsRoutine(routineName) } }
        }
        .task {
            #if DEBUG
            if let n = DevHooks.saveRoutine { try? await Task.sleep(nanoseconds: 800_000_000); await saveAsRoutine(n) }
            #endif
        }
        .sheet(isPresented: $editing) {
            if let w = rawWorkout, let id = opened.rawId {
                EditWorkoutSheet(id: id, original: w, settings: settings) { ok in
                    saveNote = ok ? "Workout updated \u{2713}" : "Saved on this phone, will sync when online"
                }
                .popup()
            }
        }
        .holdConfirm("Delete this workout?", isPresented: $confirmDelete) { Task { await deleteWorkout() } }
        .task {
            #if DEBUG
            if DevHooks.editW != nil { try? await Task.sleep(nanoseconds: 800_000_000); editing = true }
            if DevHooks.delW { try? await Task.sleep(nanoseconds: 800_000_000); await deleteWorkout() }
            #endif
        }
    }

    /// This workout as stored in jk_hist (every field, including ones this app does not know).
    private var rawWorkout: [String: JSONValue]? {
        guard let id = opened.rawId else { return nil }
        return store.backup.raw["jk_hist"]?.array?.first { $0["id"] == id }?.object
    }

    private func deleteWorkout() async {
        guard let id = opened.rawId else { return }
        let ok = await store.deleteWorkout(id: id, auth: auth)
        DevHooks.log("dev delete workout ok=\(ok) \(id)")
        dismiss()
    }

    /// saveWorkoutAsRoutine(id): this workout's exercises (each once, in order) as a new routine.
    private func saveAsRoutine(_ nm: String) async {
        var seen = Set<String>(), ids: [String] = []
        for e in workout.exercises where !e.exId.isEmpty && e.exId != "?" && seen.insert(e.exId).inserted { ids.append(e.exId) }
        guard !ids.isEmpty else { saveNote = "No exercises to save"; return }
        let name = nm.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Saved Workout" : nm.trimmingCharacters(in: .whitespacesAndNewlines)
        let desc = "Saved from " + MetricsMath.fmtD(workout.date.map { $0.timeIntervalSince1970 * 1000 })
        let rid = "r\(Int(Date().timeIntervalSince1970 * 1000))"
        let ok = await store.edit(auth: auth) { raw in
            var rs = raw["jk_routines"]?.array ?? []
            rs.append(.object(["id": .string(rid), "name": .string(name), "desc": .string(desc), "exercises": .array(ids.map(JSONValue.string)), "updatedAt": .number(BackupMerge.nowMs)]))
            raw["jk_routines"] = .array(rs)
        }
        saveNote = ok ? "Saved as routine \u{2713}" : "Saved on this phone, will sync when online"
        DevHooks.log("dev save as routine ok=\(ok) \(name) \(ids)")
    }

    private func stat(_ v: String, _ k: String, color: Color = Theme.accent) -> some View {
        StatTile(v: v, l: k, size: Theme.fs24, color: color, centered: false)
    }

    /// The compact 3-dot menu in the title row: Edit, Save as Routine, Delete.
    private var optionsMenu: some View {
        OriginMenu(items: [
            OriginMenuItem(title: "Edit Workout", image: "ic-pencil") { editing = true },
            OriginMenuItem(title: "Save as Routine", image: "ic-clipboard") { routineName = workout.name; savingRoutine = true },
            OriginMenuItem(title: "Delete Workout", image: "ic-trash", destructive: true) { confirmDelete = true },
        ], devKey: "wk", forceBelow: true) {
            JIcon("dots", 14).foregroundStyle(Theme.text2)
                .frame(width: 30, height: 30).tapTarget(Circle(), width: 30, height: 30)   // PWA .rc-more has no circle fill
        }
        .disabled(rawWorkout == nil)
        .accessibilityLabel("Workout options")
    }
}

/// #weModal (openWE / renderWE / saveWE): edit a finished workout on a copy, written only on Save.
/// Name, date, each set's numbers and check, + Add Set / - Set, remove an exercise. Saving rebuilds the
/// PRs of every exercise whose sets moved (HistRepair.saveEdit) and bumps lrev (BackupStore.editWorkout).
struct EditWorkoutSheet: View {
    let id: JSONValue
    let original: [String: JSONValue]
    let settings: Settings
    var onSaved: (Bool) -> Void
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @Environment(\.dismiss) private var dismiss
    @State private var draft: [String: JSONValue] = [:]
    @State private var name = ""
    @State private var day = Date()
    @State private var removing: Int?
    @State private var saving = false
    @State private var adding = false
    @State private var already = false
    @EnvironmentObject private var catalog: ExerciseCatalog
    private var dirty: Bool { !saving && (draft != original || name != (original["name"]?.string ?? "")
        || day != ((original["date"]?.string).flatMap(JackedDate.parse) ?? day)) }

    init(id: JSONValue, original: [String: JSONValue], settings: Settings, onSaved: @escaping (Bool) -> Void) {
        self.id = id; self.original = original; self.settings = settings; self.onSaved = onSaved
        _draft = State(initialValue: original)
        _name = State(initialValue: original["name"]?.string ?? "")
        _day = State(initialValue: (original["date"]?.string).flatMap(JackedDate.parse) ?? Date())
    }

    private var exercises: [JSONValue] { draft["exercises"]?.array ?? [] }

    var body: some View {
        SheetScaffold(title: "Edit Workout") {
            VStack(alignment: .leading, spacing: 6) {
                Text("Name").font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.muted)
                TextField("Workout", text: $name)
                    .font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text)
                    .padding(10).background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
                DatePicker("Date", selection: $day, displayedComponents: .date)
                    .font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2).tint(Theme.accent)
            }
            if exercises.isEmpty {
                Text("No exercises left \u{2014} saving will keep an empty workout, or delete it instead.")
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).padding(.vertical, 8)
            }
            ForEach(Array(exercises.enumerated()), id: \.offset) { ei, exv in
                exerciseCard(ei, LogExercise(json: exv.object ?? [:]))
            }
            Button("+ Add Exercise") { adding = true }.buttonStyle(GhostButtonStyle())
            if already { Text("Already in workout").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.red) }
            Button(saving ? "Saving\u{2026}" : "Save Changes") { Task { await save() } }
                .buttonStyle(AccentButtonStyle()).disabled(saving).padding(.top, 6)
        }
        .popup(dirty: dirty)
        .sheet(isPresented: $adding) { ExercisePickerSheet { addExercise($0) }.popup() }
        .holdConfirm("Remove this exercise from the workout?", button: "Hold to remove", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } })) { if let ei = removing { mutateExercises { $0.remove(at: ei) } }; removing = nil }
        .task {
            #if DEBUG
            if let script = DevHooks.editW { try? await Task.sleep(nanoseconds: 600_000_000); runDev(script); await save() }
            #endif
        }
    }

    private func exerciseCard(_ ei: Int, _ ex: LogExercise) -> some View {
        let tr = ex.tracking, isW = tr == "weight_reps" || tr == "bodyweight_reps", isDur = tr == "duration"
        let u = WorkoutMath.durUnit(ex)
        let c3 = tr == "distance" ? "Miles" : isDur ? (u == "min" ? "Min" : u == "hr" ? "Hr" : "Sec") : tr == "reps_only" ? "\u{2014}" : settings.unitLabel
        let c4 = tr == "distance" ? "Min" : isDur ? "\u{2014}" : "Reps"
        return VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(ex.name).font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.accent).lineLimit(1)
                Spacer()
                Button { removing = ei } label: {
                    JIcon("trash", 13).foregroundStyle(Theme.red)
                        .frame(width: 30, height: 30).background(Theme.bg4, in: RoundedRectangle(cornerRadius: Theme.radiusSM))
                        .tapTarget(RoundedRectangle(cornerRadius: Theme.radiusSM), width: 30, height: 30)
                }
                .accessibilityLabel("Remove exercise")
            }
            if isDur {
                // setDurUnitWE: Sec / Min / Hr for a timed hold; the numbers stay stored in seconds.
                UnitsPicker(options: [("sec", "Sec"), ("min", "Min"), ("hr", "Hr")], selection: Binding(get: { u }, set: { setDurUnit(ei, $0) }))
            }
            HStack {
                Text("SET").frame(width: 30, alignment: .leading)
                Text(c3.uppercased()).frame(maxWidth: .infinity)
                Text(c4.uppercased()).frame(maxWidth: .infinity)
                Text("\u{2713}").frame(width: 40)
            }
            .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
            ForEach(Array(ex.sets.enumerated()), id: \.offset) { si, st in
                HStack {
                    Text("\(si + 1)").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2).frame(width: 30, alignment: .leading)
                    if tr == "reps_only" { Text("\u{2014}").frame(maxWidth: .infinity).foregroundStyle(Theme.muted) }
                    else if isDur {
                        NumberField(value: st.weight, placeholder: 0, format: { WorkoutMath.toDispDur($0, u) }, parse: { WorkoutMath.fromDispDur($0, u) }) { setField(ei, si, "weight", $0) }
                    } else if isW {
                        NumberField(value: (settings.display(st.weight) * 10).rounded() / 10, placeholder: 0) { setField(ei, si, "weight", max(0, settings.isLb ? $0 / 2.20462 : $0)) }
                    } else {
                        NumberField(value: st.weight, placeholder: 0) { setField(ei, si, "weight", max(0, $0)) }
                    }
                    if isDur { Text("\u{2014}").frame(maxWidth: .infinity).foregroundStyle(Theme.muted) }
                    else if tr == "distance" {
                        NumberField(value: st.reps, placeholder: 0, format: WorkoutMath.minToClock, parse: WorkoutMath.clockToMin) { setField(ei, si, "reps", max(0, $0)) }
                    } else {
                        NumberField(value: st.reps, placeholder: 0, keyboard: .numberPad) { setField(ei, si, "reps", max(0, $0)) }
                    }
                    Button { toggleDone(ei, si) } label: {
                        JIcon("tick", 13)
                            .foregroundStyle(st.done ? Theme.green : Theme.muted).frame(width: 40, height: 32).tapTarget(Rectangle(), width: 40, height: 32)
                    }
                }
                .transition(SetCountMotion.rowTransition)
            }
            SetCountButtons(canRemove: ex.sets.count > 1,
                            add: { SetCountMotion.perform { mutateSets(ei) { $0.append(.object(["weight": .number(0), "reps": .number(0), "done": .bool(true)])) } } },
                            remove: { SetCountMotion.perform { mutateSets(ei) { _ = $0.popLast() } } })
        }
        .padding(12)
        .card(fill: Theme.bg3, radius: Theme.radius)
    }

    // MARK: draft edits (weUpd / weTogDone / weAddSet / weRemoveSet / weRemoveEx), in place on the raw copy

    private func mutateExercises(_ f: (inout [JSONValue]) -> Void) {
        var exs = exercises; f(&exs); draft["exercises"] = .array(exs)
    }
    private func mutateSets(_ ei: Int, _ f: @escaping (inout [JSONValue]) -> Void) {
        mutateExercises { exs in
            guard exs.indices.contains(ei), var o = exs[ei].object else { return }
            var sets = o["sets"]?.array ?? []; f(&sets); o["sets"] = .array(sets); exs[ei] = .object(o)
        }
    }
    /// weAddEx(): an exercise forgotten at the time. Its first set starts checked (this is history,
    /// not something still being logged), and the same exercise twice is refused.
    private func addExercise(_ exId: String) {
        if exercises.contains(where: { $0.object?["exId"]?.string == exId }) { already = true; return }
        already = false
        let c = catalog.byId(exId, raw: store.backup.raw)
        mutateExercises { $0.append(.object([
            "exId": .string(exId), "name": .string(c.name), "muscle": .string(c.muscle), "equip": .string(c.equip),
            "assist": .bool(c.assist), "tracking": .string(c.tracking.isEmpty ? "weight_reps" : c.tracking),
            "imgUrl": c.image.map { .string(ExerciseImages.base + $0) } ?? .null,
            "sets": .array([.object(["weight": .number(0), "reps": .number(0), "done": .bool(true)])])
        ])) }
    }
    private func setDurUnit(_ ei: Int, _ unit: String) {
        mutateExercises { exs in
            guard exs.indices.contains(ei), var o = exs[ei].object else { return }
            o["durUnit"] = .string(unit); exs[ei] = .object(o)
        }
    }
    private func setField(_ ei: Int, _ si: Int, _ k: String, _ v: Double) {
        mutateSets(ei) { sets in
            guard sets.indices.contains(si), var s = sets[si].object else { return }
            s[k] = .number(v.isFinite ? v : 0); sets[si] = .object(s)
        }
    }
    private func toggleDone(_ ei: Int, _ si: Int) {
        mutateSets(ei) { sets in
            guard sets.indices.contains(si), var s = sets[si].object else { return }
            s["done"] = .bool(!(s["done"]?.truthy ?? false)); sets[si] = .object(s)
        }
    }

    private func save() async {
        saving = true
        let origDay = (original["date"]?.string).flatMap(JackedDate.parse).map { JackedDate.dayKey($0) }
        let dk = JackedDate.dayKey(day)
        let ok = await store.editWorkout(id: id, draft: draft, name: name, dayKey: dk == origDay ? nil : dk, auth: auth)
        DevHooks.log("dev edit workout ok=\(ok) \(id)")
        saving = false
        onSaved(ok)
        dismiss()
    }

    #if DEBUG
    private func runDev(_ script: String) {
        for part in script.split(separator: ";").map(String.init) {
            if part.hasPrefix("name=") { name = String(part.dropFirst(5)); continue }
            if part.hasPrefix("day="), let d = JackedDate.parse(String(part.dropFirst(4))) { day = d; continue }
            if part.hasPrefix("add=") { addExercise(String(part.dropFirst(4))); continue }
            let n = part.split(separator: ",").compactMap { Double($0) }
            guard n.count >= 3 else { continue }
            setField(Int(n[0]), Int(n[1]), "weight", n[2])
            if n.count >= 4 { setField(Int(n[0]), Int(n[1]), "reps", n[3]) }
        }
    }
    #endif
}

/// How a stored set reads, per tracking type (watch-client/API.md "Set").
enum SetText {
    static func describe(_ s: WorkoutSet, exercise e: WorkoutExercise, settings: Settings) -> String {
        func w(_ kg: Double) -> String {
            let v = (settings.display(kg) * 10).rounded() / 10
            return (v == v.rounded() ? String(Int(v)) : String(v)) + " " + settings.unitLabel
        }
        let reps = Int(s.reps.rounded())
        switch e.tracking {
        case "distance":
            let pace = s.weight > 0 && s.reps > 0 ? " \u{00B7} " + HomeMath.fmtPace(s.reps / s.weight) : ""
            return "\(HomeMath.miles(s.weight)) mi in \(HomeMath.miles(s.reps)) min" + pace
        case "duration":
            switch e.durUnit {
            case "hr": return HomeMath.miles(s.weight / 3600) + " hr"
            case "min": return HomeMath.miles(s.weight / 60) + " min"
            default: return "\(Int(s.weight.rounded())) sec"
            }
        case "reps_only": return "\(reps) reps"
        case "bodyweight_reps": return (s.weight > 0 ? "BW + " + w(s.weight) : "BW") + " \u{00D7} \(reps)"
        default: return w(s.weight).replacingOccurrences(of: " ", with: "") + " \u{00D7} \(reps) reps"   // PWA setStr: "132.3lb × 8 reps"
        }
    }
}

/// Sheet chrome shared by the Home sheets: title, close button, scrolling content.
/// Every popup rises from the bottom and drags down to dismiss. When `dirty` (unsaved input) a drag-down or
/// swipe is intercepted and asks Keep editing / Discard instead of silently losing the input.
private final class DismissGuardProxy: NSObject, UIAdaptivePresentationControllerDelegate {
    weak var original: UIAdaptivePresentationControllerDelegate?
    var onAttempt: () -> Void = {}
    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) { onAttempt() }
    override func responds(to a: Selector!) -> Bool { super.responds(to: a) || (original?.responds(to: a) ?? false) }
    override func forwardingTarget(for a: Selector!) -> Any? { original?.responds(to: a) == true ? original : super.forwardingTarget(for: a) }
}
private struct DismissGuardHook: UIViewControllerRepresentable {
    let onAttempt: () -> Void
    final class Coord { let proxy = DismissGuardProxy() }
    func makeCoordinator() -> Coord { Coord() }
    func makeUIViewController(context: Context) -> UIViewController { UIViewController() }
    func updateUIViewController(_ vc: UIViewController, context: Context) {
        let proxy = context.coordinator.proxy
        proxy.onAttempt = onAttempt
        DispatchQueue.main.async {
            guard let pc = vc.parent?.presentationController ?? vc.presentationController, pc.delegate !== proxy else { return }
            proxy.original = pc.delegate
            pc.delegate = proxy
        }
    }
}
private struct DiscardGuard: ViewModifier {
    let dirty: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var ask = false
    func body(content: Content) -> some View {
        content
            .sheetChrome()
            .interactiveDismissDisabled(dirty)
            .background(DismissGuardHook { if dirty { ask = true } })
            .choiceConfirm("Discard your changes?", cancel: "Keep editing", isPresented: $ask, choices: [ChoiceButton(title: "Discard changes", destructive: true) { dismiss() }])
    }
}
/// THE pull tab (flag f1798143001, 12/24: "one pull-tab format ... one shared component"). Every curtain draws this
/// exact view: the custom jkSheet host, every system sheet (sheetChrome hides the system indicator, whose size and
/// position differ on iOS 26), and the active workout sheet. Spec = the exercise info sheet: 36x5, 17pt below the
/// sheet's top edge, then SheetSpec.titleTop puts the title row 14pt under it. Never draw a grabber any other way.
struct SheetGrabberBar: View {
    var body: some View {
        Capsule().fill(Color.white.opacity(0.3)).frame(width: SheetSpec.grabberW, height: SheetSpec.grabberH)
            .padding(.top, SheetSpec.grabberTop)
            .allowsHitTesting(false).accessibilityHidden(true)
    }
}
private struct SheetGrabber: ViewModifier {
    func body(content: Content) -> some View {
        content.presentationDragIndicator(.hidden).overlay(alignment: .top) { SheetGrabberBar() }
    }
}
/// sheetChrome's body. Inside the custom host (jkHosted) the host already draws the fill edge and the pull tab.
private struct SheetChromeMod: ViewModifier {
    var grabber: Bool
    @Environment(\.jkHosted) private var hosted
    func body(content: Content) -> some View {
        content
            .presentationDragIndicator(.hidden).presentationBackground(Theme.sheetBg).presentationCornerRadius(Theme.sheetRadius)
            // Flag f1797908539 (12/21): the PWA curtain (.md) has a 1px --sheet-edge (border2) on its top and sides;
            // iOS sheets had none. Drawn as an overlay on top of the content (content like the active workout paints
            // its own full background, which would hide an edge in the presentation background). The bottom line is
            // pushed off the sheet so only the top curve and the two sides show, same as the PWA.
            .overlay {
                if !hosted {
                    UnevenRoundedRectangle(topLeadingRadius: Theme.sheetRadius, topTrailingRadius: Theme.sheetRadius)
                        .strokeBorder(Theme.sheetEdge, lineWidth: 1)
                        .padding(.bottom, -4)
                        .ignoresSafeArea()
                        .allowsHitTesting(false).accessibilityHidden(true)
                }
            }
            .overlay(alignment: .top) { if grabber && !hosted { SheetGrabberBar() } }
    }
}
extension View {
    func sheetGrabber() -> some View { modifier(SheetGrabber()) }
    /// Pure black nav bar like the PWA header: opaque, no material/blur, no tint, dark scheme.
    func blackNavBar() -> some View {
        toolbarBackground(Theme.navBar, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
    }
    /// A curtain's own nav bar: the sheet fill (Theme.sheetBg, grey #1e1f26), so the top of every sheet is one colour.
    func sheetNavBar() -> some View {
        toolbarBackground(Theme.sheetBg, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
    }
    /// Standard popup chrome: drag indicator + interactive swipe-down dismissal.
    func popup() -> some View { sheetChrome() }
    /// `.md`: the ONE curtain look. Every sheet gets Theme.sheetBg, the 24pt top radius, the grabber and the system
    /// swipe-down (follows the finger, animates out on drag, X, Finish and backdrop tap). Never set a sheet fill elsewhere.
    func sheetChrome(grabber: Bool = true) -> some View { modifier(SheetChromeMod(grabber: grabber)) }
    /// A card that floats above the page with the page showing around it (D062): no full-height sheet, swipe down to close.
    func floatingCardSheet() -> some View {
        presentationDetents([.fraction(0.62), .large]).presentationBackground(.clear)
            .presentationDragIndicator(.hidden).presentationCornerRadius(Theme.sheetRadius)
    }
    /// Same, but with unsaved input a swipe-down asks before discarding.
    func popup(dirty: Bool) -> some View { modifier(DiscardGuard(dirty: dirty)) }
}

struct SheetScaffold<Content: View>: View {
    let title: String
    /// Standing rule (11/30, again 12/16): sheets close by swiping down, no X. Only pass `true` for one that cannot be dragged away.
    var showClose = false
    /// Compact actions in the title row (the 3-dot menu), left of the X when there is one.
    var trailing: AnyView? = nil
    /// Sheet heights. Long read-only lists (a workout's sets) pass [.large] so nothing runs off the bottom.
    var detents: Set<PresentationDetent> = [.large]
    /// true: the caller owns the container (Profile draws its own offset modal); no sheet fill, grabber or background here.
    var plain = false
    /// true: the sheet is exactly as tall as its content, bottom-anchored, capped at 92% of the screen like the PWA's `.md` popup.
    var fit = false
    @State private var contentH: CGFloat = 0
    @ViewBuilder var content: () -> Content
    @Environment(\.dismiss) private var dismiss
    @Environment(\.jkBottomPad) private var hostPad
    /// Fit sheets keep their PWA-sized bottom room; inside the host part of it is now the host's safe-area padding.
    private var fitPad: CGFloat { max(0, SheetSpec.fitBottom - hostPad) }
    private var fitDetents: Set<PresentationDetent> {
        guard fit, contentH > 0 else { return detents }
        let chrome = SheetSpec.titleTop + SheetSpec.titleRow + 12 + 24
        return [.height(min(contentH + chrome, UIScreen.main.bounds.height * 0.92))]
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(title).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text).lineLimit(1)
                Spacer()
                if let trailing { trailing }
                if showClose {
                    Button { dismiss() } label: {
                        JIcon("close", 13).foregroundStyle(Theme.text2)
                            .frame(width: 30, height: 30).background(Theme.bg4, in: Circle()).tapTarget(Circle(), width: 30, height: 30)
                    }
                    .accessibilityLabel("Close")
                }
            }
            .frame(minHeight: SheetSpec.titleRow)
            .padding(.horizontal, 20).padding(.top, plain ? SheetSpec.titleTop - 12 : SheetSpec.titleTop).padding(.bottom, plain ? 12 : 0)   // one sheet header spec (flag 12/19); the web profile modal has no grabber, title 12pt higher
            .zIndex(1)   // a title-row menu opens down over the list, never under it
            ScrollView {
                VStack(spacing: 10) { content() }.padding(.horizontal, 20).padding(.bottom, fit ? fitPad : 24)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height - (fit ? fitPad : 24) } action: { contentH = $0 }
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background { if !plain { Theme.sheetBg.ignoresSafeArea() } }
        .presentationDetents(fitDetents)
        .preference(key: SheetFitHeightKey.self, value: fit && contentH > 0 ? contentH + SheetSpec.titleTop + SheetSpec.titleRow + SheetSpec.fitBottom : nil)
        .modifier(ChromeIf(on: !plain))
    }
}

private struct JKHostedKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues { var jkHosted: Bool { get { self[JKHostedKey.self] } set { self[JKHostedKey.self] = newValue } } }

private struct ChromeIf: ViewModifier {
    let on: Bool
    @Environment(\.jkHosted) private var hosted
    /// Inside the custom sheet host the host draws the fill, radius and grabber; the system chrome would add a second, inset card behind it.
    func body(content: Content) -> some View { if on && !hosted { content.sheetChrome() } else { content } }
}

// MARK: - Shared sheet chrome for NavigationStack-hosted screens (lists, forms, pickers)
// One look for every secondary screen: no system nav bar, title in the heading face at the left,
// actions at the right in the shared button styles (accent = Done/Save, outlined = Cancel/Close),
// bg2 page, bg3 bordered row cards instead of system hairline rows. New screens must use this
// (see ios/SCREEN-AUDIT.md).

/// A header action: `primary` is the solid accent pill (Done / Save / Add), otherwise the outlined header pill.
/// The PWA's `.cb` close button (130db44: one centered X closes every popup), for sheets whose title row
/// came from `.sheetScreen` and used a "Close" / "Cancel" text pill. Same look as SheetScaffold's X.
struct SheetCloseX: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            JIcon("close", 13).foregroundStyle(Theme.text2)
                .frame(width: 30, height: 30).background(Theme.bg4, in: Circle()).tapTarget(Circle(), width: 30, height: 30)
        }
        .accessibilityLabel("Close")
    }
}

struct SheetButton: View {
    let title: String
    var primary = false
    var disabled = false
    let action: () -> Void
    var body: some View {
        Group {
            if primary { Button(title, action: action).buttonStyle(SmallAccentButtonStyle()) }
            else { Button(title, action: action).buttonStyle(HeaderPillStyle()) }
        }
        .disabled(disabled).opacity(disabled ? 0.4 : 1)
    }
}

/// ONE sheet header spec (Mr. Roni flag 12/19: "The curtain window bar should be spaced the same on all curtain windows"):
/// every sheet shows the same system grabber, then its title row starts titleTop below the sheet's top edge and is
/// titleRow tall whatever buttons sit in it. Start Workout, the exercise info sheet and every SheetScaffold use it.
enum SheetSpec {
    static let titleTop: CGFloat = 36
    static let titleRow: CGFloat = 32
    /// PWA .md bottom padding: 40 + --navTop (62 nav + safe-area gap), so a fit sheet runs below its last control.
    static let fitBottom: CGFloat = 122
    /// The one pull tab (SheetGrabberBar): size and distance from the sheet's top edge.
    static let grabberW: CGFloat = 36
    static let grabberH: CGFloat = 5
    static let grabberTop: CGFloat = 17
    /// Flag f1798142914 (12/24): breathing room between a sheet's last button and the home indicator, on top of the
    /// home-indicator safe area. The custom host restores that safe area (it lays out edge to edge) plus this gap.
    static let bottomGap: CGFloat = 16
}

private struct JKBottomPadKey: EnvironmentKey { static let defaultValue: CGFloat = 0 }
extension EnvironmentValues {
    /// Bottom safe-area room the custom sheet host already gives its content (home indicator + SheetSpec.bottomGap).
    /// Fit-height sheets subtract it from their own tall bottom padding so their height does not change.
    var jkBottomPad: CGFloat { get { self[JKBottomPadKey.self] } set { self[JKBottomPadKey.self] = newValue } }
}

struct SheetHeaderBar<Actions: View>: View {
    let title: String
    @ViewBuilder var actions: () -> Actions
    var body: some View {
        HStack(spacing: 8) {
            Text(title).font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                .lineLimit(1).minimumScaleFactor(0.7)
            Spacer(minLength: 8)
            actions()
        }
        .frame(minHeight: SheetSpec.titleRow)   // a 32pt menu button never pushes the title lower than a plain one
        .padding(.horizontal, 18).padding(.top, SheetSpec.titleTop).padding(.bottom, 12)
    }
}

extension View {
    /// Wrap the content of a NavigationStack-in-sheet: header bar on top, bg2 page, system nav bar hidden, sheet chrome.
    func sheetScreen<A: View>(_ title: String, @ViewBuilder actions: @escaping () -> A) -> some View {
        VStack(spacing: 0) {
            SheetHeaderBar(title: title, actions: actions).zIndex(1)
            self
        }
        .background(Theme.sheetBg.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .tint(Theme.accent)
        .modifier(ChromeIf(on: true))
    }
    /// A List/Form on the sheet page: transparent system background, hairline-free, page inset like a card column.
    func sheetList() -> some View {
        scrollContentBackground(.hidden).background(Theme.sheetBg)
            .listSectionSpacing(14).listRowSeparator(.hidden)
            .environment(\.defaultMinListHeaderHeight, 0)
    }
    /// Row card for a List/Form row: bg3 fill, 1px border, the shared 12pt radius. Apply to a Section's content.
    /// Flag 12/21 (Add Exercise rows "sit tight"): 4pt inset each side = 8pt between stacked cards, the app's usual
    /// card-stack gap (was 2 = 4pt). Insets grow by the same 2pt so the text keeps its room inside the card.
    func sheetRowCard() -> some View {
        listRowBackground(RoundedRectangle(cornerRadius: Theme.radius).fill(Theme.cardFill)
            .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.tileEdge, lineWidth: 1))
            .padding(.vertical, 4))
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 12, leading: 14, bottom: 12, trailing: 14))
    }
}

/// Section title inside a sheet list: the small muted caps used for block titles on the tabs.
struct SheetSectionTitle: View {
    let text: String
    var body: some View {
        Text(text.uppercased()).font(Theme.body(Theme.fs11, .semibold)).tracking(0.4).foregroundStyle(Theme.muted).textCase(nil)
    }
}

// MARK: - Custom full-width bottom sheet (parity r17)
// The iOS 26 system sheet floats with side and bottom margins; the PWA popup runs edge to edge to the bottom.
// jkSheet presents a clear full-screen cover and draws the sheet itself: dim backdrop, 24pt top radius, grabber, drag-down close.
struct SheetFitHeightKey: PreferenceKey {
    static var defaultValue: CGFloat? = nil
    static func reduce(value: inout CGFloat?, nextValue: () -> CGFloat?) { value = nextValue() ?? value }
}

private struct JKSheetHost<C: View>: View {
    let content: C
    @Environment(\.dismiss) private var dismiss
    @State private var shown = false
    @State private var drag: CGFloat = 0
    @State private var fit: CGFloat? = nil
    var body: some View {
        GeometryReader { geo in
            let maxH = (geo.size.height + geo.safeAreaInsets.top + geo.safeAreaInsets.bottom) * 0.92   // 92% of the full screen like the PWA .md
            ZStack(alignment: .bottom) {
                Color.black.opacity(shown ? 0.55 * Double(max(0, 1 - drag / 500)) : 0).ignoresSafeArea()
                    .background(.ultraThinMaterial.opacity(shown ? 0.5 : 0).blendMode(.normal), ignoresSafeAreaEdges: .all)   // PWA .mo blur(8px)
                    .onTapGesture { close() }
                let bottomPad = geo.safeAreaInsets.bottom + SheetSpec.bottomGap
                content
                    .environment(\.jkHosted, true)
                    .environment(\.jkBottomPad, bottomPad)
                    // Flag f1798142914 (12/24): the host lays out edge to edge (ignoresSafeArea below), so its content lost the
                    // home-indicator inset and bottom buttons (badge sheet Train/Close) sat on the screen edge. Give it back plus a gap.
                    .safeAreaPadding(.bottom, bottomPad)
                    .frame(maxWidth: .infinity)
                    .frame(height: fit.map { min($0, maxH) } ?? maxH)
                    .background(Theme.sheetBg.ignoresSafeArea(edges: .bottom))
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: Theme.sheetRadius, topTrailingRadius: Theme.sheetRadius))
                    .overlay(UnevenRoundedRectangle(topLeadingRadius: Theme.sheetRadius, topTrailingRadius: Theme.sheetRadius)
                        .strokeBorder(Theme.border, lineWidth: 1).allowsHitTesting(false))
                    .overlay(alignment: .top) { SheetGrabberBar() }
                    .onPreferenceChange(SheetFitHeightKey.self) { fit = $0 }
                    .offset(y: shown ? max(0, drag) : geo.size.height)
                    .simultaneousGesture(DragGesture(minimumDistance: 12)
                        .onChanged { drag = max(0, $0.translation.height) }
                        .onEnded { v in
                            if v.translation.height > 120 || v.predictedEndTranslation.height > 300 { close() }
                            else { withAnimation(.easeOut(duration: 0.2)) { drag = 0 } }
                        })
            }
            .ignoresSafeArea(edges: .bottom)
        }
        .presentationBackground(.clear)
        .onAppear { withAnimation(.easeOut(duration: 0.28)) { shown = true } }
    }
    private func close() {
        withAnimation(.easeIn(duration: 0.2)) { shown = false; drag = 0 }
        var t = Transaction(); t.disablesAnimations = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { withTransaction(t) { dismiss() } }
    }
}

extension View {
    func jkSheet<C: View>(isPresented: Binding<Bool>, @ViewBuilder content: @escaping () -> C) -> some View {
        background(JKPresenter(isPresented: isPresented, make: { AnyView(JKSheetHost(content: content())) }))
    }
    func jkSheet<I: Identifiable, C: View>(item: Binding<I?>, @ViewBuilder content: @escaping (I) -> C) -> some View {
        background(JKPresenter(isPresented: Binding(get: { item.wrappedValue != nil }, set: { if !$0 { item.wrappedValue = nil } }),
                               make: { item.wrappedValue.map { AnyView(JKSheetHost(content: content($0))) } ?? AnyView(EmptyView()) }))
    }
}

/// Presents the sheet host over the full screen with a clear background (UIKit .overFullScreen), so the page stays visible under the dim.
private final class JKHostVC: UIHostingController<AnyView> {
    var onGone: (() -> Void)?
    override func viewDidDisappear(_ animated: Bool) { super.viewDidDisappear(animated); if isBeingDismissed || presentingViewController == nil { onGone?() } }
}
private final class JKAnchorVC: UIViewController {
    var onAppear: (() -> Void)?
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); DispatchQueue.main.async { self.onAppear?() } }
}
struct JKWrapKey: EnvironmentKey { static let defaultValue: (AnyView) -> AnyView = { $0 } }
extension EnvironmentValues { var jkWrap: (AnyView) -> AnyView { get { self[JKWrapKey.self] } set { self[JKWrapKey.self] = newValue } } }
private struct JKPresenter: UIViewControllerRepresentable {
    @Binding var isPresented: Bool
    @Environment(\.jkWrap) private var wrap
    let make: () -> AnyView
    func makeUIViewController(context: Context) -> JKAnchorVC { let v = JKAnchorVC(); v.view.isUserInteractionEnabled = false; return v }
    func updateUIViewController(_ vc: JKAnchorVC, context: Context) {
        vc.onAppear = { [self] in sync(vc, context.coordinator) }
        sync(vc, context.coordinator)
    }
    private func sync(_ vc: UIViewController, _ c: Coord) {
        if isPresented, c.hosted == nil, vc.presentedViewController == nil, vc.view.window != nil {
            let w = wrap
            let h = JKHostVC(rootView: w(make().environment(\.jkWrap, w).asAny()))
            h.modalPresentationStyle = .overFullScreen
            h.view.backgroundColor = .clear
            h.onGone = { [weak c] in c?.hosted = nil; DispatchQueue.main.async { c?.setBinding(false) } }
            c.hosted = h
            c.setBinding = { self.isPresented = $0 }
            var top: UIViewController = vc
            while let n = top.presentedViewController { top = n }
            top.present(h, animated: false)
        } else if !isPresented, let h = c.hosted, h.presentingViewController != nil {
            h.dismiss(animated: false)
        }
    }
    func makeCoordinator() -> Coord { Coord() }
    final class Coord { var hosted: JKHostVC?; var setBinding: (Bool) -> Void = { _ in } }
}


private extension View { func asAny() -> AnyView { AnyView(self) } }
