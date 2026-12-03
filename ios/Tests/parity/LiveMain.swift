// Swift side of the live-workout document parity check: reads live-fixtures.json (written by live-gen.mjs from
// the PWA's own mergeLive / liveIn / liveOut / liveFold / liveTouch / liveGt), runs LiveDoc on the same
// documents, writes live-swift-out.json.
import Foundation

struct LCase: Decodable { let name: String; let a: [String: JSONValue]; let b: [String: JSONValue] }
struct LFile: Decodable { let now: Double; let cases: [LCase] }
struct LOut: Encodable {
    let name: String
    let merge: JSONValue; let mergeNullA: JSONValue; let out: JSONValue; let roundtrip: JSONValue; let fold: JSONValue
    let touch: Double; let gt: [Bool]
}

@main struct LiveMain {
    static func main() throws {
        let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ".")
        let f = try JSONDecoder().decode(LFile.self, from: Data(contentsOf: dir.appendingPathComponent("live-fixtures.json")))
        let outs: [LOut] = f.cases.map { c in
            LOut(name: c.name,
                 merge: .object(LiveDoc.merge(c.a, c.b) ?? [:]), mergeNullA: .object(LiveDoc.merge(nil, c.b) ?? [:]),
                 out: .object(LiveDoc.liveOut(c.a)), roundtrip: .object(LiveDoc.liveIn(LiveDoc.liveOut(c.a))),
                 fold: .object(LiveDoc.fold(c.a, c.b, now: f.now, me: "phone-test")),
                 touch: LiveDoc.touch(c.a),
                 gt: [LiveDoc.gt(c.a["rest"], c.b["rest"]), LiveDoc.gt(c.b["stamps"]?["name"], c.a["stamps"]?["name"])])
        }
        try JSONEncoder().encode(outs).write(to: dir.appendingPathComponent("live-swift-out.json"))
        print("swift live \(outs.count) cases")
    }
}
