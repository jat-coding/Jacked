#!/bin/bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
UD=$1; APP=$HOME/jacked-build/dd/Build/Products/Debug-iphonesimulator/Jacked.app
xcrun simctl boot $UD 2>/dev/null; xcrun simctl bootstatus $UD -b >/dev/null
B=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' $APP/Info.plist)
xcrun simctl install $UD $APP; xcrun simctl terminate $UD $B >/dev/null 2>&1
xcrun simctl status_bar $UD override --time 9:41 --batteryState charged --batteryLevel 100 >/dev/null 2>&1
S=$(cat $HOME/jacked-build/session.json)
SIMCTL_CHILD_TZ=America/Denver SIMCTL_CHILD_JACKED_DEV_SESSION="$S" SIMCTL_CHILD_JACKED_DEV_NORESUME=1 SIMCTL_CHILD_JACKED_DEV_CANCEL=1 SIMCTL_CHILD_JACKED_DEV_TAB=$4 SIMCTL_CHILD_JACKED_DEV_OPEN=$5 SIMCTL_CHILD_JACKED_DEV_LOG=$7 xcrun simctl launch $UD $B >/dev/null
sleep $6
mkdir -p $HOME/jacked-build/shots; xcrun simctl io $UD screenshot $HOME/jacked-build/shots/$2.png >/dev/null 2>&1
echo done
