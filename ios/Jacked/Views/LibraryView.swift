import SwiftUI
import PhotosUI

/// #page-exercises: search, the body-map muscle chips, and the exercise list (favourites first,
/// then what you've used, then the rest), each row with its PR. Tap a row for #exInfoModal.
struct LibraryView: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var q = ""
    @State private var chip: String?
    @State private var info: CatalogExercise?
    @State private var showCreate = false
    @State private var loaded = false      // reel: skeleton rows until the exercise database has loaded
    @State private var handoff = false     // reel: staggered blur-in right after the skeleton

    var body: some View {
        let _ = Perf.hit("Library")
        let raw = store.backup.raw
        let all = catalog.all(custom: raw)
        let loading = !loaded && all.count <= PWATables.builtIns.count || devSkeleton
        let shown = LibraryMath.list(all, raw: raw, query: q, chip: chip)
        let fav = Set((raw["jk_favEx"]?.array ?? []).compactMap(\.string))
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .firstTextBaseline) {
                        BlockTitle(text: "Exercises")
                        Spacer()
                        if loading { EmptyView() }
                        else { Text("\(catalog.db.count) loaded \u{2713}").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted) }   // D070: small muted caption
                    }
                    // Flag f1797739827 (12/19, Mr. Roni: "Have these categories be under the title EXERCISES inside the
                    // tile"): the muscle chips sit inside the card, under its heading, 14 above the list (PWA #muscleChips).
                    MuscleChipRow(chip: $chip).fixedSize(horizontal: false, vertical: true).padding(.bottom, 14)
                    if loading {
                        SkeletonRows().padding(.top, -9)
                    } else {
                    if shown.isEmpty {
                        EmptyState(title: "No results")
                    }
                    LazyVStack(alignment: .leading, spacing: 0) {   // lazy: ~900 rows (each with a photo) were all built at once
                    ForEach(Array(shown.enumerated()), id: \.element.id) { i, e in
                        VStack(spacing: 0) {
                            Button { info = e } label: { LibraryRow(e: e, fav: fav.contains(e.id)).contentShape(Rectangle()) }.buttonStyle(.hapticPlain)
                        }
                        .reelStagger(i, active: handoff)
                    }
                    }.padding(.top, -9)   // first row's own 9pt inset must not add to the shared title gap
                    }
                    }
                    .cwCard()   // roomier cards 12/19: one card look, 20 corners, 18 padding, soft fill, no edge
                }
                .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 30)   // same 14 title-to-card gap as Home, Metrics, Friends
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .top, spacing: 0) {
                ExpandingSearchHeader(title: "Library", text: $q, trailing: AnyView(Button("+ Custom") { showCreate = true }.buttonStyle(HeaderPillStyle())))
                    .padding(.horizontal, 16).frame(maxWidth: .infinity).background(Theme.bg.ignoresSafeArea(edges: .top))
            }
            .background(Theme.bg.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
        }.blackNavBar()
        .jkSheet(item: $info) { ExerciseInfoSheet(ex: $0).popup() }
        .sheet(isPresented: $showCreate) { CreateExerciseSheet() }
        .task {
            let wasLoading = !loaded && catalog.all(custom: store.backup.raw).count <= PWATables.builtIns.count
            await catalog.load()
            if wasLoading { handoff = true }
            loaded = true
            if wasLoading { try? await Task.sleep(nanoseconds: 1_600_000_000); handoff = false }
        }
        .task {
            #if DEBUG
            if let o = DevHooks.open, o.hasPrefix("ex:") {
                await catalog.load()
                info = catalog.byId(String(o.dropFirst(3)), raw: store.backup.raw)
            }
            if let s = DevHooks.search { q = s }
            if let n = DevHooks.createEx {
                let id = await CreateExerciseSheet.create(name: n, muscle: "Biceps", category: "strength", equip: "cable",
                                                          tracking: "weight_reps", notes: "", store: store, auth: auth)
                DevHooks.log("dev custom exercise \(id)")
            }
            if let id = DevHooks.fav {
                await catalog.load()
                await ExerciseInfoSheet.toggleFav(id, store: store, auth: auth)
                DevHooks.log("dev fav toggled \(id)")
            }
            #endif
        }
    }
}

private var devSkeleton: Bool {
    #if DEBUG
    return ReelDev.mode == "skeleton"
    #else
    return false
    #endif
}

