import Foundation

/// Supabase Realtime (Phoenix channels, vsn 1.0.0) for one table filter: the PWA's liveSubscribe()
/// (`SUPA.channel('jk_live_workouts').on('postgres_changes', {event:'*', table:'live_workouts', filter:'code=eq.<me>'})`).
/// No SDK, same as the REST layer. It reports "a row of mine changed" and whether the channel is SUBSCRIBED;
/// the sync engine reads the row itself. While it is not SUBSCRIBED the engine polls every 5 s, as the PWA does.
@MainActor
final class LiveRealtime {
    var onChange: (() -> Void)?
    var onStatus: ((Bool) -> Void)?
    private(set) var subscribed = false { didSet { if oldValue != subscribed { onStatus?(subscribed) } } }
    private var runner: Task<Void, Never>?
    private var socket: URLSessionWebSocketTask?
    private(set) var runningFor: String?

    static let topic = "realtime:jk_live_workouts"

    func start(code: String, token: @escaping @MainActor () async -> String?) {
        if runningFor == code, runner != nil { return }
        stop()
        runningFor = code
        runner = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                await self.session(code: code, token: token)
                self.subscribed = false
                try? await Task.sleep(nanoseconds: 3_000_000_000)   // back off, then rejoin (a rejoin catches up on anything missed)
            }
        }
    }

    func stop() {
        runner?.cancel(); runner = nil
        socket?.cancel(with: .goingAway, reason: nil); socket = nil
        subscribed = false; runningFor = nil
    }

    private func session(code: String, token: @escaping @MainActor () async -> String?) async {
        guard let tok = await token() else { try? await Task.sleep(nanoseconds: 5_000_000_000); return }
        var comps = URLComponents(url: SupabaseConfig.url.appendingPathComponent("realtime/v1/websocket"), resolvingAgainstBaseURL: false)!
        comps.scheme = "wss"
        comps.queryItems = [URLQueryItem(name: "apikey", value: SupabaseConfig.publishableKey), URLQueryItem(name: "vsn", value: "1.0.0")]
        guard let url = comps.url else { return }
        let ws = URLSession.shared.webSocketTask(with: url)
        socket = ws
        ws.resume()
        var ref = 1
        func send(_ topic: String, _ event: String, _ payload: [String: Any], joinRef: Bool = false) async {
            ref += 1
            var m: [String: Any] = ["topic": topic, "event": event, "payload": payload, "ref": String(ref)]
            if joinRef { m["join_ref"] = "1"; m["ref"] = "1" }
            if let d = try? JSONSerialization.data(withJSONObject: m), let s = String(data: d, encoding: .utf8) { try? await ws.send(.string(s)) }
        }
        await send(Self.topic, "phx_join", [
            "config": ["broadcast": ["ack": false, "self": false], "presence": ["key": ""],
                       "postgres_changes": [["event": "*", "schema": "public", "table": "live_workouts", "filter": "code=eq.\(code)"]],
                       "private": false],
            "access_token": tok,
        ], joinRef: true)
        var sentToken = tok
        let beat = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 25_000_000_000)
                if Task.isCancelled { return }
                await send("phoenix", "heartbeat", [:])
                // The access token expires hourly: hand the channel the refreshed one.
                if let t = await token(), t != sentToken { sentToken = t; await send(Self.topic, "access_token", ["access_token": t]) }
                _ = self
            }
        }
        defer { beat.cancel(); ws.cancel(with: .goingAway, reason: nil) }
        while !Task.isCancelled {
            guard let msg = try? await ws.receive() else { return }
            let text: String
            switch msg { case .string(let s): text = s; case .data(let d): text = String(decoding: d, as: UTF8.self); @unknown default: continue }
            guard let o = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any], let event = o["event"] as? String else { continue }
            switch event {
            case "phx_reply":
                if o["topic"] as? String == Self.topic, let p = o["payload"] as? [String: Any], p["status"] as? String == "ok", o["ref"] as? String == "1" {
                    let was = subscribed; subscribed = true
                    if !was { onChange?() }   // (re)join: catch up on anything missed meanwhile
                } else if o["ref"] as? String == "1" { return }   // join refused: rejoin after the back-off
            case "postgres_changes": onChange?()
            case "system":   // "Unable to subscribe to changes ..." (e.g. a bad token): not subscribed, the 5 s poll covers it
                if (o["payload"] as? [String: Any])?["status"] as? String == "error" { return }
            case "phx_error", "phx_close": return
            default: break
            }
        }
    }
}
