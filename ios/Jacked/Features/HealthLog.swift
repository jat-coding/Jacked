import Foundation
import HealthKit

/// Apple Health, both ways. Everything is off until Mr. Roni taps Connect Apple Health in My Profile
/// and allows it in the system sheet; each data type then has its own switch.
///
/// Writes: a finished workout (with calories burned), and a typed body weight.
/// Reads: body weight (smart scales write it to Health) and steps.
/// Samples Jacked wrote itself are never read back in (source bundle id + a metadata flag).
/// A denial or any error is swallowed: finishing a workout never waits on Health.
enum HealthLog {
    // MARK: switches (this phone only)
    private static let d = UserDefaults.standard
    private static func flag(_ k: String) -> Bool { d.bool(forKey: "jacked.health." + k) }
    private static func set(_ k: String, _ v: Bool) { d.set(v, forKey: "jacked.health." + k) }
    static var connected: Bool { get { flag("connected") } set { set("connected", newValue) } }
    static var writeWorkouts: Bool { get { d.object(forKey: "jacked.health.writeWorkouts") as? Bool ?? true } set { set("writeWorkouts", newValue) } }
    static var writeWeight: Bool { get { d.object(forKey: "jacked.health.writeWeight") as? Bool ?? true } set { set("writeWeight", newValue) } }
    static var readWeight: Bool { get { d.object(forKey: "jacked.health.readWeight") as? Bool ?? true } set { set("readWeight", newValue) } }
    static var readSteps: Bool { get { d.object(forKey: "jacked.health.readSteps") as? Bool ?? true } set { set("readSteps", newValue) } }
    static var available: Bool { HKHealthStore.isHealthDataAvailable() }

    static let store = HKHealthStore()
    private static let workoutType = HKObjectType.workoutType()
    private static let massType = HKQuantityType(.bodyMass)
    private static let stepType = HKQuantityType(.stepCount)
    private static let energyType = HKQuantityType(.activeEnergyBurned)
    /// Metadata flag on everything Jacked writes; the read side drops samples that carry it.
    static let originKey = "JackedOrigin"
    static let estimateKey = "JackedCaloriesEstimate"

    // MARK: connect
    /// The Connect button. Shows the system sheet (once; later calls are no-ops for the system) and turns Health on.
    @discardableResult
    static func connect() async -> Bool {
        guard available else { return false }
        do { try await store.requestAuthorization(toShare: [workoutType, massType, energyType], read: [massType, stepType, energyType]) }
        catch { return false }
        connected = true
        startWatching()
        return true
    }
    static func disconnect() { connected = false; stopWatching() }

