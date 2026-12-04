import SwiftUI
import UIKit
import WebKit

/// Shake to flag (native twin of jacked-pwa/flag-shake.js).
/// A shake inside Jacked snapshots the app's own screen, bundles the app's recent console output,
/// the current route and app version (secrets scrubbed), tags the project "jacked" and opens
/// JatBot's flag page over the app. Same page and same message hand-off as the PWA, so the flag
/// lands in Jacked's own Flagging chat with no room picker.
///
/// iOS only delivers a shake (motionEnded) to the app that is in front: a shake while another app
/// is open cannot be seen. A shake while a text field is focused goes to the field (undo) and is
/// ignored here, same as the PWA.
/// Off switch: Profile > Shake to flag, or UserDefaults "flagShake.off".
/// JatBot address: Info.plist FlagShakeJatBotURL or UserDefaults "flagShake.jatbot"; empty = disabled.
final class FlagShake: NSObject {
    static let shared = FlagShake()
    static let project = "jacked"
    private static let offKey = "flagShake.off"

    /// Set by the screen router (MainTabView) so the bundle names the screen the shake happened on.
    var route = "launch"
    private var lastFire = Date.distantPast
    private var presenting = false
    private var ring: [String] = []
    private var started = false
    private var readers: [FileHandle] = []

    static var enabled: Bool {
        // 2026-12-04: OFF BY DEFAULT. The screenshot is the one trigger on phones. Opt in only with UserDefaults "flagShake.on" = true.
        get { UserDefaults.standard.bool(forKey: "flagShake.on") && !UserDefaults.standard.bool(forKey: offKey) }
        set { UserDefaults.standard.set(newValue, forKey: "flagShake.on"); UserDefaults.standard.set(!newValue, forKey: offKey) }
    }

    var jatbot: String {
        #if DEBUG
        if let e = ProcessInfo.processInfo.environment["FLAGSHAKE_JATBOT"], !e.isEmpty { return e }
        #endif
        if let u = UserDefaults.standard.string(forKey: "flagShake.jatbot"), !u.isEmpty { return u }
        return (Bundle.main.object(forInfoDictionaryKey: "FlagShakeJatBotURL") as? String) ?? ""
    }

    /// Call once at launch: starts the console ring (stdout/stderr are teed, still printed as before).
    func start() {
        guard !started else { return }
        started = true
        for fd in [Int32(1), Int32(2)] { tee(fd) }
        setvbuf(stdout, nil, _IOLBF, 0) // print() is block-buffered when stdout is a pipe; flush per line so the ring sees it
        #if DEBUG
        // Test hook: JACKED_DEV_LOGLINE=<text> prints one line so a planted fake secret can be seen being scrubbed.
        if let l = ProcessInfo.processInfo.environment["JACKED_DEV_LOGLINE"], !l.isEmpty { print(l) }
        #endif
        #if DEBUG
        // Test hook: JACKED_DEV_SHAKE=<seconds> sends a real motionEnded(.motionShake) through the key window.
        if let s = ProcessInfo.processInfo.environment["JACKED_DEV_SHAKE"], let sec = Double(s) {
            DispatchQueue.main.asyncAfter(deadline: .now() + sec) { Self.keyWindow()?.motionEnded(.motionShake, with: nil) }
        }
        #endif
    }

    private func tee(_ fd: Int32) {
        let orig = dup(fd)
        var p: [Int32] = [0, 0]
        guard pipe(&p) == 0 else { return }
        dup2(p[1], fd)
        let reader = FileHandle(fileDescriptor: p[0], closeOnDealloc: false)
        readers.append(reader)
        let level = fd == 2 ? "err" : "out"
        reader.readabilityHandler = { [weak self] h in
            let d = h.availableData
            if d.isEmpty { return }
            _ = d.withUnsafeBytes { write(orig, $0.baseAddress, d.count) }
            if let s = String(data: d, encoding: .utf8) { self?.push(level, s) }
        }
    }

