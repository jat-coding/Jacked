// Swift side of the launch-time PR passes parity check: reads launchrepair-fixtures.json (written by
// launchrepair-gen.mjs from the PWA's own six passes), runs LaunchRepair, writes launchrepair-swift-out.json.
import Foundation

struct LCase: Decodable { let name: String; let raw: [String: JSONValue]; let flags: LaunchRepair.Flags; let code: String }
struct LOut: Encodable { let name: String; let got: [String: JSONValue]; let gotFlags: LaunchRepair.Flags }

@main struct LaunchRepairMain {
    static func main() throws {
        let dir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ".")
        let cases = try JSONDecoder().decode([LCase].self, from: Data(contentsOf: dir.appendingPathComponent("launchrepair-fixtures.json")))
        let at = "2026-11-30T15:30:00.000Z"
        let outs: [LOut] = cases.map { c in
            var raw = c.raw, flags = c.flags
            LaunchRepair.run(&raw, accountCode: (raw["jk_prof"]?["code"]?.string) ?? c.code, flags: &flags, at: at)
            return LOut(name: c.name, got: raw, gotFlags: flags)
        }
        try JSONEncoder().encode(outs).write(to: dir.appendingPathComponent("launchrepair-swift-out.json"))
        print("swift ran \(outs.count) launches")
    }
}
