import { describe, expect, it } from 'vitest';
import { areaName, areaNameIn, PUSH_BUNDLES, PUSH_MESSAGE_KEYS, pushText } from './messages';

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

  it('names an area from the tourist strings, falling back to English, then to none', () => {
    expect(areaName('hcmc-d1-core', 'vi')).toBe('Trung tâm Quận 1');
    expect(areaName('unknown-area', 'vi')).toBeNull();
    const names = { en: { 'area.new': 'New area' }, ja: {} };
    expect(areaNameIn(names, 'new', 'ja')).toBe('New area'); // ja lacks the key: English's
    expect(areaNameIn(names, 'new', 'ko')).toBe('New area'); // no ko table at all
    expect(areaNameIn(names, 'other', 'ja')).toBeNull();
  });
});
