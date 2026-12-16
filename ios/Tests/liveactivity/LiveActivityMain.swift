// Logic check for the Live Activity buttons (LiveActivityOps): current set, set N of M, check advances + starts rest,
// +/-5 lb or +/-2.5 kg, +/-1 rep, unit handling, all-done. Run with liveactivity-run.sh (compiled on the Mac).
import Foundation

// Stand-in for Shared/RestActivityAttributes.swift (ActivityKit is iOS-only); keep the fields in step with it.
struct RestActivityAttributes {
    struct ContentState: Hashable {
        var endsAt: Date?; var exercise: String; var setNo: Int; var setCount: Int
        var weightText: String; var repsText: String; var canWeight: Bool; var canReps: Bool; var weightStep: String; var allDone: Bool
        var setsDone: Int = 0
    }
}

var fails = 0
func check(_ ok: Bool, _ what: String) { if !ok { fails += 1; print("FAIL: \(what)") } else { print("ok:   \(what)") } }
func near(_ a: Double, _ b: Double) -> Bool { abs(a - b) < 0.01 }

func workout() -> ActiveWorkout {
    ActiveWorkout(id: "w1", routineId: nil, name: "Push", date: "2026-12-08T00:00:00.000Z", exercises: [
        LogExercise(exId: "bench", name: "Bench Press", sets: [LogSet(weight: 61.2349, reps: 8, pw: 61.2349, pr: 8), LogSet(pw: 61.2349, pr: 8), LogSet()]),
        LogExercise(exId: "plank", name: "Plank", tracking: "duration", sets: [LogSet(weight: 60)]),
        LogExercise(exId: "dip", name: "Dips", tracking: "reps_only", sets: [LogSet(reps: 10)]),
    ], startedAt: 1_000)
}
func rawFor(_ unit: String) -> [String: JSONValue] { ["jk_settings": .object(["wUnit": .string(unit), "restDefault": .number(90), "autoRest": .bool(true)])] }

