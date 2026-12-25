import Foundation
import SwiftUI

/// A question the live sync needs answered (the PWA's showConfirm calls inside the live code).
struct LivePrompt: Identifiable, Equatable {
    let id = UUID()
    let message: String, ok: String, cancel: String
}

/// The watch's live heart rate / calories, shown while fresh (written every ~10 s).
struct WatchHRStats: Equatable { var hr: Int?; var kcal: Int?
    var text: String { [hr.map { "\($0) bpm" }, kcal.map { "\($0) kcal" }].compactMap { $0 }.joined(separator: " \u{00B7} ") }
}

/// One `live_workouts` row (one per account): the workout in progress, shared phone <-> watch.
struct LiveRow {
    var sessionId: String
    var status: String                 // active | finished | discarded
    var doc: [String: JSONValue]       // in-memory form (LiveDoc.liveIn applied)
    var rev: Int
    var updatedAt: Date?
    var updatedBy: String?
    var hr: Int?, kcal: Int?
    var statsAt: Date?
}

enum LiveFinishClaim {
    case won(doc: [String: JSONValue]?, rev: Int)
    case lost
}

/// D011: the live shared workout, phone side. A port of the PWA's LIVE SHARED WORKOUT section
/// (index.html:3440-4017), same rules, same table, same wire contract (watch-client/WATCH_BRIDGE.md A17):
///  - the open workout is the shared doc; writes are debounced (1.2 s) compare-and-swap on `rev`;
///  - Realtime (+ a 5 s poll while it is down) brings the other device's changes in; merge = newest stamp wins;
///  - Finish is claimed once on the server (first finish wins); the loser commits nothing and closes;
///  - a device with nothing open offers to resume a fresh live workout from the watch / other phone;
///  - offline / no answer in 4 s: finish locally, queue the doc, settle with the server later.
/// The pure rules (merge, wire form, fold) are LiveDoc / LiveWire and are parity-tested against the PWA's own code.
@MainActor
final class LiveSync: ObservableObject {
    nonisolated static let debounceMs = 1200.0, pollMs = 5000.0, finishTimeoutSec = 4.0, requestTimeoutSec = 10.0
    nonisolated static let staleMs = 90.0 * 60 * 1000   // an 'active' row untouched this long is abandoned (LIVE_STALE_MS, wire contract; not an auto-finish limit)

    // MARK: wiring (set by MainTabView through attach)
    private weak var session: WorkoutSession?
    private weak var store: BackupStore?
    private weak var auth: AuthStore?
    private var catalog: ExerciseCatalog?
    private let http = SupabaseHTTP()
    private let realtime = LiveRealtime()

    // MARK: published UI state
    @Published var prompt: LivePrompt?
    @Published var stats: WatchHRStats?
    private var promptContinuation: CheckedContinuation<Bool, Never>?

    // MARK: engine state (the PWA's _live* variables)
    var shadow: LiveWire.Shadow?
    private(set) var dirty = false
    private var pushTask: Task<Void, Never>?
    private var busy: Task<String, Never>?
    private var again = false
    private var pollAt = Date.distantPast
    private var pollLoop: Task<Void, Never>?
    private var solo: String?
    private var offered = Set<String>()
    private var seen: String?
    private var seenAt = Date.distantPast
    /// _liveHold: do not publish a just-found local workout before "Resume your unfinished workout?" is answered.
    var hold: Bool { session?.askResume ?? false }
    var finLock: String?
    private(set) var counters = (writes: 0, casMiss: 0, commits: 0, dupFinish: 0, recomputes: 0)
    /// DEBUG hook log (DevHooks): what the engine did, for the simulator proof.
    private(set) var trail: [String] = []

    static let queueKey = "jacked_liveFinishQ", declinedKey = "jacked_liveDeclined"

    var on: Bool { auth?.session?.code != nil && store != nil }
    private var code: String? { auth?.session?.code }
    private var now: Double { Double(WorkoutSession.nowMs) }

    private func note(_ s: String) {
        trail.append(s); if trail.count > 60 { trail.removeFirst() }
        DevHooks.log("live: \(s)")
    }

    // MARK: lifecycle

    func attach(session: WorkoutSession, store: BackupStore, auth: AuthStore, catalog: ExerciseCatalog) {
        self.session = session; self.store = store; self.auth = auth; self.catalog = catalog
    }

