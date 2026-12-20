import { MIN_ANDROID } from '@wayfare/contracts';
import { PLAY_STORE_URL } from '../env';

/**
 * *Open in the app* on Android (K10): an intent link that opens the app when installed and the Play
 * Store when not — Wayfare's App Links don't verify yet, so the page's own URL would only reopen
 * the browser.
 */
export function appIntent(code: string, host = 'wayfare.app'): string {
  return `intent://${host}/p/${encodeURIComponent(code)}#Intent;scheme=https;package=app.wayfare;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;
}

/** Whether a user agent is Android's (the app bar and WO1 are Android's only). */
export const isAndroid = (userAgent: string | null): boolean => /Android/i.test(userAgent ?? '');

/**
 * The Android version a user agent states, as `[major, minor]`: `Android 6.0.1` is `[6, 0]`, and a
 * reduced one (`Android 10; K`) is `[10, 0]`. Null when there's no version.
 */
// ponytail: a 7.x phone whose Chrome reduces its user agent says `Android 10` and is offered the app,
// which Play then calls incompatible; Client Hints (Sec-CH-UA-Platform-Version) would tell it apart.
export function androidVersionOf(userAgent: string | null): readonly [number, number] | null {
  const match = /Android (\d+)(?:\.(\d+))?/i.exec(userAgent ?? '');
  return match === null ? null : [Number(match[1]), Number(match[2] ?? 0)];
}

/** Whether an Android phone is older than the app installs on; a user agent with no version isn't. */
export function belowAndroidFloor(userAgent: string | null): boolean {
  const version = androidVersionOf(userAgent);
  if (version === null) return false;
  const [major, minor] = MIN_ANDROID.version;
  return version[0] < major || (version[0] === major && version[1] < minor);
}

/** Whether a user agent is an iPhone's or iPad's Safari (WO1b's Home Screen steps). */
export const isIosSafari = (userAgent: string | null): boolean =>
  /iP(hone|ad|od)/.test(userAgent ?? '') && !/CriOS|FxiOS|EdgiOS/.test(userAgent ?? '');
