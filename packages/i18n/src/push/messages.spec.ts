import { describe, expect, it } from 'vitest';
import { PUSH_BUNDLES, PUSH_MESSAGE_KEYS, pushText } from './messages';

describe('push strings', () => {
  it('has every key in English and Vietnamese', () => {
    for (const key of PUSH_MESSAGE_KEYS) {
      expect(PUSH_BUNDLES.en[key], key).toBeTruthy();
      expect(PUSH_BUNDLES.vi[key], key).toBeTruthy();
    }
  });

  it('fills {area} literally, and falls back to English per key', () => {
    expect(pushText('pack-update.body', 'en', { area: 'Quận 1' })).toContain('Quận 1');
    expect(pushText('pack-update.title', 'ko')).toBe(PUSH_BUNDLES.en['pack-update.title']);
  });
});
