#!/bin/sh
# The parts of the walk's sabotage run that need the phone's own settings (Maestro cannot change
# them), from a simulated walk with a story playing, which the script starts itself:
#   sh apps/mobile/.maestro/walk/system.sh
set -e
cd "$(dirname "$0")"
. ../common/stack-ready.sh
. ../common/animations.sh
. ../common/emulator-position.sh
FONT=$(adb shell settings get system font_scale)
trap 'animations_back; adb shell settings put secure location_mode 3; adb shell settings put system font_scale "$FONT"; adb reverse tcp:13000 tcp:13000' EXIT

maestro test steps/start.yaml
adb shell settings put secure location_mode 0
maestro test steps/location-off.yaml
adb shell settings put secure location_mode 3
position_back
maestro test steps/location-on.yaml

# Airplane mode does not cut the phone off the gateway while it reaches it over `adb reverse`, so
# the offline walk drops the reverse mapping instead.
adb reverse --remove tcp:13000
sleep 15
maestro test steps/offline.yaml
adb reverse tcp:13000 tcp:13000

adb shell settings put system font_scale 2.0
maestro test steps/large-text.yaml
