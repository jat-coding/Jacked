import Foundation

/// Every exercise the add-exercise picker can offer, in the PWA's allEx() order: custom
/// (`jk_cex`), built-in machines and runs, exercise-db, warm-ups. exercise-db comes from
/// Jacked's own Storage bucket (DB_URL) and is cached on the phone so the picker works offline.
@MainActor
final class ExerciseCatalog: ObservableObject {
    @Published private(set) var db: [CatalogExercise] = [] { didSet { dbVersion &+= 1 } }
    private var dbVersion = 0
    /// all(custom:) memo. The merged list (~900 structs: custom + built-ins + exercise-db, renames/overrides applied)
    /// was rebuilt on EVERY call, and byId() calls it once per lookup, from per-row view bodies on every tab. It only
    /// changes when the db or one of the three raw keys it reads changes, so the list and an id index are kept.
    private struct Memo { var ver: Int; var cex: JSONValue?; var ren: JSONValue?; var ovs: JSONValue?
        var list: [CatalogExercise]; var index: [String: Int] }
    private var memo: Memo?
    private func current(_ raw: [String: JSONValue]) -> Memo {
        let (c, r, o) = (raw["jk_cex"], raw["jk_exRename"], raw["jk_exOverride"])
        if let m = memo, m.ver == dbVersion, m.cex == c, m.ren == r, m.ovs == o { return m }
        let list = Self.all(db: db, custom: raw)
        var idx: [String: Int] = [:]; idx.reserveCapacity(list.count)
        for (i, e) in list.enumerated() where idx[e.id] == nil { idx[e.id] = i }   // first match wins, like first(where:)
        let m = Memo(ver: dbVersion, cex: c, ren: r, ovs: o, list: list, index: idx)
        memo = m; return m
    }

