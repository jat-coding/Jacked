#!/bin/bash
# parity-mini.sh <width> : shoots every screen on the width's simulator into ~/jacked-build/parity/<screen>@<w>.png
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
W=$1
case $W in 375) UD=0E552970-466C-4B3A-95BF-3C12F30DD893;; 393) UD=7C9DE115-A8F7-45C8-91A1-0FD751EB14F7;; 402) UD=C4EECC21-CCCC-44DB-B9A7-56DE750C23F8;; 440) UD=A5B9E0B3-67E0-4A21-8F83-53BC3B32D5CD;; 430) UD=$(cat ~/jacked-build/ud430 2>/dev/null);; esac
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
L
echo FINISHED $W
