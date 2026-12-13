import Foundation

/// Lets the Live Activity's buttons reach the workout. In the running app they go through the live
/// WorkoutSession (so the open screen, the watch handoff and the save all see the change); in a background
/// launch with no screen they edit the saved active-workout file the same way and the next launch loads it.
@MainActor
enum LiveActivityControls {
    private static weak var session: WorkoutSession?
    private static weak var store: BackupStore?
    private static weak var auth: AuthStore?
    private static let ctxKey = "jk_liveact_ctx"

    /// What a screen-less launch needs: whose file, and the few blob keys the set maths reads.
    private struct Ctx: Codable { var code: String; var raw: [String: JSONValue] }

    /// Called once at app launch: from here on a button press finds its way in.
    static func install() {
        LiveActivityBridge.handler = { action in await LiveActivityControls.handle(action) }
    }

    static func register(session: WorkoutSession, store: BackupStore, auth: AuthStore) {
        self.session = session; self.store = store; self.auth = auth
    }

    /// The blob keys the maths reads, from the live store or, failing that, the copy kept for background launches.
    static func currentRaw() -> [String: JSONValue] {
        if let r = store?.backup.raw, !r.isEmpty {
            let keep: [String: JSONValue] = ["jk_settings", "jk_prs", "jk_holdPR", "jk_bw"].reduce(into: [:]) { if let v = r[$1] { $0[$1] = v } }
            if let code = session?.code { remember(code: code, raw: keep) }
            return r
        }
        return loadCtx()?.raw ?? [:]
    }

    private static func remember(code: String, raw: [String: JSONValue]) {
        guard let d = try? JSONEncoder().encode(Ctx(code: code, raw: raw)) else { return }
        UserDefaults.standard.set(d, forKey: ctxKey)
    }
    private static func loadCtx() -> Ctx? {
        UserDefaults.standard.data(forKey: ctxKey).flatMap { try? JSONDecoder().decode(Ctx.self, from: $0) }
    }

    static func handle(_ action: String) async {
        // Finish opens the app. From a cold launch the intent can run before the workout screen has registered,
        // so wait (up to ~10 s) for it instead of dropping the tap and leaving the card stuck on Finish.
        if action == "finish" {
            var waited = 0
            while session == nil || store == nil || auth == nil, waited < 40 {
                try? await Task.sleep(nanoseconds: 250_000_000); waited += 1
            }
        }
        if let live = session, let st = store {
            // Live app: same property the screen edits, so its didSet saves, mirrors to the watch and refreshes the card.
            guard let a = live.active else { return }
            if action == "finish" {
                // Same save path as Finish in the workout screen; active becomes nil, which brings the card down.
                guard LiveActivityOps.readyToFinish(a), let au = auth else { return }
                await live.finish(store: st, auth: au)
                if live.active == nil { await RestLiveActivity.syncNow(nil, raw: st.backup.raw) }
                return
            }
            // Card first: the number on the Lock Screen changes before the session's save / watch / share work
            // runs. The session's own refresh after that finds the card already showing this state and skips it.
            let raw = st.backup.raw
            _ = await LiveActivityOps.applyCardFirst(action, to: a, raw: raw,
                card: { await RestLiveActivity.syncNow($0, raw: raw) },
                commit: { live.active = $0 })
            return
        }
        // Background launch, no screen yet: work on the saved file. Finish needs the signed-in app (the intent opens
        // it); the card stays with its Finish button until the app is up, so there is never a dead end.
        if action == "finish" { return }
        guard let ctx = loadCtx() else { return }
        let url = WorkoutSession.fileURL(ctx.code)
        guard let d = try? Data(contentsOf: url), let a = try? JSONDecoder().decode(ActiveWorkout.self, from: d) else { return }
        _ = await LiveActivityOps.applyCardFirst(action, to: a, raw: ctx.raw,
            card: { await RestLiveActivity.syncNow($0, raw: ctx.raw) },
            commit: { next in
                guard let out = try? JSONEncoder().encode(next) else { return }
                try? out.write(to: url, options: .atomic)
                UserDefaults.standard.set(Double(WorkoutSession.nowMs), forKey: WorkoutSession.touchKey(ctx.code))
            })
    }
}
