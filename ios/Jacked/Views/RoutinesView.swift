import SwiftUI

/// #page-routines: your routines grouped by section (jk_routineSections, the PWA's sectioned
/// list), New Routine, and Edit / Delete behind each card's 3-dot. Saves go through merge + CAS.
/// Dragging sections/routines into a custom order is not on the iPhone yet.
struct RoutinesView: View {
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var authStore: AuthStore
    @State private var editing: RoutineDraft?

    var body: some View {
        let _ = Perf.hit("Routines")
        let raw = store.backup.raw
        let nRemovedPrograms = Curated.programs.filter { p in (raw["jk_hiddenCurated"]?.array ?? []).compactMap(\.string).contains(p.name) }.count
        // Mr. Roni 12/17: Trusted Programs sits at the TOP while open; Close folds it into a small row at the very bottom
        // (jk_hideTrusted, synced like the web app's key). Only a real true counts, so it is open by default.
        let trustedHidden = raw["jk_hideTrusted"]?.bool == true
        let blocks = RoutineMath.sections(raw, catalog: catalog)
        ScrollView {
            ScrollViewReader { proxy in
            VStack(spacing: 12) {
                if !trustedHidden {
                    TrustedPrograms(onHide: { setTrustedHidden(true) }).id("trusted")
                        .transition(.opacity)
                }
                VStack(spacing: 12) {
                HStack {
                    BlockTitle(text: "My Routines")
                    Spacer()
                    if !blocks.isEmpty {
                        Button("Reorder") { showOrder = true }.buttonStyle(HeaderPillStyle())
                    }
                }
                .padding(.bottom, -12)   // the 12pt stack spacing must not add to the shared title gap
                if blocks.isEmpty {
                    EmptyState(title: "No routines", subtitle: "Create your first routine.")
                }
                let collapsed = Set((raw["jk_collapsedSections"]?.array ?? []).compactMap(\.string))
                ForEach(blocks, id: \.id) { b in
                    VStack(spacing: 0) {
                    // sectionBlockHtml: the whole header toggles collapse (saved, like the web app); the name is
                    // renamed from a long press here instead of the web app's inline edit. Auto-filed groups are read-only.
                    let isCollapsed = collapsed.contains(b.id)
                    Button { toggleCollapsed(b.id) } label: {
                        HStack {
                            Text(b.name.uppercased()).font(Theme.heading(Theme.fs16, .bold)).tracking(0.6).foregroundStyle(Theme.text)
                            Spacer()
                            JIcon("chevron", 13).foregroundStyle(Theme.muted.opacity(0.7))
                                .rotationEffect(.degrees(isCollapsed ? -90 : 0))
                        }
                        .padding(.bottom, 8)
                        .overlay(alignment: .bottom) { Rectangle().fill(Theme.hairline).frame(height: Theme.hairlineWidth) }   // D068: thin hairline
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.hapticPlain)
                    .onLongPressGesture(minimumDuration: 0.45) {
                        if !b.id.isEmpty && !b.id.hasPrefix("auto:") { Haptics.medium(); withAnimation(.spring(response: 0.34, dampingFraction: 0.72)) { sectionMenu = b.id } }
                    }
                    .originPopover(isPresented: Binding(get: { sectionMenu == b.id }, set: { if !$0 { sectionMenu = nil } }),
                                   items: [OriginMenuItem(title: "Rename section", image: "ic-pencil") { renameDraft = b.name; renaming = b }], leading: true)
                    if isCollapsed { EmptyView() } else {
                    if b.routines.isEmpty {
                        Text("No routines yet — edit a routine to move it here.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ForEach(Array(b.routines.enumerated()), id: \.offset) { i, r in
                        RoutineRow(r: r, first: i == 0, onEdit: { editing = RoutineDraft(r) }, onDuplicate: { editing = RoutineDraft.duplicate(of: r) })
                    }
                    }
                    }
                    .padding(.top, 4)
                }
                }
                .padding(18).background(Theme.bg2, in: RoundedRectangle(cornerRadius: Theme.radiusLarge))
                // Closed: one small "Trusted Programs" row under My Routines (the PWA's .cur-closed). Tapping it opens the
                // section back at the top and scrolls up to it.
                if trustedHidden && nRemovedPrograms < Curated.programs.count {
                    Button {
                        setTrustedHidden(false)
                        // Next run loop: the section has to exist before it can be scrolled to.
                        DispatchQueue.main.async { withAnimation(.easeOut(duration: 0.3)) { proxy.scrollTo("trusted", anchor: .top) } }
                    } label: {
                        HStack(spacing: 8) {
                            SFIcon("star.fill").foregroundStyle(Theme.gold)
                            Text("TRUSTED PROGRAMS").font(Theme.heading(Theme.fs16, .extraBold)).tracking(0.6).foregroundStyle(Theme.text)
                            Spacer(minLength: 0)
                            SFIcon("chevron.down").foregroundStyle(Theme.muted)
                        }
                        .padding(.horizontal, Theme.cardPad).padding(.vertical, 14)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .card()
                        .contentShape(RoundedRectangle(cornerRadius: Theme.radiusCard))
                    }
                    .buttonStyle(HapticPlainButtonStyle())
                    .accessibilityLabel("Open Trusted Programs")
                    .transition(.opacity)
                }
                if nRemovedPrograms > 0 {
                    Button("Restore removed programs (\(nRemovedPrograms))") {
                        Task { _ = await store.edit(auth: authStore) { r in r["jk_hiddenCurated"] = .array([]) } }
                    }
                    .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted).underline().padding(.vertical, 6)
                }
            }
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 30)
            }
        }
        .pinnedPageHeader("Routines") {
            Button("+ New") { editing = RoutineDraft(id: nil, name: "", desc: "", sectionId: "", exercises: []) }
                .buttonStyle(HeaderPillStyle())
        }
        .background(Theme.bg.ignoresSafeArea())
        .sheet(item: $editing) { RoutineEditorSheet(draft: $0) }
        .alert("Rename section", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField("Section name", text: $renameDraft)
            Button("Save") { if let b = renaming { rename(b.id, renameDraft) }; renaming = nil }
            Button("Cancel", role: .cancel) { renaming = nil }
        }
        .overlay(alignment: .top) { ToastView(text: $toast) }
        .sheet(isPresented: $showOrder) { RoutineOrderSheet().popup() }
        .task {
            #if DEBUG
            if let spec = DevHooks.section {
                // collapse:<name> | rename:<name>|<new name>
                try? await Task.sleep(nanoseconds: 4_000_000_000)
                let secs = RoutineMath.sections(store.backup.raw, catalog: catalog)
                if spec.hasPrefix("collapse:"), let b = secs.first(where: { $0.name == String(spec.dropFirst(9)) }) { toggleCollapsed(b.id) }
                if spec == "order" { showOrder = true }
                if spec.hasPrefix("move:") {   // move:<section name>|<from>|<to>, or move:|<from>|<to> for the sections themselves
                    let p = spec.dropFirst(5).split(separator: "|", omittingEmptySubsequences: false).map(String.init)
                    if p.count == 3, let f = Int(p[1]), let t = Int(p[2]) {
                        if p[0].isEmpty { await RoutineMath.moveSection(from: IndexSet(integer: f), to: t, store: store, auth: authStore) }
                        else if let b = secs.first(where: { $0.name == p[0] }) { await RoutineMath.moveRoutine(in: b, from: IndexSet(integer: f), to: t, store: store, auth: authStore) }
                    }
                }
                if spec.hasPrefix("rename:") {
                    let parts = spec.dropFirst(7).split(separator: "|", maxSplits: 1).map(String.init)
                    if parts.count == 2, let b = secs.first(where: { $0.name == parts[0] }) { rename(b.id, parts[1]) }
                }
                DevHooks.log("dev section \(spec) toast=\(toast ?? "-")")
            }
            if DevHooks.open == "order" { showOrder = true }
            if let o = DevHooks.open, o == "trusted:hide" || o == "trusted:show" {   // capture hook: the whole-section Hide / Show
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                setTrustedHidden(o == "trusted:hide"); DevHooks.log("dev trusted \(o)")
            }
            if DevHooks.open == "routineedit" {   // capture hook: open the first routine in the editor
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                if let r = (store.backup.raw["jk_routines"]?.array ?? []).compactMap(\.object).first { editing = RoutineDraft(r) }
            }
            if let spec = DevHooks.newRoutine {
                await catalog.load()
                let parts = spec.split(separator: "|", maxSplits: 1).map(String.init)
                let ok = await RoutineMath.save(RoutineDraft(id: nil, name: parts[0], desc: "", sectionId: "",
                                                             exercises: parts.count > 1 ? parts[1].split(separator: ",").map(String.init) : []),
                                                store: store, auth: authStore, catalog: catalog)
                DevHooks.log("dev routine saved=\(ok)")
            }
            #endif
        }
    }
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var renaming: RoutineMath.Block?
    @State private var sectionMenu: String?
    @State private var renameDraft = ""
    @State private var showOrder = false
    @State private var toast: String?

    /// hideTrusted: jk_hideTrusted true/false, saved through merge + CAS. The local edit lands at once, so the
    /// section goes or comes back on the tap; the cloud write follows behind it.
    private func setTrustedHidden(_ on: Bool) {
        var result: BackupStore.LocalEdit = .unchanged
        withAnimation(.easeOut(duration: 0.2)) {
            result = store.editLocal { r in r["jk_hideTrusted"] = .bool(on) }
        }
        if case .saved = result { Task { _ = await store.push(auth: authStore) } }
    }

    /// toggleSectionCollapsed: jk_collapsedSections, saved through merge + CAS.
    private func toggleCollapsed(_ id: String) {
        Task { await store.edit(auth: authStore) { r in
            var cs = (r["jk_collapsedSections"]?.array ?? []).compactMap(\.string)
            if let i = cs.firstIndex(of: id) { cs.remove(at: i) } else { cs.append(id) }
            r["jk_collapsedSections"] = .array(cs.map(JSONValue.string))
        } }
    }

    /// renameSection: trimmed, unchanged or empty is a no-op, a name another section already has (any case) is refused.
    private func rename(_ id: String, _ raw: String) {
        let name = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let secs = (store.backup.raw["jk_routineSections"]?.array ?? []).compactMap(\.object)
        guard let idx = secs.firstIndex(where: { $0["id"]?.string == id }), !name.isEmpty, secs[idx]["name"]?.string != name else { return }
        if secs.enumerated().contains(where: { $0.offset != idx && ($0.element["name"]?.string ?? "").lowercased() == name.lowercased() }) {
            toast = "A section named \"\(name)\" already exists"; return
        }
        Task { await store.edit(auth: authStore) { r in
            var a = (r["jk_routineSections"]?.array ?? [])
            if let i = a.firstIndex(where: { $0.object?["id"]?.string == id }), var o = a[i].object { o["name"] = .string(name); a[i] = .object(o) }
            r["jk_routineSections"] = .array(a)
        } }
    }
}

