#!/usr/bin/env bash
# Repeatable PWA vs native pixel-parity run. Local only: shoots the local PWA, never pushes or deploys.
#   tests/parity/run.sh pwa  [out]      Playwright shots of every screen at 375 393 402 430 440
#   tests/parity/run.sh diff [out]      diff <out>/pwa vs <out>/sim -> table.md, *.diff.png, contact.png
#   tests/parity/run.sh all  [out]      tokens regenerate, pwa shots, then diff (sim shots must exist)
# Native shots: Tools/sim-run.sh on the Mac (same account, same data), saved as <screen>@<width>.png in <out>/sim.
# Screens are listed in tests/parity/screens.txt (name<TAB>pwa-shot open arg).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ROOT="$(dirname "$(dirname "$HERE")")"
export PW_EXE="${PW_EXE:-$(ls /home/roni/.cache/ms-playwright/chromium-*/chrome-linux64/chrome 2>/dev/null | tail -1)}"
MODE="${1:-all}"; OUT="${2:-/tmp/jacked-parity}"; WIDTHS="${WIDTHS:-375 393 402 430 440}"
H() { case "$1" in 375) echo 812;; 393) echo 852;; 402) echo 874;; 430) echo 932;; 440) echo 956;; esac; }
pwa() { mkdir -p "$OUT/pwa"; local i=0
  for w in $WIDTHS; do i=$((i+1))
    ( while IFS=$'\t' read -r name arg; do [ -z "$name" ] || [[ "$name" == \#* ]] && continue
        PW_PORT=$((8800+i)) PW_W=$w PW_H=$(H $w) node "$ROOT/ios/Tools/pwa-shot.mjs" "$OUT/pwa/$name@$w.png" "$arg" >/dev/null && echo "pwa $name@$w"
      done < "$HERE/screens.txt" ) &
  done; wait; }
case "$MODE" in
  pwa) pwa;;
  diff) python3 "$HERE/diff.py" "$OUT/pwa" "$OUT/sim" "$OUT/diff";;
  all) node "$ROOT/ios/Tools/gen-swift-tokens.mjs"; pwa; python3 "$HERE/diff.py" "$OUT/pwa" "$OUT/sim" "$OUT/diff";;
esac
