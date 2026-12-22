// Logic check for the Live Activity buttons (LiveActivityOps): current set, set N of M, check advances + starts rest,
// +/-5 lb or +/-2.5 kg, +/-1 rep, unit handling, all-done. Run with liveactivity-run.sh (compiled on the Mac).
import Foundation

// RestActivityAttributes comes from Shared/RestActivityAttributes.swift itself (its ActivityKit part is iOS-only).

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
        // 12/19: +/- run in the WIDGET process on the card's own state (no app wake). The card's maths must land on
        // exactly what the app's maths would, and the app must take the edit in before its next press.
        for raw in [lb, kg] {
            let unit = raw == lb ? "lb" : "kg"
            for seq in [["w+"], ["w+", "w+", "w+"], ["w-", "w-"], ["r+", "r+"], ["r-"], ["w+", "r-", "w-", "r+", "r+"]] {
                var app = workout(); var card: RestActivityAttributes.ContentState? = LiveActivityOps.state(for: app, raw: raw)
                for act in seq { _ = LiveActivityOps.apply(act, to: &app, raw: raw); card = card?.stepped(act) }
                let want = LiveActivityOps.state(for: app, raw: raw)
                check(card?.weightText == want.weightText && card?.repsText == want.repsText && card?.cardEdit == true,
                      "\(unit) \(seq): card in widget shows \(card?.weightText ?? "nil") x \(card?.repsText ?? "nil"), app maths \(want.weightText) x \(want.repsText)")
                // Adopt into the untouched workout: same numbers as the app path, and the card's state round-trips.
                let took = card.flatMap { LiveActivityOps.adopt($0, into: workout(), raw: raw) }
                let got = took.map { LiveActivityOps.state(for: $0, raw: raw) }
                check(got?.weightText == want.weightText && got?.repsText == want.repsText, "\(unit) \(seq): app takes the card edit in -> \(got?.weightText ?? "nil") x \(got?.repsText ?? "nil")")
            }
        }
        // 12/21 optimistic paint (build 48 video): the app steps the card's own state first thing, with the haptic. It must
        // land on exactly the state the full press would draw (so that draw is skipped, not flashed) and carry no edit mark.
        for raw in [lb, kg] {
            for seq in [["w+"], ["w+", "w+", "w+"], ["w-"], ["r+", "r+"], ["w+", "r-", "w-", "r+"]] {
                var app = workout(); var card: RestActivityAttributes.ContentState? = LiveActivityOps.state(for: app, raw: raw)
                for act in seq { _ = LiveActivityOps.apply(act, to: &app, raw: raw); card = card?.stepped(act, mark: false) }
                check(card == LiveActivityOps.state(for: app, raw: raw), "optimistic paint \(seq) (\(raw == lb ? "lb" : "kg")): painted card == app's full state, no edit mark")
            }
        }
        var floor0 = LiveActivityOps.state(for: workout(), raw: lb)
        for _ in 0..<40 { floor0 = floor0.stepped("w-") ?? floor0 }
        check(floor0.weightText == "0 lb" && floor0.wDisp == 0, "card weight never goes below 0")
        // A suggestion the card did not touch stays a suggestion: r+ only on set 2 (weight 0 = suggested) keeps weight 0.
        var s2 = workout(); _ = LiveActivityOps.apply("done", to: &s2, raw: lb)
        let s2card = LiveActivityOps.state(for: s2, raw: lb).stepped("r+")!
        let s2took = LiveActivityOps.adopt(s2card, into: s2, raw: lb)!
        check(s2took.exercises[0].sets[1].weight == 0 && s2took.exercises[0].sets[1].reps == 9, "only the stepped field is written (weight stays suggested, reps 9)")
        // A card edit for another set (the app moved on) is never written into the new set.
        var moved = workout(); _ = LiveActivityOps.apply("done", to: &moved, raw: lb)
        check(LiveActivityOps.adopt(LiveActivityOps.state(for: workout(), raw: lb).stepped("w+")!, into: moved, raw: lb) == nil, "edit for an older set is dropped, not written into the next set")
        check(LiveActivityOps.adopt(LiveActivityOps.state(for: workout(), raw: lb), into: workout(), raw: lb) == nil, "no edit mark -> nothing to adopt")
        // Holds and distance keep the app path (no raw numbers on the card).
        var hold = workout(); for _ in 0..<3 { _ = LiveActivityOps.apply("done", to: &hold, raw: lb) }
        let hs = LiveActivityOps.state(for: hold, raw: lb)
        check(hs.exercise == "Plank" && hs.wDisp == nil && hs.stepped("w+") == nil, "hold set: card stepping refused, goes through the app")
        // Ordering: widget + + -> app check press adopts first, so the logged set is 145 lb, not 135.
        var ordered = workout(); var c = LiveActivityOps.state(for: ordered, raw: lb).stepped("w+")!.stepped("w+")!
        if let t = LiveActivityOps.adopt(c, into: ordered, raw: lb) { ordered = t }
        _ = LiveActivityOps.apply("done", to: &ordered, raw: lb)
        check(ordered.exercises[0].sets[0].done && abs(ordered.exercises[0].sets[0].weight * 2.20462 - 145) < 0.05, "card + + then check logs 145 lb")
        c = LiveActivityOps.state(for: ordered, raw: lb)
        check(c.cardEdit == nil && c.setNo == 2, "after the check the card is the app's again (no edit mark), set 2")
        // Codable round trip of the new fields (the widget reads what the app encoded, and back).
        let enc = try! JSONEncoder().encode(LiveActivityOps.state(for: workout(), raw: lb).stepped("w+")!)
        let dec = try! JSONDecoder().decode(RestActivityAttributes.ContentState.self, from: enc)
        check(dec.wDisp == 140 && dec.cardEdit == true && dec.setKey == "w1|0|0", "new card fields survive encode/decode")
        // Set-done animation (12/19): timing fits the Live Activity limits and the beats come in the approved order.
        check(SetDoneFX.sweep <= 2.0 && SetDoneFX.splashEnd <= 2.0 && SetDoneFX.splashDelay + SetDoneFX.dotSettle <= 2.0,
              "set-done animation: every beat ends inside the 2 s Live Activity limit")
        check(SetDoneFX.splashDelay >= SetDoneFX.fillIn - 0.001, "set-done animation: the box is full teal (check covered) before the splash")
        check(SetDoneFX.wipeOut >= SetDoneFX.splashEnd, "set-done animation: the box stays teal until the splash is over, then goes back to black")
        check(near(SetDoneFX.fillIn, 0.45) && near(SetDoneFX.wipeOut, 1.35), "set-done animation: 0.45 s fill, held to 1.35 s, black again at 1.8 s")
        var fx = workout(); let k0 = LiveActivityOps.state(for: fx, raw: lb).fxKey
        let kStep = LiveActivityOps.state(for: fx, raw: lb).stepped("w+")!.stepped("r+")!.fxKey
        check(kStep == k0, "set-done animation: +/- presses on the card do not set it off")
        _ = LiveActivityOps.apply("w+", to: &fx, raw: lb)
        check(LiveActivityOps.state(for: fx, raw: lb).fxKey == k0, "set-done animation: a +/- press through the app does not set it off")
        _ = LiveActivityOps.apply("done", to: &fx, raw: lb)
        let k1 = LiveActivityOps.state(for: fx, raw: lb).fxKey
        check(k1 != k0, "set-done animation: logging a set plays it")
        _ = LiveActivityOps.apply("done", to: &fx, raw: lb); _ = LiveActivityOps.apply("done", to: &fx, raw: lb)
        let k3 = LiveActivityOps.state(for: fx, raw: lb)
        check(k3.fxKey != k1 && k3.exercise != "Bench Press", "set-done animation: logging the last set of an exercise plays it too")
        // Check lock (Mr. Roni 12/21): one press per set, locked until the next set landed + the whole animation, capped.
        var lk = CheckLock(); let t0 = Date(timeIntervalSince1970: 1_000_000)
        let tok = lk.press(t0)
        check(tok != nil, "check lock: first press is taken")
        check(lk.press(t0.addingTimeInterval(0.1)) == nil && lk.press(t0.addingTimeInterval(0.5)) == nil, "check lock: repeat presses before the next set lands are ignored")
        let landAt = t0.addingTimeInterval(0.7)
        let unlockAt = lk.landed(tok!, landAt)
        check(unlockAt.map { near($0.timeIntervalSince(landAt), SetDoneFX.sweep + 0.2) } == true && CheckLock.hold >= SetDoneFX.sweep,
              "check lock: stays locked for the whole set-done animation after the next set lands")
        check(lk.press(landAt.addingTimeInterval(SetDoneFX.sweep - 0.1)) == nil, "check lock: a press during the animation is ignored")
        check(lk.release(tok!) && !lk.isLocked(landAt.addingTimeInterval(SetDoneFX.sweep + 0.2)), "check lock: unlocks after the animation")
        let tok2 = lk.press(landAt.addingTimeInterval(SetDoneFX.sweep + 0.3))
        check(tok2 != nil && tok2 != tok, "check lock: pressable again for the next set")
        check(!lk.release(tok!) && lk.isLocked(landAt.addingTimeInterval(SetDoneFX.sweep + 0.4)), "check lock: an older press cannot unlock a newer one")
        var stuck = CheckLock(); _ = stuck.press(t0)   // card update never lands, no release
        check(stuck.isLocked(t0.addingTimeInterval(CheckLock.cap - 0.1)) && !stuck.isLocked(t0.addingTimeInterval(CheckLock.cap)) && stuck.press(t0.addingTimeInterval(CheckLock.cap)) != nil,
              "check lock: safety cap, never locked longer than \(CheckLock.cap) s even with no unlock")
        var slow = CheckLock(); let ts = slow.press(t0)!
        check(slow.landed(ts, t0.addingTimeInterval(CheckLock.cap - 0.5)).map { $0 <= t0.addingTimeInterval(CheckLock.cap) } == true, "check lock: a slow landing never pushes the lock past the cap")
        var lockedState = LiveActivityOps.state(for: workout(), raw: lb); lockedState.checkLocked = true
        let lockedDec = try! JSONDecoder().decode(RestActivityAttributes.ContentState.self, from: try! JSONEncoder().encode(lockedState))
        check(lockedDec.checkLocked == true && lockedState != LiveActivityOps.state(for: workout(), raw: lb) && lockedState.fxKey == LiveActivityOps.state(for: workout(), raw: lb).fxKey,
              "check lock: card flag round-trips, unlock is a real card update, and it does not replay the animation")
        check(lockedState.stepped("w+")?.checkLocked == true, "check lock: a +/- on the card while locked keeps the check locked")
        // Measured: time for the press maths in each process (no ActivityKit / wake, that needs a phone).
        let iters = 20_000
        var t = DispatchTime.now().uptimeNanoseconds
        var st = LiveActivityOps.state(for: workout(), raw: lb)
        for i in 0..<iters { st = st.stepped(i % 2 == 0 ? "w+" : "w-") ?? st }
        let widgetUs = Double(DispatchTime.now().uptimeNanoseconds - t) / Double(iters) / 1000
        t = DispatchTime.now().uptimeNanoseconds
        var aw = workout()
        for i in 0..<iters { _ = LiveActivityOps.apply(i % 2 == 0 ? "w+" : "w-", to: &aw, raw: lb); _ = LiveActivityOps.state(for: aw, raw: lb) }
        let appUs = Double(DispatchTime.now().uptimeNanoseconds - t) / Double(iters) / 1000
        print(String(format: "measured: card step in widget %.2f us/press, app apply+state %.2f us/press", widgetUs, appUs))
        print(fails == 0 ? "ALL PASS" : "\(fails) FAILED")
        exit(fails == 0 ? 0 : 1)
    }
}