/// The Trusted Programs strip (renderCurated): each program's workouts and "+ Add to Routines" (addCurated).
struct TrustedPrograms: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State private var added: String?
    var onHide: () -> Void = {}

    var body: some View {
        let raw = store.backup.raw
        let pick = MetricsMath(raw: raw, lib: ExLib(db: catalog.db, raw: raw)).todaysCuratedPick(today: JackedDate.dayKey(Date())).pick
        let hidden = Set((raw["jk_hiddenCurated"]?.array ?? []).compactMap(\.string))
        let allGone = Curated.programs.allSatisfy { hidden.contains($0.name) }
        VStack(spacing: 6) {
        if !allGone {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                SFIcon("star.fill").foregroundStyle(Theme.gold)
                Text("TRUSTED PROGRAMS").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                Spacer(minLength: 0)
                Button("Close") { onHide() }.buttonStyle(HeaderPillStyle())
                    .accessibilityLabel("Close Trusted Programs")
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 10) {
                    ForEach(Array(Curated.programs.enumerated()).filter { !hidden.contains($0.element.name) }, id: \.offset) { i, p in
                        VStack(alignment: .leading, spacing: 3) {
                            // Flag 12/16 "Why can't I remove the trusted programs?": the x used to float in an overlay
                            // over a card inside the sideways scroller, where a tap could be taken by the scroller and
                            // nothing happened. It now sits in the card's own title row as a plain in-layout button
                            // with a high-priority tap, so the scroller can never take it. Every card has one.
                            HStack(alignment: .top, spacing: 6) {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(p.name).font(Theme.heading(Theme.fs16, .extraBold)).foregroundStyle(Theme.text)
                                    Text(p.desc).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                                }
                                Spacer(minLength: 0)
                                SFIcon("xmark", 10).foregroundStyle(Theme.muted)
                                    .frame(width: 24, height: 24).background(Theme.bg3, in: Circle())
                                    .overlay(Circle().stroke(Theme.border2, lineWidth: 1))
                                    .frame(width: 44, height: 44).contentShape(Rectangle())
                                    .padding(.top, -12).padding(.trailing, -12)
                                    .highPriorityGesture(TapGesture().onEnded { remove(p.name) })
                                    .accessibilityElement().accessibilityAddTraits(.isButton)
                                    .accessibilityLabel("Remove \(p.name) from Trusted Programs")
                                    .accessibilityAction { remove(p.name) }
                            }
                            ForEach(Array(p.routines.enumerated()), id: \.offset) { ri, r in
                                // The Suggested today card's trusted pick, marked here too (renderCurated isPick).
                                let isPick = pick?.pi == i && pick?.ri == ri
                                Text((isPick ? "Today's pick \u{00B7} " : "") + r.name)
                                    .font(Theme.body(Theme.fs13, isPick ? .semibold : .regular)).foregroundStyle(isPick ? Theme.blue : Theme.text2).padding(.top, 2)
                            }
                            Text("\(p.routines.count) workout\(p.routines.count == 1 ? "" : "s") · \(p.source)")
                                .font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).padding(.top, 4)
                            Spacer(minLength: 10)
                            // The WEB .rsb size and look on iOS too (flag f1797526285): 13pt semibold, 9 x 18 padding,
                            // 9pt radius, teal gradient with the accent glow, 10pt above it.
                            Button { Task { await add(i) } } label: {
                                Text(added == p.name ? "Added ✓" : "+ Add to Routines")
                            }
                            .buttonStyle(WebRsbButtonStyle()).fixedSize()
                            .disabled(added == p.name)
                        }
                        .frame(width: 210, alignment: .leading).frame(minHeight: 150)
                        .padding(14).overlay(RoundedRectangle(cornerRadius: Theme.radiusLarge).stroke(Theme.border2, lineWidth: 1))
                        .transition(.scale(scale: 0.9).combined(with: .opacity))
                    }
                }
            }
        }
        .padding(14).card()
        }
        }
        .task {
            #if DEBUG
            if let i = DevHooks.addProgram, Curated.programs.indices.contains(i) { await add(i); DevHooks.log("dev program added \(i)") }
            #endif
        }
    }

    /// hideCurated: append the program name to jk_hiddenCurated. The daily pick skips hidden programs (SuggestMath).
    /// The card leaves the strip at once (local edit, synchronous), then the change is sent behind it.
    private func remove(_ name: String) {
        Haptics.medium()
        var result: BackupStore.LocalEdit = .unchanged
        withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
            result = store.editLocal { r in
                var h = (r["jk_hiddenCurated"]?.array ?? []).compactMap(\.string)
                if !h.contains(name) { h.append(name) }
                r["jk_hiddenCurated"] = .array(h.map(JSONValue.string))
            }
        }
        if case .saved = result { Task { _ = await store.push(auth: auth) } }
    }
    /// addCurated: every workout of the program becomes one of your routines, desc "<program> · <source>".
    private func add(_ i: Int) async {
        let p = Curated.programs[i]
        await catalog.load()
        let base = Int64(Date().timeIntervalSince1970 * 1000)
        _ = await store.edit(auth: auth) { raw in
            var rs = raw["jk_routines"]?.array ?? []
            for (n, r) in p.routines.enumerated() {
                let secId = RoutineMath.sectionId(for: r.ids, raw: &raw, catalog: catalog)
                rs.append(.object(["id": .string("r\(base)_\(n)"), "name": .string(r.name), "desc": .string("\(p.name) · \(p.source)"),
                                   "exercises": .array(r.ids.map(JSONValue.string)), "sectionId": .string(secId),
                                   "updatedAt": .number(BackupMerge.nowMs)]))
            }
            raw["jk_routines"] = .array(rs)
        }
        added = p.name
    }
}

