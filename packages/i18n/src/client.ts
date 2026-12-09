// What the apps import from this package (`@wayfare/i18n/client`): no Node module, so Metro and
// the browser bundles can load it. The package root adds the server's file reads on top.

/** The locales that have their own bundles; every other locale falls back to `en`. */
export const BUNDLE_LOCALES = ['en', 'vi'] as const;

/** A locale with its own bundle. */
export type BundleLocale = (typeof BUNDLE_LOCALES)[number];

/** True when `value` is a locale with its own bundle. */
export function isBundleLocale(value: unknown): value is BundleLocale {
  return typeof value === 'string' && (BUNDLE_LOCALES as readonly string[]).includes(value);
}

/**
 * The collator for a reader of `lang`, or null when the runtime doesn't honour that locale
 * (Hermes may fall back to its default, whose order is wrong for Vietnamese).
 */
export function collatorFor(lang: string): Intl.Collator | null {
  try {
    const collator = new Intl.Collator(lang);
    const base = lang.split('-')[0] ?? lang;
    return collator.resolvedOptions().locale.startsWith(base) ? collator : null;
  } catch {
    return null;
  }
}

/** Letters without their marks, `đ` as `d`: the order to fall back on without a collator. */
export function foldDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Compares text a person reads (names, titles) for a reader of `lang`: the locale's collator, or,
 * where the runtime has none, the text with its marks folded and its case ignored. Never for
 * machine strings: those use `compareStrings` (`@wayfare/contracts`).
 */
export function textComparer(
  lang: string,
  collatorOf: (lang: string) => Intl.Collator | null = collatorFor,
): (a: string, b: string) => number {
  const collator = collatorOf(lang);
  if (collator !== null) return (a, b) => collator.compare(a, b);
  return (a, b) => {
    const folded = foldDiacritics(a).toLowerCase();
    const other = foldDiacritics(b).toLowerCase();
    if (folded !== other) return folded < other ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  };
}
