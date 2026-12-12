#!/usr/bin/env bash
# Live shared workout parity: the PWA's real mergeLive / liveIn / liveOut / liveFold / liveTouch (node) vs
# LiveDoc.swift on the same random documents. Swift is compiled and run on the Mac over mac-ssh.
#   ios/Tests/parity/live-run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; src="$here/../../Jacked"
node "$here/live-gen.mjs" "${PARITY_N:-500}"
files=("$src/Data/JSONValue.swift" "$src/Data/LiveDoc.swift" "$here/LiveMain.swift")
mac="${MAC_SSH:-/home/roni/agent/scripts/broker/mac-ssh}"; host=sire@jacostas-macbook-pro.tail2df36b.ts.net
ssh_="ssh -i $HOME/.ssh/id_ed25519_mac -o BatchMode=yes -o ConnectTimeout=10 -o IdentitiesOnly=yes"
"$mac" "rm -rf /tmp/agent-jacked-lparity && mkdir -p /tmp/agent-jacked-lparity"
tar -C / -czf - "${files[@]#/}" "${here#/}/live-fixtures.json" --transform 's,.*/,,' | $ssh_ "$host" -- "tar -C /tmp/agent-jacked-lparity -xzf -"
"$mac" "export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; cd /tmp/agent-jacked-lparity && xcrun swiftc -parse-as-library -O -o lparity *.swift 2>&1 | grep -v warning: | head -30; ./lparity ."
scp -q -i "$HOME/.ssh/id_ed25519_mac" -o BatchMode=yes -o IdentitiesOnly=yes "$host:/tmp/agent-jacked-lparity/live-swift-out.json" "$here/live-swift-out.json"
python3 "$here/live-compare.py" "$here"