struct RoutineRow: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var catalog: ExerciseCatalog
    let r: [String: JSONValue]
    /// First routine under a section header: the header's own rule already separates it, so no top line.
    var first = false
    var onEdit: () -> Void = {}
    var onDuplicate: () -> Void = {}
    @State private var confirmDelete = false

    var body: some View {
        let ids = (r["exercises"]?.array ?? []).compactMap(\.string)
        let names = ids.map { catalog.byId($0, raw: store.backup.raw).name }
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(r["name"]?.string ?? "Routine").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text)
                    Text("\(r["desc"]?.string ?? "") · \(ids.count) exercises").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                }
                Spacer()
                OriginMenu(items: [
                    OriginMenuItem(title: "Edit", image: "ic-pencil") { onEdit() },
                    OriginMenuItem(title: "Duplicate", image: "ic-clipboard") { onDuplicate() },
                    OriginMenuItem(title: "Delete", image: "ic-trash", destructive: true) { confirmDelete = true },
                ], devKey: "routine") { SFIcon("ellipsis").foregroundStyle(Theme.text2).frame(width: 32, height: 32).contentShape(Rectangle()) }
                .accessibilityLabel("Routine options")
            }
            FlowChips(items: Array(names.prefix(5)) + (names.count > 5 ? ["+\(names.count - 5) more"] : []))
            Button { session.start(routine: r, catalog: catalog, raw: store.backup.raw) } label: {
                // Button standard Large (12/17): 16pt, 48 tall, full card width, like Home's Start Workout.
                Text("Start Workout").font(Theme.body(Theme.fsButton, .semibold)).frame(maxWidth: .infinity, minHeight: Theme.btnLarge)
            }
            .buttonStyle(AccentButtonStyle(vertical: 0))
            .padding(.top, 4)
        }
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .top) { Rectangle().fill(Theme.hairline).frame(height: Theme.hairlineWidth) }
        .holdConfirm("Delete this routine?", isPresented: $confirmDelete) {
                let id = r["id"]
                Task { _ = await store.edit(auth: auth) { raw in
                    if let rid = id?.string { BackupMerge.tombstone(&raw, [rid]) }
                    raw["jk_routines"] = .array((raw["jk_routines"]?.array ?? []).filter { $0["id"] != id })
                } }
            }
    }
}

/// `.badge.bm` chips that wrap onto new lines.
struct FlowChips: View {
    let items: [String]
    var body: some View {
        FlowLayout(spacing: 5) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, t in
                Text(t).font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.text2)
                    .padding(.horizontal, 8).padding(.vertical, 4)
                    .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radiusXS))
            }
        }
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 5
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > w { x = 0; y += row + spacing; row = 0 }
            x += s.width + spacing; row = max(row, s.height)
        }
        return CGSize(width: w.isFinite ? w : x, height: y + row)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX, y = b.minY, row: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > b.minX && x + s.width > b.maxX { x = b.minX; y += row + spacing; row = 0 }
            v.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(s))
            x += s.width + spacing; row = max(row, s.height)
        }
    }
}

