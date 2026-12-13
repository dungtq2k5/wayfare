# Sourced once at the start of a session on the owner's phone, before any flow: every setting a run
# may change is recorded, and put back by phone_session_restore, which the caller traps on EXIT so a
# stopped or failed run restores too. For the session, Do Not Disturb is on at alarms only (no
# message, call or conversation, but the owner's alarms still ring) and bubbles are off: a chat
# bubble once took a flow's tap and opened a personal conversation. Not for the emulator.
#   . common/phone-session.sh; trap phone_session_restore EXIT; phone_session_start
#   wayfare_in_front || exit 1     # before the first flow
#   phone_watchdog "kill $$" & # while the flows run (see below)
. "$(dirname "${BASH_SOURCE[0]}")/app-links.sh"
PHONE_GLOBAL='window_animation_scale transition_animation_scale animator_duration_scale stay_on_while_plugged_in zen_mode'
PHONE_SYSTEM='font_scale screen_off_timeout'
PHONE_SECURE='location_mode notification_bubbles'
phone_session_start() {
  case "${ANDROID_SERIAL:-$(adb get-serialno 2> /dev/null)}" in
    emulator-*) echo "phone-session.sh is for the phone, not $ANDROID_SERIAL" >&2; return 1 ;;
  esac
  PHONE_STATE=$(
    for key in $PHONE_GLOBAL; do echo "global $key $(adb shell settings get global "$key" | tr -d '\r')"; done
    for key in $PHONE_SYSTEM; do echo "system $key $(adb shell settings get system "$key" | tr -d '\r')"; done
    for key in $PHONE_SECURE; do echo "secure $key $(adb shell settings get secure "$key" | tr -d '\r')"; done
  )
  app_links_record
  echo "Recorded:"; echo "$PHONE_STATE"; echo "app links enabled: ${APP_LINKS_ENABLED:-none}"
  adb shell cmd notification set_dnd alarms
  adb shell settings put secure notification_bubbles 0
}
phone_session_restore() {
  [ -n "${PHONE_STATE:-}" ] || return 0
  echo "$PHONE_STATE" | while read -r table key value; do
    case "$key:$value" in
      zen_mode:0) adb shell cmd notification set_dnd off < /dev/null ;;
      zen_mode:1) adb shell cmd notification set_dnd priority < /dev/null ;;
      zen_mode:2) adb shell cmd notification set_dnd none < /dev/null ;;
      zen_mode:3) adb shell cmd notification set_dnd alarms < /dev/null ;;
      *:null) adb shell settings delete "$table" "$key" > /dev/null < /dev/null ;;
      *) adb shell settings put "$table" "$key" "$value" < /dev/null ;;
    esac
  done
  app_links_restore
  adb reverse --remove-all
  echo "Restored."
}
# Wayfare in front, so no other app's window takes a flow's taps.
wayfare_in_front() {
  if adb shell dumpsys window | tr -d '\r' | grep -E 'mCurrentFocus|mFocusedApp' | grep -q 'app.wayfare'; then
    return 0
  fi
  echo "Wayfare isn't the app in front: not starting the flow" >&2
  return 1
}
# The package of the window in focus.
focused_package() {
  adb shell dumpsys window | tr -d '\r' | grep -m1 'mCurrentFocus' |
    grep -o '[a-z][a-z0-9_]*\(\.[a-z0-9_]*\)\+/' | tr -d '/'
}
# Watches the window in front while flows run, every 2 s: the run's own packages pass; the home
# screen passes for up to 10 s (Wayfare is stopped and relaunched between steps), since it can
# carry widgets and notification previews; anything else seen twice running stops the run. Calls
# its argument (a command that stops the run) and writes only the package name to WATCHDOG_LOG.
#   phone_watchdog 'kill $$' & WATCHDOG=$!
phone_watchdog() {
  local stop=$1 prev='' home=0 pkg
  while :; do
    pkg=$(focused_package)
    case "$pkg" in
      '' | app.wayfare | dev.mobile.maestro* | com.android.permissioncontroller | \
        com.google.android.permissioncontroller | com.google.android.gms | com.android.systemui | \
        android | com.android.settings | fr.dvilleneuve.lockito)
        prev='' home=0 ;;
      com.mi.android.globallauncher | com.miui.home)
        prev='' home=$((home + 2))
        if [ "$home" -gt 10 ]; then
          echo "WATCHDOG: $pkg in front for over 10 s" >> "${WATCHDOG_LOG:-/dev/stderr}"
          eval "$stop"
          return
        fi ;;
      *)
        home=0
        if [ "$pkg" = "$prev" ]; then
          echo "WATCHDOG: $pkg in front" >> "${WATCHDOG_LOG:-/dev/stderr}"
          eval "$stop"
          return
        fi
        prev=$pkg ;;
    esac
    sleep "${WATCHDOG_EVERY:-2}"
  done
}
