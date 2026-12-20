#!/usr/bin/env bash
# Logic check of the Live Activity buttons (LiveActivityOps). Swift is compiled and run on the Mac over mac-ssh
# (no swiftc on the desktop).   ios/Tests/liveactivity-run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; src="$here/../Jacked"
files=("$src/Data/JSONValue.swift" "$src/Data/HomeMath.swift" "$src/Data/Backup.swift" "$src/Data/PWATables.swift" "$src/Data/WorkoutLog.swift" "$src/Data/PRReplay.swift" "$src/Data/FriendsMath.swift" "$src/Data/LibraryMath.swift" "$src/Data/ExerciseCatalog.swift" "$src/Data/MetricsMath.swift" "$src/Data/SuggestMath.swift" "$src/Data/Curated.swift" "$src/Data/BadgeMath.swift" "$src/Data/BadgeTables.swift" "$src/Features/LiveActivityOps.swift" "$here/../Shared/RestActivityAttributes.swift" "$here/liveactivity/LiveActivityMain.swift" "$here/parity/FinishStubs.swift")
mac="${MAC_SSH:-/home/roni/agent/scripts/broker/mac-ssh}"; host=sire@jacostas-macbook-pro.tail2df36b.ts.net
ssh_="ssh -i $HOME/.ssh/id_ed25519_mac -o BatchMode=yes -o ConnectTimeout=10 -o IdentitiesOnly=yes"
"$mac" "rm -rf /tmp/agent-jacked-laops && mkdir -p /tmp/agent-jacked-laops"
tar -C / -czf - "${files[@]#/}" --transform 's,.*/,,' | $ssh_ "$host" -- "tar -C /tmp/agent-jacked-laops -xzf -"
"$mac" "if [ -d /Applications/Xcode.app ]; then export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; else unset DEVELOPER_DIR; fi; cd /tmp/agent-jacked-laops && swiftc -parse-as-library -O -o laops *.swift 2>&1 | grep -v warning: | head -40; ./laops; rc=\$?; cd /; rm -rf /tmp/agent-jacked-laops; exit \$rc"