    func push(_ level: String, _ text: String) {
        let t = text.split(whereSeparator: \.isNewline).map { Self.scrub(String($0)) }
        DispatchQueue.main.async {
            let ts = Self.clock.string(from: Date())
            for l in t where !l.isEmpty { self.ring.append("\(ts) \(level) \(String(l.prefix(600)))") }
            if self.ring.count > 80 { self.ring.removeFirst(self.ring.count - 80) }
        }
    }
    private static let clock: DateFormatter = { let f = DateFormatter(); f.dateFormat = "HH:mm:ss.SSS"; return f }()

    // MARK: scrubbing (same rules as the PWA module)

    private static let rules: [(NSRegularExpression, String)] = {
        let r: [(String, String)] = [
            (#"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}"#, "[redacted-jwt]"),
            (#"\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}"#, "$1 [redacted]"),
            (#"\b(sk|pk|rk|ghp|gho|xox[abp]|AKIA|AIza)[-_A-Za-z0-9]{12,}"#, "[redacted-key]"),
            (#"([?&#;]|\b)([A-Za-z0-9_.-]*(?:token|secret|passw(?:or)?d|pwd|api[-_]?key|apikey|auth|session|cookie|jwt)[A-Za-z0-9_.-]*)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s&;,"'}]+)"#, "$1$2$3[redacted]"),
            (#"\b[A-Fa-f0-9]{32,}\b"#, "[redacted-hex]"),
            (#"\b[A-Za-z0-9+/_-]{40,}={0,2}(?=\s|$|["'&,;])"#, "[redacted-long]"),
        ]
        return r.compactMap { try? (NSRegularExpression(pattern: $0.0, options: [.caseInsensitive]), $0.1) }
    }()
    static func scrub(_ s: String) -> String {
        var out = s
        for (re, rep) in rules { out = re.stringByReplacingMatches(in: out, range: NSRange(out.startIndex..., in: out), withTemplate: rep) }
        return out
    }

    // MARK: shake -> capture -> flag page

    static func keyWindow() -> UIWindow? {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }.first { $0.isKeyWindow }
    }

    /// Called from UIWindow.motionEnded (a shake nobody in the responder chain used, e.g. a focused text field, never gets here).
    func shaken() {
        guard Self.enabled, !presenting, !jatbot.isEmpty, Date().timeIntervalSince(lastFire) > 3 else { return }
        guard let win = Self.keyWindow() else { return }
        lastFire = Date()
        presenting = true
        let png = Self.snapshot(win)
        let logs = bundle()
        guard let top = Self.topController(win.rootViewController) else { presenting = false; return }
        let vc = FlagWebController(base: jatbot, project: Self.project, image: png.map { "data:image/png;base64," + $0.base64EncodedString() }, logs: logs) { [weak self] in self?.presenting = false }
        vc.modalPresentationStyle = .fullScreen
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        top.present(vc, animated: true)
    }

    private static func snapshot(_ w: UIWindow) -> Data? {
        let f = UIGraphicsImageRendererFormat(); f.scale = 2; f.opaque = true
        return UIGraphicsImageRenderer(bounds: w.bounds, format: f).pngData { _ in w.drawHierarchy(in: w.bounds, afterScreenUpdates: true) }
    }

    private static func topController(_ c: UIViewController?) -> UIViewController? {
        var t = c
        while let p = t?.presentedViewController { t = p }
        return t
    }

    private func bundle() -> String {
        let info = Bundle.main.infoDictionary
        let v = (info?["CFBundleShortVersionString"] as? String ?? "?") + " (" + (info?["CFBundleVersion"] as? String ?? "?") + ")"
        let d = UIDevice.current
        var lines = ["project: jacked", "route: \(route)", "app: Jacked iOS \(v)", "os: \(d.systemName) \(d.systemVersion) \(d.model)",
                     "screen: \(Int(UIScreen.main.bounds.width))x\(Int(UIScreen.main.bounds.height)) @\(Int(UIScreen.main.scale))x"]
        lines.append("--- recent console (\(ring.count)) ---")
        lines += ring.suffix(40)
        return lines.joined(separator: "\n")
    }
}

// A real shake reaches the key window when no first responder (focused field) used it.
extension UIWindow {
    open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        super.motionEnded(motion, with: event)
        if motion == .motionShake { FlagShake.shared.shaken() }
    }
}

/// JatBot's flag page in a full-screen web view. The page waits for a "flag-shake-data" message
/// (screen picture + log bundle + project); this plays the part the PWA's host page plays.
final class FlagWebController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler, WKUIDelegate {
    private let base: String, project: String, image: String?, logs: String, done: () -> Void
    private var web: WKWebView!
    private var sent = false

    init(base: String, project: String, image: String?, logs: String, done: @escaping () -> Void) {
        self.base = base.hasSuffix("/") ? String(base.dropLast()) : base
        self.project = project; self.image = image; self.logs = logs; self.done = done
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0x0B/255, green: 0x0D/255, blue: 0x11/255, alpha: 1)
        let cfg = WKWebViewConfiguration()
        let js = "addEventListener('message',function(e){var d=e.data||{};if(d.type==='flag-shake-ready')webkit.messageHandlers.fs.postMessage('ready');if(d.type==='flag-shake-close')webkit.messageHandlers.fs.postMessage('close')});"
        cfg.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(self, name: "fs")
        web = WKWebView(frame: .zero, configuration: cfg)
        web.isOpaque = false; web.backgroundColor = view.backgroundColor; web.scrollView.backgroundColor = view.backgroundColor
        web.navigationDelegate = self; web.uiDelegate = self
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo: view.topAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                                     web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor)])
        var c = URLComponents(string: base + "/share.html")
        c?.queryItems = [URLQueryItem(name: "shake", value: "1"), URLQueryItem(name: "embed", value: "1"), URLQueryItem(name: "project", value: project)]
        if let u = c?.url { web.load(URLRequest(url: u)) }
    }

