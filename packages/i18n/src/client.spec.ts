import { describe, expect, it } from 'vitest';
import {
  acceptedTags,
  BUNDLE_LOCALES,
  collatorFor,
  committedLocales,
  foldDiacritics,
  icuTranslator,
  isBundleLocale,
  isCommitted,
  sharedNames,
  storyNoticeKey,
  TOURIST_LOCALES,
  textComparer,
} from './client';

describe('isBundleLocale', () => {
  it('accepts the bundled locales only', () => {
    for (const locale of BUNDLE_LOCALES) expect(isBundleLocale(locale)).toBe(true);
    expect(isBundleLocale('ja')).toBe(false);
    expect(isBundleLocale('vi-VN')).toBe(false);
    expect(isBundleLocale(undefined)).toBe(false);
  });
});

describe('committedLocales', () => {
  it('keeps the console to the locales every namespace has, and gives the rest the tourist list', () => {
    expect(committedLocales('console')).toEqual(BUNDLE_LOCALES);
    for (const namespace of ['tourist', 'web', 'email'] as const)
      expect(committedLocales(namespace)).toEqual(TOURIST_LOCALES);
    // Every locale every namespace has is a tourist's too.
    for (const locale of BUNDLE_LOCALES) expect(TOURIST_LOCALES).toContain(locale);
  });

  it('answers isCommitted per namespace, for contracts-spelled tags only', () => {
    for (const locale of TOURIST_LOCALES) expect(isCommitted('tourist', locale)).toBe(true);
    expect(isCommitted('console', 'vi')).toBe(true);
    expect(isCommitted('tourist', 'vi-VN')).toBe(false);
    expect(isCommitted('web', undefined)).toBe(false);
  });
});

describe('collatorFor', () => {
  it('answers a collator for a locale the runtime knows', () => {
    expect(collatorFor('vi')?.resolvedOptions().locale).toMatch(/^vi/);
  });

  it('answers null for a tag the runtime refuses', () => {
    expect(collatorFor('not a tag!')).toBeNull();
  });
});

describe('textComparer', () => {
  const names = ['Đền Ngọc Sơn', 'Chợ Bến Thành', 'dinh Độc Lập', 'Ăn uống'];

  it('orders by the locale’s collator', () => {
    expect([...names].sort(textComparer('vi'))).toEqual(
      [...names].sort(new Intl.Collator('vi').compare),
    );
  });

  it('without a collator, folds marks and case, and stays a total order', () => {
    const compare = textComparer('vi', () => null);
    expect([...names].sort(compare)).toEqual([
      'Ăn uống',
      'Chợ Bến Thành',
      'Đền Ngọc Sơn',
      'dinh Độc Lập',
    ]);
    expect(compare('Hà', 'Ha')).not.toBe(0);
    expect(compare('Hà', 'Hà')).toBe(0);
    expect(Math.sign(compare('Hà', 'Ha'))).toBe(-Math.sign(compare('Ha', 'Hà')));
  });

  it('folds đ to d', () => {
    expect(foldDiacritics('Đường đi')).toBe('Duong di');
  });
});

describe('storyNoticeKey', () => {
  it('says only the voice for a story shown in Vietnamese, the voice and the translation otherwise', () => {
    expect(storyNoticeKey('vi')).toBe('story.notice.voice');
    for (const lang of ['en', 'ja', 'zh-Hans', 'ko', 'fr']) {
      expect(storyNoticeKey(lang)).toBe('story.notice.translated');
    }
  });
});

describe('acceptedTags', () => {
  it('reads Accept-Language by weight, dropping wildcards, zero and unreadable weights', () => {
    expect(acceptedTags('fr;q=0, *;q=0.5, de-DE, en;q=0.7')).toEqual(['de-DE', 'en']);
    expect(acceptedTags('ja;q=abc, vi;q=0.4')).toEqual(['vi']);
    expect(acceptedTags('')).toEqual([]);
    expect(acceptedTags(null)).toEqual([]);
  });
});

describe('sharedNames', () => {
  it('takes only the category and area names, an area’s subtitle included', () => {
    expect(
      sharedNames({
        'category.CAFE': 'Café',
        'area.d1': 'District 1',
        'area.d1.subtitle': 'Downtown',
        'area.d1.extra.deep': 'no',
        'player.play': 'no',
      }),
    ).toEqual({ 'category.CAFE': 'Café', 'area.d1': 'District 1', 'area.d1.subtitle': 'Downtown' });
  });
});

describe('icuTranslator', () => {
  const english = {
    'a.count': '{n, plural, =1 {one place} other {# places}}',
    'error.generic': 'Oops',
  };
  it('formats the language’s own message, and English for a key the language lacks', () => {
    const { t } = icuTranslator('vi', { 'a.count': '{n} địa điểm' }, english);
    expect(t('a.count', { n: 3 })).toBe('3 địa điểm');
    expect(t('error.generic')).toBe('Oops');
  });

  it('says a message whose ICU is broken in English', () => {
    expect(
      icuTranslator('ja', { 'a.count': '{n, plural, other {#' }, english).t('a.count', { n: 1 }),
    ).toBe('one place');
  });

  it('answers tDynamic’s fallback, else the generic text, for a key neither has', () => {
    const { tDynamic } = icuTranslator('vi', {}, english);
    expect(tDynamic('error.NOPE', undefined, 'Fallback')).toBe('Fallback');
    expect(tDynamic('error.NOPE')).toBe('Oops');
  });
});
