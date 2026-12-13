import { icuTranslator, sharedNames } from '@wayfare/i18n/client';
import type { DynamicT } from '@wayfare/i18n/client';
import type { ConsoleArguments } from '@wayfare/i18n/generated/console-arguments';
import en from '@wayfare/i18n/locales/en/console.json';
import touristEn from '@wayfare/i18n/locales/en/tourist.json';
import touristVi from '@wayfare/i18n/locales/vi/tourist.json';
import vi from '@wayfare/i18n/locales/vi/console.json';

/** The console's languages (K12): the bundles it ships. */
export const CONSOLE_LOCALES = ['vi', 'en'] as const;
export type ConsoleLocale = (typeof CONSOLE_LOCALES)[number];

export type Messages = Record<keyof typeof en, string>;
export const MESSAGES: Record<ConsoleLocale, Messages> = { en, vi };

/**
 * The names the app's bundle already holds — `category.*` and `area.*` — read by `tDynamic`, so
 * the two apps never say a category's name differently.
 */
// ponytail: the app's whole bundle is imported (about 43 KB a language) to read two families; split
// them into their own file if the console's bundle size starts to matter.
const SHARED: Record<ConsoleLocale, Record<string, string>> = {
  en: sharedNames(touristEn),
  vi: sharedNames(touristVi),
};

type ArgumentKey = keyof ConsoleArguments;
export type PlainKey = Exclude<keyof Messages, ArgumentKey>;

/** `t`: a key without arguments takes none; a key with them requires the object ICU needs. */
export interface ConsoleT {
  <K extends PlainKey>(key: K): string;
  <K extends ArgumentKey>(key: K, args: ConsoleArguments[K]): string;
}

export interface Translator {
  readonly locale: ConsoleLocale;
  readonly t: ConsoleT;
  readonly tDynamic: DynamicT;
}

/** The typed translation functions of one language; formats are cached per key. */
export function createTranslator(locale: ConsoleLocale): Translator {
  const { t, tDynamic } = icuTranslator(
    locale,
    { ...SHARED[locale], ...MESSAGES[locale] },
    { ...SHARED.en, ...MESSAGES.en },
  );
  return { locale, t, tDynamic };
}
