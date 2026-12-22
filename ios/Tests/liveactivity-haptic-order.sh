#!/usr/bin/env bash
# Press-path order check for the Lock Screen buttons (Mr. Roni 12/21, build 50: "The buzz should be immediate when you press.").
# Asserts on the source: every app-side Live Activity intent buzzes as the very first line of perform(), before the hop
# to the app's main actor; the buzz path never awaits; the +/- number paint is the first await of the app's press.
# Device timing comes from the os_log lines "[haptic] timing <action>: press->buzz X ms, press->number Y ms"
# (Console.app, subsystem com.inclineinstitute.jacked, category liveactivity).   ios/Tests/liveactivity-haptic-order.sh
set -uo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"; I="$here/Shared/LiveActivityIntents.swift"; C="$here/Jacked/Features/LiveActivityControls.swift"
fail=0; ok() { echo "PASS  $1"; }; bad() { echo "FAIL  $1"; fail=1; }
for intent in CompleteSetIntent AdjustSetIntent FinishWorkoutIntent; do
  first=$(awk -v n="struct $intent" 'index($0,n){f=1} f&&/func perform\(\)/{getline; print; exit}' "$I")
  case "$first" in *PressHaptic.press*) ok "$intent: buzz is the first line of perform()";; *) bad "$intent: first line is '$first'";; esac
done
body=$(awk '/^enum PressHaptic/{f=1} f{print} f&&/^}/{exit}' "$I")
echo "$body" | grep -q "await" && bad "PressHaptic awaits" || ok "PressHaptic never awaits"
echo "$body" | grep -q "AudioServicesPlaySystemSound(1519)" && ok "PressHaptic plays the 1519 haptic tick" || bad "no 1519 in PressHaptic"
echo "$body" | grep -q 'action == "done"' && ok "check repeats stay silent while locked (one press per set)" || bad "no check-lock gate in PressHaptic"
grep -q "PressHaptic.setCheckLock" "$C" && ok "app mirrors its CheckLock into the buzz gate" || bad "CheckLock not mirrored"
run=$(awk '/private static func run\(_ action: String\) async/{f=1} f{print} f&&/^    }/{exit}' "$C")
firstawait=$(echo "$run" | grep -m1 "await")
case "$firstawait" in *paintStep*) ok "number paint is the first await of the app press";; *) bad "first await is '$firstawait'";; esac
echo "$run" | grep -q "AudioServicesPlaySystemSound\|impactOccurred" && bad "app press still buzzes a second time" || ok "no second buzz in the app press"
for intent in CompleteSetIntent AdjustSetIntent FinishWorkoutIntent; do
  awk -v n="struct $intent" 'index($0,n){f=1} f&&/func perform\(\)/{print; exit}' "$I" | grep -q "nonisolated func perform" \
    && ok "$intent: perform() is nonisolated, the buzz never waits for the main thread" || bad "$intent: perform() not nonisolated"
done
W="$here/JackedWidgets/RestLiveActivityWidget.swift"
cb=$(awk '/^private struct CheckBox: View/{f=1} f{print} f&&/^}/{exit}' "$W")
echo "$cb" | grep -q "Color.black" && bad "check button still has black inside" || ok "check button: no black inside"
echo "$cb" | grep -q "strokeBorder\|\.stroke(" && bad "check button still has a separate outline" || ok "check button: no separate outline (fill is the shape)"
echo "$cb" | grep -q "\.background(C.accent, in: shape)" && ok "check button: the same solid accent fill in every state" || bad "check fill is not plain C.accent"
echo "$cb" | grep -q "accentLocked\|SetDoneFill\|\.overlay" && bad "check button still changes/overlays its fill (build 52 dark wipe)" || ok "check button: no locked fill colour, no sweep overlay"
grep -q "disabled(locked)" "$W" && bad "check still .disabled (iOS darkens it)" || ok "check never .disabled (no system dim; the app drops repeats)"
echo "$cb" | grep -q "C.onAccent" && ok "check glyph is the dark onAccent" || bad "check glyph not onAccent"
[ $fail = 0 ] && echo "ALL PASS" || echo "SOME FAILED"; exit $fail
