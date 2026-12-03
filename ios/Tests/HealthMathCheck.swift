// Run on any machine with swiftc (the Mac): ios/Tests/health-check.sh
import Foundation

var fails = 0
func check(_ ok: Bool, _ msg: String) { print((ok ? "PASS " : "FAIL ") + msg); if !ok { fails += 1 } }

@main struct HealthMathCheck {
    static func main() {
        var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "UTC")!
        func at(_ d: Int, _ h: Int, _ m: Int = 0) -> Date { cal.date(from: DateComponents(year: 2026, month: 12, day: d, hour: h, minute: m))! }
        let f = DateFormatter(); f.calendar = cal; f.timeZone = cal.timeZone; f.dateFormat = "yyyy-MM-dd"
        let dk: (Date) -> String = { f.string(from: $0) }
        func ms(_ d: Date) -> Double { d.timeIntervalSince1970 * 1000 }

        // de-dupe: Jacked's own writes and already-imported readings are dropped
        let mine = HealthWeightReading(kg: 80, date: at(3, 9), fromJacked: true)
        let scale = HealthWeightReading(kg: 81.2, date: at(3, 7), fromJacked: false)
        let old = HealthWeightReading(kg: 82, date: at(2, 7), fromJacked: false)
        let junk = HealthWeightReading(kg: 3, date: at(3, 8), fromJacked: false)
        let n = HealthMath.newReadings([mine, scale, old, junk], after: at(2, 12))
        check(n == [scale], "own writes, old readings and nonsense weights are not imported")
        check(HealthMath.newReadings([scale, old], after: nil).count == 2, "no watermark imports everything believable, oldest first")
        check(HealthMath.newReadings([scale, old], after: nil).first == old, "sorted oldest first")

        // newest wins, scale newer than typed
        var log = [BWEntry(d: "2026-12-03", kg: 80, t: ms(at(3, 6)))]
        var r = HealthMath.applyScale([scale], to: log, dayKey: dk)
        check(r.changed && r.log == [BWEntry(d: "2026-12-03", kg: 81.2, t: ms(at(3, 7)))], "scale reading newer than typed weight wins")
        // newest wins, typed newer than scale
        log = [BWEntry(d: "2026-12-03", kg: 80, t: ms(at(3, 20)))]
        r = HealthMath.applyScale([scale], to: log, dayKey: dk)
        check(!r.changed && r.log == log, "typed weight newer than scale reading wins")
        // legacy typed entry without a time loses to a reading that day
        log = [BWEntry(d: "2026-12-03", kg: 80, t: nil)]
        r = HealthMath.applyScale([scale], to: log, dayKey: dk)
        check(r.changed && r.log[0].kg == 81.2, "legacy entry with no time is older than the reading")
        // two readings same day: later wins regardless of input order
        let late = HealthWeightReading(kg: 80.5, date: at(3, 18), fromJacked: false)
        r = HealthMath.applyScale([late, scale], to: [], dayKey: dk)
        check(r.log == [BWEntry(d: "2026-12-03", kg: 80.5, t: ms(at(3, 18)))], "latest reading of the day wins, order independent")
        // new day appended, log sorted
        r = HealthMath.applyScale([old], to: [BWEntry(d: "2026-12-03", kg: 80, t: nil)], dayKey: dk)
        check(r.log.map(\.d) == ["2026-12-02", "2026-12-03"], "earlier day inserted in order")
        // idempotent: re-applying the same reading changes nothing
        let again = HealthMath.applyScale([scale], to: HealthMath.applyScale([scale], to: [], dayKey: dk).log, dayKey: dk)
        check(!again.changed, "applying the same reading twice changes nothing")
        // typed after scale replaces it, then a later scale beats typed
        let t1 = HealthMath.applyTyped(kg: 79, at: at(3, 12), to: [BWEntry(d: "2026-12-03", kg: 81.2, t: ms(at(3, 7)))], dayKey: dk)
        check(t1 == [BWEntry(d: "2026-12-03", kg: 79, t: ms(at(3, 12)))], "typed weight replaces the day's entry and is stamped")
        check(HealthMath.applyScale([late], to: t1, dayKey: dk).log[0].kg == 80.5, "a later scale reading beats the typed weight")

        // units
        check(abs(HealthMath.kg(fromLb: HealthMath.lb(fromKg: 80)) - 80) < 1e-9, "lb/kg round trip")
        check(abs(HealthMath.lb(fromKg: 100) - 220.462) < 1e-9, "100 kg = 220.462 lb")
        // calories
        check(HealthMath.estimateKcal(durationSec: 3600, bodyKg: 80) == 400, "60 min at 80 kg = 400 kcal (MET 5)")
        check(HealthMath.estimateKcal(durationSec: 30, bodyKg: 80) == nil, "under a minute gives no estimate")
        check(HealthMath.estimateKcal(durationSec: 3600, bodyKg: 0) == nil, "no body weight gives no estimate")
        print(fails == 0 ? "ALL PASS" : "\(fails) FAILED")
        exit(fails == 0 ? 0 : 1)
    }
}