struct RoutineDraft: Identifiable, Equatable {
    let uid = UUID()
    var id: String?
    var name: String
    var desc: String
    /// "" = auto-suggest from the exercises (suggestSectionId).
    var sectionId: String
    var exercises: [String]
    var isDuplicate = false
    var identifiable: UUID { uid }
}
extension RoutineDraft {
    /// Duplicate (Mr. Roni, 2026-12-12): same fields as the PWA dupR(). A deep copy with id nil, so Save files it under a
    /// new id; the name is prefilled "<name> copy" and editable in the sheet. The original is never touched.
    static func duplicate(of r: [String: JSONValue]) -> RoutineDraft {
        var d = RoutineDraft(r)
        d.id = nil
        d.name = (r["name"]?.string ?? "Routine") + " copy"
        d.isDuplicate = true
        return d
    }
    init(_ r: [String: JSONValue]) {
        self.init(id: r["id"]?.string, name: r["name"]?.string ?? "", desc: r["desc"]?.string ?? "",
                  sectionId: r["sectionId"]?.string ?? "", exercises: (r["exercises"]?.array ?? []).compactMap(\.string))
    }
}

/// Sections, filing and saveR() (index.html routinesInSection / suggestSectionId / findOrCreateSection).
enum RoutineMath {
    struct Block { let id: String; let name: String; let routines: [[String: JSONValue]] }
    static let sectionLabel = ["chest": "Chest", "back": "Back", "shoulders": "Shoulders", "biceps": "Biceps",
                               "triceps": "Triceps", "legs": "Legs", "glutes": "Glutes", "core": "Core"]
    static let mgroups = ["chest", "back", "shoulders", "biceps", "triceps", "legs", "glutes", "core"]

    @MainActor static func sections(_ raw: [String: JSONValue], catalog: ExerciseCatalog? = nil) -> [Block] {
        let rs = (raw["jk_routines"]?.array ?? []).compactMap(\.object)
        guard !rs.isEmpty else { return [] }
        // A section literally named "Unsorted" (made by older builds or the web app) is not shown: its
        // routines are re-filed below into the group they train, like any routine without a section.
        let secs = (raw["jk_routineSections"]?.array ?? []).compactMap(\.object)
            .filter { ($0["name"]?.string ?? "").lowercased() != "unsorted" }
        var grouped = Set<String>()
        let byName: ([String: JSONValue], [String: JSONValue]) -> Bool = {
            ($0["name"]?.string ?? "").localizedStandardCompare($1["name"]?.string ?? "") == .orderedAscending
        }
        var out: [Block] = secs.map { s in
            let sid = s["id"]?.string ?? ""
            var list = rs.filter { $0["sectionId"]?.string == sid }
            if let manual = s["order"]?.array?.compactMap(\.string) {
                let ordered = manual.compactMap { id in list.first { $0["id"]?.string == id } }
                list = ordered + list.filter { !manual.contains($0["id"]?.string ?? "") }.sorted(by: byName)
            } else { list.sort(by: byName) }
            list.forEach { if let id = $0["id"]?.string { grouped.insert(id) } }
            return Block(id: sid, name: s["name"]?.string ?? "Section", routines: list)
        }
        let orphans = rs.filter { !grouped.contains($0["id"]?.string ?? "") }.sorted(by: byName)
        for r in orphans {
            let label = groupLabel(for: (r["exercises"]?.array ?? []).compactMap(\.string), raw: raw, catalog: catalog)
            if let i = out.firstIndex(where: { $0.name.lowercased() == label.lowercased() }) {
                let b = out[i]
                out[i] = Block(id: b.id, name: b.name, routines: (b.routines + [r]).sorted(by: byName))
            } else {
                out.append(Block(id: "auto:" + label, name: label, routines: [r]))
            }
        }
        return out
    }

    /// Reorder Sections (routineOrderList drop): the new section order, saved through merge + CAS. Sections
    /// that arrived from another device in the meantime keep their place at the end.
    @MainActor static func moveSection(from: IndexSet, to: Int, store: BackupStore, auth: AuthStore) async {
        var ids = (store.backup.raw["jk_routineSections"]?.array ?? []).compactMap { $0.object?["id"]?.string }
        ids.move(fromOffsets: from, toOffset: to)
        _ = await store.edit(auth: auth) { r in
            let old = (r["jk_routineSections"]?.array ?? [])
            let byId = Dictionary(old.compactMap { v in v.object?["id"]?.string.map { ($0, v) } }, uniquingKeysWith: { a, _ in a })
            r["jk_routineSections"] = .array(ids.compactMap { byId[$0] } + old.filter { !ids.contains($0.object?["id"]?.string ?? "") })
        }
    }

    /// Reorder routines within one section (secROList drop): that section's manual `order`.
    @MainActor static func moveRoutine(in b: Block, from: IndexSet, to: Int, store: BackupStore, auth: AuthStore) async {
        var ids = b.routines.compactMap { $0["id"]?.string }
        ids.move(fromOffsets: from, toOffset: to)
        _ = await store.edit(auth: auth) { r in
            var a = r["jk_routineSections"]?.array ?? []
            if let i = a.firstIndex(where: { $0.object?["id"]?.string == b.id }), var o = a[i].object {
                o["order"] = .array(ids.map(JSONValue.string)); a[i] = .object(o)
            }
            r["jk_routineSections"] = .array(a)
            let t = BackupMerge.nowMs   // reorder = a change to those routines: stamp them
            r["jk_routines"] = .array((r["jk_routines"]?.array ?? []).map { v in
                guard var o = v.object, let id = o["id"]?.string, ids.contains(id) else { return v }
                BackupMerge.stamp(&o, t); return .object(o)
            })
        }
    }

