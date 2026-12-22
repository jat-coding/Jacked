W=$1; UD=${UDOVR:-$(cat ~/jacked-build/ud$W)}
while IFS="|" read -r name tab open; do
  bash ~/jacked-build/shot2.sh $UD "../parity/$name@$W" "" "$tab" "$open" 8 "" >/dev/null; echo $name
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
bash ~/jacked-build/shot2.sh $UD "../parity/start-workout@$W" "" home "" 8 "bench-press=135x8,135x8" >/dev/null; echo FIN
