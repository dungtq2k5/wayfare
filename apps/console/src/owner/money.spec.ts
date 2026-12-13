import { describe, expect, it } from 'vitest';
import { money } from './money';

describe('a price an owner pays', () => {
  it('is written in the page’s language', () => {
    expect(money({ amountMinor: 900, currency: 'USD' }, 'en')).toBe('$9.00');
    expect(money({ amountMinor: 900, currency: 'USD' }, 'vi')).toBe('9,00 US$');
  });
});
