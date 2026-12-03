#!/usr/bin/env bash
# Unit check of the Apple Health rules (de-dupe, newest-wins, kcal). Needs swiftc (the Mac has it).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="$(mktemp -d)"
"${SWIFTC:-swiftc}" -parse-as-library -swift-version 5 -o "$out/check" "$here/../Jacked/Data/HealthMath.swift" "$here/HealthMathCheck.swift"
"$out/check"
