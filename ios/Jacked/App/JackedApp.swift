import SwiftUI

@main
struct JackedApp: App {
    @StateObject private var auth = AuthStore()
    @StateObject private var lock = AppLock()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        #if DEBUG
        TouchOverlay.install()
        if DevHooks.hangWatch { DispatchQueue.main.async { HangWatch.start() } }
        // PROBE (Dev only, 12/23): ask for notification permission once, shortly after the first screen is up, so the
        // Lock Screen probe's notification can arrive.
        Task { try? await Task.sleep(nanoseconds: 1_500_000_000); await ProbeReadout.askOnce() }
        #endif
        // No "Undo Typing" popup when the phone shakes between sets.
        UIApplication.shared.applicationSupportsShakeToEdit = false
        // Search fields (.searchable) default to a brownish/translucent system tint; pin them to
        // the app's dark surfaces (--bg3 field on --bg bar) like every other input.
        let field = UISearchTextField.appearance(whenContainedInInstancesOf: [UISearchBar.self])
        field.backgroundColor = UIColor(red: 0x1E/255, green: 0x1E/255, blue: 0x26/255, alpha: 1)
        FlagShake.shared.start()
        LiveActivityControls.install()   // Live Activity buttons run in this process, possibly with no screen
        let nav = UINavigationBarAppearance()
        nav.configureWithOpaqueBackground()
        nav.backgroundColor = .black
        nav.shadowColor = .clear
        UINavigationBar.appearance().standardAppearance = nav
        UINavigationBar.appearance().scrollEdgeAppearance = nav
        UINavigationBar.appearance().compactAppearance = nav
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .noTopEdgeBlur()   // flag f1797722769 12/19: no soft blur band under the status bar, every tab and sheet
                .environmentObject(auth)
                .preferredColorScheme(.dark)
                .tint(Theme.accent)
                .environmentObject(lock)
                .task { await auth.restore(); lock.refreshWindow() }
                .task { await DevHooks.startLiveActivityDemoIfAsked() }
                .onChange(of: scenePhase) { _, p in lock.scenePhase(p) }
                .onOpenURL { InviteLink.shared.handle($0) }   // universal link: ?add=<username>
        }
    }
}

/// Routes on auth state, like the PWA's onAuthStateChange -> onboarding / app.
struct RootView: View {
    @EnvironmentObject private var auth: AuthStore

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            switch auth.phase {
            case .restoring:
                ProgressView().tint(Theme.accent)
            case .signedOut:
                AuthView().transition(.opacity)
            case .signedIn:
                MainTabView().transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.25), value: auth.phase)
    }
}

/// Flag f1797722769 12/19: iOS 26 puts a soft blur/fade band at the top of every scroll view (status bar area).
/// Mr. Roni wants the top clean on every tab and sheet, so the top edge effect is hidden app-wide.
extension View {
    @ViewBuilder func noTopEdgeBlur() -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { self.scrollEdgeEffectHidden(true, for: .all) } else { self }   // top and bottom (under the nav), flag f1798166502
        #else
        self
        #endif
    }
}