    /// addSectionPrompt -> findOrCreateSection(name): an existing section with that name (any case) is reused.
    @MainActor static func addSection(_ name: String, store: BackupStore, auth: AuthStore) async {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines); guard !n.isEmpty else { return }
        _ = await store.edit(auth: auth) { r in
            var a = r["jk_routineSections"]?.array ?? []
            if a.contains(where: { ($0.object?["name"]?.string ?? "").lowercased() == n.lowercased() }) { return }
            let rnd = String(UUID().uuidString.lowercased().filter(\.isLetter).prefix(5))
            a.append(.object(["id": .string("sec\(Int64(Date().timeIntervalSince1970 * 1000))\(rnd)"), "name": .string(n), "order": .null]))
            r["jk_routineSections"] = .array(a)
        }
    }

    /// majorityGroupForRoutine: the group most exercises train; nil on a tie or none.
    static func majorityGroup(_ ids: [String], catalog: (String) -> CatalogExercise) -> String? {
        var counts: [String: Int] = [:]
        for id in ids { let g = LibraryMath.muscleGroup(catalog(id).muscle); if mgroups.contains(g) { counts[g, default: 0] += 1 } }
        let e = counts.sorted { $0.value > $1.value }
        guard let top = e.first else { return nil }
        if e.count > 1 && e[0].value == e[1].value { return nil }
        return top.key
    }

    /// The group a routine files under. Majority group; on a tie the tied group listed first in `mgroups`;
    /// with no tracked-group exercise at all, "Full Body". Never a catch-all "Unsorted".
    @MainActor static func groupLabel(for ids: [String], raw: [String: JSONValue], catalog: ExerciseCatalog?) -> String {
        var counts: [String: Int] = [:]
        for id in ids {
            let m = catalog?.byId(id, raw: raw).muscle ?? ""
            let g = LibraryMath.muscleGroup(m); if mgroups.contains(g) { counts[g, default: 0] += 1 }
        }
        guard let top = counts.values.max() else { return "Full Body" }
        let g = mgroups.first { counts[$0] == top } ?? "legs"
        return sectionLabel[g] ?? "Full Body"
    }

    /// suggestSectionId + findOrCreateSection: the routine's group section, made if missing.
    @MainActor
    static func sectionId(for ids: [String], raw: inout [String: JSONValue], catalog: ExerciseCatalog?) -> String {
        let label = groupLabel(for: ids, raw: raw, catalog: catalog)
        var secs = raw["jk_routineSections"]?.array ?? []
        if let hit = secs.first(where: { ($0["name"]?.string ?? "").lowercased() == label.lowercased() }), let id = hit["id"]?.string { return id }
        let id = "sec\(Int64(Date().timeIntervalSince1970 * 1000))" + String(UUID().uuidString.lowercased().prefix(5))
        secs.append(.object(["id": .string(id), "name": .string(label), "order": .null]))
        raw["jk_routineSections"] = .array(secs)
        return id
    }

    /// saveR(): new routine "r<ms>" or merged into the existing one; section picked or auto-filed.
    @MainActor
    static func save(_ d: RoutineDraft, store: BackupStore, auth: AuthStore, catalog: ExerciseCatalog? = nil) async -> Bool {
        let n = d.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return false }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        return await store.edit(auth: auth) { raw in
            let secId = d.sectionId.isEmpty ? sectionId(for: d.exercises, raw: &raw, catalog: catalog) : d.sectionId
            var rs = raw["jk_routines"]?.array ?? []
            let obj: [String: JSONValue] = ["name": .string(n), "desc": .string(d.desc.trimmingCharacters(in: .whitespacesAndNewlines)),
                                            "exercises": .array(d.exercises.map(JSONValue.string)), "sectionId": .string(secId)]
            if let id = d.id, let i = rs.firstIndex(where: { $0["id"]?.string == id }), var o = rs[i].object {
                for (k, v) in obj { o[k] = v }; BackupMerge.stamp(&o); rs[i] = .object(o)
            } else {
                rs.append(.object(obj.merging(["id": .string("r\(now)"), "updatedAt": .number(BackupMerge.nowMs)]) { a, _ in a }))
            }
            raw["jk_routines"] = .array(rs)
        }
    }
}

