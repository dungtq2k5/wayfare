import { describe, expect, it } from 'vitest';
import { areaName, areaNameIn, PUSH_BUNDLES, PUSH_MESSAGE_KEYS, pushText } from './messages';

describe('push strings', () => {
  it('has every key in every launch language', () => {
    for (const [locale, bundle] of Object.entries(PUSH_BUNDLES))
      for (const key of PUSH_MESSAGE_KEYS) expect(bundle[key], `${locale} ${key}`).toBeTruthy();
  });

  it('fills {area} literally, and falls back to English per key', () => {
    expect(pushText('pack-update.title', 'en', { area: 'Quận 1' })).toBe('Updates for Quận 1');
    const ko = PUSH_BUNDLES.ko as Record<string, string>;
    const saved = ko['pack-update.body'];
    delete ko['pack-update.body'];
    try {
      expect(pushText('pack-update.body', 'ko')).toBe(PUSH_BUNDLES.en['pack-update.body']);
    } finally {
      Object.assign(ko, { 'pack-update.body': saved });
    }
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
