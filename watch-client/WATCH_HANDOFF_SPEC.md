# Phone -> Apple Watch workout hand-off (spec for Phil)

Status 2026-12-02: PHONE side built (iOS `Jacked/Data/WatchLink.swift`, local branch
`ios-watch-handoff-20261202`, not pushed). WATCH side is not built: the watch code lives in
fuse-wear/jacked-watchos and stays there until Mr. Roni says otherwise.

## Why two things are needed
1. The iPhone app must EMBED `com.inclineinstitute.jacked.watchkitapp` (Embed Watch Content build
   phase + the watchOS target in the iPhone project/workspace). Without it `isWatchAppInstalled`
   is false and the phone sends nothing. This is a signing/project change that needs Mr. Roni's go and
   the 0.3.x TestFlight group warning in BOARD (Mom's watch).
2. The watch app must receive the context (below).

The watch is standalone/direct-to-cloud and the active workout is NOT in the cloud blob
(jk_activeWorkout is SYNC_SKIP), so the watch cannot discover a phone workout from the cloud. WCSession is the minimum.

## Wire format (WCSession application context + sendMessage when reachable)
Key `jkActiveWorkout` -> dictionary:
- `v` Int (1), `active` Bool, `sentAt` ms.
- when active: `id` String (phone workout id, "w<ms>"), `name`, `startedAt` ms, `routineId?`,
  `restEndsAt?` ms, `exercises` [{ `exId`, `name`, `tracking`, `sets` Int, `done` Int }].
- when the phone workout ends (finish or discard): `{v:1, active:false}`.
Latest-wins; the phone re-sends on activation, watch-state change and reachability change.

## Watch side (SwiftUI, watchOS 10+)
```swift
final class PhoneLink: NSObject, WCSessionDelegate {
  func activate(){ WCSession.default.delegate = self; WCSession.default.activate() }
  func session(_ s: WCSession, activationDidCompleteWith: WCSessionActivationState, error: Error?) {
    handle(s.receivedApplicationContext) }
  func session(_ s: WCSession, didReceiveApplicationContext c: [String:Any]) { handle(c) }
  func session(_ s: WCSession, didReceiveMessage m: [String:Any]) { handle(m) }
  func handle(_ c: [String:Any]) {
    guard let d = c["jkActiveWorkout"] as? [String:Any], d["v"] as? Int == 1 else { return }
    DispatchQueue.main.async { /* active==true: open/seed the watch workout screen with id,name,exercises
                                  (only if the watch has no workout of its own running);
                                  active==false: close the mirrored one */ } } }
```
Decisions for Phil: (a) a watch app cannot be force-launched by WCSession, so "picks it up" = the
watch app shows the workout the next time it is raised (set `WKApplication` handoff/notification
if a tap-to-open prompt is wanted); (b) true two-way set logging is a bigger change
(HKWorkoutSession mirroring, watchOS 10 `startMirroringToCompanionDevice`) and is NOT in this patch;
(c) if the watch already has its own active workout, keep it and ignore the phone's.