    func userContentController(_ ucc: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let s = m.body as? String else { return }
        if s == "ready" { sendData() } else if s == "close" { close() }
    }

    private func sendData() {
        guard !sent else { return }
        sent = true
        web.callAsyncJavaScript("window.postMessage({type:'flag-shake-data',image:img,logs:logs,project:proj},'*')",
                                arguments: ["img": image ?? NSNull(), "logs": logs, "proj": project], in: nil, in: .page) { [weak self] _ in
            #if DEBUG
            // Test hook: FLAGSHAKE_AUTOSEND="x,y,w,h|note" draws one red box and taps Flag, as a finger would.
            if let a = ProcessInfo.processInfo.environment["FLAGSHAKE_AUTOSEND"], !a.isEmpty {
                let parts = a.split(separator: "|", maxSplits: 1).map(String.init)
                let box = parts[0].split(separator: ",").compactMap { Double($0) }
                let note = (parts.count > 1 ? parts[1] : "").replacingOccurrences(of: "'", with: "")
                guard box.count == 4 else { return }
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                    self?.web.evaluateJavaScript("ops.push({t:'b',x:\(box[0]),y:\(box[1]),w:\(box[2]),h:\(box[3]),c:color,s:4});draw();document.getElementById('cap').value='\(note)';document.getElementById('send').click();0", completionHandler: nil)
                }
            }
            #endif
        }
    }

    // After Flag / Just save the page navigates on (to the chat, or the home page): that means "done", go back to the app.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if sent, a.targetFrame?.isMainFrame ?? true, let u = a.request.url, u.path != "/share.html" { decisionHandler(.cancel); close(); return }
        decisionHandler(.allow)
    }

    // The page's microphone (voice note) is JatBot's own page that was just opened by the shake.
    @available(iOS 15.0, *)
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(.grant) }

    private func close() {
        guard presentingViewController != nil else { return }
        dismiss(animated: true) { [done] in done() }
    }
}
