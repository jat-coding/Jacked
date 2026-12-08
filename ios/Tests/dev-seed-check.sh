#!/usr/bin/env bash
# dev-seed-check.sh -- static check for the iPhone tap-speed TEST MODE (nightly-lessons slug
# 2026-11-28-jacked-input-lag-3-rounds, applied 2026-11-30). The real compile proof is
# scripts/jacked-ios-mac-build.sh <this ios dir> -> "BUILD SUCCEEDED" on the Mac.
#   bash ios/Tests/dev-seed-check.sh
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; src="$here/../Jacked"; fail=0
chk() { if eval "$2"; then echo "PASS $1"; else echo "FAIL $1"; fail=1; fi; }
chk "DevHooks DEBUG has seedWorkout from JACKED_DEV_SEEDWORKOUT" "grep -q 'JACKED_DEV_SEEDWORKOUT\"\\]' '$src/App/DevHooks.swift'"
chk "DevHooks Release stub returns nil (compiled out of Release)" "grep -q 'static var seedWorkout: Int? { nil }' '$src/App/DevHooks.swift'"
chk "MainTabView starts the seeded workout and presents it" "grep -q 'DevHooks.seedWorkout' '$src/Views/MainTabView.swift' && grep -q 'dev seeded workout' '$src/Views/MainTabView.swift'"
chk "weight box has a test id (set-weight-<ex>-<set>)" "grep -q 'accessibilityIdentifier(\"set-weight-' '$src/Views/ActiveWorkoutView.swift'"
chk "check button has a test id (set-check-<ex>-<set>)" "grep -q 'accessibilityIdentifier(\"set-check-' '$src/Views/ActiveWorkoutView.swift'"
exit $fail
