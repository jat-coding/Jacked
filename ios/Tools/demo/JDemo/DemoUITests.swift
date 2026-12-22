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

    /// Cancel path: Start Workout > Empty Workout > X > hold-to-cancel. Frames are taken from the screen recording.
    func testCancel() throws {
        launch()
        tapAt(201, 820)
        tapAt(201, 676, wait: 3)
        let e = app.buttons["Empty Workout"].firstMatch
        if e.waitForExistence(timeout: 5) { e.tap(); sleep(4) }
        shot("cw-workout")
        let x = app.buttons["Cancel workout"].firstMatch
        guard x.waitForExistence(timeout: 5) else { dump("nox"); XCTFail("no X"); return }
        x.tap(); sleep(2); shot("cw-confirm")
        let h = app.buttons["Hold to cancel workout"].firstMatch
        guard h.waitForExistence(timeout: 5) else { dump("nohold"); XCTFail("no hold"); return }
        try? "CANCEL_HOLD_START \(Date().timeIntervalSince1970)\n".write(toFile: "/tmp/jdemo-mark.txt", atomically: true, encoding: .utf8)
        h.press(forDuration: 1.0)
        usleep(1_500_000); shot("cw-after")
        sleep(8)
    }
}
