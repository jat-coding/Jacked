// Apple Watch app shell. All watch code lives in Phil's JackedWatchKit package (pberry3452/jacked-watchos),
// pinned by commit in the project. See that repo's EMBEDDING.md.
import JackedWatchKit
import SwiftUI

@main
struct JackedWatchApp: App {
    init() { JackedWatchRuntime.prepare() }
    var body: some Scene { WindowGroup { JackedWatchRootView() } }
}
