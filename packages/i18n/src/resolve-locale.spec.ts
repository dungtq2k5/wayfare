import { describe, expect, it } from 'vitest';
import { resolveLocale } from './resolve-locale';

describe('resolveLocale', () => {
  it('renders in a stored locale that has its email bundle, regions dropped', () => {
    expect(resolveLocale('vi')).toBe('vi');
    expect(resolveLocale('vi-VN')).toBe('vi');
    expect(resolveLocale('EN-us')).toBe('en');
  });

  it('renders in English for no locale, an unbundled one, or a malformed one', () => {
    expect(resolveLocale(null)).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
    expect(resolveLocale('fr')).toBe('en');
    expect(resolveLocale('not a tag')).toBe('en');
  });
});
