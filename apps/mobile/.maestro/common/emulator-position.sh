# Sourced by a system.sh that turns location back on, and by emulator-prep.sh: the emulator's
# position, sent again. A phone gets a GPS fix by itself once location is on; the emulator has a
# position only when it is sent one, so without this the app finds none ("Location unknown").
# Inside District 1 centre, 270 m from the nearest place's trigger: Explore lists the places as
# near, and no real arrival adds to a simulated walk. Does nothing on a phone.
EMULATOR_POSITION='106.7010 10.7830'
position_back() {
  case "${ANDROID_SERIAL:-$(adb get-serialno 2> /dev/null)}" in
    emulator-*) adb emu geo fix $EMULATOR_POSITION > /dev/null ;;
  esac
}
