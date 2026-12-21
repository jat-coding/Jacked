#!/bin/bash
# parity-mini.sh <width> : shoots every screen on the width's simulator into ~/jacked-build/parity/<screen>@<w>.png
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
W=$1
UD=$(cat ~/jacked-build/ud$W 2>/dev/null)
[ -n "$UD" ] || { echo "no sim for $W"; exit 1; }
mkdir -p ~/jacked-build/parity
while IFS='|' read -r name tab open; do
  bash ~/jacked-build/shot.sh $UD "../parity/$name@$W" "" "$tab" "$open" 7 "" >/dev/null
  echo "$name@$W"
done <<'L'
home|home|
routines|routines|
library|library|
friends|friends|
metrics|metrics|
profile|home|profile
workout-detail|home|workout:0
badges|metrics|ach
exercise-info|library|ex:bench-press
L
SIMCTL_CHILD_JACKED_DEV_LOG='bench-press=135x8,135x8' bash ~/jacked-build/shot.sh $UD "../parity/start-workout@$W" "" home "" 7 "" >/dev/null; echo start-workout@$W
echo FINISHED $W
