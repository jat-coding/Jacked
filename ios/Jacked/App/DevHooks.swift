import ActivityKit
import Foundation

/// DEBUG-only hooks so the simulator can be driven over SSH (no keyboard there):
///   SIMCTL_CHILD_JACKED_DEV_USER / _PASS  sign in as the throwaway TEST account on launch
///   SIMCTL_CHILD_JACKED_DEV_TAB           routines | library | home | metrics | friends
///   SIMCTL_CHILD_JACKED_DEV_OPEN          day:<YYYY-MM-DD|today> | workout:<index from newest> | profile | ex:<exId>
///   SIMCTL_CHILD_JACKED_DEV_SEARCH        text typed into the Library search
///   SIMCTL_CHILD_JACKED_DEV_RENAME        <index from newest>|<new name>: rename through the real
///                                         save path (merge + compare-and-swap), then open it
///   SIMCTL_CHILD_JACKED_DEV_CAS_DELAY     seconds to wait between the pre-write read and the
///                                         conditional write, so a test can land a write from
///                                         "another device" in that gap and prove the retry
///   SIMCTL_CHILD_JACKED_DEV_LOG           <exId>=<lb>x<reps>,<lb>x<reps>;<exId>=...: start a workout and
///                                         log those sets through the same calls the buttons make
///   SIMCTL_CHILD_JACKED_DEV_ROUTINE       start the LOG workout from the routine with this name
///   SIMCTL_CHILD_JACKED_DEV_LOGDAY        YYYY-MM-DD: start the LOG workout dated to that past day
///   SIMCTL_CHILD_JACKED_DEV_SUPERSET      <i>,<j>: pair those two exercises of the LOG workout
///   SIMCTL_CHILD_JACKED_DEV_NOTE          <exId>|<text>: save an exercise note through the real save path
///   SIMCTL_CHILD_JACKED_DEV_DURUNIT       sec|min|hr for every hold in the LOG workout
///   SIMCTL_CHILD_JACKED_DEV_FAV           <exId>: toggle that exercise's favourite through the real save path
///   SIMCTL_CHILD_JACKED_DEV_CREATEEX      <name>: create a custom exercise (Biceps, cable) through the real save path
///   SIMCTL_CHILD_JACKED_DEV_NEWROUTINE    <name>|<exId>,<exId>: save a new routine through saveR's path
///   SIMCTL_CHILD_JACKED_DEV_ADDPROGRAM    <index>: "+ Add to Routines" on that Trusted Program
///   SIMCTL_CHILD_JACKED_DEV_WEIGHT        <kg>: log today's body weight from Metrics through the real save path
///   SIMCTL_CHILD_JACKED_DEV_HIDECARD      <card id>: hide / show that Metrics card through the real save path
///   (OPEN also takes recap:<YYYY-MM>, card:<card id>, ach and badge:<badge name> on the Metrics tab)
///   SIMCTL_CHILD_JACKED_DEV_CMP           <volume|prs|workouts|streak|consistency|badges>|<month|all>: the Leaderboards filter
///   SIMCTL_CHILD_JACKED_DEV_CB            <code>: toggle that friend's close-buddy star through the real save path
///   SIMCTL_CHILD_JACKED_DEV_ACCEPT        <code>: accept that person's friend request (real call)
///   SIMCTL_CHILD_JACKED_DEV_RMFRIEND      <code>: remove / decline / cancel with that person (real call)
///   SIMCTL_CHILD_JACKED_DEV_ADDFRIEND     <username>: open Add Friend prefilled; with ADDFRIEND_SEND=1 also tap Add Friend
///   SIMCTL_CHILD_JACKED_DEV_COPY          1: with OPEN=friend:<code>/<i>, tap Save to my routines (saves the copy as a routine)
///   (OPEN also takes friend:<code|me>, friend:<code>/<workout index> and friend:<code>/badges on the Friends tab)
///   SIMCTL_CHILD_JACKED_DEV_SUGGEST       <label>|pick|dismiss: tap that row's Start on Home's Suggested today
///                                         card (pick = the trusted pick), or its dismiss button
///   SIMCTL_CHILD_JACKED_DEV_SECTION       collapse:<name> | rename:<name>|<new name>: on the Routines tab, through the real save path
///   SIMCTL_CHILD_JACKED_DEV_RESETPR       <exId>: with OPEN=ex:<exId>, Reset PR through the real save path
///   SIMCTL_CHILD_JACKED_DEV_EDITEX        <exId>|<name>|<equip>|<notes>: with OPEN=ex:<exId>, save an exercise edit through the real save path
///   SIMCTL_CHILD_JACKED_DEV_EXPHOTO       <exId>: with OPEN=ex:<exId>, store a generated photo for that custom exercise (local only)
///   SIMCTL_CHILD_JACKED_DEV_PROFILE       with OPEN=profile: <field>=<value>,... (name, unit, rest, repMin, repMax, autoRest,
///                                         sex, bw, birthday) then Save Profile through the real save path; tab=body only switches tab
///                                         username=<new> also changes the username (rename_profile, real call);
///                                         photo=<letters> uploads a generated picture, photo=remove deletes it (no Save)
///   SIMCTL_CHILD_JACKED_DEV_DELETEACCT    with OPEN=profile: open Delete Account and type this; "confirm" types the right
///                                         username and taps Delete (the server call is not live: nothing is deleted)
///   SIMCTL_CHILD_JACKED_DEV_IMPORT        with OPEN=profile: import this file (a path on the Mac) through Import's real path;
///                                         a backup's replace confirm is answered OK
///   SIMCTL_CHILD_JACKED_DEV_IMPORT_UNIT   lb | kg: the answer when a CSV doesn't say its weight unit (unset = cancel)
///   SIMCTL_CHILD_JACKED_DEV_TIERXP        with OPEN=badge:<name>: open these rows' logged-set lines (bronze,silver,gold,all)
///   SIMCTL_CHILD_JACKED_DEV_BADGESTART    1: with OPEN=badge:<name>, tap the badge page's start button (never finished, never saved)
///   SIMCTL_CHILD_JACKED_DEV_SAVEROUTINE   <name>: with OPEN=workout:<i>, Save as Routine through the real save path
///   SIMCTL_CHILD_JACKED_DEV_EDITW         with OPEN=workout:<i>: open Edit Workout, apply <ei>,<si>,<weight kg>[,<reps>] edits
///                                         (';' between several, name=<x> renames, day=<YYYY-MM-DD> moves it,
///                                         add=<exId> adds an exercise) and Save
///   SIMCTL_CHILD_JACKED_DEV_DELW          1: with OPEN=workout:<i>, Delete Workout through the real save path
///   SIMCTL_CHILD_JACKED_DEV_CANCEL        1: drop any workout left open by an earlier run first
///   SIMCTL_CHILD_JACKED_DEV_FINISH        1: finish the open workout through the real save path
///   SIMCTL_CHILD_JACKED_DEV_REST          <seconds>: with LOG, start the rest timer (drives the Live Activity)
///   SIMCTL_CHILD_JACKED_DEV_SHARECARD     <png path on the Mac>: render a SAMPLE finished-workout share card there (nothing is finished or shared)
///   SIMCTL_CHILD_JACKED_DEV_GOLD          1 | 0: force the gold "holding Jacked" look on / off (screenshots; not saved)
///   SIMCTL_CHILD_JACKED_DEV_LOCK          1: show the Face ID lock screen and stay on it (no prompt, setting not saved)
///   SIMCTL_CHILD_JACKED_DEV_SEEDWORKOUT   <n>: TEST MODE for the tap-speed test. Start an empty workout holding n catalog
///                                         exercises with 3 unlogged sets each and open it, so a timing test can type a weight
///                                         and tap the check on a big workout (needs the DEV_USER/PASS test account).
///                                         The weight box is "set-weight-<ex>-<set>", the check button "set-check-<ex>-<set>".
/// Compiled out of Release builds entirely. Never point these at a real person's account
/// (ios/REWRITE_BUILD_BRIEF.md guardrail 2).
enum DevHooks {
    #if DEBUG
    private static var env: [String: String] { ProcessInfo.processInfo.environment }
    static var login: (user: String, pass: String)? {
        guard let u = env["JACKED_DEV_USER"], let p = env["JACKED_DEV_PASS"], !u.isEmpty, !p.isEmpty else { return nil }
        return (u, p)
    }
    /// JACKED_DEV_SESSION=<AuthSession JSON>: a ready session (access token valid ~1 h) used instead of a password sign-in.
    /// Unsigned simulator builds cannot keep the Keychain session between launches, so every scripted launch signed in
    /// again and tripped the login throttle (parity r6).
    static var session: AuthSession? {
        if let j = env["JACKED_DEV_SESSION"], let d = j.data(using: .utf8), let s = try? JSONDecoder().decode(AuthSession.self, from: d) { return s }
        guard let p = sessionFile, let d = try? Data(contentsOf: URL(fileURLWithPath: p)) else { return nil }
        return try? JSONDecoder().decode(AuthSession.self, from: d)
    }
    /// JACKED_DEV_SESSION_FILE=<path on the Mac>: a cached session JSON (0600). When its access token has expired the app
    /// refreshes it (refresh grant, never the password login) and writes the rotated session back to the same file.
    static var sessionFile: String? { env["JACKED_DEV_SESSION_FILE"].flatMap { $0.isEmpty ? nil : $0 } }
    static func saveSession(_ s: AuthSession) {
        guard let p = sessionFile, let d = try? JSONEncoder().encode(s) else { return }
        try? d.write(to: URL(fileURLWithPath: p), options: .atomic)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: p)
    }
    static var tab: String? { env["JACKED_DEV_TAB"] }
    /// SIMCTL_CHILD_JACKED_DEV_SCROLL=<points>: a few seconds after launch, scroll the visible tab's scroll view down that far.
    static var scroll: CGFloat? { env["JACKED_DEV_SCROLL"].flatMap { Double($0) }.map { CGFloat($0) } }
    /// JACKED_DEV_FAKEBADGE=<n>: after a 5 s settle, forces the app icon badge to n (simulator check).
    static var fakeBadge: Int? { env["JACKED_DEV_FAKEBADGE"].flatMap { Int($0) } }
    /// "add" opens the workout's Add Exercise picker, "switch" the Switch picker on exercise 0.
    static var picker: String? { env["JACKED_DEV_PICKER"].flatMap { $0.isEmpty ? nil : $0 } }
    static var open: String? { env["JACKED_DEV_OPEN"] }
    /// JACKED_DEV_VERSIONS=1 with OPEN=profile: opens Version History from the profile sheet (sheet look checks).
    static var versions: Bool { env["JACKED_DEV_VERSIONS"] == "1" }
    static var rename: (index: Int, name: String)? {
        guard let r = env["JACKED_DEV_RENAME"], let bar = r.firstIndex(of: "|"), let i = Int(r[..<bar]) else { return nil }
        return (i, String(r[r.index(after: bar)...]))
    }
    static var casDelay: Double { Double(env["JACKED_DEV_CAS_DELAY"] ?? "") ?? 0 }
    static var tapBench: Bool { env["JACKED_DEV_TAPBENCH"] == "1" }
    /// JACKED_DEV_APPBENCH=1: app-wide tap bench (tab switches with a minimized workout) + the main-thread hang watchdog.
    static var appBench: Bool { env["JACKED_DEV_APPBENCH"] == "1" }
    static var hangWatch: Bool { env["JACKED_DEV_HANG"] == "1" || appBench }
    static var logScript: String? { env["JACKED_DEV_LOG"].flatMap { $0.isEmpty ? nil : $0 } }
    static var routine: String? { env["JACKED_DEV_ROUTINE"].flatMap { $0.isEmpty ? nil : $0 } }
    static var finish: Bool { env["JACKED_DEV_FINISH"] == "1" }
    static var restDemo: Int? { env["JACKED_DEV_REST"].flatMap { Int($0) } }
    static var shareCardOut: String? { env["JACKED_DEV_SHARECARD"].flatMap { $0.isEmpty ? nil : $0 } }
    static var lockDemo: Bool { env["JACKED_DEV_LOCK"] == "1" }
    static var seedWorkout: Int? { env["JACKED_DEV_SEEDWORKOUT"].flatMap { Int($0) }.flatMap { $0 > 0 ? $0 : nil } }
    /// 1 / 0: force the gold "holding Jacked" look on / off for a screenshot (not saved, badge math skipped).
    static var gold: Bool? { env["JACKED_DEV_GOLD"].flatMap { $0 == "1" ? true : $0 == "0" ? false : nil } }
    static var cancel: Bool { env["JACKED_DEV_CANCEL"] == "1" }
    static var search: String? { env["JACKED_DEV_SEARCH"].flatMap { $0.isEmpty ? nil : $0 } }
    static var fav: String? { env["JACKED_DEV_FAV"].flatMap { $0.isEmpty ? nil : $0 } }
    static var createEx: String? { env["JACKED_DEV_CREATEEX"].flatMap { $0.isEmpty ? nil : $0 } }
    static var newRoutine: String? { env["JACKED_DEV_NEWROUTINE"].flatMap { $0.isEmpty ? nil : $0 } }
    static var addProgram: Int? { env["JACKED_DEV_ADDPROGRAM"].flatMap { Int($0) } }
    static var logDay: String? { env["JACKED_DEV_LOGDAY"].flatMap { $0.isEmpty ? nil : $0 } }
    static var note: (exId: String, text: String)? {
        guard let r = env["JACKED_DEV_NOTE"], let bar = r.firstIndex(of: "|") else { return nil }
        return (String(r[..<bar]), String(r[r.index(after: bar)...]))
    }
    static var durUnit: String? { env["JACKED_DEV_DURUNIT"].flatMap { $0.isEmpty ? nil : $0 } }
    static var superset: [Int] { (env["JACKED_DEV_SUPERSET"] ?? "").split(separator: ",").compactMap { Int($0) } }
    static var logWeight: Double? { env["JACKED_DEV_WEIGHT"].flatMap { Double($0) } }
    static var hideCard: String? { env["JACKED_DEV_HIDECARD"].flatMap { $0.isEmpty ? nil : $0 } }
    /// "none" clears settings.cardOrder; otherwise a comma list of card ids is saved as-is.
    static var cardOrder: String? { env["JACKED_DEV_CARDORDER"].flatMap { $0.isEmpty ? nil : $0 } }
    static var cmp: String? { env["JACKED_DEV_CMP"].flatMap { $0.isEmpty ? nil : $0 } }
    static var toggleCB: String? { env["JACKED_DEV_CB"].flatMap { $0.isEmpty ? nil : $0 } }
    static var acceptFriend: String? { env["JACKED_DEV_ACCEPT"].flatMap { $0.isEmpty ? nil : $0 } }
    static var removeFriend: String? { env["JACKED_DEV_RMFRIEND"].flatMap { $0.isEmpty ? nil : $0 } }
    static var addFriend: String? { env["JACKED_DEV_ADDFRIEND"].flatMap { $0.isEmpty ? nil : $0 } }
    static var addFriendSend: Bool { env["JACKED_DEV_ADDFRIEND_SEND"] == "1" }
    static var copyFriend: Bool { env["JACKED_DEV_COPY"] == "1" }
    static var suggest: String? { env["JACKED_DEV_SUGGEST"].flatMap { $0.isEmpty ? nil : $0 } }
    static var section: String? { env["JACKED_DEV_SECTION"].flatMap { $0.isEmpty ? nil : $0 } }
    static var resetPR: String? { env["JACKED_DEV_RESETPR"].flatMap { $0.isEmpty ? nil : $0 } }
    static var editEx: String? { env["JACKED_DEV_EDITEX"].flatMap { $0.isEmpty ? nil : $0 } }
    static var exPhoto: String? { env["JACKED_DEV_EXPHOTO"].flatMap { $0.isEmpty ? nil : $0 } }
    static var saveRoutine: String? { env["JACKED_DEV_SAVEROUTINE"].flatMap { $0.isEmpty ? nil : $0 } }
    static var editW: String? { env["JACKED_DEV_EDITW"].flatMap { $0.isEmpty ? nil : $0 } }
    static var delW: Bool { env["JACKED_DEV_DELW"] == "1" }
    static var badgeStart: Bool { env["JACKED_DEV_BADGESTART"] == "1" }
    static var tierXp: [String] { (env["JACKED_DEV_TIERXP"] ?? "").split(separator: ",").map(String.init) }
    static var profile: String? { env["JACKED_DEV_PROFILE"].flatMap { $0.isEmpty ? nil : $0 } }
    static var deleteAccount: String? { env["JACKED_DEV_DELETEACCT"].flatMap { $0.isEmpty ? nil : $0 } }
    static var importFile: String? { env["JACKED_DEV_IMPORT"].flatMap { $0.isEmpty ? nil : $0 } }
    static var importUnit: String? { env["JACKED_DEV_IMPORT_UNIT"].flatMap { $0.isEmpty ? nil : $0 } }
    /// True while the IMPORT hook drives the import itself (it answers the questions, no alert is shown).
    static var headless: Bool { importFile != nil }
    static func log(_ s: String) { print("[jacked-sync] " + s); fflush(stdout) }
    /// JACKED_DEV_SETBTN="add,remove,...": after a 4 s settle, runs the Add Set / minus Set button actions on
    /// exercise 0, 2.5 s apart, logging "[setbtn] t=<s> <step>" (and every Haptics call, see Haptics.swift).
    static var setBtn: [String] { (env["JACKED_DEV_SETBTN"] ?? "").split(separator: ",").map(String.init) }
    static func driveSetButtons(ei: Int, add: @MainActor () -> Void, remove: @MainActor () -> Void) async {
        guard ei == 0, !setBtn.isEmpty else { return }
        try? await Task.sleep(nanoseconds: 4_000_000_000)
        for step in setBtn {
            log("[setbtn] t=\(Date().timeIntervalSince1970) \(step)")
            await MainActor.run { step == "add" ? add() : remove() }
            try? await Task.sleep(nanoseconds: 2_500_000_000)
        }
        log("[setbtn] done")
    }
    #else
    static var importFile: String? { nil }
    static var importUnit: String? { nil }
    static var headless: Bool { false }
    static var saveRoutine: String? { nil }
    static var editW: String? { nil }
    static var delW: Bool { false }
    static var badgeStart: Bool { false }
    static var tierXp: [String] { [] }
    static var profile: String? { nil }
    static var deleteAccount: String? { nil }
    static var suggest: String? { nil }
    static var section: String? { nil }
    static var resetPR: String? { nil }
    static var editEx: String? { nil }
    static var exPhoto: String? { nil }
    static var cmp: String? { nil }
    static var toggleCB: String? { nil }
    static var acceptFriend: String? { nil }
    static var removeFriend: String? { nil }
    static var addFriend: String? { nil }
    static var addFriendSend: Bool { false }
    static var copyFriend: Bool { false }
    static var casDelay: Double { 0 }
    static func log(_ s: String) {}
    static var login: (user: String, pass: String)? { nil }
    static var session: AuthSession? { nil }
    static func saveSession(_ s: AuthSession) {}
    static var sessionFile: String? { nil }
    static var tab: String? { nil }
    static var scroll: CGFloat? { nil }
    static var fakeBadge: Int? { nil }
    static var open: String? { nil }
    static var rename: (index: Int, name: String)? { nil }
    static var logScript: String? { nil }
    static var tapBench: Bool { false }
    static var appBench: Bool { false }
    static var hangWatch: Bool { false }
    static var routine: String? { nil }
    static var finish: Bool { false }
    static var restDemo: Int? { nil }
    static var shareCardOut: String? { nil }
    static var lockDemo: Bool { false }
    static var seedWorkout: Int? { nil }
    static var gold: Bool? { nil }
    static var cancel: Bool { false }
    static var search: String? { nil }
    static var fav: String? { nil }
    static var createEx: String? { nil }
    static var newRoutine: String? { nil }
    static var addProgram: Int? { nil }
    static var logDay: String? { nil }
    static var superset: [Int] { [] }
    static var note: (exId: String, text: String)? { nil }
    static var durUnit: String? { nil }
    static var logWeight: Double? { nil }
    static var hideCard: String? { nil }
    static var cardOrder: String? { nil }
    static var versions: Bool { false }
    #endif
}

