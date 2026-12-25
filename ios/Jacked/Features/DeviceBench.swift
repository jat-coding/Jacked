import SwiftUI
import UIKit
import QuartzCore

extension Notification.Name {
    /// Posted by a long-press on the version line at the bottom of Profile; MainTabView runs the bench.
    static let jackedDeviceBench = Notification.Name("jackedDeviceBench")
}

/// Hidden on-device measurement mode (D025 set-check, D026 tab switch). Works in Release / TestFlight.
/// It repeats what the simulator-only JACKED_DEV_TAPBENCH / JACKED_DEV_APPBENCH hooks do (same 6 x 4 workout, same
/// session.toggle call, same tab-switch animation, same idle phases) and only MEASURES: no perf path is touched.
/// Release has no render counters, so "settle" is derived from main-runloop turns: the end of the last turn that
/// took 8 ms or more after the tap. That is not the same quantity as the simulator's tap-to-last-render; compare
/// the on-device numbers with each other, not digit for digit with the simulator log.
/// Refuses to run when a workout is open (it would have to discard it). Creates and cancels a throwaway
/// "Quick Workout" that is never finished, so nothing reaches history, sync or the backup.
@MainActor
final class DeviceBench: ObservableObject {
    struct Report: Identifiable { let id = UUID(); let text: String }

    @Published var status: String?
    @Published var report: Report?
    private(set) var running = false

    // main-runloop turn recorder
    private struct Turn { let start: CFAbsoluteTime; let end: CFAbsoluteTime }
    private var turns: [Turn] = []
    private var turnStart: CFAbsoluteTime = 0
    private var observer: CFRunLoopObserver?
    private final class PingSink: @unchecked Sendable {
        private let lock = NSLock(); private var v: [Double] = []; private var on = true
        func add(_ x: Double) { lock.lock(); v.append(x); lock.unlock() }
        var values: [Double] { lock.lock(); defer { lock.unlock() }; return v }
        var count: Int { lock.lock(); defer { lock.unlock() }; return v.count }
        var running: Bool { get { lock.lock(); defer { lock.unlock() }; return on } set { lock.lock(); on = newValue; lock.unlock() } }
    }
    private var sink = PingSink()