/// #crModal: name, description, section, and the exercise list (up / down / replace / delete, add).
struct RoutineEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    @State var draft: RoutineDraft
    @State private var picking: Int? = nil   // -1 = add, else replace that index
    @State private var infoEx: CatalogExercise? = nil   // Flag 12/16: tap a row's picture or name for the exercise page (openExInfo)
    @State private var dragIdx: Int? = nil
    @State private var dragDY: CGFloat = 0
    @State private var rowH: CGFloat = 110
    @State private var saving = false
    @State private var initial: RoutineDraft? = nil
    @State private var newSectionAsk = false
    @State private var newSectionName = ""

    /// findOrCreateSection(): an existing section of that name (any case) is reused, else a new one is saved.
    private func findOrCreateSection(_ raw: String) async {
        let name = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        let secs = (store.backup.raw["jk_routineSections"]?.array ?? []).compactMap(\.object)
        if let hit = secs.first(where: { ($0["name"]?.string ?? "").lowercased() == name.lowercased() })?["id"]?.string { draft.sectionId = hit; return }
        let id = "sec\(Int(Date().timeIntervalSince1970 * 1000))" + String(UUID().uuidString.prefix(5)).lowercased()
        _ = await store.edit(auth: auth) { r in
            var a = r["jk_routineSections"]?.array ?? []
            a.append(.object(["id": .string(id), "name": .string(name), "order": .null]))
            r["jk_routineSections"] = .array(a)
        }
        draft.sectionId = id
    }

    var body: some View {
        let raw = store.backup.raw
        let secs = (raw["jk_routineSections"]?.array ?? []).compactMap(\.object)
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    // D038: labels above the fields, like the PWA's .fg blocks
                    VStack(spacing: 5) {
                        FieldLabel("Routine Name")
                        TextField("e.g. Push Day", text: $draft.name).modifier(JackedFieldStyle(focused: false))
                    }
                    VStack(spacing: 5) {
                        FieldLabel("Description")
                        TextField("e.g. Chest \u{00B7} Shoulders \u{00B7} Triceps", text: $draft.desc).modifier(JackedFieldStyle(focused: false))
                    }
                    VStack(spacing: 5) {
                        FieldLabel("Section")
                        Picker("Section", selection: $draft.sectionId) {
                            Text("Auto-suggest from exercises").tag("")
                            ForEach(Array(secs.enumerated()), id: \.offset) { _, s in Text(s["name"]?.string ?? "").tag(s["id"]?.string ?? "") }
                            Text("+ New section\u{2026}").tag("__new__")
                        }
                        .pickerStyle(.menu).tint(Theme.text).labelsHidden()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 6).padding(.vertical, 4)
                        .background(Theme.bg3, in: RoundedRectangle(cornerRadius: Theme.radius))
                        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.border, lineWidth: 1))
                        .onChange(of: draft.sectionId) { old, new in
                            if new == "__new__" { draft.sectionId = old; newSectionName = ""; newSectionAsk = true }
                        }
                    }
                    BlockTitle(text: "Exercises").padding(.top, 6).padding(.bottom, -6)
                    if draft.exercises.isEmpty { Text("No exercises yet. Tap Add Exercises.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted) }
                    VStack(spacing: 10) {
                    ForEach(Array(draft.exercises.enumerated()), id: \.offset) { i, id in
                        let ex = catalog.byId(id, raw: raw), isDrag = dragIdx == i
                        VStack(spacing: 8) {
                            HStack(spacing: 10) {
                                Button { infoEx = ex } label: {
                                    HStack(spacing: 10) {
                                        LogThumb(url: (ex.custom ? ExPhotoStore.url(ex.id) : nil) ?? ex.image.map { URL(string: ExerciseImages.base + $0) } ?? nil, muscle: ex.muscle)
                                        Text(ex.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(2)
                                            .multilineTextAlignment(.leading)
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                    }
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.hapticPlain).accessibilityHint("Opens the exercise info")
                                // Flag 12/16: press and hold the grip, then drag to reorder (replaces Up / Down).
                                SFIcon("line.3.horizontal", 16).foregroundStyle(Theme.muted)
                                    .frame(width: 44, height: 44).contentShape(Rectangle())
                                    .highPriorityGesture(reorder(i))
                                    .accessibilityLabel("Reorder").accessibilityHint("Press and hold, then drag to move")
                            }
                            HStack(spacing: 6) {
                                Button("Replace") { picking = i }
                                Button("Delete") { draft.exercises.remove(at: i) }.buttonStyle(OutlinedButtonStyle(text: Theme.red, border: Theme.red.opacity(0.6), pressedFill: Theme.red.opacity(0.1), fontSize: Theme.fsButton, vertical: 7))
                            }
                            .buttonStyle(OutlinedButtonStyle(fontSize: Theme.fsButton, vertical: 7))
                        }
                        .padding(.leading, 12).padding(.trailing, 4).padding(.vertical, 10).card(fill: Theme.bg3, radius: Theme.radius)
                        .overlay(RoundedRectangle(cornerRadius: Theme.radius).stroke(Theme.accent, lineWidth: 1).opacity(isDrag ? 1 : 0))
                        .background(GeometryReader { g in Color.clear.onAppear { if i == 0 { rowH = g.size.height } } })
                        .scaleEffect(isDrag ? 1.02 : 1)
                        .shadow(color: .black.opacity(isDrag ? 0.5 : 0), radius: 14, y: 8)
                        .offset(y: isDrag ? dragDY : shift(i))
                        .zIndex(isDrag ? 1 : 0)
                        .animation(isDrag ? nil : .spring(response: 0.28, dampingFraction: 0.82), value: shift(i))
                    }
                    }
                    Button { picking = -1 } label: { Text("+ Add Exercises") }.buttonStyle(OutlinedButtonStyle(text: Theme.accent, border: Theme.accent.opacity(0.5)))
                }
                .padding(.horizontal, 18).padding(.bottom, 30)
            }
            .scrollDismissesKeyboard(.interactively)
            .sheetScreen(draft.isDuplicate ? "Duplicate Routine" : draft.id == nil ? "New Routine" : "Edit Routine") {
                SheetButton(title: "Save", primary: true, disabled: draft.name.trimmingCharacters(in: .whitespaces).isEmpty || saving) {
                    Task { saving = true; _ = await RoutineMath.save(draft, store: store, auth: auth, catalog: catalog); dismiss() }
                }
            }
            .onAppear { if initial == nil { initial = draft } }
            .alert("New section name:", isPresented: $newSectionAsk) {
                TextField("Name", text: $newSectionName)
                Button("Cancel", role: .cancel) {}
                Button("Add") { Task { await findOrCreateSection(newSectionName) } }
            }
            .popup(dirty: initial != nil && initial != draft && !saving)
            .sheet(item: $infoEx) { ExerciseInfoSheet(ex: $0).popup() }
            .sheet(item: Binding(get: { picking.map { PickSlot(i: $0) } }, set: { picking = $0?.i })) { slot in
                ExercisePickerSheet(multi: slot.i < 0, already: draft.exercises,
                                    pickMany: { ids in draft.exercises.append(contentsOf: ids.filter { !draft.exercises.contains($0) }) }) { id in
                    if slot.i < 0 { draft.exercises.append(id) } else if draft.exercises.indices.contains(slot.i) { draft.exercises[slot.i] = id }
                }.popup()
            }
        }.blackNavBar()
        .task { await catalog.load() }
    }

    private struct PickSlot: Identifiable { let i: Int; var id: Int { i } }
    private var dragTarget: Int {
        guard let f = dragIdx else { return 0 }
        return max(0, min(draft.exercises.count - 1, f + Int((dragDY / (rowH + 10)).rounded())))
    }
    private func shift(_ i: Int) -> CGFloat {
        guard let f = dragIdx else { return 0 }
        let t = dragTarget, step = rowH + 10
        if f < i && i <= t { return -step }
        if t <= i && i < f { return step }
        return 0
    }
    /// Long-press the grip (0.2 s) then drag; drop moves the exercise to where it lands.
    private func reorder(_ i: Int) -> some Gesture {
        LongPressGesture(minimumDuration: 0.2)
            .sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .global))
            .onChanged { v in
                if case .second(true, let d) = v {
                    if dragIdx == nil { dragIdx = i; Haptics.light() }
                    dragDY = d?.translation.height ?? 0
                }
            }
            .onEnded { _ in
                guard let from = dragIdx else { return }
                let to = dragTarget
                withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) {
                    if to != from { let e = draft.exercises.remove(at: from); draft.exercises.insert(e, at: to) }
                    dragIdx = nil; dragDY = 0
                }
            }
    }
}