/// Render counters: every view body of interest calls Perf.hit("Name"). DEBUG only; Release is a no-op.
enum Perf {
    #if DEBUG
    static var counts: [String: Int] = [:]
    static var total = 0
    static func hit(_ n: String) { counts[n, default: 0] += 1; total += 1 }
    static func reset() { counts = [:]; total = 0 }
    #else
    @inline(__always) static func hit(_ n: String) {}
    #endif
}

#if DEBUG
import QuartzCore
import os
/// Main-thread hang watchdog (DEBUG, JACKED_DEV_HANG=1): a runloop observer times every turn of the main runloop
/// (wake -> back to sleep) and logs any turn over 50 ms with a signpost; a background thread pings the main queue
/// every 20 ms, which is the delay a tap would see before its handler could even start.
enum HangWatch {
    static let log = OSLog(subsystem: "app.jacked", category: "hang")
    static var turnStart: CFAbsoluteTime = 0
    static var stalls: [Double] = []      // runloop turns > 50 ms, ms
    static var pings: [Double] = []       // main-queue latency of the ping, ms
    static var started = false
    static func start() {
        guard !started else { return }; started = true
        let obs = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.afterWaiting.rawValue | CFRunLoopActivity.beforeWaiting.rawValue, true, 0) { _, act in
            if act == .afterWaiting { turnStart = CFAbsoluteTimeGetCurrent() }
            else if turnStart > 0 {
                let ms = (CFAbsoluteTimeGetCurrent() - turnStart) * 1000
                if ms > 50 { stalls.append(ms); os_signpost(.event, log: log, name: "stall", "%.0f ms", ms); DevHooks.log(String(format: "HANG runloop turn %.0f ms", ms)) }
                turnStart = 0
            }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), obs, .commonModes)
        let t = Thread {
            while true {
                let sent = CFAbsoluteTimeGetCurrent()
                DispatchQueue.main.async { pings.append((CFAbsoluteTimeGetCurrent() - sent) * 1000) }
                Thread.sleep(forTimeInterval: 0.02)
            }
        }
        t.qualityOfService = .userInteractive; t.start()
    }
    static func mark() -> (Int, Int) { (stalls.count, pings.count) }
    static func summary(since m: (Int, Int)) -> String {
        let st = Array(stalls[m.0...]), pg = Array(pings[m.1...]).sorted()
        let p = pg.isEmpty ? 0 : pg[min(pg.count - 1, Int(Double(pg.count) * 0.95))]
        return String(format: "stalls>50ms=%d (max %.0f) | main-queue latency p95 %.1f max %.1f ms (n=%d)", st.count, st.max() ?? 0, p, pg.last ?? 0, pg.count)
    }
}
#endif

