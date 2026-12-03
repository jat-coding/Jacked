import Foundation
var a = ActiveWorkout(id:"w1", routineId:"r1", name:"Push", date:"x", exercises:[LogExercise(exId:"bench", name:"Bench", sets:[LogSet(done:true), LogSet()])], startedAt: 5, restEndsAt: 9)
let p = WatchPayload.make(a, now: 1)[WatchPayload.key] as! [String:Any]
assert(p["active"] as? Bool == true && p["name"] as? String == "Push" && p["restEndsAt"] as? Double == 9)
let e = (p["exercises"] as! [[String:Any]])[0]; assert(e["sets"] as? Int == 2 && e["done"] as? Int == 1)
let n = WatchPayload.make(nil, now: 1)[WatchPayload.key] as! [String:Any]; assert(n["active"] as? Bool == false)
print("watch payload ok")
