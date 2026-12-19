#!/bin/sh
# The walk's permission screens (W2–W5b) from a fresh install that refuses everything: the other
# walk flows grant the permissions first, so only these see Android's questions. Refusing twice
# leaves Android's "don't ask again" on the app, which clearing its data keeps: it is cleared before
# and after, so the run can be repeated and the next feature finds the app as before.
#   sh apps/mobile/.maestro/walk/permissions.sh
set -e
cd "$(dirname "$0")"
unfix() {
  for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION ACCESS_BACKGROUND_LOCATION POST_NOTIFICATIONS; do
    adb shell pm clear-permission-flags app.wayfare android.permission.$p user-set user-fixed
  done
}
trap unfix EXIT
unfix
maestro test permissions/only-open.yaml
maestro test permissions/all-the-time.yaml
maestro test permissions/refuse.yaml
