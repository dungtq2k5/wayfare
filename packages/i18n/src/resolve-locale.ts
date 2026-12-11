import { normalizeLang } from '@wayfare/contracts';
import { isCommitted } from './client';
import type { TouristLocale } from './client';

/**
 * A stored `preferred_locale` → the email bundle to render with: its language in contracts'
 * spelling (`zh-TW` → `zh-Hant`, `vi-VN` → `vi`) when committed, else `en`.
 */
export function resolveLocale(preferred: string | null | undefined): TouristLocale {
  const language = preferred == null ? null : normalizeLang(preferred);
  return isCommitted('email', language) ? language : 'en';
}
