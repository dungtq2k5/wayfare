#!/bin/bash
# Makes the Android emulator answer the flows as the owner's phone does, and puts back what a
# stopped run can leave behind. Server-side changes a script undoes (a removed Place, a trigger
# radius, its accounts) are not the device's and are not reset here. Written against the AVD
# Pixel_8_API36 (Android 16, Google APIs, 1080×2400 at 420 dpi). Safe to run again: each line sets a
# value rather than toggling it. It names the emulator's serial and refuses any other device, so it
# never changes the phone.
#   bash apps/mobile/.maestro/common/emulator-prep.sh            # emulator-5554
#   SERIAL=emulator-5556 bash apps/mobile/.maestro/common/emulator-prep.sh
set -eu
SERIAL=${SERIAL:-emulator-5554}
case "$SERIAL" in emulator-*) ;; *) echo "not an emulator serial: $SERIAL" >&2; exit 1 ;; esac
adb -s "$SERIAL" get-state > /dev/null
a() { adb -s "$SERIAL" "$@"; }

# Location on, as the walk and Explore's "Near you" need (language, offline, account and walk's
# system.sh turn it off for a part).
a shell settings put secure location_mode 3
# Google's Location Accuracy on: without it the first location request shows Google's own dialog
# over the app, which the phone never shows.
# Google keeps it in Play services, not in a setting: its own screen, switched on only when off.
a shell am start -W -a com.google.android.gms.location.settings.LOCATION_ACCURACY > /dev/null
sleep 2
a shell uiautomator dump /sdcard/prep.xml > /dev/null
ui=$(a shell cat /sdcard/prep.xml)
if printf '%s' "$ui" | grep -q 'android:id/switch_widget"[^>]*checked="false"'; then
  # The switch bar's bounds, "[x1,y1][x2,y2]": tapped at its centre.
  read -r x1 y1 x2 y2 <<< "$(printf '%s' "$ui" | grep -o 'settingslib_main_switch_bar"[^>]*bounds="[^"]*"' | grep -o '[0-9]\+' | tail -4 | tr '\n' ' ')"
  a shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
fi
# Back, not Home: the screen closes, so it is never under the app for a flow's Back to reach.
a shell input keyevent KEYCODE_BACK
# The app opens wayfare.app links, as the owner allowed by hand on the phone (the links can't be
# verified until a real domain serves assetlinks.json).
a shell pm set-app-links-user-selection --user 0 --package app.wayfare true all
# Wi-Fi as the network and mobile data off: offline packs are offered only on Wi-Fi.
a shell svc wifi enable
a shell cmd wifi connect-network AndroidWifi open > /dev/null
a shell svc data disable
# The position inside District 1 centre, where the pilot's places are, but 270 m from the nearest
# one's trigger: Explore lists them as near, and no real arrival adds to a simulated walk. The
# emulator's default is in California, where Explore finds nothing near.
a emu geo fix 106.7010 10.7830 > /dev/null
# Below, what each system.sh's trap restores on exit, set here too: a run stopped mid-way (a time
# limit, a killed shell) never reaches its trap.
# Text at the normal size (every system.sh's largest-text part sets 2.0).
a shell settings put system font_scale 1.0
# The gateway, the media store and Metro reachable (language, qr, account, tours and walk remove
# 13000 for their offline parts; offline removes 13000 and 4443).
for port in 13000 4443 8081; do a reverse "tcp:$port" "tcp:$port" > /dev/null; done
# Animations off, as each system.sh also does while it runs (common/animations.sh says why); its
# trap puts back the values it found, so this is the suite's normal, not the phone's.
for key in window_animation_scale transition_animation_scale animator_duration_scale; do
  a shell settings put global "$key" 0
done
echo "prepared $SERIAL"
