// Watch-face complication shell. The widget itself lives in JackedWidgetKit (Phil's package).
import JackedWidgetKit
import SwiftUI
import WidgetKit

@main
struct JackedComplicationBundle: WidgetBundle {
    var body: some Widget { JackedComplication() }
}
