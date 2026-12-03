import Foundation

/// Pure rules for the Apple Health bridge (no HealthKit here, so they can be checked off-device).
/// - which scale readings are new (never our own writes, never ones already imported),
/// - newest-wins between a typed weight and a scale weight on the same day,
/// - the MET-based calorie estimate used when no watch energy is available.

/// One jk_bwlog entry. `t` is when the weight was taken, in epoch ms. Entries typed before
/// Health existed have no `t` and count as older than any reading taken that day.
struct BWEntry: Equatable {
    var d: String
    var kg: Double
    var t: Double?
}

/// A body-mass sample read from Health. `fromJacked` is true when this app wrote it.
struct HealthWeightReading: Equatable, Codable {
    var kg: Double
    var date: Date
    var fromJacked: Bool
}

enum HealthMath {
    /// Same constant the rest of the app uses for lb <-> kg.
    static let lbPerKg = 2.20462
    static func lb(fromKg kg: Double) -> Double { kg * lbPerKg }
    static func kg(fromLb lb: Double) -> Double { lb / lbPerKg }

    /// Readings worth importing: not written by Jacked (de-dupe), newer than the watermark,
    /// a believable human weight, oldest first.
    static func newReadings(_ all: [HealthWeightReading], after watermark: Date?) -> [HealthWeightReading] {
        all.filter { r in
            !r.fromJacked && r.kg >= 20 && r.kg <= 500 && (watermark.map { r.date > $0 } ?? true)
        }.sorted { $0.date < $1.date }
    }

    /// Fold readings into the weight log. For each day, the entry with the newest time wins,
    /// whether it was typed or came from a scale. Returns the sorted log and whether it changed.
    static func applyScale(_ readings: [HealthWeightReading], to log: [BWEntry], dayKey: (Date) -> String) -> (log: [BWEntry], changed: Bool) {
        var out = log
        var changed = false
        for r in readings.sorted(by: { $0.date < $1.date }) {
            let d = dayKey(r.date), t = r.date.timeIntervalSince1970 * 1000
            if let i = out.firstIndex(where: { $0.d == d }) {
                let have = out[i].t ?? -.infinity
                if t > have, out[i].kg != r.kg || out[i].t != t { out[i] = BWEntry(d: d, kg: r.kg, t: t); changed = true }
            } else {
                out.append(BWEntry(d: d, kg: r.kg, t: t)); changed = true
            }
        }
        out.sort { $0.d < $1.d }
        return (out, changed)
    }

    /// A typed weight: replaces that day's entry, stamped with the time it was typed.
    static func applyTyped(kg: Double, at now: Date, to log: [BWEntry], dayKey: (Date) -> String) -> [BWEntry] {
        var out = log
        let d = dayKey(now), e = BWEntry(d: d, kg: kg, t: now.timeIntervalSince1970 * 1000)
        if let i = out.firstIndex(where: { $0.d == d }) { out[i] = e } else { out.append(e) }
        return out.sorted { $0.d < $1.d }
    }

    /// Estimated active energy for a strength workout: MET x kg x hours.
    /// MET 5.0 sits between the Compendium of Physical Activities values for resistance training:
    /// 3.5 (general / light) and 6.0 (vigorous). Nil when there is no body weight to work from.
    static let strengthMET = 5.0
    static func estimateKcal(durationSec: Double, bodyKg: Double) -> Double? {
        guard durationSec >= 60, bodyKg >= 20 else { return nil }
        return (strengthMET * bodyKg * durationSec / 3600).rounded()
    }
}