@main struct LiveActivityMain {
    @MainActor static func main() async {
        let lb = rawFor("lb"), kg = rawFor("kg")
        var a = workout()

        var s = LiveActivityOps.state(for: a, raw: lb)
        check(s.exercise == "Bench Press" && s.setNo == 1 && s.setCount == 3 && s.setsDone == 0, "starts on bench set 1 of 3, no dots filled")
        check(s.weightText == "135 lb" && s.repsText == "8" && s.weightStep == "5", "shows 135 lb x 8, step 5 (lb)")
        check(LiveActivityOps.state(for: a, raw: kg).weightText == "61.2 kg" && LiveActivityOps.state(for: a, raw: kg).weightStep == "2.5", "kg user sees kg, step 2.5")

        check(LiveActivityOps.apply("w+", to: &a, raw: lb), "w+ applies")
        check(near(a.exercises[0].sets[0].weight, 140 / 2.20462), "+5 lb -> 140 lb stored as kg")
        _ = LiveActivityOps.apply("w-", to: &a, raw: lb); _ = LiveActivityOps.apply("w-", to: &a, raw: lb)
        check(near(a.exercises[0].sets[0].weight, 130 / 2.20462), "-5 -5 from 140 -> 130 lb")
        _ = LiveActivityOps.apply("r+", to: &a, raw: lb)
        check(a.exercises[0].sets[0].reps == 9, "+1 rep -> 9")
        _ = LiveActivityOps.apply("r-", to: &a, raw: lb); _ = LiveActivityOps.apply("r-", to: &a, raw: lb)
        check(a.exercises[0].sets[0].reps == 7, "-1 -1 -> 7")
        var k = workout()
        _ = LiveActivityOps.apply("w+", to: &k, raw: kg)
        check(near(k.exercises[0].sets[0].weight, 63.7), "kg: 61.2 + 2.5 = 63.7")
        check(a.exercises[0].sets[1].weight == 0 && a.exercises[0].sets[2].weight == 0, "other sets untouched")

        // Check: done, rest starts, advances to set 2.
        let before = Date().timeIntervalSince1970 * 1000
        check(LiveActivityOps.apply("done", to: &a, raw: lb), "done applies")
        check(a.exercises[0].sets[0].done, "set 1 done")
        check((a.restEndsAt ?? 0) >= before + 89_000 && (a.restEndsAt ?? 0) <= before + 91_000, "rest timer started (90 s)")
        s = LiveActivityOps.state(for: a, raw: lb)
        check(s.setNo == 2 && s.setCount == 3 && s.endsAt != nil, "advances to set 2 of 3 with a rest countdown")
        check(s.setsDone == 1, "progress dots: one set of bench logged fills one dot")
        check(LiveActivityOps.apply("done", to: &a, raw: lb) && near(a.exercises[0].sets[1].weight, 61.2349) && a.exercises[0].sets[1].reps == 8, "set 2 logs last time's set 2 (135 lb x 8), not a copy of set 1 (130 x 7)")

        var n = workout(); let off: [String: JSONValue] = ["jk_settings": .object(["wUnit": .string("lb"), "autoRest": .bool(false)])]
        _ = LiveActivityOps.apply("done", to: &n, raw: off)
        check(n.restEndsAt == nil, "auto rest off -> no timer")

        var h = workout(); for i in 0..<3 { h.exercises[0].sets[i].done = true }
        s = LiveActivityOps.state(for: h, raw: lb)
        check(s.exercise == "Plank" && !s.canWeight && !s.canReps, "hold: check only")
        check(!LiveActivityOps.apply("w+", to: &h, raw: lb), "hold: weight step refused")
        h.exercises[1].sets[0].done = true
        s = LiveActivityOps.state(for: h, raw: lb)
        check(s.exercise == "Dips" && !s.canWeight && s.canReps && s.repsText == "10", "reps-only: reps step only")

        check(!LiveActivityOps.readyToFinish(h) && !LiveActivityOps.apply("finish", to: &h, raw: lb), "mid-workout: finish refused")
        h.exercises[2].sets[0].done = true
        s = LiveActivityOps.state(for: h, raw: lb)
        check(s.allDone && !LiveActivityOps.apply("done", to: &h, raw: lb), "all done: card says so, check does nothing")
        let snap = h
        check(LiveActivityOps.readyToFinish(h) && LiveActivityOps.apply("finish", to: &h, raw: lb) && h == snap, "all done: finish allowed, workout untouched (save is the app's finish)")
        check(!LiveActivityOps.readyToFinish(ActiveWorkout(id: "x", routineId: nil, name: "Empty", date: "2026-12-08T00:00:00.000Z", exercises: [], startedAt: 1)), "no sets: nothing to finish")

        // Full flow with only card buttons: set to set, exercise to exercise, last set to finish. Never a dead end.
        var f = workout(); var seq: [String] = []
        var guardN = 0
        while !LiveActivityOps.readyToFinish(f) && guardN < 20 {
            let st = LiveActivityOps.state(for: f, raw: lb); seq.append("\(st.exercise) \(st.setNo)/\(st.setCount)")
            check(LiveActivityOps.apply("done", to: &f, raw: lb), "flow: check works on \(st.exercise) set \(st.setNo)")
            if f.restEndsAt != nil { _ = LiveActivityOps.apply("r+", to: &f, raw: lb); _ = LiveActivityOps.apply("r-", to: &f, raw: lb) }   // pressing during rest is never refused
            guardN += 1
        }
        check(seq == ["Bench Press 1/3", "Bench Press 2/3", "Bench Press 3/3", "Plank 1/1", "Dips 1/1"], "flow order: \(seq)")
        check(LiveActivityOps.state(for: f, raw: lb).allDone && LiveActivityOps.apply("finish", to: &f, raw: lb), "flow ends on Finish")

        // Prefill: set 2 shows last time's set 2 (history), not a copy of set 1 as just logged; a set with no history
        // falls back to the earlier sets; first set of the next exercise gets its own values.
        var p = workout(); _ = LiveActivityOps.apply("w+", to: &p, raw: lb); _ = LiveActivityOps.apply("done", to: &p, raw: lb)
        s = LiveActivityOps.state(for: p, raw: lb)
        check(s.setNo == 2 && s.weightText == "135 lb" && s.repsText == "8", "prefill: set 2 shows last time's 135 lb x 8, not set 1's 140")
        check(p.exercises[0].sets[1].weight == 0 && p.exercises[0].sets[1].reps == 0, "set 2 left unfilled (no copy written)")
        _ = LiveActivityOps.apply("done", to: &p, raw: lb)
        s = LiveActivityOps.state(for: p, raw: lb)
        check(s.setNo == 3 && s.weightText == "135 lb" && s.repsText == "8", "set 3 has no history: falls back to set 2 as logged")
        _ = LiveActivityOps.apply("done", to: &p, raw: lb)
        s = LiveActivityOps.state(for: p, raw: lb)
        check(s.exercise == "Plank" && s.setNo == 1 && s.setCount == 1 && s.endsAt != nil, "last set done -> next exercise, set counter reset, rest still just a countdown")

        var e = workout(); e.restEndsAt = Date().timeIntervalSince1970 * 1000 - 5000
        check(LiveActivityOps.state(for: e, raw: lb).endsAt == nil, "finished rest -> no countdown")
        // Ordering: the card is told the new state BEFORE the commit runs, and a refused press touches neither.
        var order: [String] = []; var cardW = ""; var commitW = ""
        let w0 = workout()
        let ran = await LiveActivityOps.applyCardFirst("w+", to: w0, raw: lb,
            card: { order.append("card"); cardW = LiveActivityOps.state(for: $0, raw: lb).weightText },
            commit: { order.append("commit"); commitW = LiveActivityOps.state(for: $0, raw: lb).weightText })
        check(ran && order == ["card", "commit"], "card updates before commit: \(order)")
        check(cardW == "140 lb" && commitW == "140 lb", "card and commit see the same new weight")
        order = []
        var fin = workout(); while !LiveActivityOps.readyToFinish(fin) { _ = LiveActivityOps.apply("done", to: &fin, raw: lb) }
        let nothing = await LiveActivityOps.applyCardFirst("done", to: fin, raw: lb,
            card: { _ in order.append("card") }, commit: { _ in order.append("commit") })
        check(!nothing && order.isEmpty, "refused press touches neither card nor commit")
        print(fails == 0 ? "ALL PASS" : "\(fails) FAILED")
        exit(fails == 0 ? 0 : 1)
    }
}
