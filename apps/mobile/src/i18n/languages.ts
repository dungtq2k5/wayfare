import {
  CONTENT_LANGUAGES,
  isSupportedLanguage,
  LANGUAGE_NAMES,
  LONG_TAIL_LANGUAGES,
} from '@wayfare/contracts';
import type { Language } from '@wayfare/contracts';

export { LANGUAGE_ENGLISH_NAMES, LANGUAGE_NAMES } from '@wayfare/contracts';

/** The picker's first list, then what *Other* shows. */
export const TOP_LANGUAGES: readonly Language[] = CONTENT_LANGUAGES;
export const OTHER_LANGUAGES: readonly Language[] = LONG_TAIL_LANGUAGES;

/** A language in its own words, or its code when this build has no name for it (a newer server's). */
export function languageName(code: string): string {
  return isSupportedLanguage(code) ? LANGUAGE_NAMES[code] : code;
}
