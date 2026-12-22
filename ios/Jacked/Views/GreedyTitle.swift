import SwiftUI
import UIKit

/// Plain greedy line breaking (like the browser): SwiftUI Text rebalances lines to avoid a short last line,
/// which breaks long exercise names in a different place than the PWA.
struct GreedyTitle: UIViewRepresentable {
    let prefix: String
    let text: String
    let size: CGFloat
    var maxLines = 2

    final class L: UILabel {
        override var intrinsicContentSize: CGSize { .zero }
    }
    func makeUIView(context: Context) -> UILabel {
        let l = UILabel(); l.numberOfLines = maxLines; l.lineBreakMode = .byTruncatingTail
        l.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        l.setContentHuggingPriority(.defaultLow, for: .horizontal)
        return l
    }
    func updateUIView(_ l: UILabel, context: Context) {
        let font = UIFont(name: "DMSans-SemiBold", size: size) ?? .systemFont(ofSize: size, weight: .semibold)
        let ps = NSMutableParagraphStyle(); ps.lineBreakStrategy = []; ps.lineBreakMode = .byTruncatingTail
        let a = NSMutableAttributedString()
        if !prefix.isEmpty { a.append(NSAttributedString(string: prefix, attributes: [.font: font, .foregroundColor: UIColor(Theme.gold), .paragraphStyle: ps])) }
        a.append(NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: UIColor(Theme.text), .paragraphStyle: ps]))
        l.attributedText = a; l.numberOfLines = maxLines
    }
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UILabel, context: Context) -> CGSize? {
        let w = proposal.width ?? 300
        let s = uiView.sizeThatFits(CGSize(width: w.isFinite ? w : 300, height: .greatestFiniteMagnitude))
        return CGSize(width: w.isFinite ? w : s.width, height: s.height)
    }
}