    // MARK: workouts (write)
    /// Fire and forget from finish(): the caller does not await this.
    static func record(id: String, start: Date, end: Date, bodyKg: Double) {
        guard connected, writeWorkouts, available, end.timeIntervalSince(start) >= 1 else { return }
        Task.detached(priority: .utility) {
            let cfg = HKWorkoutConfiguration()
            cfg.activityType = .traditionalStrengthTraining
            cfg.locationType = .indoor
            let b = HKWorkoutBuilder(healthStore: store, configuration: cfg, device: .local())
            do {
                try await b.beginCollection(at: start)
                var meta: [String: Any] = [HKMetadataKeyExternalUUID: id, HKMetadataKeyWorkoutBrandName: "Jacked", originKey: true]
                // Calories: active energy a watch already logged for this window, else the MET estimate (labelled).
                var kcal = await watchEnergy(start: start, end: end)
                var estimated = false
                if kcal <= 0, let e = HealthMath.estimateKcal(durationSec: end.timeIntervalSince(start), bodyKg: bodyKg) { kcal = e; estimated = true }
                if kcal > 0 {
                    var sm: [String: Any] = [originKey: true]
                    if estimated { sm[estimateKey] = true; meta[estimateKey] = true }
                    let s = HKQuantitySample(type: energyType, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: start, end: end, metadata: sm)
                    try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in b.add([s]) { _, e in if let e { c.resume(throwing: e) } else { c.resume() } } }
                }
                try await b.addMetadata(meta)
                try await b.endCollection(at: end)
                _ = try await b.finishWorkout()
            } catch {
                // Denied, locked device, anything: the workout is already saved in Jacked.
            }
        }
    }

    /// Sum of active energy other apps (a watch) wrote for the window; 0 when none or not allowed.
    private static func watchEnergy(start: Date, end: Date) async -> Double {
        await withCheckedContinuation { cont in
            let p = NSCompoundPredicate(andPredicateWithSubpredicates: [
                HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate),
                HKQuery.predicateForObjects(withMetadataKey: originKey).not])
            let q = HKStatisticsQuery(quantityType: energyType, quantitySamplePredicate: p, options: .cumulativeSum) { _, s, _ in
                cont.resume(returning: s?.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? 0)
            }
            store.execute(q)
        }
    }

    // MARK: weight (write)
    static func recordWeight(kg: Double, at date: Date = Date()) {
        guard connected, writeWeight, available, kg > 0 else { return }
        Task.detached(priority: .utility) {
            let s = HKQuantitySample(type: massType, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: kg), start: date, end: date,
                                     metadata: [originKey: true, HKMetadataKeyExternalUUID: "jacked-bw-\(Int(date.timeIntervalSince1970))"])
            try? await store.save(s)
        }
    }

    // MARK: weight (read)
    private static let watermarkKey = "jacked.health.weightWatermark"
    static var watermark: Date? { get { d.object(forKey: watermarkKey) as? Date } set { d.set(newValue, forKey: watermarkKey) } }

    /// At most ONE reading: the newest body-mass sample (last 2 days) that is newer than the watermark and not ours.
    /// No history backfill and no bulk read: Health data stays on the phone, only one weight row can ever sync.
    static func fetchNewWeights() async -> [HealthWeightReading] {
        guard connected, readWeight, available else { return [] }
        let since = max(watermark ?? .distantPast, Date().addingTimeInterval(-2 * 86400))
        let all: [HealthWeightReading] = await withCheckedContinuation { cont in
            let p = HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)
            let q = HKSampleQuery(sampleType: massType, predicate: p, limit: 20, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]) { _, res, _ in
                let mine = Bundle.main.bundleIdentifier
                cont.resume(returning: ((res as? [HKQuantitySample]) ?? []).map { s in
                    let ours = s.sourceRevision.source.bundleIdentifier == mine || (s.metadata?[originKey] as? Bool) == true
                    return HealthWeightReading(kg: s.quantity.doubleValue(for: .gramUnit(with: .kilo)), date: s.startDate, fromJacked: ours)
                })
            }
            store.execute(q)
        }
        return Array(HealthMath.newReadings(all, after: nil).suffix(1))
    }

    // MARK: steps (read)
    /// (today, average of the last 7 full days), nil when off or not allowed.
    static func steps() async -> (today: Int, avg7: Int)? {
        guard connected, readSteps, available else { return nil }
        let cal = Calendar.current, start = cal.startOfDay(for: Date())
        func sum(_ a: Date, _ b: Date) async -> Double {
            await withCheckedContinuation { cont in
                let q = HKStatisticsQuery(quantityType: stepType, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: a, end: b), options: .cumulativeSum) { _, s, _ in
                    cont.resume(returning: s?.sumQuantity()?.doubleValue(for: .count()) ?? 0)
                }
                store.execute(q)
            }
        }
        let t = await sum(start, Date()), w = await sum(cal.date(byAdding: .day, value: -7, to: start)!, start)
        return (Int(t), Int(w / 7))
    }

    // MARK: background delivery
    private static var observer: HKObserverQuery?
    /// Called at launch (when connected) and after connecting. Best effort: iOS decides when to wake the app.
    static func startWatching() {
        guard connected, readWeight, available, observer == nil else { return }
        let q = HKObserverQuery(sampleType: massType, predicate: nil) { _, done, _ in
            NotificationCenter.default.post(name: .jackedHealthChanged, object: nil)
            Task { await HealthSync.shared.syncHeadless(); done() }
        }
        observer = q
        store.execute(q)
        store.enableBackgroundDelivery(for: massType, frequency: .immediate) { _, _ in }
    }
    static func stopWatching() {
        if let q = observer { store.stop(q); observer = nil }
        store.disableBackgroundDelivery(for: massType) { _, _ in }
    }
}

