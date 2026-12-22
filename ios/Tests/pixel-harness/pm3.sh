export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
W=$1; UD=${UDOVR:-$(cat ~/jacked-build/ud$W)}
while IFS="|" read -r name tab open; do
  bash ~/jacked-build/shot.sh $UD "../parity/$name@$W" "" "$tab" "$open" 7 "" >/dev/null; echo $name
done <<"M"
home|home|
routines|routines|
library|library|
friends|friends|
metrics|metrics|
profile|home|profile
workout-detail|home|workout:0
badges|metrics|ach
exercise-info|library|ex:bench-press
M
SIMCTL_CHILD_JACKED_DEV_LOG="bench-press=135x8,135x8" bash ~/jacked-build/shot.sh $UD "../parity/start-workout@$W" "" home "" 7 "" >/dev/null; echo FIN
