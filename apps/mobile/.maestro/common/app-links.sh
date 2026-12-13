# Sourced: Wayfare's own link handling (which of its domains this device opens in the app) recorded
# and put back, since flows that test links turn it on for every domain.
#   app_links_record; …; app_links_restore
app_links_record() {
  APP_LINKS_ENABLED=$(adb shell pm get-app-links --user 0 app.wayfare | tr -d '\r' |
    awk '/Enabled:/ { on = 1; next } /Disabled:/ { on = 0; next } on && NF == 1 { print $1 }' | tr '\n' ' ')
}
app_links_restore() {
  adb shell pm set-app-links-user-selection --user 0 --package app.wayfare false all
  # shellcheck disable=SC2086 # one argument per domain
  [ -n "${APP_LINKS_ENABLED// /}" ] &&
    adb shell pm set-app-links-user-selection --user 0 --package app.wayfare true $APP_LINKS_ENABLED
  return 0
}