extension NSPredicate {
    var not: NSPredicate { NSCompoundPredicate(notPredicateWithSubpredicate: self) }
}

extension Notification.Name { static let jackedHealthChanged = Notification.Name("jacked.health.changed") }

/// Pulls scale weights into the backup. The live store is attached by the main screen; a background
/// wake with no screen keeps the readings in a pending list on this phone and applies them on next open.
@MainActor
final class HealthSync {
    static let shared = HealthSync()
    private weak var store: BackupStore?
    private weak var auth: AuthStore?
    private let pendingKey = "jacked.health.pendingWeights"
    private var busy = false

    func attach(store: BackupStore, auth: AuthStore) { self.store = store; self.auth = auth }

    private var pending: [HealthWeightReading] {
        get { (UserDefaults.standard.data(forKey: pendingKey).flatMap { try? JSONDecoder().decode([HealthWeightReading].self, from: $0) }) ?? [] }
        set { UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: pendingKey) }
    }

    /// App open / foreground / observer wake.
    func syncHeadless() async { await sync() }

    func sync() async {
        guard HealthLog.connected, HealthLog.readWeight, !busy else { return }
        busy = true; defer { busy = false }
        let fresh = await HealthLog.fetchNewWeights()
        // Single newest reading only (never a queue of history); the pending slot holds at most one.
        var queue = Array(HealthMath.newReadings(pending + fresh, after: HealthLog.watermark).suffix(1))
        // de-dupe the queue itself (same sample seen twice)
        var seen = Set<Double>(); queue = queue.filter { seen.insert($0.date.timeIntervalSince1970 * 1000 + $0.kg).inserted }
        guard !queue.isEmpty else { return }
        guard let store, let auth, store.loadedCode != nil else { pending = queue; return }   // applied on next open
        let readings = queue
        let ok = await store.edit(auth: auth) { raw in
            let r = HealthMath.applyScale(readings, to: BWLog.entries(raw), dayKey: { JackedDate.dayKey($0) })
            guard r.changed else { return }
            BWLog.store(r.log, into: &raw)
        }
        _ = ok
        HealthLog.watermark = readings.map(\.date).max()
        pending = []
    }
}

/// The one place a typed weight lands in the backup (jk_bw + today's jk_bwlog entry, stamped with the time),
/// and goes on to Apple Health when that is connected.
enum BWLog {
    static func entries(_ raw: [String: JSONValue]) -> [BWEntry] {
        (raw["jk_bwlog"]?.array ?? []).compactMap(\.object).map { o in
            BWEntry(d: o["d"]?.string ?? "", kg: jsNum(o["kg"]), t: { if case .number(let n)? = o["t"] { return n }; return nil }())
        }
    }
    static func store(_ log: [BWEntry], into raw: inout [String: JSONValue]) {
        raw["jk_bwlog"] = .array(log.map { e in
            var o: [String: JSONValue] = ["d": .string(e.d), "kg": .number(e.kg)]
            if let t = e.t { o["t"] = .number(t) }
            return .object(o)
        })
        if let last = log.last { raw["jk_bw"] = .number(last.kg) }
    }
    static func setTyped(_ kg: Double, into raw: inout [String: JSONValue], now: Date = Date()) {
        raw["jk_bw"] = .number(kg)
        store(HealthMath.applyTyped(kg: kg, at: now, to: entries(raw), dayKey: { JackedDate.dayKey($0) }), into: &raw)
        raw["jk_bw"] = .number(kg)
    }
}
