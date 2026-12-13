import { acceptedTags } from '@wayfare/i18n/client';
import { oneOf } from '../components/one-of';
import { CONSOLE_LOCALES } from './messages';
import type { ConsoleLocale } from './messages';

/** The cookie the sign-in page's language switch sets (K6), read by every signed-out page. */
export const LANGUAGE_COOKIE = 'wf_lang';

/** A stored or requested language → the console's, or null when it serves neither. */
export function consoleLocaleOf(value: string | null | undefined): ConsoleLocale | null {
  const language = (value ?? '').trim().split(/[-_]/)[0]?.toLowerCase() ?? '';
  return oneOf(CONSOLE_LOCALES, language);
}

/**
 * The language of a signed-out page (K12): the switch's cookie; else the browser's first choice
 * among Vietnamese and English, by `Accept-Language`'s weights; else Vietnamese, the product
 * owner's default.
 */
export function signedOutLocale(
  cookie: string | null | undefined,
  acceptLanguage: string | null | undefined,
): ConsoleLocale {
  const chosen = consoleLocaleOf(cookie);
  if (chosen !== null) return chosen;
  for (const tag of acceptedTags(acceptLanguage)) {
    const locale = consoleLocaleOf(tag);
    if (locale !== null) return locale;
  }
  return 'vi';
}

/** A signed-in page's language (K12): the account's, which wins on every device. */
export function accountLocale(preferredLocale: string): ConsoleLocale {
  return consoleLocaleOf(preferredLocale) ?? 'vi';
}
