import { CurrencyCode, MenuCurrency } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { formatPrice } from './format-price';
import type { PriceToFormat } from './format-price';

describe('formatPrice', () => {
  it('prints đồng in Vietnam’s form in either language, with no minor unit', () => {
    const pho = { amountMinor: 199_000, currency: MenuCurrency.VND };
    expect(formatPrice(pho, 'en')).toBe('199.000 ₫');
    expect(formatPrice(pho, 'vi')).toBe('199.000 ₫');
    expect(formatPrice({ amountMinor: 500, currency: MenuCurrency.VND }, 'en')).toBe('500 ₫');
  });

  it('prints dollars as Intl does for en-US and vi-VN', () => {
    for (const currency of [CurrencyCode.USD, MenuCurrency.USD]) {
      for (const amountMinor of [0, 5, 900, 123_450, 100_000_000]) {
        const dollars = amountMinor / 100;
        const intl = (locale: string) =>
          new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(dollars);
        expect(formatPrice({ amountMinor, currency }, 'en')).toBe(intl('en-US'));
        expect(formatPrice({ amountMinor, currency }, 'vi')).toBe(intl('vi-VN'));
      }
    }
  });

  it('keeps the sign of a negative amount', () => {
    expect(formatPrice({ amountMinor: -900, currency: CurrencyCode.USD }, 'en')).toBe('-$9.00');
  });

  it('refuses a currency it has no form for', () => {
    const yen = { amountMinor: 100, currency: 'JPY' } as unknown as PriceToFormat;
    expect(() => formatPrice(yen, 'en')).toThrow(RangeError);
  });
});
