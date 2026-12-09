// What the apps import from this package (`@wayfare/i18n/client`): no Node module, so Metro and
// the browser bundles can load it. The package root adds the server's file reads on top.

/**
 * The locales committed for every namespace, the console's included (it stays `en` and `vi`); every
 * other locale falls back to `en` or is machine-translated on request.
 */
export const BUNDLE_LOCALES = ['en', 'vi'] as const;

/** A locale committed for every namespace. */
export type BundleLocale = (typeof BUNDLE_LOCALES)[number];

/** True when `value` is a locale committed for every namespace. */
export function isBundleLocale(value: unknown): value is BundleLocale {
  return typeof value === 'string' && (BUNDLE_LOCALES as readonly string[]).includes(value);
}

/** The locales committed for what a tourist reads: the tourist and web apps, and email. */
export const TOURIST_LOCALES = ['en', 'vi', 'zh-Hans', 'ja', 'ko'] as const;

/** A locale committed for a tourist's namespaces; a `BundleLocale` is one too. */
export type TouristLocale = (typeof TOURIST_LOCALES)[number];

/** The namespaces whose locales are committed: the email templates and the three apps' strings. */
export type BundleNamespace = 'email' | 'tourist' | 'console' | 'web';

/** The locales committed for `namespace`, in contracts' spelling (`zh-Hans`, never `zh`). */
export function committedLocales(namespace: BundleNamespace): readonly TouristLocale[] {
  return namespace === 'console' ? BUNDLE_LOCALES : TOURIST_LOCALES;
}

/** True when `locale`'s translation of `namespace` ships in this package. */
export function isCommitted(namespace: BundleNamespace, locale: unknown): locale is TouristLocale {
  return (
    typeof locale === 'string' &&
    (committedLocales(namespace) as readonly string[]).includes(locale)
  );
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

/** The language stories are written in; every other one is an automatic translation of it. */
export const STORY_SOURCE_LANGUAGE = 'vi';

/**
 * The quiet line under a story's text: a computer voice always, and an automatic translation
 * unless the text shown is in the language stories are written in. `storyLang` is the language of
 * the text actually shown, a fallback to English or Vietnamese included.
 */
export function storyNoticeKey(
  storyLang: string,
): 'story.notice.voice' | 'story.notice.translated' {
  return storyLang === STORY_SOURCE_LANGUAGE ? 'story.notice.voice' : 'story.notice.translated';
}
