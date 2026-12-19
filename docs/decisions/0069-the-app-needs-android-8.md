# 0069 — The Android app needs Android 8.0 (API 26)

**Status:** Accepted · **Date:** 2026-12-19 · **Supersedes:** — · **Superseded by:** —

## Context

The app's floor followed React Native's and Expo SDK 57's default `minSdk`: Android 7.0 (API 24). Nothing had been tested below the phones on hand.

On an Android 7.0 emulator the app installs, draws the map and plays stories. It also shows a defect that looks broken: after the Map tab is left, a black band the height of the status bar covers the top of the next screen. It hides headings and half of a Place's back button.

The cause is in Android 7's window compositor, not in our layout:

- MapLibre draws the map in a `SurfaceView`, which marks a transparent region on the app window.
- When the map is hidden, or even unmounted, Android 7 keeps that stale region, so the compositor skips the top of the window. Only a full window relayout clears it.

Two fixes were tried and failed:

- Drawing the map in a `TextureView` removes the band, but the map comes back black on returning to the Map tab.
- Unmounting the hidden map leaves the region in place.

A native module that forces a relayout might work, but it is uncertain work for a shrinking share of phones. An Android 8.0 emulator runs the same steps with an empty transparent region every time, and Android 16 never shows the band.

## Decision

- **The app's floor is Android 8.0 (API 26).** `MIN_ANDROID` in `packages/contracts` names it once. `app.config.ts` sets `minSdkVersion` to it through `expo-build-properties`, and `apps/mobile/src/android-floor.spec.ts` fails if the two differ or the floor drops below React Native's own `minSdk`.
- **Play doesn't offer the app below it, and the web says so.** On an older Android, the Place page's *Open in the app* bar says the app needs Android 8 and that everything works in the browser (WQ1b). The app sheet (WO1) doesn't open.
- **A floor is raised only on evidence:** a defect on the old version that can't be fixed within reason, and a clean run of the same steps on the new floor's emulator image.

## Consequences

- Phones on Android 7.x can't install the app and use the web app instead.
- No workaround code for Android 7's compositor stays in the app.
- The floor no longer follows React Native's default silently. A future Expo SDK that raises its own `minSdk` above 26 fails the floor spec until `MIN_ANDROID` follows it.
- The 7.x evidence (the SurfaceFlinger dumps and the two rejected patches) is kept outside the repository. This record is the reason that stays.

## See also

- [0059](./0059-the-native-app-is-android-only.md) — the one native platform, whose oldest version this sets.
- [0025](./0025-expo-development-builds-not-expo-go.md) — development builds, through which `expo-build-properties` sets the floor.
