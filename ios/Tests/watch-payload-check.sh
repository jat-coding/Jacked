#!/usr/bin/env bash
# Checks WatchPayload (phone->watch workout hand-off wire format). Needs swiftc (Mac: xcrun swiftc).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; t="$(mktemp -d)"
sed -n 1,49p "$here/../Jacked/Data/WorkoutLog.swift" > "$t/Types.swift"   # LogSet/LogExercise/ActiveWorkout only
${SWIFTC:-swiftc} -swift-version 5 -o "$t/chk" "$here/watch-payload/main.swift" "$t/Types.swift" "$here/../Jacked/Data/WatchLink.swift"
"$t/chk"