struct SearchBox: View {
    @Binding var text: String
    var prompt = "Search exercises\u{2026}"
    @FocusState private var focused: Bool
    var body: some View {
        HStack(spacing: 8) {
            SFIcon("magnifyingglass").foregroundStyle(Theme.muted)
            TextField(prompt, text: $text).font(Theme.body(Theme.fs16)).foregroundStyle(Theme.text)
                .autocorrectionDisabled().textInputAutocapitalization(.never)
                .focused($focused)
                #if DEBUG
                .task { if ProcessInfo.processInfo.environment["JACKED_DEV_FOCUS"] == "1" { try? await Task.sleep(nanoseconds: 2_500_000_000); focused = true } }
                #endif
            if !text.isEmpty {
                Button { text = "" } label: { SFIcon("xmark.circle.fill").foregroundStyle(Theme.muted) }
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
    }
}

/// One `.eli` row: photo, name (★ when a favourite), muscle · equipment · category · tracking, and the PR.
struct LibraryRow: View {
    @EnvironmentObject private var store: BackupStore
    let e: CatalogExercise
    let fav: Bool

    var body: some View {
        HStack(spacing: 10) {
            ExPhoto(url: (e.custom ? ExPhotoStore.url(e.id) : nil) ?? e.image.map { URL(string: ExerciseImages.base + $0) } ?? nil, muscle: e.muscle, size: 52, iconPt: 11)
            VStack(alignment: .leading, spacing: 2) {
                (Text(fav ? "★ " : "").foregroundColor(Theme.gold) + Text(e.name))
                    .font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(2)
                Text(meta).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).lineLimit(2).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            pr
        }
        .padding(.vertical, 9)
        .contentShape(Rectangle())
    }

    private var meta: String {
        let track = ["weight_reps": "Weight+Reps", "bodyweight_reps": "BW+Reps", "duration": "Duration",
                     "distance": "Distance", "reps_only": "Reps"][e.tracking] ?? ""
        return [e.muscle, e.equip, e.category].filter { !$0.isEmpty }.map(LibraryMath.capW).joined(separator: " · ")
            + (track.isEmpty ? "" : " · " + track)
    }

    /// "203.5lb suggested" when a higher-rep set implies a heavier PR than the stored one.
    private var suggestedText: String? {
        let raw = store.backup.raw, settings = store.backup.settings
        guard e.tracking != "distance", e.tracking != "duration", let p = raw["jk_prs"]?[e.id]?.object,
              let sug = raw["jk_prSug"]?[e.id]?.object, WorkoutMath.prE1rm(sug) > jsNum(p["weight"]) + WorkoutMath.sugEps else { return nil }
        return "\(WorkoutMath.n((settings.display(WorkoutMath.prE1rm(sug)) * 10).rounded() / 10))\(settings.unitLabel) suggested"
    }

    @ViewBuilder private var pr: some View {
        let raw = store.backup.raw, settings = store.backup.settings
        if e.tracking == "distance" {
            if let c = raw["jk_cardioPR"]?[e.id]?.object, jsNum(c["dist"]) > 0, jsNum(c["time"]) > 0 {
                prBox(WorkoutMath.fmtPace(WorkoutMath.pacePerMile(jsNum(c["dist"]), jsNum(c["time"]))), "pace PR")
            }
        } else if e.tracking == "duration" {
            if let h = raw["jk_holdPR"]?[e.id]?.object { prBox(WorkoutMath.fmtHold(jsNum(h["sec"])), "hold PR") }
        } else if let p = raw["jk_prs"]?[e.id]?.object {
            VStack(alignment: .trailing, spacing: 0) {
                Text("\(WorkoutMath.n((settings.display(jsNum(p["weight"])) * 10).rounded() / 10))\(settings.unitLabel)")
                    .font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.accent)
                Text("\(WorkoutMath.n(jsNum(p["reps"])))r PR").font(Theme.heading(Theme.fs11, .regular)).foregroundStyle(Theme.muted)
                if let sug = suggestedText {   // PWA twin: the suggested line is the third line of the right-hand PR column
                    Text(sug).font(Theme.heading(Theme.fs11, .semibold)).foregroundStyle(Theme.goldSoft).lineLimit(1)
                }
            }
            .fixedSize(horizontal: true, vertical: false)
        }
    }

    private func prBox(_ v: String, _ l: String) -> some View {
        VStack(alignment: .trailing, spacing: 0) {
            Text(v).font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.accent)
            Text(l).font(Theme.heading(Theme.fs11, .regular)).foregroundStyle(Theme.muted)
        }
    }
}

