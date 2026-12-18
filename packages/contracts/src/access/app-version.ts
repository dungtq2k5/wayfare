/** The header a `mobile` request carries its build version in (api-endpoints-plan §0.3). */
export const APP_VERSION_HEADER = 'x-wayfare-app-version';

/** The `MIN_SUPPORTED_APP_VERSION` value that switches the version check off. */
export const NO_APP_VERSION_FLOOR = '0.0.0';

/** A version a client sends: `MAJOR.MINOR.PATCH`, with any pre-release or build suffix (`1.4.0-beta.1+7`). */
export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:[-+][0-9A-Za-z.+-]*)?$/;

/** A release version, as an operator sets a floor: `MAJOR.MINOR.PATCH` and nothing after. */
export const SEMVER_RELEASE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/**
 * The oldest Android the app installs on: 8.0, API level 26, above React Native's `minSdk` (24):
 * on 7.x a hidden map's SurfaceView leaves the window undrawn under it. app.config sets it.
 * Play won't offer the app below it, so the web doesn't either.
 */
export const MIN_ANDROID = { version: [8, 0], apiLevel: 26 } as const;
