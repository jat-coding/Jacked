import XCTest

/// Jacked iOS walkthrough driver (XCUITest). Real taps and coordinate drags only; the app's DEBUG
/// TouchOverlay (JACKED_DEMO_TOUCHES=1) draws a ripple per touch and a trail per drag.
/// Run through scripts/jacked-sim-demo.sh. Writes visible-button dumps to /tmp/jdemo-dump.txt for tuning.
final class DemoUITests: XCTestCase {
    var app: XCUIApplication!
    func dump(_ name: String) {
        var out = "== \(name)\n"
        for b in app.buttons.allElementsBoundByIndex.prefix(70) where b.frame.minY >= 0 && b.frame.minY < 874 && b.frame.minX >= 0 && b.frame.minX < 402 {
            out += "B '\(b.label.prefix(50))' \(Int(b.frame.minX)),\(Int(b.frame.minY)) \(Int(b.frame.width))x\(Int(b.frame.height))\n"
        }
        let f = "/tmp/jdemo-dump.txt"
        let old = (try? String(contentsOfFile: f, encoding: .utf8)) ?? ""
        try? (old + out).write(toFile: f, atomically: true, encoding: .utf8)
    }
    func pt(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }
    func drag(_ x1: CGFloat, _ y1: CGFloat, _ x2: CGFloat, _ y2: CGFloat, hold: Double = 0.1, wait: UInt32 = 1) {
        pt(x1, y1).press(forDuration: hold, thenDragTo: pt(x2, y2)); sleep(wait)
    }
    func scrollDown(_ d: CGFloat = 380) { drag(200, 640, 200, 640 - d) }
    func scrollUp(_ d: CGFloat = 380) { drag(200, 280, 200, 280 + d) }
    @discardableResult func tap(_ label: String, wait: UInt32 = 2) -> Bool {
        let b = app.buttons[label].firstMatch
        guard b.waitForExistence(timeout: 3) else { return false }
        b.tap(); sleep(wait); return true
    }
    @discardableResult func tapLike(_ frag: String, wait: UInt32 = 2) -> Bool {
        let b = app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", frag)).firstMatch
        guard b.waitForExistence(timeout: 3) else { return false }
        b.tap(); sleep(wait); return true
    }
    func launch() {
        let env = ProcessInfo.processInfo.environment
        app = XCUIApplication(bundleIdentifier: env["JDEMO_BUNDLE"] ?? "com.inclineinstitute.jacked")
        app.launchEnvironment["JACKED_DEV_USER"] = env["JDEMO_USER"]
        app.launchEnvironment["JACKED_DEV_PASS"] = env["JDEMO_PASS"]
        if let f = env["JDEMO_SESSION_FILE"], !f.isEmpty { app.launchEnvironment["JACKED_DEV_SESSION_FILE"] = f; app.launchEnvironment.removeValue(forKey: "JACKED_DEV_USER"); app.launchEnvironment.removeValue(forKey: "JACKED_DEV_PASS") }  // cached session: no sign-in
        app.launchEnvironment["JACKED_DEV_CANCEL"] = "1"
        app.launchEnvironment["JACKED_DEMO_TOUCHES"] = "1"
        try? FileManager.default.removeItem(atPath: "/tmp/jdemo-dump.txt")
        app.launch(); sleep(5)
    }
    /// Coordinate taps only: element queries on this tree take ~10s each, which stretches the recording.
    func tapAt(_ x: CGFloat, _ y: CGFloat, wait: UInt32 = 2) { pt(x, y).tap(); sleep(wait) }
    func shot(_ n: String) { try? app.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/jdemo-\(n).png")) }
    func testWalkthrough() throws {
        launch()
        let tabY: CGFloat = 820
        scrollDown(); scrollDown(); scrollUp(380); scrollUp(380)           // Home
        tapAt(54, tabY); scrollDown(300); scrollUp(300)                     // Routines
        tapAt(127, tabY); scrollDown(300); scrollUp(300)                    // Library
        tapAt(348, tabY); scrollDown(250); scrollUp(250)                    // Friends
        tapAt(274, tabY); scrollDown(400); scrollUp(400)                    // Metrics
        tapAt(371, 93); sleep(1); drag(200, 120, 200, 800)                  // Profile, swipe down to close
        tapAt(201, tabY)                                                    // Home
        shot("home")
        tapAt(201, 676, wait: 3); shot("sheet")                             // Start Workout
        let e = app.buttons["Empty Workout"].firstMatch
        if e.waitForExistence(timeout: 5) { e.tap(); sleep(4) }
        shot("workout"); dump("workout")
    }

    /// Workout 3-dot menus (flag 12/24): real taps on the exercise menu at the top of a live workout (drops below
    /// the dots), the bottom exercise (flips up, no room below), then the finished workout's options menu.
    func dots() -> [XCUIElement] {
        let q = app.buttons.matching(NSPredicate(format: "label == ''"))
        return q.allElementsBoundByIndex.filter { $0.frame.minX > 320 && $0.frame.minY > 120 && $0.frame.maxY < 790 && $0.frame.width > 20 && $0.frame.width < 40 }
            .sorted { $0.frame.minY < $1.frame.minY }
    }
    func testWorkoutMenus() throws {
        let env = ProcessInfo.processInfo.environment
        app = XCUIApplication(bundleIdentifier: env["JDEMO_BUNDLE"] ?? "com.inclineinstitute.jacked")
        if let f = env["JDEMO_SESSION_FILE"], !f.isEmpty { app.launchEnvironment["JACKED_DEV_SESSION_FILE"] = f }
        app.launchEnvironment["JACKED_DEV_CANCEL"] = "1"
        app.launchEnvironment["JACKED_DEMO_TOUCHES"] = "1"
        app.launchEnvironment["JACKED_DEV_LOG"] = "Barbell_Bench_Press_-_Medium_Grip=135x8,135x8;Barbell_Squat=185x5,185x5;Barbell_Deadlift=225x5;Barbell_Curl=65x10,65x10"
        try? FileManager.default.removeItem(atPath: "/tmp/jdemo-dump.txt")
        app.launch(); sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 4) { allow.tap(); sleep(2) }
        shot("live")
        tapAt(352, 227, wait: 3); shot("top-open"); tapAt(60, 110, wait: 2)   // bench 3 dots (frame 336,211 32x32)
        scrollDown(500); scrollDown(500); sleep(1)
        if let bottom = dots().last { bottom.tap(); sleep(3); shot("bottom-open"); dump("bottom-open"); tapAt(60, 110, wait: 2) }
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "JACKED_DEV_LOG")
        app.launchEnvironment["JACKED_DEV_OPEN"] = "workout:0"
        app.launch(); sleep(7)
        dump("detail")
        let wo = app.buttons["Workout options"].firstMatch
        if wo.waitForExistence(timeout: 5) { wo.tap(); sleep(3); shot("detail-open"); tapAt(60, 110, wait: 2) }
    }

    /// Feature tour (chat ask 12/24): Home cards with badges, a workout 3-dot menu, the finish summary with
    /// achievements, then the Profile screen. Real taps only; the touch overlay draws ripples.
    func testFeatureTour() throws {
        let env = ProcessInfo.processInfo.environment
        app = XCUIApplication(bundleIdentifier: env["JDEMO_BUNDLE"] ?? "com.inclineinstitute.jacked")
        if let f = env["JDEMO_SESSION_FILE"], !f.isEmpty { app.launchEnvironment["JACKED_DEV_SESSION_FILE"] = f }
        app.launchEnvironment["JACKED_DEV_CANCEL"] = "1"
        app.launchEnvironment["JACKED_DEMO_TOUCHES"] = "1"
        try? FileManager.default.removeItem(atPath: "/tmp/jdemo-dump.txt")
        app.launch(); sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 3) { allow.tap(); sleep(2) }
        shot("t-home"); scrollDown(); scrollDown(); shot("t-home2"); scrollUp(380); scrollUp(380)
        tapAt(371, 93, wait: 3); shot("t-profile"); scrollDown(400); shot("t-profile2"); scrollUp(400)
        tapAt(360, 140, wait: 2)                                            // Close button
        app.terminate()
        app.launchEnvironment["JACKED_DEV_LOG"] = "Barbell_Bench_Press_-_Medium_Grip=135x8,135x8;Barbell_Squat=185x5,185x5;Barbell_Deadlift=225x5;Barbell_Curl=65x10,65x10"
        app.launch(); sleep(6)
        shot("t-live"); tapAt(352, 227, wait: 3); shot("t-menu"); tapAt(60, 110, wait: 2)
        scrollDown(500); scrollDown(500); sleep(1); shot("t-bottom"); dump("t-bottom")
        if !tapLike("Finish", wait: 4) { _ = tapLike("Complete", wait: 4) }
        shot("t-finish1"); dump("t-finish1")
        if !tapLike("Finish", wait: 4) { _ = tapLike("Save", wait: 4) }
        sleep(3); shot("t-summary"); dump("t-summary"); scrollDown(400); shot("t-summary2"); scrollDown(400); shot("t-summary3")
    }
    /// All changes since 12/24 (chat ask 12/25): Profile restyle, friend profile sheet + locked Challenge-Maxing badge sheet
    /// (shared pull tab, bottom room), shared alert and confirm cards, exercise card badges, the solid 3-dot menu card,
    /// exercise info sheet, finish confirm and the finish summary achievements. Real taps; the overlay draws ripples.
    func relaunch(_ env: [String: String]) {
        app.terminate()
        for k in ["JACKED_DEV_LOG", "JACKED_DEV_OPEN", "JACKED_DEV_TAB"] { app.launchEnvironment.removeValue(forKey: k) }
        for (k, v) in env { app.launchEnvironment[k] = v }
        app.launch(); sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 2) { allow.tap(); sleep(1) }
    }
    func closeSheet() { drag(201, 110, 201, 820, hold: 0.05, wait: 2) }
    func testAllChanges() throws {
        let env = ProcessInfo.processInfo.environment
        app = XCUIApplication(bundleIdentifier: env["JDEMO_BUNDLE"] ?? "com.inclineinstitute.jacked")
        if let f = env["JDEMO_SESSION_FILE"], !f.isEmpty { app.launchEnvironment["JACKED_DEV_SESSION_FILE"] = f }
        app.launchEnvironment["JACKED_DEV_CANCEL"] = "1"
        app.launchEnvironment["JACKED_DEMO_TOUCHES"] = "1"
        try? FileManager.default.removeItem(atPath: "/tmp/jdemo-dump.txt")
        app.launch(); sleep(6)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]
        if allow.waitForExistence(timeout: 3) { allow.tap(); sleep(2) }
        shot("a-home")
        // 1. Profile restyle
        tapAt(371, 93, wait: 3); shot("a-profile"); scrollDown(400); shot("a-profile2"); scrollUp(400); dump("a-profile")
        if !tap("Close", wait: 2) { tapAt(360, 140, wait: 2) }
        // 2. Friends: shared alert card (Last month's winner), then the friend profile sheet with the shared pull tab
        tapAt(348, 820, wait: 3); shot("a-friends")
        tapAt(297, 178, wait: 3); shot("a-alert"); dump("a-alert")
        if !tap("OK", wait: 2) { if !tap("Got it", wait: 2) { tapAt(201, 120, wait: 2) } }
        tapAt(201, 458, wait: 4); shot("a-friend"); dump("a-friend"); scrollDown(300); scrollUp(300); closeSheet()
        // 3. Locked Challenge-Maxing badge sheet: pull tab on top, Train / Close clear of the bottom edge
        relaunch(["JACKED_DEV_TAB": "metrics", "JACKED_DEV_OPEN": "badge:Challenge-Maxing"])
        sleep(2); shot("a-badge"); dump("a-badge"); scrollDown(300); sleep(1); shot("a-badge2")
        if !tap("Close", wait: 2) { closeSheet() }
        // 4. Live workout: card badges, solid 3-dot menu card, exercise info sheet, cancel confirm card
        relaunch(["JACKED_DEV_LOG": "Barbell_Bench_Press_-_Medium_Grip=135x8,135x8;Barbell_Squat=185x5,185x5;Barbell_Deadlift=225x5;Barbell_Curl=65x10,65x10"])
        shot("a-live"); dump("a-live")
        tapAt(352, 227, wait: 3); shot("a-menu"); tapAt(60, 110, wait: 2)
        tapAt(130, 214, wait: 3); shot("a-info"); scrollDown(300); closeSheet()
        tapAt(38, 114, wait: 3); shot("a-cancel"); dump("a-cancel")
        if !tap("Cancel", wait: 2) { tapAt(201, 968 / 2, wait: 2) }   // confirm card: "Hold to cancel workout" / "Cancel"
        scrollDown(500); scrollDown(500); sleep(1); shot("a-bottom")
        // 5. Finish confirm card, then the summary with the achievements drop-down
        tapAt(346, 113, wait: 3); shot("a-finish"); dump("a-finish")
        if !tap("Finish and save", wait: 5) { _ = tapLike("Finish and", wait: 5) }
        sleep(3); shot("a-summary"); dump("a-summary")
        if tapLike("chievement", wait: 3) { shot("a-ach") }
        scrollDown(400); shot("a-summary2"); scrollDown(400); shot("a-summary3")
    }
}
