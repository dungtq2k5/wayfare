import { CurrencyCode, MenuCurrency } from '@wayfare/contracts';

/** A price to show: a charged `Money` (`CurrencyCode`) or a menu's display price (`MenuCurrency`). */
export interface PriceToFormat {
  readonly amountMinor: number;
  readonly currency: CurrencyCode | MenuCurrency;
}

function grouped(whole: number, separator: string): string {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/**
 * A price as a reader of `lang` sees it (ADR 0046): đồng in Vietnam's own form in either language
 * ("199.000 ₫", no minor unit); dollars as "$1,234.50", or "1.234,50 US$" for a Vietnamese reader.
 * Built by hand rather than with `Intl.NumberFormat`, so every runtime (Hermes included) prints
 * the same text.
 */
export function formatPrice(price: PriceToFormat, lang: string): string {
  const sign = price.amountMinor < 0 ? '-' : '';
  const minor = Math.round(Math.abs(price.amountMinor));
  const vietnamese = lang.startsWith('vi');
  switch (price.currency) {
    case MenuCurrency.VND:
      return `${sign}${grouped(minor, '.')} ₫`;
    case MenuCurrency.USD:
    case CurrencyCode.USD: {
      const dollars = grouped(Math.floor(minor / 100), vietnamese ? '.' : ',');
      const cents = String(minor % 100).padStart(2, '0');
      return vietnamese ? `${sign}${dollars},${cents}\u00a0US$` : `${sign}$${dollars}.${cents}`;
    }
    default: {
      // A currency added to either enum is given its form here first.
      const unknown: never = price.currency;
      throw new RangeError(`No price form for ${String(unknown)}`);
    }
  }
}
