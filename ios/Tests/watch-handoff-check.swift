// Linux check of the phone->watch payload (no WatchConnectivity needed). Run: Tests/watch-handoff-check.sh
import Foundation
@main struct Check {
    static func main() {
        var a = ActiveWorkout(id: "w1", routineId: "r1", name: "Push", date: "x",
                              exercises: [LogExercise(exId: "bench", name: "Bench", sets: [LogSet(done: true), LogSet()])], startedAt: 1000)
        let p = WatchHandoffPayload.make(a, nowMs: 5)
        let d = p[WatchHandoffPayload.key] as! [String: Any]
        precondition(d["status"] as? String == "active" && d["id"] as? String == "w1" && d["routineId"] as? String == "r1")
        precondition((d["exercises"] as! [[String: Any]]).count == 1)
        precondition(!WatchHandoffPayload.differs(p, WatchHandoffPayload.make(a, nowMs: 99)), "sentAt alone must not resend")
        a.restEndsAt = 7
        precondition(WatchHandoffPayload.differs(p, WatchHandoffPayload.make(a, nowMs: 5)), "rest change must resend")
        let n = WatchHandoffPayload.make(nil, nowMs: 5)[WatchHandoffPayload.key] as! [String: Any]
        precondition(n["status"] as? String == "none")
        precondition(JSONSerialization.isValidJSONObject(p), "payload must be plist/JSON-safe")
        print("watch-handoff-check OK")
    }
}
