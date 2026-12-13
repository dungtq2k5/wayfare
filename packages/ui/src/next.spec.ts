import { describe, expect, it } from 'vitest';
import { safeNext } from './next';

describe('safeNext (K3)', () => {
  it('keeps a same-site path', () => {
    expect(safeNext('/account')).toBe('/account');
    expect(safeNext('/places?status=ACTIVE#top')).toBe('/places?status=ACTIVE#top');
  });

  it('drops anything else', () => {
    for (const value of [
      'https://evil.example/',
      '//evil.example/path',
      '/\\evil.example',
      '/\\/evil.example',
      'javascript:alert(1)',
      'account',
      '',
      null,
      undefined,
    ]) {
      expect(safeNext(value), String(value)).toBeNull();
    }
  });
});
