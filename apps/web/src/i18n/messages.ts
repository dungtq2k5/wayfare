import { icuTranslator, sharedNames } from '@wayfare/i18n/client';
import type { DynamicT } from '@wayfare/i18n/client';
import type { Language } from '@wayfare/contracts';
import type { WebArguments } from '@wayfare/i18n/generated/web-arguments';
import touristEn from '@wayfare/i18n/locales/en/tourist.json';
import en from '@wayfare/i18n/locales/en/web.json';
import touristJa from '@wayfare/i18n/locales/ja/tourist.json';
import ja from '@wayfare/i18n/locales/ja/web.json';
import touristKo from '@wayfare/i18n/locales/ko/tourist.json';
import ko from '@wayfare/i18n/locales/ko/web.json';
import touristVi from '@wayfare/i18n/locales/vi/tourist.json';
import vi from '@wayfare/i18n/locales/vi/web.json';
import touristZhHans from '@wayfare/i18n/locales/zh-Hans/tourist.json';
import zhHans from '@wayfare/i18n/locales/zh-Hans/web.json';

/** A flat `{ key: ICU string }` bundle. */
export type Messages = Record<string, string>;

/** English, which any other language's missing keys fall back to. */
export const ENGLISH: Messages = { ...sharedNames(touristEn), ...en };

/** The languages committed for the web (K1); every other one comes from `/i18n/bundles`. */
export const BUNDLED: Readonly<Partial<Record<Language, Messages>>> = {
  en: ENGLISH,
  vi: { ...sharedNames(touristVi), ...vi },
  'zh-Hans': { ...sharedNames(touristZhHans), ...zhHans },
  ja: { ...sharedNames(touristJa), ...ja },
  ko: { ...sharedNames(touristKo), ...ko },
};

type ArgumentKey = keyof WebArguments;
export type PlainKey = Exclude<keyof typeof en, ArgumentKey>;

/** `t`: a key without arguments takes none; a key with them requires the object ICU needs. */
export interface WebT {
  <K extends PlainKey>(key: K): string;
  <K extends ArgumentKey>(key: K, args: WebArguments[K]): string;
}

export interface Translator {
  readonly locale: Language;
  readonly t: WebT;
  readonly tDynamic: DynamicT;
}

/** The typed translation functions of one language; formats are cached per key. */
export function createTranslator(locale: Language, messages: Messages): Translator {
  const { t, tDynamic } = icuTranslator(locale, messages, ENGLISH);
  return { locale, t, tDynamic };
}