    /// liveBoot(): subscribe, flush finishes made offline, then one reconcile.
    func boot() {
        guard on, let code else { return }
        realtime.onChange = { [weak self] in self?.schedule(ms: 250) }
        realtime.start(code: code) { [weak self] in await self?.auth?.validSession()?.accessToken }
        pollLoop?.cancel()
        // updWT's fallback: while a workout is open and Realtime is down, reconcile every 5 s.
        pollLoop = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                guard let self, self.on, self.session?.active != nil, !self.realtime.subscribed,
                      Date().timeIntervalSince(self.pollAt) * 1000 > Self.pollMs else { continue }
                self.pollAt = Date(); _ = await self.sync()
            }
        }
        Task { await flushFinishQueue(); _ = await sync() }
    }

    func shutdown() {
        realtime.stop(); pollLoop?.cancel(); pollLoop = nil; pushTask?.cancel(); pushTask = nil
        stats = nil; shadow = nil
    }

    /// Back in the foreground (visibilitychange): reconcile, and settle anything finished offline.
    func becameActive() {
        guard on else { return }
        if realtime.runningFor == nil { boot() } else { Task { await flushFinishQueue() }; schedule(ms: 300) }
    }

    // MARK: ids and device

    var device: String { LiveWire.deviceId }
    func from(_ dev: String?) -> String {
        let d = (dev ?? "").lowercased()
        return d.hasPrefix("watchos") ? "Apple Watch" : (d.hasPrefix("wear") || d.contains("watch")) ? "watch" : d.hasPrefix("phone") ? "other phone" : "other device"
    }
    private func who(_ row: LiveRow) -> String { from(row.doc["startedBy"]?.string ?? row.updatedBy) }

    // MARK: stamping hooks (called by WorkoutSession)

    /// Stamp the open workout after any edit; true when something changed. The caller applies the result.
    func stamp(_ a: inout ActiveWorkout) -> Bool {
        let ch = LiveWire.stamp(&a, shadow: &shadow, now: now, me: device)
        if ch { dirty = true }
        return ch
    }
    /// liveRebase(): take the open workout as the stamped baseline without stamping anything new.
    func rebase() {
        shadow = nil
        guard var a = session?.active else { return }
        let d = dirty
        if LiveWire.stamp(&a, shadow: &shadow, now: now, me: device) { session?.applyQuiet(a) }
        dirty = d
    }
    func noteDuplicateFinish() { counters.dupFinish += 1 }
    func isSolo(_ id: String) -> Bool { solo == id }
    func cancelPush() { pushTask?.cancel(); pushTask = nil }
    /// liveSettle(_liveBusy): let an in-flight sync land first, but never wait on it forever.
    func settleInFlight() async {
        guard let b = busy else { return }
        await withTaskGroup(of: Void.self) { g in
            g.addTask { _ = await b.value }
            g.addTask { try? await Task.sleep(nanoseconds: UInt64(Self.finishTimeoutSec * 1e9)) }
            _ = await g.next(); g.cancelAll()
        }
    }
    func reset() { shadow = nil; dirty = false; finLock = nil; solo = nil; stats = nil; pushTask?.cancel() }

    func schedule(ms: Double = LiveSync.debounceMs) {
        guard on else { return }
        pushTask?.cancel()
        pushTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(ms * 1_000_000))
            guard !Task.isCancelled, let self else { return }
            self.pushTask = nil
            _ = await self.sync()
        }
    }

    // MARK: REST (live_workouts)

    private func token() async -> String? { await auth?.validSession()?.accessToken }

    private func timed<T: Sendable>(_ sec: Double = LiveSync.requestTimeoutSec, _ op: @escaping @Sendable () async throws -> T) async throws -> T {
        try await withThrowingTaskGroup(of: T.self) { g in
            g.addTask { try await op() }
            g.addTask { try await Task.sleep(nanoseconds: UInt64(sec * 1e9)); throw SupabaseError(status: SupabaseError.unreachableStatus, code: nil, message: "live request timeout") }
            defer { g.cancelAll() }
            return try await g.next()!
        }
    }

    private static func parseDate(_ s: String?) -> Date? {
        guard var s else { return nil }
        // "2026-11-29T20:00:00.123456+00:00": keep three fraction digits for ISO8601DateFormatter.
        if let r = s.range(of: #"\.\d+"#, options: .regularExpression) {
            let frac = String(s[r].dropFirst().prefix(3)).padding(toLength: 3, withPad: "0", startingAt: 0)
            s.replaceSubrange(r, with: "." + frac)
        }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }

    /// liveRead(code): the row, or nil. Any failure throws (a failed read means no write).
    func read(_ code: String) async throws -> LiveRow? {
        guard let tok = await token() else { throw SupabaseError(status: 0, code: nil, message: "signed out") }
        let h = http
        let data = try await timed { try await h.send("GET", "rest/v1/live_workouts",
            query: [URLQueryItem(name: "code", value: "eq.\(code)"),
                    URLQueryItem(name: "select", value: "session_id,status,doc,rev,updated_at,updated_by,hr,kcal,stats_at")],
            bearer: tok, headers: ["Cache-Control": "no-cache"]) }
        guard let first = (try JSONDecoder().decode([JSONValue].self, from: data)).first, let o = first.object,
              let sid = o["session_id"]?.string, let doc = o["doc"]?.object else { return nil }
        return LiveRow(sessionId: sid, status: o["status"]?.string ?? "active", doc: LiveDoc.liveIn(doc), rev: Int(o["rev"]?.double ?? 1),
                       updatedAt: Self.parseDate(o["updated_at"]?.string), updatedBy: o["updated_by"]?.string,
                       hr: o["hr"]?.double.map(Int.init), kcal: o["kcal"]?.double.map(Int.init), statsAt: Self.parseDate(o["stats_at"]?.string))
    }

    private func wirePatch(_ p: [String: JSONValue]) -> [String: JSONValue] {
        var p = p
        if let d = p["doc"]?.object { p["doc"] = .object(LiveDoc.liveOut(d)) }
        return p
    }
    private static func nowISO() -> String { WorkoutSession.isoNow() }

    /// liveCas: lands only if nobody wrote since we read `rev`.
    func cas(_ code: String, _ rev: Int, _ patch: [String: JSONValue]) async throws -> Bool {
        guard let tok = await token() else { throw SupabaseError(status: 0, code: nil, message: "signed out") }
        var body = wirePatch(patch)
        body["rev"] = .number(Double(rev + 1)); body["updated_at"] = .string(Self.nowISO()); body["updated_by"] = .string(device)
        let h = http, b = body
        let data = try await timed { try await h.send("PATCH", "rest/v1/live_workouts",
            query: [URLQueryItem(name: "code", value: "eq.\(code)"), URLQueryItem(name: "rev", value: "eq.\(rev)"), URLQueryItem(name: "select", value: "rev")],
            body: b, bearer: tok, headers: ["Prefer": "return=representation"]) }
        if (try JSONDecoder().decode([JSONValue].self, from: data)).isEmpty { counters.casMiss += 1; return false }
        counters.writes += 1
        return true
    }

    /// liveInsert: false when another device inserted first (23505).
    func insert(_ code: String, _ patch: [String: JSONValue]) async throws -> Bool {
        guard let tok = await token() else { throw SupabaseError(status: 0, code: nil, message: "signed out") }
        var body = wirePatch(patch)
        body["code"] = .string(code); body["rev"] = .number(1); body["updated_at"] = .string(Self.nowISO()); body["updated_by"] = .string(device)
        let h = http, b = body
        do { _ = try await timed { try await h.send("POST", "rest/v1/live_workouts", body: b, bearer: tok) } }
        catch let e as SupabaseError where e.code == "23505" || e.status == 409 { counters.casMiss += 1; return false }
        counters.writes += 1
        return true
    }

    private func fresh(_ row: LiveRow?) -> Bool {
        guard let row, row.status == "active" else { return false }
        return Date().timeIntervalSince(row.updatedAt ?? .distantPast) * 1000 < Self.staleMs
    }

    // MARK: prompts

    /// showConfirm for the live flows. Never stacks on another open question.
    private func ask(_ message: String, ok: String, cancel: String) async -> Bool {
        if promptContinuation != nil { return false }
        return await withCheckedContinuation { c in
            promptContinuation = c
            prompt = LivePrompt(message: message, ok: ok, cancel: cancel)
        }
    }
    func answer(_ yes: Bool) {
        let c = promptContinuation; promptContinuation = nil; prompt = nil
        c?.resume(returning: yes)
    }
    var asking: Bool { promptContinuation != nil }

    // MARK: sync (liveSync / _liveSyncOnce)

    /// One reconcile at a time; a request that arrives mid-flight runs once more after it.
    @discardableResult
    func sync() async -> String {
        if let b = busy { again = true; return await b.value }
        let t = Task { @MainActor [self] () -> String in
            var r = "off"
            repeat { again = false; r = await syncOnce() } while again
            busy = nil
            return r
        }
        busy = t
        return await t.value
    }

    private func see(_ id: String, at: Date = Date()) { seen = id; seenAt = at }

    private func syncOnce() async -> String {
        guard on, let code else { return "off" }
        for _ in 0..<5 {
            let row: LiveRow?
            do { row = try await read(code) } catch { note("read failed: \(error.localizedDescription)"); return "error" }   // a failed read means no write
            showStats(row)
            guard session?.active != nil else { return await idle(row) }
            if finLock != nil || hold { return "busy" }
            guard let id = session?.active?.id else { return "gone" }
            if solo == id { return "solo" }
            session?.restamp()
            guard let a = session?.active else { return "gone" }
            let mine = LiveWire.doc(a)
            do {
                guard let row else {
                    if try await insert(code, ["session_id": .string(id), "status": .string("active"), "doc": .object(mine)]) { dirty = false; see(id); note("inserted"); return "inserted" }
                    continue
                }
                if row.sessionId != id {
                    // Ours WAS on the row and another session replaced it: ended elsewhere. Close; do not offer to fold a saved workout.
                    if seen == id, Date().timeIntervalSince(seenAt) * 1000 < Self.staleMs, !dirty {
                        await closeRemote(nil, .ended, by: row.updatedBy); return "ended"
                    }
                    if fresh(row) { return await otherSession(row) }
                    // A finished / discarded / abandoned earlier session: this Start replaces it.
                    if try await cas(code, row.rev, ["session_id": .string(id), "status": .string("active"), "doc": .object(mine),
                                                      "hr": .null, "kcal": .null, "stats_at": .null]) { dirty = false; see(id); note("replaced"); return "replaced" }
                    continue
                }
                see(id, at: row.updatedAt ?? Date())
                if row.status == "discarded" { await closeRemote(nil, .discarded, by: row.updatedBy); return "discarded" }
                let merged = LiveDoc.merge(row.doc, mine) ?? mine
                if row.status == "finished" {
                    let r = try await late(code, row, merged)
                    if r == "retry-late" { continue }
                    return r
                }
                let ahead = LiveDoc.canon(.object(merged)) != LiveDoc.canon(.object(row.doc))
                if ahead, !(try await cas(code, row.rev, ["doc": .object(merged)])) { continue }   // lost the race: re-read, re-merge
                dirty = false
                adopt(merged)
                note(ahead ? "written" : "clean")
                return ahead ? "written" : "clean"
            } catch { note("write failed: \(error.localizedDescription)"); return "error" }
        }
        note("version contention, gave up after 5 attempts")
        return "contention"
    }

    /// liveAdopt: take in a merged doc without losing anything typed here since it was built.
    private func adopt(_ doc: [String: JSONValue]) {
        guard let session, let aw = session.active, doc["id"]?.string == aw.id else { return }
        session.restamp()
        guard let cur = session.active else { return }
        let curDoc = LiveWire.doc(cur)
        let m = LiveDoc.merge(doc, curDoc) ?? curDoc
        if LiveDoc.canon(.object(m)) != LiveDoc.canon(.object(doc)) { dirty = true; schedule() }
        if LiveDoc.canon(.object(m)) == LiveDoc.canon(.object(curDoc)) { return }
        let ids = cur.exercises.map { $0.lid ?? "" }
        let next = LiveWire.workout(from: m, local: cur, now: now, img: imageFor)
        session.adoptRemote(next, touch: LiveDoc.touch(m), orderChanged: next.exercises.map { $0.lid ?? "" } != ids)
        rebase()
    }

    private func imageFor(_ exId: String) -> String? {
        guard let catalog, let raw = store?.backup.raw else { return nil }
        return catalog.byId(exId, raw: raw).image.map { ExerciseImages.base + $0 }
    }

    // MARK: stats

    private func showStats(_ row: LiveRow?) {
        guard let row, let a = session?.active, row.sessionId == a.id, (row.hr ?? 0) > 0 || (row.kcal ?? 0) > 0,
              Date().timeIntervalSince(row.statsAt ?? .distantPast) < 30 else { if stats != nil { stats = nil }; return }
        let s = WatchHRStats(hr: (row.hr ?? 0) > 0 ? row.hr : nil, kcal: (row.kcal ?? 0) > 0 ? row.kcal : nil)
        if stats != s { stats = s }
    }

    // MARK: another device has a different session live

    private func otherSession(_ row: LiveRow) async -> String {
        guard !asking, let mineId = session?.active?.id else { return "asking" }
        let yes = await ask("A workout is already in progress on your \(who(row)). Add this workout's sets to it?", ok: "Add to it", cancel: "Keep separate")
        guard session?.active?.id == mineId else { return "gone" }
        if !yes { solo = mineId; session?.toast = "This workout stays on this phone"; return "solo" }
        let fresh: LiveRow?
        do { fresh = try await read(code ?? "") } catch { return "error" }
        guard session?.active?.id == mineId else { return "gone" }
        guard let f = fresh, self.fresh(f) else { again = true; return "retry" }   // it ended meanwhile: ours simply takes the row
        session?.restamp()
        guard let a = session?.active else { return "gone" }
        let folded = LiveDoc.fold(f.doc, LiveWire.doc(a), now: now, me: device)
        let next = LiveWire.workout(from: folded, local: a, now: now, img: imageFor)
        session?.adoptRemote(next, touch: 0, orderChanged: true)
        rebase(); dirty = true; again = true
        note("folded into the other device's workout")
        return "folded"
    }

    // MARK: the other device finished this session while we still had it open

    private func late(_ code: String, _ row: LiveRow, _ merged: [String: JSONValue]) async throws -> String {
        let late = LiveDoc.canon(.object(merged)) != LiveDoc.canon(.object(row.doc))
        if late {
            if !(try await cas(code, row.rev, ["doc": .object(merged)])) { return "retry-late" }
            _ = await recompute(merged, rev: row.rev + 1, create: true)
            await closeRemote(merged, .late, by: row.updatedBy)
            return "late-merged"
        }
        // THIS device's own Finish won the claim, but the app died before committing it: commit it now.
        if mine(row), !(store?.backup.history.contains { $0.id == row.doc["id"]?.string } ?? false) {
            if !(await recompute(row.doc, rev: row.rev, create: true)) { session?.finishUnsaved(); return "unsaved" }
            await closeRemote(row.doc, .mine, by: row.updatedBy)
            return "closed-mine"
        }
        await closeRemote(row.doc, .finished, by: row.updatedBy)
        return "closed"
    }
    /// Was this finished row's Finish claimed from this device? (finish nonce: device + ":" + random)
    private func mine(_ row: LiveRow) -> Bool { (row.doc["finishedBy"]?.string ?? "").hasPrefix(device + ":") }

    enum CloseWhy { case discarded, ended, late, finished, mine }

    /// liveCloseRemote: close the local copy after another device ended the session.
    func closeRemote(_ doc: [String: JSONValue]?, _ why: CloseWhy, by: String?) async {
        guard let session else { return }
        pushTask?.cancel(); pushTask = nil
        let name = from(by)
        let a = doc.map { LiveWire.workout(from: $0, local: nil, now: now, img: { _ in nil }) }
        session.closeFromRemote()
        reset()
        NotificationCenter.default.post(name: .jackedOpenTab, object: "home")
        switch why {
        case .discarded: session.toast = "Workout discarded on your \(name)"; return
        case .ended: session.toast = "This workout was ended on your \(name)"; pullSoon(); return
        case .late: session.toast = "Your extra sets were added to the workout finished on your \(name)"; return
        default: break
        }
        // Summary from the finished doc; the finishing device committed history + PRs, and they arrive through the normal backup pull.
        if let a, let doc, let store {
            let bw = jsNum(store.backup.raw["jk_bw"])
            let ts = a.exercises.reduce(0) { $0 + $1.sets.filter(\.done).count }
            let vol = a.exercises.reduce(0.0) { v, e in
                WorkoutMath.isWT(e) ? v + e.sets.filter(\.done).reduce(0.0) { $0 + WorkoutMath.volWeight(e, $1, workoutId: a.id, bw: bw) * max(0, $1.reps) } : v
            }
            let t = LiveDoc.touch(doc)
            let sec = max(0, Int(((t - (a.startedAt > 0 ? a.startedAt : t)) / 1000).rounded(.down)))
            session.summary = WorkoutSession.Summary(
                name: (a.name.isEmpty || a.name == "Quick Workout") ? WorkoutMath.autoName(a.exercises, bw: bw) : a.name,
                duration: String(format: "%02d:%02d", sec / 60, sec % 60), sets: ts, volume: vol.rounded(.toNearestOrAwayFromZero),
                startedAt: a.startedAt > 0 ? a.startedAt : nil, prs: [], suggested: [], exerciseIds: a.exercises.map(\.exId), routine: nil, notes: [], savedToServer: true)
        }
        session.toast = why == .mine ? "Workout saved" : "Workout finished on your \(name)"
        pullSoon()
    }

    /// The finishing device's history entry arrives through the normal backup pull (5 s and 30 s after).
    private func pullSoon() {
        for s in [5.0, 30.0] {
            Task { [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(s * 1e9))
                guard let self, let store = self.store, let auth = self.auth, self.session?.active == nil else { return }
                await store.refresh(auth: auth)
            }
        }
    }

    // MARK: nothing open here

    /// liveIdle: settle late sets into a finished entry, or offer to resume another device's live workout.
    private func idle(_ row: LiveRow?) async -> String {
        guard let row else { return "idle" }
        if row.status == "finished" { _ = await recompute(row.doc, rev: row.rev, create: false); return "idle" }
        guard fresh(row), !hold else { return "idle" }
        #if DEBUG
        if ProcessInfo.processInfo.environment["JACKED_DEV_NORESUME"] == "1" { return "idle" }  // parity shots: no resume dialog over the page
        #endif
        let id = row.sessionId
        if row.updatedBy == device || offered.contains(id) || Self.declined.contains(id)
            || (store?.backup.history.contains { $0.id == id } ?? false) || asking { return "idle" }
        offered.insert(id)
        let ok = await ask("Resume the workout from your \(who(row))?", ok: "Resume", cancel: "Not now")
        if !ok { Self.decline(id); return "declined" }
        return await resumeRemote()
    }

    private func resumeRemote() async -> String {
        guard session?.active == nil, on, let code else { return "busy" }
        let row: LiveRow?
        do { row = try await read(code) } catch { return "error" }
        guard let row, fresh(row), session?.active == nil else { return "gone" }
        let a = LiveWire.workout(from: row.doc, local: nil, now: now, img: imageFor)
        finLock = nil; solo = nil
        let last = LiveDoc.touch(row.doc)
        session?.resumeFromRemote(a, touch: last > 0 ? last : a.startedAt)   // its last input, not now: opening it here is not input
        see(row.sessionId, at: row.updatedAt ?? Date()); rebase(); dirty = false
        note("resumed from \(who(row))")
        return "resumed"
    }

    static var declined: [String] {
        (UserDefaults.standard.array(forKey: declinedKey) as? [String]) ?? []
    }
    static func decline(_ id: String) {
        UserDefaults.standard.set(Array((declined + [id]).suffix(20)), forKey: declinedKey)
    }

    // MARK: finish (liveClaimFinish)

    /// Finish CAS: flip the row to 'finished' with the final merged doc. Won = commit it; lost = it was finished elsewhere.
    /// No answer in 4 s / offline: finish here and settle with the server later (the doc is queued).
    func claimFinish(_ doc: [String: JSONValue]) async -> LiveFinishClaim {
        guard let code else { return .won(doc: nil, rev: 0) }
        let id = doc["id"]?.string ?? ""
        let run: @MainActor () async throws -> LiveFinishClaim = { [self] in
            for _ in 0..<5 {
                let row = try await read(code)
                guard let row else {
                    if try await insert(code, ["session_id": .string(id), "status": .string("finished"), "doc": .object(doc)]) { return .won(doc: doc, rev: 1) }
                    continue
                }
                if row.sessionId != id {
                    if fresh(row) { return .won(doc: doc, rev: 0) }   // another session is live: this one finishes on its own
                    if try await cas(code, row.rev, ["session_id": .string(id), "status": .string("finished"), "doc": .object(doc),
                                                     "hr": .null, "kcal": .null, "stats_at": .null]) { return .won(doc: doc, rev: row.rev + 1) }
                    continue
                }
                var merged = LiveDoc.merge(row.doc, doc) ?? doc
                merged["finishedBy"] = doc["finishedBy"]
                if row.status == "finished" {
                    if let f = doc["finishedBy"]?.string, row.doc["finishedBy"]?.string == f { return .won(doc: row.doc, rev: row.rev) }   // our own win, the reply was lost
                    return .lost
                }
                if try await cas(code, row.rev, ["status": .string("finished"), "doc": .object(merged)]) { return .won(doc: merged, rev: row.rev + 1) }
            }
            throw SupabaseError(status: -2, code: nil, message: "version contention")
        }
        do {
            return try await withThrowingTaskGroup(of: LiveFinishClaim.self) { g in
                g.addTask { @MainActor in try await run() }
                g.addTask { try await Task.sleep(nanoseconds: UInt64(Self.finishTimeoutSec * 1e9)); throw SupabaseError(status: -2, code: nil, message: "timeout") }
                defer { g.cancelAll() }
                return try await g.next()!
            }
        } catch {
            note("finish claim failed (\(error.localizedDescription)): finishing here, queued")
            queueFinish(doc)
            return .won(doc: nil, rev: 0)
        }
    }

    // MARK: offline finish queue

    private func queue() -> [[String: JSONValue]] {
        guard let d = UserDefaults.standard.data(forKey: Self.queueKey), let a = try? JSONDecoder().decode([JSONValue].self, from: d) else { return [] }
        return a.compactMap(\.object)
    }
    private func saveQueue(_ q: [[String: JSONValue]]) {
        if let d = try? JSONEncoder().encode(q.map(JSONValue.object)) { UserDefaults.standard.set(d, forKey: Self.queueKey) }
    }
    func queueFinish(_ doc: [String: JSONValue]) {
        saveQueue((queue().filter { $0["id"] != doc["id"] } + [doc]).suffix(5).map { $0 })
    }

    /// A finish made offline: tell the server now. If the other device also finished meanwhile, the two docs merge
    /// and this device's entry is recomputed.
    func flushFinishQueue() async {
        guard on, let code else { return }
        for doc in queue() {
            do {
                var done = false
                for _ in 0..<5 where !done {
                    let row = try await read(code)
                    guard let row else { done = try await insert(code, ["session_id": doc["id"] ?? .null, "status": .string("finished"), "doc": .object(doc)]); continue }
                    if row.sessionId != doc["id"]?.string { done = true; break }   // a newer session owns the row now
                    var merged = LiveDoc.merge(row.doc, doc) ?? doc
                    if row.status != "finished" { merged["finishedBy"] = doc["finishedBy"] }
                    if row.status == "finished", LiveDoc.canon(.object(merged)) == LiveDoc.canon(.object(row.doc)) {
                        _ = await recompute(row.doc, rev: row.rev, create: false); done = true; break
                    }
                    if try await cas(code, row.rev, ["status": .string("finished"), "doc": .object(merged)]) {
                        _ = await recompute(merged, rev: row.rev + 1, create: false); done = true
                    }
                }
                if done { saveQueue(queue().filter { $0["id"] != doc["id"] }) }
            } catch { note("finish queue flush: \(error.localizedDescription)"); return }
        }
    }

    // MARK: discard

    /// liveDiscard: Discard ends it on every device.
    func discard(_ id: String) async {
        guard on, let code else { return }
        do {
            for _ in 0..<5 {
                guard let row = try await read(code), row.sessionId == id, row.status == "active" else { return }
                if try await cas(code, row.rev, ["status": .string("discarded")]) { note("discarded on the server"); return }
            }
        } catch { note("discard: \(error.localizedDescription)") }
    }

    // MARK: recompute (liveRecompute)

    /// A finished doc (possibly with late sets) -> this device's history entry, totals and PRs recomputed. `create`: build the
    /// entry if this device does not have it yet (it brought the late sets). PR records only ever move up.
    @discardableResult
    func recompute(_ doc: [String: JSONValue], rev: Int, create: Bool) async -> Bool {
        guard let store, let auth, let id = doc["id"]?.string else { return false }
        let hist = store.backup.raw["jk_hist"]?.array ?? []
        let idx = hist.firstIndex { $0["id"]?.string == id }
        if idx == nil && !create { return false }
        if let idx, (hist[idx]["lrev"]?.double ?? 0) >= Double(rev) { return false }
        let a = LiveWire.workout(from: doc, local: nil, now: now, img: { _ in nil })
        var saved = false
        let ok = await store.edit(auth: auth) { raw in
            var h = raw["jk_hist"]?.array ?? []
            let bw = jsNum(raw["jk_bw"])
            if let i = h.firstIndex(where: { $0["id"]?.string == id }) {
                guard var old = h[i].object else { return }
                var oldNotes: [String: JSONValue] = [:]
                for e in old["exercises"]?.array ?? [] { if let id = e["exId"]?.string, let n = e["note"]?.string, !n.isEmpty { oldNotes[id] = .string(n) } }
                let noteNow = raw["jk_exNotes"]?.object ?? [:]
                let exs = a.exercises
                let exJSON: [JSONValue] = exs.map { e in
                    var o = e.json
                    if let u = e.imgUrl, u.hasPrefix("data:") { o["imgUrl"] = .null }
                    if let n = noteNow[e.exId]?.string, !n.isEmpty { o["note"] = .string(n) }
                    if let n = oldNotes[e.exId] { o["note"] = n }
                    return .object(o)
                }
                var psMap: [String: [String: JSONValue]] = [:], gsMap: [String: [String: JSONValue]] = [:]
                var psOrder: [String] = [], gsOrder: [String] = []
                for p in old["prSets"]?.array ?? [] { if let k = p["exId"]?.string, let o = p.object { if psMap[k] == nil { psOrder.append(k) }; psMap[k] = o } }
                for p in old["sugSets"]?.array ?? [] { if let k = p["exId"]?.string, let o = p.object { if gsMap[k] == nil { gsOrder.append(k) }; gsMap[k] = o } }
                let got = WorkoutMath.commitPRs(a, raw: &raw, bw: bw, now: Self.nowISO())
                func hit(_ p: WorkoutMath.PRHit) -> [String: JSONValue] { ["exId": .string(p.exId), "ei": .number(Double(p.ei)), "si": .number(Double(p.si)), "weight": .number(p.weight), "reps": .number(p.reps)] }
                for p in got.list { if psMap[p.exId] == nil { psOrder.append(p.exId) }; psMap[p.exId] = hit(p) }
                for p in got.suggested { if gsMap[p.exId] == nil { gsOrder.append(p.exId) }; gsMap[p.exId] = hit(p) }
                // The documented set is not always the e1RM-best one (prWeightStep), so find the set by its numbers.
                func at(_ exId: String, _ p: [String: JSONValue]) -> [String: JSONValue]? {
                    guard let ei = exs.firstIndex(where: { $0.exId == exId }) else { return nil }
                    let ex = exs[ei], w = jsNum(p["weight"]), r = jsNum(p["reps"])
                    if let si = ex.sets.firstIndex(where: { $0.done && WorkoutMath.effWeight(ex, $0, bw: bw) == w && $0.reps == r }) {
                        return ["exId": .string(exId), "ei": .number(Double(ei)), "si": .number(Double(si)), "weight": .number(w), "reps": .number(r)]
                    }
                    guard let b = WorkoutMath.prBest(ex, bw: bw) else { return nil }
                    return ["exId": .string(exId), "ei": .number(Double(ei)), "si": .number(Double(b.si)), "weight": .number(b.weight), "reps": .number(b.reps)]
                }
                let prSets = psOrder.compactMap { k in psMap[k].flatMap { at(k, $0) } }
                let sugSets = gsOrder.compactMap { k in gsMap[k].flatMap { at(k, $0) } }
                    .filter { WorkoutMath.prE1rm($0) > jsNum(psMap[$0["exId"]?.string ?? ""]?["weight"]) + WorkoutMath.sugEps }
                let sets = exs.reduce(0) { $0 + $1.sets.filter(\.done).count }
                let vol = exs.reduce(0.0) { v, e in
                    WorkoutMath.isWT(e) ? v + e.sets.filter(\.done).reduce(0.0) { $0 + WorkoutMath.volWeight(e, $1, workoutId: id, bw: bw) * max(0, $1.reps) } : v
                }
                old["exercises"] = .array(exJSON); old["sets"] = .number(Double(sets)); old["totalVolume"] = .number(vol.rounded(.toNearestOrAwayFromZero))
                old["prCount"] = .number(Double(prSets.count)); old["prSets"] = .array(prSets.map(JSONValue.object))
                if old["prRule"]?.double == 2 || old["sugSets"] != nil { old["sugSets"] = .array(sugSets.map(JSONValue.object)) }
                old["lrev"] = .number(Double(rev))
                h[i] = .object(old)
            } else {
                let end = LiveDoc.touch(doc) > 0 ? LiveDoc.touch(doc) : Double(WorkoutSession.nowMs)
                var rec = WorkoutMath.buildFinishRec(a, endMs: end, raw: &raw, now: Self.nowISO()).rec
                rec["lrev"] = .number(Double(rev))
                h = WorkoutMath.histInsert(h, rec)
            }
            raw["jk_hist"] = .array(h)
            saved = true
        }
        counters.recomputes += 1
        note("recomputed history entry (rev \(rev), saved to server: \(ok))")
        return saved
    }
}

/// The live sync's two questions ("Resume the workout from your watch?", "Add this workout's sets to it?") as an alert.
struct LivePromptModifier: ViewModifier {
    @ObservedObject var live: LiveSync
    func body(content: Content) -> some View {
        content.choiceConfirm(live.prompt?.message ?? "", cancel: live.prompt?.cancel ?? "Cancel",
                              isPresented: Binding(get: { live.prompt != nil }, set: { if !$0 && live.prompt != nil { live.answer(false) } }),
                              choices: [ChoiceButton(title: live.prompt?.ok ?? "OK") { live.answer(true) }],
                              onCancel: { live.answer(false) })
    }
}
