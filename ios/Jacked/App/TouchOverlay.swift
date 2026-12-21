import UIKit

#if DEBUG
/// DEBUG-only demo aid: with JACKED_DEMO_TOUCHES=1 every touch is drawn as a translucent ripple
/// (drags also leave a trail line) in a pass-through window above everything, sheets included,
/// so a simulator recording shows exactly where each tap, drag and swipe lands.
enum TouchOverlay {
    static var enabled: Bool { ProcessInfo.processInfo.environment["JACKED_DEMO_TOUCHES"] == "1" }
    private static var window: UIWindow?
    private static var trails: [ObjectIdentifier: (layer: CAShapeLayer, path: UIBezierPath)] = [:]

    static func install() {
        guard enabled else { return }
        let sel = #selector(UIApplication.sendEvent(_:))
        guard let m = class_getInstanceMethod(UIApplication.self, sel) else { return }
        typealias Fn = @convention(c) (AnyObject, Selector, UIEvent) -> Void
        let orig = unsafeBitCast(method_getImplementation(m), to: Fn.self)
        let block: @convention(block) (AnyObject, UIEvent) -> Void = { app, ev in
            if ev.type == .touches, let ts = ev.allTouches { for t in ts { handle(t) } }
            orig(app, sel, ev)
        }
        method_setImplementation(m, imp_implementationWithBlock(block))
    }

    private static func overlay(for touch: UITouch) -> UIWindow? {
        if let w = window { return w }
        guard let scene = touch.window?.windowScene else { return nil }
        let w = PassWindow(windowScene: scene)
        w.frame = scene.coordinateSpace.bounds
        w.windowLevel = .alert + 100
        w.backgroundColor = .clear
        w.isUserInteractionEnabled = false
        w.rootViewController = UIViewController()
        w.rootViewController?.view.backgroundColor = .clear
        w.isHidden = false
        window = w
        return w
    }

    private static func handle(_ t: UITouch) {
        guard let w = overlay(for: t), let host = w.rootViewController?.view else { return }
        let p = t.location(in: nil)   // screen/window-scene coordinates
        let id = ObjectIdentifier(t)
        switch t.phase {
        case .began:
            ripple(at: p, in: host, big: false)
            let path = UIBezierPath(); path.move(to: p)
            let l = CAShapeLayer()
            l.path = path.cgPath; l.fillColor = nil
            l.strokeColor = UIColor.white.withAlphaComponent(0.55).cgColor
            l.lineWidth = 6; l.lineCap = .round; l.lineJoin = .round
            host.layer.addSublayer(l)
            trails[id] = (l, path)
            let dot = dotLayer(at: p, radius: 22, alpha: 0.35); dot.name = "hold-\(id.hashValue)"
            host.layer.addSublayer(dot)
        case .moved:
            if let tr = trails[id] { tr.path.addLine(to: p); tr.layer.path = tr.path.cgPath }
            host.layer.sublayers?.first { $0.name == "hold-\(id.hashValue)" }?.position = p
        case .ended, .cancelled:
            host.layer.sublayers?.first { $0.name == "hold-\(id.hashValue)" }?.removeFromSuperlayer()
            ripple(at: p, in: host, big: true)
            if let tr = trails.removeValue(forKey: id) {
                let a = CABasicAnimation(keyPath: "opacity"); a.fromValue = 1; a.toValue = 0; a.duration = 0.7
                tr.layer.opacity = 0; tr.layer.add(a, forKey: "f")
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { tr.layer.removeFromSuperlayer() }
            }
        default: break
        }
    }

    private static func dotLayer(at p: CGPoint, radius: CGFloat, alpha: CGFloat) -> CAShapeLayer {
        let l = CAShapeLayer()
        l.path = UIBezierPath(ovalIn: CGRect(x: -radius, y: -radius, width: radius * 2, height: radius * 2)).cgPath
        l.fillColor = UIColor.white.withAlphaComponent(alpha).cgColor
        l.strokeColor = UIColor.white.withAlphaComponent(0.8).cgColor
        l.lineWidth = 2
        l.position = p
        return l
    }

    private static func ripple(at p: CGPoint, in host: UIView, big: Bool) {
        let l = dotLayer(at: p, radius: 22, alpha: big ? 0.0 : 0.4)
        host.layer.addSublayer(l)
        let s = CABasicAnimation(keyPath: "transform.scale"); s.fromValue = 0.6; s.toValue = big ? 2.4 : 1.8
        let o = CABasicAnimation(keyPath: "opacity"); o.fromValue = 1; o.toValue = 0
        let g = CAAnimationGroup(); g.animations = [s, o]; g.duration = 0.65
        g.timingFunction = CAMediaTimingFunction(name: .easeOut)
        l.opacity = 0
        l.add(g, forKey: "r")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { l.removeFromSuperlayer() }
    }

    private final class PassWindow: UIWindow {
        override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? { nil }
    }
}
#endif