/// #exInfoModal: photos, muscle/equipment, Favorite, the suggested PR, recent top weights, how-to.
/// "Hide from Library" (built-ins) sits behind the 3-dot, like the PWA. Saves go through merge + CAS.
struct ExerciseInfoSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var catalogObj: ExerciseCatalog
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    let ex: CatalogExercise
    @State private var confirmHide = false
    @State private var confirmDelete = false
    @State private var resetText: String?
    @State private var editing = false
    @State private var photoTick = 0
    @State private var toast: String?
    @State private var infoH: CGFloat = 0

    /// The note Edit saves: the custom entry's "notes" (jk_cex), else the built-in override layer (jk_exOverride).
    private var savedNote: String {
        let raw = store.backup.raw
        let cex = (raw["jk_cex"]?.array ?? []).compactMap(\.object).first { $0["id"]?.string == ex.id }
        let n = cex?["notes"]?.string ?? raw["jk_exOverride"]?[ex.id]?.object?["notes"]?.string ?? ""
        return n.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        let raw = store.backup.raw, settings = store.backup.settings
        let fav = (raw["jk_favEx"]?.array ?? []).contains(.string(ex.id))
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    photos
                    if ![ex.muscle, ex.equip, ex.category].allSatisfy(\.isEmpty) {
                    Text([ex.muscle, ex.equip, ex.category].filter { !$0.isEmpty }.map(LibraryMath.capW).joined(separator: " · "))
                        .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                    }
                    let noMeta = [ex.muscle, ex.equip, ex.category].allSatisfy(\.isEmpty)
                    HStack(spacing: 8) {   // D073: Favorite and Edit side by side
                        Button { Task { await toggleFav() } } label: {
                            Text(fav ? "★ Favorited" : "☆ Favorite")
                        }
                        .buttonStyle(OutlinedButtonStyle(fontSize: Theme.fs13, vertical: 7))
                        Button { editing = true } label: { Text("Edit") }
                            .buttonStyle(OutlinedButtonStyle(fontSize: Theme.fs13, vertical: 7))
                    }
                    .padding(.top, noMeta ? 4.7 : 0)   // web keeps the empty meta line's space under the photo
                    sugBlock(raw: raw, settings: settings)
                    if let txt = Self.storedPRText(ex.id, raw: raw, settings: settings) {
                        Button { resetText = txt } label: { Text("Reset PR (\(txt))") }
                            .buttonStyle(OutlinedButtonStyle(fontSize: Theme.fs13, vertical: 7))
                    }
                    chart(raw: raw, settings: settings).padding(.top, 15)   // PWA gap above the chart title
                    if !savedNote.isEmpty {
                        BlockTitle(text: "Notes").padding(.top, 6)
                        Text(savedNote).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                    }
                    if ex.instructions.isEmpty {
                        if savedNote.isEmpty {
                            Text("No instructions available.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).padding(.top, 6)
                        }
                    } else {
                        BlockTitle(text: "How to perform").padding(.top, 6)
                        ForEach(Array(ex.instructions.enumerated()), id: \.offset) { i, s in
                            HStack(alignment: .top, spacing: 8) {
                                Text("\(i + 1).").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text2)
                                Text(s).font(Theme.body(Theme.fs13)).foregroundStyle(Theme.text2).fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                }
                .padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 16)   // PWA .md side padding 20
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { infoH = $0 }
            }
            .preference(key: SheetFitHeightKey.self, value: infoH > 0 ? max(infoH + SheetSpec.titleTop + SheetSpec.titleRow - 24 + SheetSpec.fitBottom, UIScreen.main.bounds.height * 0.849) : nil)   // web sheet top stays at ~15% from the top even when the content is short
            .sheetScreen(ex.name) {
                if hasMoreMenu {   // no Close and no X on this page: swipe down (standing rule 11/30)
                    OriginMenu(items: moreItems) {
                        SFIcon("ellipsis").foregroundStyle(Theme.text2)
                            .frame(width: 32, height: 32).tapTarget(Circle(), width: 32, height: 32)   // PWA .rc-more: no circle fill
                    }
                    .accessibilityLabel("More options")
                }
            }
            .holdConfirm("Reset PR", message: "Reset your PR for \(ex.name) (\(resetText ?? ""))? The next set you log becomes your new PR, whatever the weight. Your logged sets and workouts stay as they are. This can't be undone.", button: "Hold to reset", isPresented: Binding(get: { resetText != nil }, set: { if !$0 { resetText = nil } })) { Task { await Self.resetPR(ex.id, store: store, auth: auth); toast = "PR reset" } }
            .overlay(alignment: .top) { ToastView(text: $toast) }
            .sheet(isPresented: $editing) { CreateExerciseSheet(editing: ex, onSaved: { dismiss() }) }
            .task {
                #if DEBUG
                if DevHooks.editEx == ex.id { try? await Task.sleep(nanoseconds: 800_000_000); editing = true }
                if let e = DevHooks.editEx, e.hasPrefix(ex.id + "|") {
                    // <exId>|<new name>|<equip>|<notes>[|<muscle group>]: saveCE's edit path, as the form's Save Changes would
                    let p = e.split(separator: "|", omittingEmptySubsequences: false).map(String.init)
                    try? await Task.sleep(nanoseconds: 1_500_000_000)
                    let cex = (store.backup.raw["jk_cex"]?.array ?? []).compactMap(\.object).first { $0["id"]?.string == ex.id }
                    await CreateExerciseSheet.update(ex, fullForm: CreateExerciseSheet.isUserCustom(ex.id, raw: store.backup.raw), name: p[1],
                        muscle: p.count > 4 && !p[4].isEmpty ? p[4] : (CreateExerciseSheet.coarse[ex.muscle.lowercased()] ?? "Chest"), category: ex.category.isEmpty ? "strength" : ex.category, equip: p.count > 2 ? p[2] : ex.equip,
                        tracking: ex.tracking, notes: p.count > 3 ? p[3] : "", assist: ex.assist, durUnit: cex?["durUnit"]?.string ?? "sec",
                        store: store, auth: auth, catalog: catalogObj)
                    DevHooks.log("dev edit ex \(e)")
                }
                if DevHooks.exPhoto == ex.id {
                    // A generated stand-in for a camera-roll pick (no photo library to tap in the simulator).
                    let img = UIGraphicsImageRenderer(size: CGSize(width: 600, height: 400)).image { c in
                        UIColor(red: 0.13, green: 0.83, blue: 0.76, alpha: 1).setFill(); c.fill(CGRect(x: 0, y: 0, width: 600, height: 400))
                        ("TEST" as NSString).draw(at: CGPoint(x: 210, y: 150), withAttributes: [.font: UIFont.boldSystemFont(ofSize: 80), .foregroundColor: UIColor.black])
                    }
                    ExPhotoStore.save(ex.id, image: img); photoTick += 1
                    DevHooks.log("dev ex photo \(ex.id) saved=\(ExPhotoStore.url(ex.id) != nil)")
                }
                if DevHooks.resetPR == ex.id {
                    try? await Task.sleep(nanoseconds: 1_500_000_000)
                    await Self.resetPR(ex.id, store: store, auth: auth); toast = "PR reset"
                    DevHooks.log("dev reset PR \(ex.id)")
                }
                #endif
            }
            .holdConfirm("Hide this exercise?", message: "Built-in exercises can't be deleted, but this removes it from all lists.", button: "Hold to hide", isPresented: $confirmHide) { Task { await hide(); dismiss() } }
            .holdConfirm("Delete this exercise?", message: "It is removed from your library and routines. Logged history is kept.", isPresented: $confirmDelete) { Task { await Self.deleteCustom(ex.id, store: store, auth: auth); dismiss() } }
        }.blackNavBar()
        .presentationDetents([.medium, .large])   // D072: medium-height sheet
    }

    /// Hide / Delete live in the 3-dot menu; Edit is a button beside Favorite now.
    private var moreItems: [OriginMenuItem] {
        var items: [OriginMenuItem] = []
        if !ex.custom { items.append(OriginMenuItem(title: "Hide from Library", image: "ic-eyeoff", destructive: true) { confirmHide = true }) }
        // deleteEx: your own custom exercise can be deleted outright.
        if CreateExerciseSheet.isUserCustom(ex.id, raw: store.backup.raw) {
            items.append(OriginMenuItem(title: "Delete exercise", image: "ic-trash", destructive: true) { confirmDelete = true })
        }
        return items
    }
    private var hasMoreMenu: Bool { !ex.custom || CreateExerciseSheet.isUserCustom(ex.id, raw: store.backup.raw) }

    @ViewBuilder private var photos: some View {
        let local = ex.custom && photoTick >= 0 ? ExPhotoStore.url(ex.id) : nil
        let urls = local.map { [$0] } ?? ex.images.prefix(2).compactMap { URL(string: ExerciseImages.base + $0) }
        if urls.isEmpty {
            ExPhoto.fallback(muscle: ex.muscle, size: 120)
                .frame(height: 120).clipShape(RoundedRectangle(cornerRadius: Theme.radius))
        } else {
            HStack(spacing: 8) {
                ForEach(urls, id: \.self) { u in
                    Color.clear.aspectRatio(1, contentMode: .fit)
                        .overlay { CachedImage(url: u) { ExPhoto.fallback(muscle: ex.muscle, size: 80) } }
                        .clipShape(RoundedRectangle(cornerRadius: Theme.radius))
                }
            }
        }
    }

    @ViewBuilder private func sugBlock(raw: [String: JSONValue], settings: Settings) -> some View {
        let g = raw["jk_prSug"]?[ex.id]?.object, p = raw["jk_prs"]?[ex.id]?.object
        if let g, WorkoutMath.prE1rm(g) > jsNum(p?["weight"]) + WorkoutMath.sugEps {
            let w = { (kg: Double) in "\(WorkoutMath.n((settings.display(kg) * 10).rounded() / 10))\(settings.unitLabel)" }
            let s = w(WorkoutMath.prE1rm(g))
            VStack(alignment: .leading, spacing: 3) {
                HStack { Text("Suggested PR").font(Theme.body(Theme.fs13, .semibold)); Spacer(); Text(s).font(Theme.heading(Theme.fs16, .bold)).foregroundStyle(Theme.goldSoft) }
                Text("Estimated from \(w(jsNum(g["weight"]))) × \(WorkoutMath.n(jsNum(g["reps"])))"
                     + (p.map { ". Your PR is \(w(jsNum($0["weight"]))) × \(WorkoutMath.n(jsNum($0["reps"])))" } ?? "")
                     + ". Lift \(s) and it becomes your PR.")
                    .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, 12).padding(.vertical, 9).background(TileSurface())
        }
    }

    /// Recent top weight (or longest hold) per workout, the last 8.
    @ViewBuilder private func chart(raw: [String: JSONValue], settings: Settings) -> some View {
        let hold = ex.tracking == "duration"
        let pts: [(d: String, v: Double)] = (raw["jk_hist"]?.array ?? []).flatMap { w -> [(d: String, v: Double)] in
            (w["exercises"]?.array ?? []).compactMap { e -> (d: String, v: Double)? in
                guard e["exId"]?.string == ex.id, !hold || e["tracking"]?.string == "duration" else { return nil }
                let top = (e["sets"]?.array ?? []).reduce(0.0) { max($0, jsNum($1["weight"])) }
                return top > 0 ? (w["date"]?.string ?? "", top) : nil
            }
        }.suffix(8)
        if pts.isEmpty {
            Text("No logged sets for this exercise yet.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).padding(.vertical, 6)
        } else {
            let mx = pts.map(\.v).max() ?? 1
            VStack(alignment: .leading, spacing: 0) {   // one view, so the caller's top padding and the sheet spacing apply once (not again above the bars)
            BlockTitle(text: hold ? "Recent longest hold" : "Recent top weight (\(settings.unitLabel))").padding(.top, 6)
            HStack(alignment: .bottom, spacing: 6) {
                ForEach(Array(pts.enumerated()), id: \.offset) { _, p in
                    VStack(spacing: 3) {
                        Text(hold ? WorkoutMath.fmtHold(p.v) : WorkoutMath.n((settings.display(p.v) * 10).rounded() / 10))
                            .font(Theme.body(Theme.fs9)).foregroundStyle(Theme.muted)
                        UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4).fill(Theme.accent)
                            .frame(maxWidth: 26).frame(height: max(6, 90 * p.v / mx))
                        Text(JackedDate.shortMD(p.d)).font(Theme.body(Theme.fs9)).foregroundStyle(Theme.muted)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .frame(height: 120, alignment: .bottom)
            }
        }
    }

    /// storedPRText: the record Reset PR would clear (hold, else cardio pace, else weight x reps), nil when none.
    static func storedPRText(_ id: String, raw: [String: JSONValue], settings: Settings) -> String? {
        if let h = raw["jk_holdPR"]?[id]?.object, jsNum(h["sec"]) > 0 { return WorkoutMath.fmtHold(jsNum(h["sec"])) }
        if let c = raw["jk_cardioPR"]?[id]?.object, jsNum(c["dist"]) > 0, jsNum(c["time"]) > 0 {
            return "\(WorkoutMath.fmtPace(WorkoutMath.pacePerMile(jsNum(c["dist"]), jsNum(c["time"])))) \u{00B7} \(WorkoutMath.jsNumberString(jsNum(c["dist"]))) mi"
        }
        if let p = raw["jk_prs"]?[id]?.object, jsNum(p["weight"]) > 0 || jsNum(p["reps"]) > 0 {
            return "\(WorkoutMath.n((settings.display(jsNum(p["weight"])) * 10).rounded() / 10))\(settings.unitLabel) \u{00D7} \(WorkoutMath.jsNumberString(jsNum(p["reps"])))"
        }
        return nil
    }

    /// resetPR: stamp jk_prReset[id] = now and clear that exercise's stored records (clearPRsBefore). History and
    /// everything computed from it stay. The merge keeps the latest reset and drops any record dated before it.
    static func resetPR(_ id: String, store: BackupStore, auth: AuthStore) async {
        let at = WorkoutSession.isoNow()
        _ = await store.edit(auth: auth) { r in
            var cut = r["jk_prReset"]?.object ?? [:]; cut[id] = .string(at); r["jk_prReset"] = .object(cut)
            for k in ["jk_prs", "jk_cardioPR", "jk_holdPR", "jk_prSug"] {
                if var m = r[k]?.object, m[id] != nil { m[id] = nil; r[k] = .object(m) }
            }
        }
    }

    private func toggleFav() async { await Self.toggleFav(ex.id, store: store, auth: auth) }

    /// toggleFav: add or remove the id in jk_favEx.
    static func toggleFav(_ id: String, store: BackupStore, auth: AuthStore) async {
        _ = await store.edit(auth: auth) { raw in
            var f = (raw["jk_favEx"]?.array ?? []).compactMap(\.string)
            if let i = f.firstIndex(of: id) { f.remove(at: i) } else { f.append(id) }
            raw["jk_favEx"] = .array(f.map(JSONValue.string))
        }
    }

    /// deleteEx for a custom exercise: out of jk_cex and every routine, favourite / rename / override
    /// cleaned up, its photo dropped. Workout history is not touched.
    static func deleteCustom(_ id: String, store: BackupStore, auth: AuthStore) async {
        _ = await store.edit(auth: auth) { raw in
            raw["jk_cex"] = .array((raw["jk_cex"]?.array ?? []).filter { $0.object?["id"]?.string != id })
            if var rs = raw["jk_routines"]?.array {
                var changed = false
                for i in rs.indices {
                    guard var o = rs[i].object, let exs = o["exercises"]?.array else { continue }
                    let n = exs.filter { $0.string != id }
                    if n.count != exs.count { o["exercises"] = .array(n); BackupMerge.stamp(&o); rs[i] = .object(o); changed = true }
                }
                if changed { raw["jk_routines"] = .array(rs) }
            }
            raw["jk_favEx"] = .array((raw["jk_favEx"]?.array ?? []).filter { $0.string != id })
            if var rn = raw["jk_exRename"]?.object, rn[id] != nil { rn[id] = nil; raw["jk_exRename"] = .object(rn) }
            if var ov = raw["jk_exOverride"]?.object, ov[id] != nil { ov[id] = nil; raw["jk_exOverride"] = .object(ov) }
        }
        ExPhotoStore.remove(id)
    }

    private func hide() async {
        _ = await store.edit(auth: auth) { raw in
            var h = (raw["jk_hiddenEx"]?.array ?? []).compactMap(\.string)
            if !h.contains(ex.id) { h.append(ex.id) }
            raw["jk_hiddenEx"] = .array(h.map(JSONValue.string))
            raw["jk_favEx"] = .array((raw["jk_favEx"]?.array ?? []).filter { $0.string != ex.id })
            if var rn = raw["jk_exRename"]?.object, rn[ex.id] != nil { rn[ex.id] = nil; raw["jk_exRename"] = .object(rn) }
            if var ov = raw["jk_exOverride"]?.object, ov[ex.id] != nil { ov[ex.id] = nil; raw["jk_exOverride"] = .object(ov) }
        }
    }
}

/// #ceModal, create only: a custom exercise in jk_cex (id "cex<ms>"), saved through merge + CAS.
/// gripOptionsFor: create only, the picked grip or position is added to the name ("Row (close grip)").
struct CreateExerciseSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    /// openEditEx: the exercise being edited (nil = create). A built-in or warm-up exercise only gets the
    /// web app's locked-down subset (name, muscle, category, equipment, notes, assist); tracking stays put.
    var editing: CatalogExercise? = nil
    var onSaved: () -> Void = {}
    /// The new exercise's id after a create (the workout picker's "+ Create new exercise" adds it).
    var onCreated: (String) -> Void = { _ in }
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var loaded = false
    @State private var baseName = ""
    @State private var baseMuscle = ""
    @State private var photoItem: PhotosPickerItem?
    @State private var photo: UIImage?
    @State private var photoRemoved = false
    @State private var assist = false
    @State private var durUnit = "sec"
    @State private var name = ""
    @State private var muscle = "Chest"
    @State private var category = "strength"
    @State private var equip = "barbell"
    @State private var bodyweight = false
    @State private var tracking = "weight_reps"
    @State private var notes = ""
    @State private var grip = ""
    @State private var saving = false

    static let muscles = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Legs", "Glutes", "Core", "Forearms", "Cardio", "Full Body"]
    static let categories = [("strength", "Strength"), ("hypertrophy", "Hypertrophy"), ("cardio", "Cardio"), ("power", "Power"), ("warmup", "Warm-up")]
    static let equips = [("barbell", "Barbell"), ("dumbbell", "Dumbbell"), ("cable", "Cable"), ("machine", "Machine"), ("bodyweight", "Bodyweight"),
                         ("kettlebell", "Kettlebell"), ("resistance_band", "Resistance Band"), ("ez_bar", "EZ Bar"), ("trap_bar", "Trap Bar"), ("other", "Other")]
    /// gripOptionsFor(eq): grips per equipment, positions for every equipment that shows the row.
    static let gripPositions = [("incline", "Incline"), ("decline", "Decline"), ("seated", "Seated"), ("standing", "Standing"),
                                ("unilateral", "Single Arm / Unilateral")]
    static func gripOptions(_ eq: String) -> [(String, String)] {
        switch eq {
        case "barbell", "trap_bar": return [("close_grip", "Close Grip"), ("wide_grip", "Wide Grip"), ("neutral_grip", "Neutral Grip"),
                                            ("supinated", "Supinated (Underhand)"), ("pronated", "Pronated (Overhand)"), ("reverse", "Reverse Grip")]
        case "ez_bar": return [("ez_inner", "EZ Bar Inner"), ("ez_outer", "EZ Bar Outer"), ("close_grip", "Close Grip"), ("wide_grip", "Wide Grip"),
                               ("reverse", "Reverse Grip")]
        case "dumbbell": return [("neutral_grip", "Neutral Grip"), ("hammer", "Hammer Grip"), ("supinated", "Supinated"), ("pronated", "Pronated")]
        case "cable": return [("wide_grip", "Wide Grip"), ("neutral_grip", "Neutral Grip"), ("reverse", "Reverse Grip"), ("supinated", "Supinated"),
                              ("pronated", "Pronated")]
        case "machine": return [("wide_grip", "Wide Grip"), ("neutral_grip", "Neutral Grip")]
        default: return []
        }
    }
    /// ceRecompute showGrip: create only (the grip is baked into the name and can't be split back out).
    private var gripShown: Bool { editing == nil && !bodyweight && ["barbell", "dumbbell", "cable", "ez_bar", "trap_bar", "machine"].contains(equip) }
    /// saveCE dispName: "Name (close grip)".
    static func nameWithGrip(_ n: String, grip: String) -> String {
        let t = n.trimmingCharacters(in: .whitespacesAndNewlines)
        return grip.isEmpty ? t : "\(t) (\(grip.replacingOccurrences(of: "_", with: " ")))"
    }
    static let trackings = [("weight_reps", "Weight + Reps"), ("bodyweight_reps", "Bodyweight + Reps"), ("duration", "Duration"),
                            ("distance", "Distance + Time"), ("reps_only", "Reps only (no weight)")]

    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("Exercise name", text: $name) }.sheetRowCard()
                if fullForm {
                    // #cePhotoRow: your own exercises only; the photo stays on this phone.
                    Section {
                        HStack(spacing: 12) {
                            Group {
                                if let photo { Image(uiImage: photo).resizable().scaledToFill() }
                                else if !photoRemoved, let id = editing?.id, let u = ExPhotoStore.url(id), let img = UIImage(contentsOfFile: u.path) {
                                    Image(uiImage: img).resizable().scaledToFill()
                                } else { ZStack { Theme.bg4; SFIcon("dumbbell").foregroundStyle(Theme.muted) } }
                            }
                            .frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: Theme.radius))
                            PhotosPicker(selection: $photoItem, matching: .images) { Text("Choose photo") }
                            Spacer()
                            if photo != nil || (!photoRemoved && editing.flatMap { ExPhotoStore.url($0.id) } != nil) {
                                Button("Remove", role: .destructive) { photo = nil; photoRemoved = true }.buttonStyle(.borderless)
                            }
                        }
                    } footer: { Text("Kept on this phone only.").font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted) }
                    .sheetRowCard()
                    .onChange(of: photoItem) { _, item in
                        Task { if let d = try? await item?.loadTransferable(type: Data.self), let img = UIImage(data: d) { photo = img; photoRemoved = false } }
                    }
                }
                Section {
                    Picker("Muscle", selection: $muscle) { ForEach(Self.muscles, id: \.self) { Text($0) } }
                    Picker("Category", selection: $category) { ForEach(Self.categories, id: \.0) { Text($0.1).tag($0.0) } }
                    Toggle("Bodyweight exercise", isOn: $bodyweight).toggleStyle(JackedToggleStyle())
                    if !bodyweight { Picker("Equipment", selection: $equip) { ForEach(Self.equips, id: \.0) { Text($0.1).tag($0.0) } } }
                    if gripShown {
                        Picker("Grip / Variant", selection: $grip) {
                            Text("Standard").tag("")
                            let g = Self.gripOptions(equip)
                            if !g.isEmpty { Section("Grip") { ForEach(g, id: \.0) { Text($0.1).tag($0.0) } } }
                            Section("Position / Variant") { ForEach(Self.gripPositions, id: \.0) { Text($0.1).tag($0.0) } }
                        }
                    }
                    if fullForm { Picker("Tracking", selection: $tracking) { ForEach(Self.trackings, id: \.0) { Text($0.1).tag($0.0) } } }
                    if fullForm && tracking == "duration" {
                        Picker("Hold unit", selection: $durUnit) { Text("Seconds").tag("sec"); Text("Minutes").tag("min"); Text("Hours").tag("hr") }
                    }
                    if bodyweight || tracking == "bodyweight_reps" || equip == "machine" {
                        Toggle("Add assist/band weight?", isOn: $assist).toggleStyle(JackedToggleStyle())
                    }
                }
                .pickerStyle(.menu).sheetRowCard()
                Section { TextField("Notes (optional)", text: $notes, axis: .vertical) }.sheetRowCard()
            }
            .sheetList()
            .sheetScreen(editing == nil ? "Create Exercise" : "Edit Exercise") {
                SheetButton(title: editing == nil ? "Add" : "Save", primary: true, disabled: name.trimmingCharacters(in: .whitespaces).isEmpty || saving) {
                    Task { saving = true; await save(); onSaved(); dismiss() }
                }
            }
            .onAppear { if !loaded { loaded = true; prefill(); baseName = name; baseMuscle = muscle } }
            // updateEquipFields / updateMuscleFields: sensible tracking defaults while creating
            // (never clobbering a distance or duration choice).
            .onChange(of: equip) { _, e in if !Self.gripOptions(e).map(\.0).contains(grip) && !Self.gripPositions.map(\.0).contains(grip) { grip = "" } }
            .onChange(of: equip) { _, e in if editing == nil && e == "bodyweight" && tracking == "weight_reps" { tracking = "bodyweight_reps" } }
            .onChange(of: bodyweight) { _, on in if editing == nil && on && tracking == "weight_reps" { tracking = "bodyweight_reps" } }
            .onChange(of: muscle) { _, m in
                guard editing == nil, m == "Cardio" else { return }
                tracking = "distance"; category = "cardio"
                if ["barbell", "dumbbell", "ez_bar", "trap_bar"].contains(equip) { equip = "other" }
            }
            .popup(dirty: loaded && !saving && (name != baseName || muscle != baseMuscle || photo != nil || !notes.isEmpty && editing == nil))
        }.blackNavBar()
    }

    private var assistShown: Bool { bodyweight || tracking == "bodyweight_reps" || equip == "machine" }

    /// isUserCustomEx: your own custom exercise (not a built-in warm-up) gets the full form.
    private var fullForm: Bool { editing.map { Self.isUserCustom($0.id, raw: store.backup.raw) } ?? true }
    static func isUserCustom(_ id: String, raw: [String: JSONValue]) -> Bool {
        (raw["jk_cex"]?.array ?? []).contains { $0.object?["id"]?.string == id && $0.object?["_w"]?.bool != true }
    }
    static let coarse = ["chest": "Chest", "back": "Back", "lats": "Back", "lower back": "Back", "shoulders": "Shoulders",
        "biceps": "Biceps", "triceps": "Triceps", "legs": "Legs", "quadriceps": "Legs", "hamstrings": "Legs", "calves": "Legs",
        "glutes": "Glutes", "core": "Core", "abdominals": "Core", "forearms": "Forearms", "traps": "Back", "cardio": "Cardio", "full body": "Full Body"]

    /// openEditEx's prefill: the saved values (custom entry, else the override layer over the built-in).
    private func prefill() {
        guard let ex = editing else { return }
        let raw = store.backup.raw
        let cex = (raw["jk_cex"]?.array ?? []).compactMap(\.object).first { $0["id"]?.string == ex.id }
        let ov = raw["jk_exOverride"]?[ex.id]?.object
        name = ex.name
        notes = cex?["notes"]?.string ?? ov?["notes"]?.string ?? ""
        muscle = Self.coarse[ex.muscle.lowercased()] ?? "Chest"
        category = (cex?["category"]?.string ?? ov?["category"]?.string).flatMap { $0.isEmpty ? nil : $0 } ?? (ex.category.isEmpty ? "strength" : ex.category)
        let e = cex?["equip"]?.string ?? ov?["equip"]?.string ?? ex.equip
        bodyweight = e == "body only"
        equip = bodyweight ? "bodyweight" : (Self.equips.map(\.0).contains(e) ? e : "other")
        tracking = ex.tracking.isEmpty ? "weight_reps" : ex.tracking
        durUnit = cex?["durUnit"]?.string ?? "sec"
        assist = ex.assist
        if !Self.categories.map(\.0).contains(category) { category = "strength" }
    }

    private func save() async {
        if let ex = editing, fullForm {
            if photoRemoved && photo == nil { ExPhotoStore.remove(ex.id) } else if let photo { ExPhotoStore.save(ex.id, image: photo) }
        }
        if let ex = editing {
            await Self.update(ex, fullForm: fullForm, name: name, muscle: muscle, category: category, equip: bodyweight ? "body only" : equip,
                              tracking: tracking, notes: notes, assist: assist, durUnit: durUnit, store: store, auth: auth, catalog: catalog)
            return
        }
        let id = await Self.create(name: Self.nameWithGrip(name, grip: gripShown ? grip : ""), muscle: muscle, category: category, equip: bodyweight ? "body only" : equip,
                          tracking: tracking, notes: notes, assist: assistShown && assist, durUnit: tracking == "duration" ? durUnit : "sec",
                          store: store, auth: auth)
        if let photo { ExPhotoStore.save(id, image: photo) }
        onCreated(id)
    }

    /// saveCE() editing: a custom exercise is updated in place (jk_cex); a built-in keeps its dataset entry, the
    /// name goes in jk_exRename (dropped when it's back to the original) and the rest in jk_exOverride.
    static func update(_ ex: CatalogExercise, fullForm: Bool, name: String, muscle: String, category: String, equip: String,
                       tracking: String, notes: String, assist: Bool, durUnit: String, store: BackupStore, auth: AuthStore,
                       catalog: ExerciseCatalog?) async {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines), nt = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return }
        var noRename = store.backup.raw; noRename["jk_exRename"] = nil
        let base = catalog?.byId(ex.id, raw: noRename).name ?? ex.name
        _ = await store.edit(auth: auth) { raw in
            if fullForm {
                var c = raw["jk_cex"]?.array ?? []
                if let i = c.firstIndex(where: { $0.object?["id"]?.string == ex.id }), var o = c[i].object {
                    o["name"] = .string(n); o["muscle"] = .string(muscle); o["equip"] = .string(equip); o["tracking"] = .string(tracking)
                    o["category"] = .string(category); o["notes"] = .string(nt); o["assist"] = .bool(assist); o["durUnit"] = .string(durUnit)
                    c[i] = .object(o); raw["jk_cex"] = .array(c)
                }
            } else {
                var rn = raw["jk_exRename"]?.object ?? [:]
                if n != base { rn[ex.id] = .string(n) } else { rn[ex.id] = nil }
                raw["jk_exRename"] = .object(rn)
                var ov = raw["jk_exOverride"]?.object ?? [:]
                var o: [String: JSONValue] = ["equip": .string(equip), "category": .string(category), "notes": .string(nt), "assist": .bool(assist)]
                // Muscle group: only written when it differs from what the exercise already shows, so untouched
                // built-ins keep their dataset muscle. History is keyed by exercise id and is not touched.
                let cur = Self.coarse[ex.muscle.lowercased()] ?? "Chest"
                if muscle != cur { o["muscle"] = .string(muscle.lowercased()) }
                else if let prev = ov[ex.id]?.object?["muscle"] { o["muscle"] = prev }
                ov[ex.id] = .object(o)
                raw["jk_exOverride"] = .object(ov)
            }
        }
    }

    /// saveCE() for a new exercise: the same object shape the PWA writes.
    @discardableResult
    static func create(name: String, muscle: String, category: String, equip: String, tracking: String, notes: String,
                       assist: Bool = false, durUnit: String = "sec", store: BackupStore, auth: AuthStore) async -> String {
        let id = "cex\(Int64(Date().timeIntervalSince1970 * 1000))"
        _ = await store.edit(auth: auth) { raw in
            var c = raw["jk_cex"]?.array ?? []
            c.append(.object(["id": .string(id), "name": .string(name.trimmingCharacters(in: .whitespacesAndNewlines)),
                              "muscle": .string(muscle), "equip": .string(equip), "tracking": .string(tracking),
                              "category": .string(category), "notes": .string(notes.trimmingCharacters(in: .whitespacesAndNewlines)),
                              "assist": .bool(assist), "durUnit": .string(durUnit), "images": .array([]), "_c": .bool(true)]))
            raw["jk_cex"] = .array(c)
        }
        return id
    }
}
