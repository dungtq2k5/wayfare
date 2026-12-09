import { isBundleLocale } from './client';
import type { BundleLocale } from './client';

/** A stored `preferred_locale` → the bundle to render with: its language, else `en`. */
export function resolveLocale(preferred: string | null | undefined): BundleLocale {
  const language = (preferred ?? '').split('-')[0]?.toLowerCase() ?? '';
  return isBundleLocale(language) ? language : 'en';
}
