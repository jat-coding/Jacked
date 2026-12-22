export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
W=$1; UD=$(cat ~/jacked-build/ud$W); APP=$HOME/jacked-build/dd/Build/Products/Debug-iphonesimulator/Jacked.app
B=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' $APP/Info.plist)
SF=$HOME/jacked-build/sess$W.json
xcrun simctl boot $UD 2>/dev/null; xcrun simctl bootstatus $UD -b >/dev/null
xcrun simctl terminate $UD $B >/dev/null 2>&1
xcrun simctl status_bar $UD override --time 9:41 --batteryState charged --batteryLevel 100 >/dev/null 2>&1
if [ ! -s $SF ]; then
 U=$(grep -o "DEV_USER='[^']*'" ~/jacked-build/shot.sh | head -1 | cut -d"'" -f2); P=$(grep -o "DEV_PASS='[^']*'" ~/jacked-build/shot.sh | head -1 | cut -d"'" -f2)
 SIMCTL_CHILD_TZ=America/Denver SIMCTL_CHILD_JACKED_DEV_USER="$U" SIMCTL_CHILD_JACKED_DEV_PASS="$P" SIMCTL_CHILD_JACKED_DEV_CANCEL=1 SIMCTL_CHILD_JACKED_DEV_DUMPSESSION=$SF xcrun simctl launch $UD $B >/dev/null
 sleep 20; xcrun simctl terminate $UD $B >/dev/null 2>&1
fi
[ -s $SF ] || { echo NOSESSION; exit 1; }
S=$(cat $SF)
shoot(){ # name tab open log
 xcrun simctl terminate $UD $B >/dev/null 2>&1
 SIMCTL_CHILD_TZ=America/Denver SIMCTL_CHILD_JACKED_DEV_SESSION="$S" SIMCTL_CHILD_JACKED_DEV_NORESUME=1 SIMCTL_CHILD_JACKED_DEV_CANCEL=1 SIMCTL_CHILD_JACKED_DEV_TAB=$2 SIMCTL_CHILD_JACKED_DEV_OPEN=$3 SIMCTL_CHILD_JACKED_DEV_LOG=$4 xcrun simctl launch $UD $B >/dev/null
 sleep 7; xcrun simctl io $UD screenshot $HOME/jacked-build/parity/$1@$W.png >/dev/null 2>&1; echo $1
}
shoot home home "" ""
shoot routines routines "" ""
shoot library library "" ""
shoot friends friends "" ""
shoot metrics metrics "" ""
shoot profile home profile ""
shoot workout-detail home workout:0 ""
shoot badges metrics ach ""
shoot exercise-info library ex:bench-press ""
shoot start-workout home "" "bench-press=135x8,135x8"
xcrun simctl terminate $UD $B >/dev/null 2>&1
echo FIN
