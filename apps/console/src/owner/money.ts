import { CurrencyCode, fromWire } from '@wayfare/contracts';
import { formatPrice } from '@wayfare/core';

/** A price an owner pays, in their page's language: "$9.00", "9,00 US$" (`formatPrice`). */
export const money = (
  amount: { amountMinor: number; currency: `${CurrencyCode}` },
  locale: string,
): string =>
  formatPrice(
    { amountMinor: amount.amountMinor, currency: fromWire(CurrencyCode, amount.currency) },
    locale,
  );