    private func startWatch() {
        turns = []; sink.running = false; sink = PingSink(); turnStart = 0
        let obs = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.afterWaiting.rawValue | CFRunLoopActivity.beforeWaiting.rawValue, true, 0) { [weak self] _, act in
            guard let self else { return }
            let now = CFAbsoluteTimeGetCurrent()
            if act == .afterWaiting { self.turnStart = now }
            else if self.turnStart > 0 { if (now - self.turnStart) * 1000 >= 2 { self.turns.append(Turn(start: self.turnStart, end: now)) }; self.turnStart = 0 }
        }
        observer = obs
        CFRunLoopAddObserver(CFRunLoopGetMain(), obs, .commonModes)
        let sk = sink
        let t = Thread {
            while sk.running {
                let sent = CFAbsoluteTimeGetCurrent()
                DispatchQueue.main.async { sk.add((CFAbsoluteTimeGetCurrent() - sent) * 1000) }
                Thread.sleep(forTimeInterval: 0.02)
            }
        }
        t.qualityOfService = .userInteractive; t.start()
    }
    private func stopWatch() {
        sink.running = false
        if let o = observer { CFRunLoopRemoveObserver(CFRunLoopGetMain(), o, .commonModes) }
        observer = nil
    }
    private func mark() -> (Int, Int) { (turns.count, sink.count) }
    private func stallSummary(since m: (Int, Int)) -> String {
        let st = turns[min(m.0, turns.count)...].map { ($0.end - $0.start) * 1000 }.filter { $0 > 50 }
        let pg = Array(sink.values.dropFirst(m.1)).sorted()
        let p95 = pg.isEmpty ? 0 : pg[min(pg.count - 1, Int(Double(pg.count) * 0.95))]
        return String(format: "stalls>50ms=%d (max %.0f) | main-queue latency p95 %.1f max %.1f ms (n=%d)", st.count, st.max() ?? 0, p95, pg.last ?? 0, pg.count)
    }
    /// ms from t0 to the end of the last >= 8 ms turn that started at or after t0, within the window; -1 if none.
    private func settle(from t0: CFAbsoluteTime) -> (settle: Double, busy: Double, longest: Double) {
        let after = turns.filter { $0.start >= t0 - 0.0005 }
        let heavy = after.filter { ($0.end - $0.start) * 1000 >= 8 }
        let busy = after.reduce(0.0) { $0 + ($1.end - $1.start) * 1000 }
        return (heavy.last.map { ($0.end - t0) * 1000 } ?? -1, busy, (after.map { ($0.end - $0.start) * 1000 }.max() ?? 0))
    }
    private func med(_ a: [Double]) -> Double { let s = a.sorted(); return s.isEmpty ? 0 : s[s.count / 2] }

    private static func hardware() -> String {
        var u = utsname(); uname(&u)
        let id = withUnsafePointer(to: &u.machine) { $0.withMemoryRebound(to: CChar.self, capacity: 64) { String(cString: $0) } }
        let th = ["nominal", "fair", "serious", "critical"][min(3, ProcessInfo.processInfo.thermalState.rawValue)]
        let info = Bundle.main.infoDictionary
        return "\(id), iOS \(UIDevice.current.systemVersion), app \(info?["CFBundleShortVersionString"] as? String ?? "?") (\(info?["CFBundleVersion"] as? String ?? "?")), thermal \(th) at start, low-power \(ProcessInfo.processInfo.isLowPowerModeEnabled ? "ON" : "off")"
    }

    func run(store: BackupStore, session: WorkoutSession, catalog: ExerciseCatalog, setTab: @escaping (MainTabView.Tab) -> Void) async {
        guard !running else { return }
        guard store.loadedCode != nil else { report = Report(text: "Not ready: your data has not finished loading. Try again in a few seconds."); return }
        guard session.active == nil else { report = Report(text: "Not run: a workout is open. The bench needs a clean slate and would have to discard it. Finish or discard it first."); return }
        running = true; defer { running = false; status = nil }
        let raw = store.backup.raw
        var out: [String] = ["Jacked on-device bench \(Date().formatted(date: .abbreviated, time: .shortened))", Self.hardware(),
                             "history workouts: \((raw["jk_hist"]?.array ?? []).count)", ""]
        startWatch()
        setTab(.home)

        func idle(_ label: String, _ secs: Double) async {
            status = "Measuring: idle (\(label))"
            let m = mark()
            try? await Task.sleep(nanoseconds: UInt64(secs * 1e9))
            out.append("idle \(label) \(Int(secs))s: \(stallSummary(since: m))")
        }
        func switches(_ label: String) async {
            let order: [MainTabView.Tab] = [.routines, .library, .metrics, .friends, .home, .metrics, .routines, .home, .library, .friends, .home, .routines]
            var ms: [Double] = [], handler: [Double] = [], busy: [Double] = []; let m = mark()
            for (i, t) in order.enumerated() {
                status = "Measuring: tab switches \(label) \(i + 1)/\(order.count)"
                try? await Task.sleep(nanoseconds: 700_000_000)
                let t0 = CFAbsoluteTimeGetCurrent()
                setTab(t)   // withAnimation(.spring(...)) { tab = t }, exactly NavCapsule's handler
                let t1 = CFAbsoluteTimeGetCurrent()
                try? await Task.sleep(nanoseconds: 500_000_000)
                let s = settle(from: t0)
                ms.append(s.settle); handler.append((t1 - t0) * 1000); busy.append(s.busy)
                out.append(String(format: "  switch->%@: handler %.1f ms, settle %.1f ms, main-thread busy %.1f ms", t.rawValue, (t1 - t0) * 1000, s.settle, s.busy))
            }
            let s = ms.sorted()
            out.append(String(format: "TAB SWITCH %@ n=%d: settle median %.1f max %.1f ms; handler median %.1f max %.1f ms; busy median %.1f ms | %@",
                              label, s.count, med(ms), s.last ?? 0, med(handler), handler.max() ?? 0, med(busy), stallSummary(since: m)))
            out.append("")
        }

        await idle("no workout", 4)
        await switches("no-workout")

        // Same throwaway workout as TAPBENCH / APPBENCH: 6 weight_reps exercises x 4 sets.
        session.startEmpty()
        for c in catalog.all(custom: raw).filter({ $0.tracking == "weight_reps" && !$0.name.isEmpty }).prefix(6) { session.add(c, raw: raw) }
        for ei in 0..<(session.active?.exercises.count ?? 0) { while (session.active?.exercises[ei].sets.count ?? 0) < 4 { session.addSet(ei) } }
        session.presented = false
        setTab(.home)
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        await idle("minimized workout", 4)
        await switches("minimized-workout")

        // Set checks with the workout sheet open (D025).
        session.presented = true
        status = "Measuring: set checks (workout sheet)"
        try? await Task.sleep(nanoseconds: 3_000_000_000)
        let nEx = session.active?.exercises.count ?? 0
        var sync: [Double] = [], settles: [Double] = [], busy: [Double] = []; let m = mark()
        for k in 0..<(nEx * 4) {
            status = "Measuring: set check \(k + 1)/\(nEx * 4)"
            try? await Task.sleep(nanoseconds: 400_000_000)
            let t0 = CFAbsoluteTimeGetCurrent()
            session.toggle(k / 4, k % 4, raw: store.backup.raw, settings: store.backup.settings, to: true)   // what SetRow's deferred check calls
            let t1 = CFAbsoluteTimeGetCurrent()
            try? await Task.sleep(nanoseconds: 300_000_000)
            let s = settle(from: t0)
            sync.append((t1 - t0) * 1000); settles.append(s.settle); busy.append(s.busy)
            out.append(String(format: "  set %d: toggle() %.1f ms, settle %.1f ms, main-thread busy %.1f ms", k + 1, (t1 - t0) * 1000, s.settle, s.busy))
        }
        out.append(String(format: "SET CHECK n=%d: toggle() median %.1f max %.1f ms; settle median %.1f max %.1f ms; busy median %.1f ms | %@",
                          sync.count, med(sync), sync.max() ?? 0, med(settles), settles.max() ?? 0, med(busy), stallSummary(since: m)))

        session.cancel()   // throwaway workout is dropped; rest alert and Live Activity go with it
        setTab(.home)
        stopWatch()
        out.append(""); out.append("settle = end of the last main-thread turn of 8 ms or more after the tap. Lower is better. Thermal at end: "
                                    + ["nominal", "fair", "serious", "critical"][min(3, ProcessInfo.processInfo.thermalState.rawValue)])
        report = Report(text: out.joined(separator: "\n"))
    }
}

struct DeviceBenchReportSheet: View {
    let report: DeviceBench.Report
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ScrollView { Text(report.text).font(.system(size: Theme.fs11, design: .monospaced)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding(16) }
                .navigationTitle("On-device bench").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) { Button("Done") { dismiss() } }
                    ToolbarItem(placement: .topBarTrailing) { ShareLink(item: report.text, subject: Text("Jacked on-device bench")) { Label("Share", systemImage: "square.and.arrow.up") } }
                }
        }.blackNavBar()
        .preferredColorScheme(.dark)
        .popup()
    }
}