/// The exercise picker for routines (renderAEList, _aeTarget 'routine'). Replace: tap one to pick it.
/// Add (multi): muscle chips, tick several, then the "Add Selected" bar; Close with ticked exercises asks
/// Add / Discard (closeAE); "+ Create new exercise" adds the new one straight to the routine.
struct ExercisePickerSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var catalog: ExerciseCatalog
    var multi = false
    var already: [String] = []
    var pickMany: ([String]) -> Void = { _ in }
    let pick: (String) -> Void
    @State private var q = ""
    @State private var chip: String?
    @State private var selected: [String] = []
    @State private var askClose = false
    @State private var showCreate = false
    var body: some View {
        let shown = LibraryMath.list(catalog.all(custom: store.backup.raw), raw: store.backup.raw, query: q, chip: chip)
        NavigationStack {
            List {
                Section {
                    MuscleChipRow(chip: $chip)
                        .listRowInsets(EdgeInsets(top: 4, leading: 12, bottom: 4, trailing: 12)).listRowBackground(Color.clear)
                }
                if multi {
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
                }
                Section {
                    ForEach(shown) { e in
                        Button {
                            if multi {
                                if let i = selected.firstIndex(of: e.id) { selected.remove(at: i) } else { selected.append(e.id) }
                            } else { pick(e.id); dismiss() }
                        } label: {
                            HStack(spacing: 10) {
                                LogThumb(url: (e.custom ? ExPhotoStore.url(e.id) : nil) ?? e.image.map { URL(string: ExerciseImages.base + $0) } ?? nil, muscle: e.muscle)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(e.name).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                                    Text(LibraryMath.capW(e.muscle)).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted)
                                }
                                Spacer(minLength: 0)
                                if multi {
                                    let on = selected.contains(e.id) || already.contains(e.id)
                                    ZStack {
                                        Circle().strokeBorder(on ? Theme.accent : Theme.border, lineWidth: 1.5)
                                            .background(Circle().fill(on ? Theme.accent : Color.clear))
                                        if on { SFIcon("checkmark", 11).foregroundStyle(Theme.onAccent) }
                                    }
                                    .frame(width: 22, height: 22)
                                    .opacity(already.contains(e.id) ? 0.45 : 1)
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .disabled(multi && already.contains(e.id))
                        .sheetRowCard()
                    }
                }
            }
            .sheetList()
            .listSectionSpacing(.compact)
            .contentMargins(.top, 0, for: .scrollContent)   // flag 12/16: the empty band between search and the muscle chips
            .safeAreaInset(edge: .top, spacing: 0) {
                // Flag 12/16: an opaque strip of the sheet colour around and under the pinned search, so rows vanish under it.
                SearchBox(text: $q, prompt: "Search exercises").padding(.horizontal, 18).padding(.top, 2).padding(.bottom, 10)
                    .frame(maxWidth: .infinity).background(Theme.bg2)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                // #msBar: count of newly ticked exercises + Add Selected.
                if multi && !selected.isEmpty {
                    HStack {
                        Text("\(selected.count) selected").font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text)
                        Spacer()
                        Button { pickMany(selected); dismiss() } label: { Text("Add Selected").font(Theme.body(Theme.fs13, .semibold)) }
                            .buttonStyle(.borderedProminent).tint(Theme.accent).foregroundStyle(Theme.onAccent)
                    }
                    .padding(.horizontal, 18).padding(.vertical, 12)
                    .background(Theme.bg2)
                }
            }
            .sheetScreen(multi ? "Add Exercises" : "Replace Exercise") {
                if !selected.isEmpty { SheetCloseX { askClose = true } }   // swipe is blocked while picks are pending, so the X stays only then
            }
            .choiceConfirm("You checked \(selected.count) exercise\(selected.count == 1 ? "" : "s") but haven't added \(selected.count == 1 ? "it" : "them") yet.", cancel: "Keep choosing",
                           isPresented: $askClose, choices: [
                ChoiceButton(title: "Add \(selected.count) to routine") { pickMany(selected); dismiss() },
                ChoiceButton(title: "Discard", destructive: true) { dismiss() }])
            .interactiveDismissDisabled(!selected.isEmpty)
        }.blackNavBar()
        .sheet(isPresented: $showCreate) {
            CreateExerciseSheet(onCreated: { id in
                Task { @MainActor in pickMany(selected + [id]); dismiss() }
            })
        }
    }
}

/// openQS muscle chips (Mr. Roni flag 12/7: "prompt for what category / muscle group I want to train"; Demo A 12/8).
/// index.html QS_LBLS / primLbl / routineLabels / qsQuickIds. Both go by each lift's MAIN muscle only, so a squat
/// is Legs, not Core or Glutes.
@MainActor
enum QSMath {
    static let lbls: [(String, String)] = [("chest", "Chest"), ("back", "Back"), ("shoulders", "Shoulders"), ("arms", "Arms"),
                                           ("legs", "Legs"), ("glutes", "Glutes"), ("core", "Core")]
    /// primLbl: a lift's main muscle as a Suggested-today label (biceps / triceps = arms), nil outside the 8 groups.
    static func primLbl(_ id: String, catalog: ExerciseCatalog, raw: [String: JSONValue]) -> String? {
        let g = LibraryMath.muscleGroup(catalog.byId(id, raw: raw).muscle)
        return MetricsMath.MGROUPS.contains(g) ? (MetricsMath.SUGNAME[g] ?? g) : nil
    }
    /// routineLabels: label -> share of the routine's lifts. A label counts at 2+ lifts or a third of them.
    static func routineLabels(_ r: [String: JSONValue], catalog: ExerciseCatalog, raw: [String: JSONValue]) -> [String: Double] {
        let ids = (r["exercises"]?.array ?? []).compactMap(\.string)
        guard !ids.isEmpty else { return [:] }
        var n: [String: Int] = [:]
        for id in ids { if let l = primLbl(id, catalog: catalog, raw: raw) { n[l, default: 0] += 1 } }
        var out: [String: Double] = [:]
        for (l, c) in n where c >= 2 || Double(c) / Double(ids.count) >= 1.0 / 3.0 { out[l] = Double(c) / Double(ids.count) }
        return out
    }
    /// qsQuickIds: his 5 most-logged lifts with this main label, most first (ties keep history order).
    static func quickIds(_ l: String, catalog: ExerciseCatalog, raw: [String: JSONValue]) -> [String] {
        var n: [String: Int] = [:], order: [String] = []
        for o in (raw["jk_hist"]?.array ?? []).compactMap(\.object) {
            for ex in (o["exercises"]?.array ?? []).compactMap({ $0.object.map(HEx.init) })
            where !ex.exId.isEmpty && !ex.log.sets.isEmpty && primLbl(ex.exId, catalog: catalog, raw: raw) == l {
                if n[ex.exId] == nil { order.append(ex.exId) }
                n[ex.exId, default: 0] += 1
            }
        }
        return Array(order.enumerated().sorted { n[$0.element]! != n[$1.element]! ? n[$0.element]! > n[$1.element]! : $0.offset < $1.offset }
            .map(\.element).prefix(5))
    }
}

