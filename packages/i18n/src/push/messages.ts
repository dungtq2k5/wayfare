import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { TOURIST_LOCALES } from '../client';
import type { TouristLocale } from '../client';
import { LOCALES_ROOT } from '../locales';

/** The keys of `push.json`: each push kind's title and body, and the two Android channels' names. */
export const PUSH_MESSAGE_KEYS = [
  'pack-update.title',
  'pack-update.body',
  'account-security.title',
  'account-security.body',
  'channel.pack-updates',
  'channel.account-security',
] as const;

/** A key of `push.json`. */
export type PushMessageKey = (typeof PUSH_MESSAGE_KEYS)[number];

const englishSchema = z.record(z.enum(PUSH_MESSAGE_KEYS), z.string().min(1));
const translationSchema = z.partialRecord(z.enum(PUSH_MESSAGE_KEYS), z.string().min(1));

function readPush(locale: TouristLocale): unknown {
  const path = join(LOCALES_ROOT, locale, 'push.json');
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

/**
 * Every locale's push strings, read when the module loads: `en` must hold every key, so a missing
 * one stops the service at boot; another locale may leave keys out (or the file), and each falls
 * back to English.
 */
export const PUSH_BUNDLES: Readonly<
  Record<TouristLocale, Partial<Record<PushMessageKey, string>>>
> = Object.fromEntries(
  TOURIST_LOCALES.map((locale) => [
    locale,
    (locale === 'en' ? englishSchema : translationSchema).parse(readPush(locale)),
  ]),
) as Record<TouristLocale, Partial<Record<PushMessageKey, string>>>;

/**
 * A push string in `locale`, falling back to English per key. `{area}` is filled literally: push
 * strings take no plural or select.
 */
export function pushText(
  key: PushMessageKey,
  locale: TouristLocale,
  values: { readonly area?: string } = {},
): string {
  const message = PUSH_BUNDLES[locale][key] ?? PUSH_BUNDLES.en[key]!;
  return message.replaceAll('{area}', values.area ?? '');
}
