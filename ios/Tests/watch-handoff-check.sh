#!/usr/bin/env bash
# Runs the phone->watch payload check (macOS: SWIFTC="xcrun swiftc -sdk $(xcrun --show-sdk-path)"). Uses only the
# plain model structs (first 49 lines of WorkoutLog.swift) so the rest of the app need not compile.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="$(mktemp -d)"
head -49 "$here/../Jacked/Data/WorkoutLog.swift" > "$out/models.swift"
${SWIFTC:-swiftc} -parse-as-library -swift-version 5 -o "$out/c" "$here/../Jacked/Features/WatchHandoff.swift" "$out/models.swift" "$here/watch-handoff-check.swift"
"$out/c"