/// SIMCTL_CHILD_JACKED_DEV_LADEMO=rest|norest|long: start the REAL workout Live Activity with a sample set, no
/// sign-in needed, so a simulator can show the real lock-screen card for screenshots on every iPhone size.
/// rest = Bench Press 135 lb x 8, set 2 of 4, 90 s rest running; norest = same, no countdown;
/// long = worst case widths (long exercise name, 227.5 lb x 12, set 10 of 12, rest running); pressed = norest with the
/// check pressed (green flood, dot at its slot). DEBUG only.
extension DevHooks {
    @MainActor static func startLiveActivityDemoIfAsked() async {
        #if DEBUG
        guard let mode = ProcessInfo.processInfo.environment["JACKED_DEV_LADEMO"], !mode.isEmpty else { return }
        for a in Activity<RestActivityAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
        let long = mode == "long"
        let state = RestActivityAttributes.ContentState(
            endsAt: mode == "norest" || mode == "pressed" ? nil : Date().addingTimeInterval(long ? 150 : 90),
            exercise: long ? "Incline Dumbbell Bench Press" : "Bench Press",
            setNo: long ? 10 : 2, setCount: long ? 12 : 4,
            weightText: long ? "227.5 lb" : "135 lb", repsText: long ? "12" : "8",
            canWeight: true, canReps: true, weightStep: "5", allDone: false, setsDone: long ? 9 : 1,
            checkLocked: mode == "pressed" ? true : nil)   // pressed (12/22) = the check's pressed/locked look, no rest
        do {
            _ = try Activity.request(attributes: RestActivityAttributes(workoutName: long ? "Upper Body Hypertrophy" : "Push"),
                                     content: ActivityContent(state: state, staleDate: nil), pushType: nil)
            log("[lademo] started \(mode), live activities \(Activity<RestActivityAttributes>.activities.count)")
        } catch { log("[lademo] request failed: \(error)") }
        #endif
    }
}
