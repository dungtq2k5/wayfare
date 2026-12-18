import { describe, expect, it } from 'vitest';
import { androidVersionOf, appIntent, belowAndroidFloor, isAndroid, isIosSafari } from './intent';

describe('Open in the app (K10)', () => {
  it('opens the Place in the app, and the Play Store when it is not installed', () => {
    const link = appIntent('Z63T-CMMT');
    expect(
      link.startsWith('intent://wayfare.app/p/Z63T-CMMT#Intent;scheme=https;package=app.wayfare;'),
    ).toBe(true);
    expect(link).toContain(
      `S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=app.wayfare')};end`,
    );
  });

  it("tells Android from an iPhone's Safari", () => {
    expect(isAndroid('Mozilla/5.0 (Linux; Android 14; Pixel 7)')).toBe(true);
    expect(isAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe(false);
    expect(isIosSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Safari')).toBe(true);
    expect(isIosSafari('Mozilla/5.0 (iPhone) CriOS/120')).toBe(false);
  });
});

describe('the Android floor (8.0): which phones the app bar and WO1 offer the app to', () => {
  const ua = (android: string) => `Mozilla/5.0 (Linux; ${android}; SM-G920F) AppleWebKit/537.36`;

  it('reads the version a user agent states, a patch number dropped', () => {
    expect(androidVersionOf(ua('Android 6.0.1'))).toEqual([6, 0]);
    expect(androidVersionOf(ua('Android 7.1.2'))).toEqual([7, 1]);
    expect(androidVersionOf(ua('Android 9'))).toEqual([9, 0]);
  });

  it('puts a phone below 8.0 under the floor, and 8.0 and newer above it', () => {
    expect(belowAndroidFloor(ua('Android 4.4.2'))).toBe(true);
    expect(belowAndroidFloor(ua('Android 6.0.1'))).toBe(true);
    expect(belowAndroidFloor(ua('Android 7.1.2'))).toBe(true);
    expect(belowAndroidFloor(ua('Android 8.0.0'))).toBe(false);
    expect(belowAndroidFloor(ua('Android 8.1.0'))).toBe(false);
  });

  it('takes a reduced user agent (`Android 10; K`) at its word: 10 or newer', () => {
    expect(androidVersionOf('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36')).toEqual([
      10, 0,
    ]);
    expect(belowAndroidFloor('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36')).toBe(false);
  });

  it('counts a user agent with no version, or none at all, as supported', () => {
    expect(androidVersionOf('Mozilla/5.0 (Linux; Android; Pixel 7)')).toBeNull();
    expect(belowAndroidFloor('Mozilla/5.0 (Linux; Android; Pixel 7)')).toBe(false);
    expect(belowAndroidFloor(null)).toBe(false);
  });
});
