#!/bin/bash
# The whole Maestro suite on the Android emulator: how it is run without the owner's phone. Each
# feature's flows in config.yaml's order, then its system.sh, each under a time limit. Before each
# feature the emulator is prepared again (emulator-prep.sh: a part that turns location off and on
# leaves the emulator with no position until it is told one) and the app is brought back to a
# known state without clearing it (reset.yaml), so one feature's failure never becomes the next
# one's. A failure keeps its screen and view hierarchy beside its log.
#   bash apps/mobile/.maestro/common/emulator-suite.sh [output dir]
# Needs the local stack and `adb reverse` (pnpm mobile:reverse), a Diagnostics build installed on
# the emulator, and the emulator booted. Not run: account/google.yaml (a Google account on the
# device) and the camera's scans (QR flows go through links and typed codes). Tours runs only when
# STOP_CATALOG and START_CATALOG say how to stop and start the local catalog service
# (tours/system.sh).
set -u
export ANDROID_SERIAL=${SERIAL:-emulator-5554}
case "$ANDROID_SERIAL" in emulator-*) ;; *) echo "not an emulator serial: $ANDROID_SERIAL" >&2; exit 1 ;; esac
# Any other device connected (the owner's phone on wireless adb) gets nothing: every adb call and
# flow here names the emulator. Said aloud so it is seen.
adb devices | awk 'NR > 1 && $2 == "device" { print $1 }' | grep -v '^emulator-' |
  while read -r other; do echo "warning: $other is connected too; this run uses only $ANDROID_SERIAL" >&2; done
cd "$(dirname "$0")/.."
OUT=${1:-$(mktemp -d)}
mkdir -p "$OUT"
FAILED=0

grab() {
  adb exec-out screencap -p > "$OUT/fail-$1.png" 2> /dev/null
  adb shell uiautomator dump /sdcard/suite.xml > /dev/null 2>&1
  adb shell cat /sdcard/suite.xml > "$OUT/fail-$1.xml" 2> /dev/null
}
report() { # name, exit code
  if [ "$2" -eq 0 ]; then echo "  $1 passed"; return; fi
  FAILED=$((FAILED + 1))
  echo "  $1 FAILED ($2): $(grep -m1 -oE 'Assertion is false.*|Element not found.*|No visible element.*|Error: .*' "$OUT/$1.log")"
}
flow() { # file, time limit in seconds
  local name
  name=$(echo "${1%.yaml}" | tr '/' '-')
  timeout "${2:-900}" maestro --device "$ANDROID_SERIAL" test "$1" --debug-output "$OUT/debug-$name" > "$OUT/$name.log" 2>&1
  local code=$?
  [ $code -ne 0 ] && grab "$name"
  report "$name" $code
}
script() { # file, time limit in seconds
  local name
  name=$(echo "${1%.sh}" | tr '/' '-')
  timeout "${2:-2400}" bash "$1" > "$OUT/$name.log" 2>&1
  local code=$?
  [ $code -ne 0 ] && grab "$name"
  report "$name" $code
}
feature() {
  echo "$1"
  bash common/emulator-prep.sh > /dev/null
  flow common/reset.yaml 300
}

bash common/emulator-prep.sh
# One first run, and the analytics question answered as the phone has it.
flow analytics/no-thanks.yaml
feature player; flow player/player.yaml; flow player/sabotage.yaml
feature walk; flow walk/walk.yaml; flow walk/sabotage.yaml; script walk/system.sh
# A fresh install that refuses every permission: the walk's permission screens (W2–W5b).
script walk/permissions.sh
feature qr; flow qr/qr.yaml; flow qr/sabotage.yaml; script qr/system.sh
# Offline's in-use part is the phone's: after location was off the emulator gives the app no position.
feature offline; flow offline/offline.yaml; flow offline/sabotage.yaml; SKIP_IN_USE=1 script offline/system.sh 3000
feature account; flow account/account.yaml; flow account/sabotage.yaml; script account/system.sh
feature push; flow push/push.yaml
if [ -n "${STOP_CATALOG:-}" ] && [ -n "${START_CATALOG:-}" ]; then
  feature tours; script tours/system.sh
else
  echo "tours skipped: STOP_CATALOG and START_CATALOG not set"
fi
feature language; script language/system.sh 3000
feature analytics; script analytics/system.sh
echo "$FAILED failed; logs in $OUT"
[ "$FAILED" -eq 0 ]
