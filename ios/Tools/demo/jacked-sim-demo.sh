#!/usr/bin/env bash
# jacked-sim-demo.sh -- repeatable, fully interactive Jacked iOS simulator walkthrough on the Mac mini
# (mr.roni only). Real XCUITest taps/drags/scrolls; the app's DEBUG TouchOverlay
# (JACKED_DEMO_TOUCHES=1) draws a ripple per touch and a trail per drag, so the recording shows every touch.
#   scripts/jacked-sim-demo.sh [--worktree DIR] [--test testWalkthrough] [--out file.mp4] [--no-build] [--keep-sim]
# Source of truth for the driver: projects/Jacked/ios/Tools/demo/JDemo (DemoUITests.swift).
# Output: mp4 + frame strip (local only). Cleans up the recording and status bar override.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ROOT="$(dirname "$HERE")"
WT="$ROOT/projects/Jacked"; TEST=testWalkthrough; OUT=""; BUILD=1
while [ $# -gt 0 ]; do case "$1" in --worktree) WT="$2"; shift 2;; --test) TEST="$2"; shift 2;; --out) OUT="$2"; shift 2;; --no-build) BUILD=0; shift;; *) echo "bad arg $1" >&2; exit 2;; esac; done
OUT="${OUT:-$ROOT/artifacts/jacked-sim-demo-$(date +%Y%m%d-%H%M%S).mp4}"; mkdir -p "$(dirname "$OUT")"
H=mr.roni@100.117.212.107; K=(-i "$HOME/.ssh/id_ed25519_macmini" -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=10)
S() { ssh "${K[@]}" "$H" "$@"; }
ACCT="$ROOT/config/jacked-ios-dev-test-account.json"
U=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["username"])' "$ACCT")
P=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["password"])' "$ACCT")
RW='$HOME/jacked-worktrees/jdemo'; RU='$HOME/jacked-worktrees/jdu'
rsync -az --delete -e "ssh ${K[*]}" "$WT/ios/" "$H:jacked-worktrees/jdemo/ios/" --exclude build --exclude '*.xcuserstate'
rsync -az --delete --exclude dd -e "ssh ${K[*]}" "$WT/ios/Tools/demo/JDemo/" "$H:jacked-worktrees/jdu/"
S "export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; set -e
UD=\$(cat ~/jdemo.udid); xcrun simctl boot \$UD 2>/dev/null || true; xcrun simctl bootstatus \$UD -b >/dev/null
if [ $BUILD = 1 ]; then cd $RW/ios && xcodebuild build -project Jacked.xcodeproj -scheme Jacked -destination id=\$UD -derivedDataPath $RW/dd CODE_SIGNING_ALLOWED=NO -quiet 2>&1 | tail -5; fi
APP=$RW/dd/Build/Products/Debug-iphonesimulator/Jacked.app; B=\$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' \$APP/Info.plist)
xcrun simctl terminate \$UD \$B >/dev/null 2>&1 || true; xcrun simctl uninstall \$UD \$B >/dev/null 2>&1 || true; xcrun simctl install \$UD \$APP
xcrun simctl status_bar \$UD override --time 9:41 --batteryState charged --batteryLevel 100 >/dev/null 2>&1 || true
rm -f /tmp/jdemo.mov /tmp/jdemo-dump.txt; (xcrun simctl io \$UD recordVideo --codec h264 /tmp/jdemo.mov >/dev/null 2>&1 & echo \$! > /tmp/jdemo.rec); sleep 2
cd $RU; TEST_RUNNER_JDEMO_USER='$U' TEST_RUNNER_JDEMO_PASS='$P' TEST_RUNNER_JDEMO_BUNDLE=\$B xcodebuild test -project JDemo.xcodeproj -scheme JDemoUITests -destination id=\$UD -derivedDataPath $RU/dd -only-testing:JDemoUITests/DemoUITests/$TEST 2>&1 | grep -E 'Test Case|error|passed|failed|TEST' | tail -8 || true
kill -INT \$(cat /tmp/jdemo.rec) 2>/dev/null || true; sleep 3
xcrun simctl terminate \$UD \$B >/dev/null 2>&1 || true; xcrun simctl status_bar \$UD clear >/dev/null 2>&1 || true"
scp -q "${K[@]}" "$H:/tmp/jdemo.mov" "$OUT.mov"; scp -q "${K[@]}" "$H:/tmp/jdemo-dump.txt" "$OUT.dump.txt" 2>/dev/null || true
ffmpeg -loglevel error -y -i "$OUT.mov" -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart "$OUT"
S "rm -f /tmp/jdemo.mov /tmp/jdemo.rec" || true
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT"); echo "video: $OUT (${D}s)"
ffmpeg -loglevel error -y -i "$OUT" -vf "fps=1/2.5,scale=200:-1,tile=8x3" -frames:v 1 "${OUT%.mp4}-strip.png" && echo "strip: ${OUT%.mp4}-strip.png"
