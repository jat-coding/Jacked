# WATCH_HANDOFF_SPEC — iPhone starts a workout, the Apple Watch picks it up

For Phil (`fuse-wear/jacked-watchos`). Phone side is built (iOS `Features/WatchHandoff.swift`, hooked in `WorkoutSession.active.didSet`).
The watch code stays in Phil's repo; nothing here moves it.

## What the phone does
Whenever the open workout changes (start, set done, rest timer, finish, discard) it sends, ONLY if a watch is paired AND the
watch app is installed, the same dictionary two ways: `updateApplicationContext` (latest state, delivered even if the watch app is
not running) and `sendMessage` (only when `isReachable`, for an instant reaction). Identical payloads (ignoring `sentAt`) are not resent.

    ["jkLiveWorkout": [
      "v": 1, "status": "active" | "none",
      "id": "w1796...", "name": "Push", "routineId": "r..."(optional),
      "startedAt": <ms epoch>, "startedBy": "phone", "sentAt": <ms epoch>,
      "setsDone": Int, "restEndsAt": <ms epoch>(optional),
      "exercises": [ ["exId","name","sets":Int,"done":Int], ... ] ]]

`status:"none"` = no workout open (finished/discarded): close the live view. `id` is the `jk_hist` id the phone will save on Finish.
The payload is a pointer, not the data: the watch should NOT trust it for sets/weights.

## What the watch must add (smallest correct change)
1. **Embed.** The watch app (`com.inclineinstitute.jacked.watchkitapp`) must be built into the iPhone app's archive (Watch target in
   `ios/Jacked.xcodeproj` or a workspace, "Embed Watch Content"). Without it `isWatchAppInstalled` is false and the phone sends nothing.
   This is the step that needs Mr. Roni's go (see BOARD `## pwa`). Do not ship 0.3.x to external testers before it (Phil's 11-20 request).
2. **Receiver.** In the watch `WCSessionDelegate` implement `session(_:didReceiveApplicationContext:)` and `session(_:didReceiveMessage:)`;
   read `jkLiveWorkout`. Also read `WCSession.default.receivedApplicationContext` on launch (cold start).
3. **On `status:"active"`:** if the watch has no active workout with this `id`, fetch the shared live workout (`live_workouts` row for the
   user's code, WATCH_BRIDGE A17, the same path the watch already uses for Resume) and show it; if the row is missing (phone offline
   or A17 migration not applied) show a "Workout started on iPhone: <name>" card with Open/Dismiss and start a local session with
   `startedAt` = payload `startedAt`. Raise the app with a local notification when the watch app is not in the foreground
   (watchOS cannot be launched from the phone silently; the notification or the Smart Stack / complication is the way in).
4. **On `status:"none"`:** end the mirrored session without saving; the phone saves the history record.
5. Optional later: HKWorkoutSession mirroring (`startMirroringToCompanionDevice`, iOS 17/watchOS 10) for heart rate on the phone; not needed for this goal.

## Not done / open
- 2026-12-15: the native iPhone app DOES write `live_workouts` (A17, `ios/Jacked/Data/LiveSync.swift`), so the row in step 3 exists.
- 2026-12-15: `jacked-watchos` tag `1.0.0` (6e7bee8) has no `WatchConnectivity` code under `JackedWatch/` (no `jkLiveWorkout`, no
  `didReceiveApplicationContext`). Steps 2 to 4 are still to do on the watch side; the phone pin is now Exact Version 1.0.0.
- Not testable without a real paired watch with the embedded app.