    private static let dbURL = URL(string: ExerciseImages.base + "exercises.json")!
    private nonisolated static let excludedCats: Set<String> = ["stretching", "plyometrics", "cardio", "olympic weightlifting"]
    private nonisolated static var cacheURL: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("exercises.json")
    }

    func load() async {
        // Disk read + JSON decode + the regex cleanup of ~900 names run off the main thread (was ~50 main-thread samples).
        if db.isEmpty {
            let cached = await Task.detached(priority: .userInitiated) { () -> [CatalogExercise] in
                guard let d = try? Data(contentsOf: Self.cacheURL) else { return [] }
                return Self.parse(d)
            }.value
            if db.isEmpty, !cached.isEmpty { db = cached }
        }
        guard let (d, r) = try? await URLSession.shared.data(from: Self.dbURL),
              (r as? HTTPURLResponse)?.statusCode == 200 else { return }
        let parsed = await Task.detached(priority: .userInitiated) { Self.parse(d) }.value
        if !parsed.isEmpty {
            if parsed != db { db = parsed }   // an identical download must not republish to every screen
            Task.detached(priority: .utility) { try? d.write(to: Self.cacheURL, options: .atomic) }
        }
    }

    func all(custom raw: [String: JSONValue]) -> [CatalogExercise] { current(raw).list }

    nonisolated static func all(db: [CatalogExercise], custom raw: [String: JSONValue]) -> [CatalogExercise] {
        let renames = raw["jk_exRename"]?.object ?? [:]
        let ovs = raw["jk_exOverride"]?.object ?? [:]
        // byId(): a renamed exercise shows the new name; a built-in's edit (jk_exOverride) sets equip / category / assist.
        let rn: (CatalogExercise) -> CatalogExercise = { var e = $0; if let n = renames[e.id]?.string { e.name = n }
            if !e.custom, let o = ovs[e.id]?.object {
                if let m = o["muscle"]?.string, !m.isEmpty { e.muscle = m }
                if let q = o["equip"]?.string, !q.isEmpty { e.equip = q }
                if let c = o["category"]?.string, !c.isEmpty { e.category = c }
                if let a = o["assist"]?.bool { e.assist = a }
            }
            return e }
        let cust = (raw["jk_cex"]?.array ?? []).compactMap { $0.object }.compactMap { o -> CatalogExercise? in
            guard let id = o["id"]?.string else { return nil }
            return CatalogExercise(id: id, name: o["name"]?.string ?? id, muscle: o["muscle"]?.string ?? "", equip: o["equip"]?.string ?? "",
                                   tracking: o["tracking"]?.string ?? "weight_reps", assist: o["assist"]?.truthy ?? false, image: nil, custom: true,
                                   category: o["category"]?.string ?? "")
        }
        let warm = PWATables.builtIns.filter { $0.id.hasPrefix("wu_") }.map { e -> CatalogExercise in var e = e; e.category = "warmup"; return e }
        // allEx(): only the built-in runs carry a category ("cardio"); exercise-db rows are listed without one.
        let rest = PWATables.builtIns.filter { !$0.id.hasPrefix("wu_") }
            .map { e -> CatalogExercise in var e = e; if e.tracking == "distance" { e.category = "cardio" } else if e.id.hasPrefix("bi_") { e.category = "strength" }; return e }
        return (cust + rest + db + warm).map(rn)
    }

    /// byId(): custom first, then built-ins, then exercise-db, else the humanised id.
    func byId(_ id: String, raw: [String: JSONValue]) -> CatalogExercise {
        let m = current(raw)
        return m.index[id].map { m.list[$0] } ?? Self.missing(id, raw: raw)
    }

    /// index.html byId() fallback for an id missing from the library (a custom exercise deleted or never synced here,
    /// flag f1797717929: Chest 2 showed cex1792882781190): the newest name it was logged under in jk_hist (renames
    /// still win), else "Custom exercise" for a cex id, else the humanised slug.
    nonisolated static func missing(_ id: String, raw: [String: JSONValue]) -> CatalogExercise {
        let hist = raw["jk_hist"]?.array ?? []
        for w in hist.reversed() {
            for e in (w.object?["exercises"]?.array ?? []).reversed() {
                guard let o = e.object, o["exId"]?.string == id, let n = o["name"]?.string,
                      !n.trimmingCharacters(in: .whitespaces).isEmpty, n != id else { continue }
                return CatalogExercise(id: id, name: raw["jk_exRename"]?.object?[id]?.string ?? n,
                                       muscle: o["muscle"]?.string ?? "", equip: o["equip"]?.string ?? "",
                                       tracking: o["tracking"]?.string ?? "weight_reps", assist: o["assist"]?.truthy ?? false,
                                       image: nil, custom: false)
            }
        }
        let base = id.range(of: #"^cex\d"#, options: .regularExpression) != nil ? "Custom exercise"
            : id.replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ")
        return CatalogExercise(id: id, name: raw["jk_exRename"]?.object?[id]?.string ?? base,
                               muscle: "", equip: "", tracking: "weight_reps", assist: false, image: nil, custom: false)
    }

    private struct DBRow: Decodable {
        let id: String?; let name: String?; let equipment: String?; let category: String?
        let primaryMuscles: [String]?; let images: [String]?; let instructions: [String]?
        let mechanic: String?; let secondaryMuscles: [String]?
    }

    nonisolated static func parse(_ d: Data) -> [CatalogExercise] {
        guard let rows = try? JSONDecoder().decode([DBRow].self, from: d) else { return [] }
        let idOK = try! NSRegularExpression(pattern: #"^[A-Za-z0-9_-]+$"#)
        return rows.compactMap { r in
            guard let id = r.id, idOK.firstMatch(in: id, range: NSRange(id.startIndex..., in: id)) != nil,
                  !excludedCats.contains((r.category ?? "").lowercased()) else { return nil }
            let m = (r.primaryMuscles?.first ?? "").lowercased()
            return CatalogExercise(id: id, name: prettyDB(r.name ?? id, r.equipment ?? ""), muscle: m == "abdominals" ? "core" : m,
                                   equip: PWATables.EQUIP_FIX[id] ?? r.equipment ?? "",
                                   tracking: PWATables.TIMED_HOLDS.contains(id) ? "duration" : "weight_reps",
                                   assist: false, image: r.images?.first, custom: false,
                                   images: r.images ?? [], instructions: r.instructions ?? [],
                                   mechanic: PWATables.MECH_FIX[id] ?? r.mechanic ?? "", secondary: r.secondaryMuscles ?? [], dbEquip: r.equipment ?? "", dbName: r.name ?? "")
        }
    }

    /// prettyDB: "Movement (equipment, detail)", display only.
    nonisolated static func prettyDB(_ name: String, _ equip: String) -> String {
        guard !name.isEmpty else { return name }
        var base = name, detail = ""
        let dash = base.components(separatedBy: try! NSRegularExpression(pattern: #"\s+-\s+"#))
        if dash.count > 1 {
            base = dash[0]
            detail = dash.dropFirst().joined(separator: " ").lowercased()
                .replacingOccurrences(of: #"\bwith\b"#, with: "", options: .regularExpression)
                .replacingOccurrences(of: #"\bmedium\b"#, with: "med", options: .regularExpression)
                .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
                .trimmingCharacters(in: .whitespaces)
        }
        let tag = PWATables.EQUIP_TAG[equip.lowercased()] ?? ""
        let drop: Set<String> = ["barbell", "dumbbell", "cable", "machine", "band", "bands", "kettlebell", "kettlebells", "e-z", "ez"]
        let words: (String) -> [String] = { $0.split(whereSeparator: \.isWhitespace).map(String.init) }
        if !tag.isEmpty { base = words(base).filter { !drop.contains($0.lowercased()) }.joined(separator: " ") }
        if !detail.isEmpty { detail = words(detail).filter { !drop.contains($0.lowercased()) }.joined(separator: " ") }
        if base.isEmpty { base = name }
        var paren = words([tag, detail].filter { !$0.isEmpty }.joined(separator: ", ")).prefix(3).joined(separator: " ")
        if paren.hasSuffix(",") { paren.removeLast() }
        return paren.isEmpty ? base : "\(base) (\(paren))"
    }
}

private extension String {
    func components(separatedBy re: NSRegularExpression) -> [String] {
        var out: [String] = [], last = startIndex
        for m in re.matches(in: self, range: NSRange(startIndex..., in: self)) {
            guard let r = Range(m.range, in: self) else { continue }
            out.append(String(self[last..<r.lowerBound])); last = r.upperBound
        }
        out.append(String(self[last...]))
        return out
    }
}