/// #qsModal: empty workout or one of your routines, with muscle-group chips that filter the list (renderQS).
struct StartWorkoutSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: BackupStore
    @EnvironmentObject private var session: WorkoutSession
    @EnvironmentObject private var catalog: ExerciseCatalog
    /// qsFlt: nil = All. Resets on every open (the sheet is rebuilt each time).
    @State private var flt: String?

    var body: some View {
        let raw = store.backup.raw
        // openQS: newest-created routine first.
        let rs = Array((raw["jk_routines"]?.array ?? []).compactMap(\.object).reversed())
        let tags = rs.map { QSMath.routineLabels($0, catalog: catalog, raw: raw) }
        let quick = Dictionary(uniqueKeysWithValues: QSMath.lbls.map { ($0.0, QSMath.quickIds($0.0, catalog: catalog, raw: raw)) })
        // Only groups he can start something for: a routine that trains it, or lifts he has logged for it.
        let avail = QSMath.lbls.filter { l in tags.contains { $0[l.0] != nil } || !(quick[l.0] ?? []).isEmpty }
        let f = avail.contains { $0.0 == flt } ? flt : nil
        ScrollView {
            VStack(spacing: 12) {
                Text("START WORKOUT").font(Theme.heading(Theme.fs24, .extraBold)).foregroundStyle(Theme.text).padding(.top, 22)
                Button { dismiss(); session.startEmpty() } label: { Label("Empty Workout", systemImage: "plus").font(Theme.body(Theme.fs16, .semibold)) }
                    .buttonStyle(AccentButtonStyle())
                if !rs.isEmpty || !avail.isEmpty { BlockTitle(text: "From a routine").padding(.top, 8) }
                if !avail.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            chip(nil, "All", rs.count, on: f == nil)
                            ForEach(avail, id: \.0) { l in chip(l.0, l.1, tags.filter { $0[l.0] != nil }.count, on: f == l.0) }
                        }
                    }
                }
                if let f, let lab = QSMath.lbls.first(where: { $0.0 == f })?.1 {
                    let ids = quick[f] ?? []
                    if !ids.isEmpty {
                        Button {
                            dismiss(); session.start(name: lab, ids: ids, catalog: catalog, raw: raw)
                        } label: {
                            card("Quick \(lab) Workout", "Your \(ids.count) most-logged \(lab.lowercased()) lifts", ids: ids, raw: raw, accent: true)
                        }
                    }
                    let m = rs.indices.filter { tags[$0][f] != nil }
                        .sorted { tags[$0][f]! != tags[$1][f]! ? tags[$0][f]! > tags[$1][f]! : $0 < $1 }
                    if m.isEmpty {
                        Text("No \(lab.lowercased()) routines yet.").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                            .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 8)
                    }
                    ForEach(m, id: \.self) { i in routineButton(rs[i], raw: raw) }
                } else {
                    ForEach(Array(rs.enumerated()), id: \.offset) { _, r in routineButton(r, raw: raw) }
                }
            }
            .padding(.horizontal, 16)
        }
        .background(Theme.bg2.ignoresSafeArea())
    }

    /// qsPick: tapping the active chip goes back to All.
    private func chip(_ l: String?, _ lab: String, _ n: Int, on: Bool) -> some View {
        Button { withAnimation(.easeOut(duration: 0.2)) { flt = (flt == l || l == nil) ? nil : l } } label: {
            HStack(spacing: 4) { Text(lab); Text("\(n)").opacity(0.6) }
        }
        .buttonStyle(ChipButtonStyle(on: on))
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func routineButton(_ r: [String: JSONValue], raw: [String: JSONValue]) -> some View {
        Button {
            dismiss(); session.start(routine: r, catalog: catalog, raw: raw)
        } label: {
            card(r["name"]?.string ?? "Routine", r["desc"]?.string ?? "", ids: (r["exercises"]?.array ?? []).compactMap(\.string), raw: raw, accent: false)
        }
    }

    private func card(_ title: String, _ desc: String, ids: [String], raw: [String: JSONValue], accent: Bool) -> some View {
        let names = ids.map { catalog.byId($0, raw: raw).name }
        return HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(Theme.body(Theme.fs16, .semibold)).foregroundStyle(Theme.text)
                if !desc.isEmpty { Text(desc).font(Theme.body(Theme.fs11)).foregroundStyle(Theme.muted).multilineTextAlignment(.leading) }
                // The first 4 exercises as tags, then "+N".
                if !names.isEmpty {
                    FlowTags(tags: Array(names.prefix(4)) + (names.count > 4 ? ["+\(names.count - 4)"] : [])).padding(.top, 6)
                }
            }
            Spacer()
            SFIcon("play.fill").foregroundStyle(Theme.accent)
        }
        .padding(14).card(fill: Theme.bg3)
        .overlay(RoundedRectangle(cornerRadius: Theme.radiusLarge).stroke(accent ? Theme.accent : Color.clear, lineWidth: 1))
    }
}

/// #routineOrderModal: drag a section to reorder sections, drag a routine to reorder it within its section,
/// "+ Section" adds an empty one. Every move saves straight away, like the web app's drop.
struct RoutineOrderSheet: View {
    @EnvironmentObject private var catalog: ExerciseCatalog
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var store: BackupStore
    @Environment(\.dismiss) private var dismiss
    @State private var adding = false
    @State private var newName = ""

    var body: some View {
        let blocks = RoutineMath.sections(store.backup.raw, catalog: catalog).filter { !$0.id.isEmpty && !$0.id.hasPrefix("auto:") }
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Drag a section's grip to reorder sections. Drag a routine's grip to reorder it within its section.")
                        .font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted)
                    TiltReorderList(items: blocks.map { ReelID(id: $0.id, label: $0.name) }, onMove: { f, t in Task { await RoutineMath.moveSection(from: IndexSet(integer: f), to: t, store: store, auth: auth) } }) { it in
                        Text(it.label.uppercased()).font(Theme.body(Theme.fs13, .semibold)).tracking(0.4).foregroundStyle(Theme.text).lineLimit(1)
                    }
                    ForEach(blocks, id: \.id) { b in
                        SheetSectionTitle(text: b.name)
                        if b.routines.isEmpty { Text("No routines yet").font(Theme.body(Theme.fs13)).foregroundStyle(Theme.muted) }
                        TiltReorderList(items: b.routines.enumerated().map { ReelID(id: String($0.offset), label: $0.element["name"]?.string ?? "") },
                                        onMove: { f, t in Task { await RoutineMath.moveRoutine(in: b, from: IndexSet(integer: f), to: t, store: store, auth: auth) } }) { it in
                            Text(it.label).font(Theme.body(Theme.fs13, .semibold)).foregroundStyle(Theme.text).lineLimit(1)
                        }
                    }
                }.padding(16)
            }
            .background(Theme.bg2)
            .sheetScreen("Reorder") {
                SheetButton(title: "+ Section") { newName = ""; adding = true }
                SheetButton(title: "Done", primary: true) { dismiss() }
            }
            .alert("New section name:", isPresented: $adding) {
                TextField("Section name", text: $newName)
                Button("Add") { let n = newName; Task { await RoutineMath.addSection(n, store: store, auth: auth) } }
                Button("Cancel", role: .cancel) {}
            }
        }.blackNavBar()
        .tint(Theme.accent)
        .preferredColorScheme(.dark)
    }
}

/// Small muted tags that wrap onto as many lines as they need (the PWA's .badge.bm row).
struct FlowTags: View {
    let tags: [String]
    var body: some View {
        WrapLayout(spacing: 4) {
            ForEach(Array(tags.enumerated()), id: \.offset) { _, t in
                Text(t).font(Theme.body(Theme.fs11, .semibold)).foregroundStyle(Theme.text2).lineLimit(1)
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .background(Theme.bg4, in: Capsule())
            }
        }
    }
}

struct WrapLayout: Layout {
    var spacing: CGFloat = 4
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, maxX: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > w { x = 0; y += row + spacing; row = 0 }
            x += s.width + spacing; row = max(row, s.height); maxX = max(maxX, x - spacing)
        }
        return CGSize(width: maxX, height: y + row)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX, y = b.minY, row: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > b.minX && x + s.width > b.maxX { x = b.minX; y += row + spacing; row = 0 }
            v.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(s))
            x += s.width + spacing; row = max(row, s.height)
        }
    }
}
