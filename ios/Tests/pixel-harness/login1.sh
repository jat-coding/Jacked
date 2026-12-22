export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd ~/jacked-build/ios && xcodebuild -project Jacked.xcodeproj -scheme Jacked -destination 'generic/platform=iOS Simulator' -configuration Debug -derivedDataPath ~/jacked-build/dd CODE_SIGNING_ALLOWED=NO build > ~/jacked-build/r26.log 2>&1
grep -E 'error:|BUILD' ~/jacked-build/r26.log | head -3
UD=$(cat ~/jacked-build/ud393); APP=$HOME/jacked-build/dd/Build/Products/Debug-iphonesimulator/Jacked.app
B=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' $APP/Info.plist)
xcrun simctl terminate $UD $B >/dev/null 2>&1; xcrun simctl uninstall $UD $B; xcrun simctl install $UD $APP
U=$(grep -o "DEV_USER='[^']*'" ~/jacked-build/shot.sh | head -1 | cut -d"'" -f2); P=$(grep -o "DEV_PASS='[^']*'" ~/jacked-build/shot.sh | head -1 | cut -d"'" -f2)
rm -f ~/jacked-build/session.json
SIMCTL_CHILD_TZ=America/Denver SIMCTL_CHILD_JACKED_DEV_USER="$U" SIMCTL_CHILD_JACKED_DEV_PASS="$P" SIMCTL_CHILD_JACKED_DEV_CANCEL=1 SIMCTL_CHILD_JACKED_DEV_DUMPSESSION=$HOME/jacked-build/session.json xcrun simctl launch $UD $B >/dev/null
sleep 20; ls -la ~/jacked-build/session.json
xcrun simctl terminate $UD $B
