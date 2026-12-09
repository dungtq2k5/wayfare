import { EMAIL_TEMPLATES } from '@wayfare/contracts';
import type { EmailTemplate } from '@wayfare/contracts';
import { z } from 'zod';
import { committedLocales } from '../client';
import { readBundle } from '../locales';
import type { TouristLocale } from '../client';

/**
 * One template's messages. `action` / `cancel` label its link slots, and `stages` names the values
 * a `stage` may take — a template whose data carries one renders the phrase, never the code.
 */
export const emailMessageSchema = z
  .object({
    subject: z.string().min(1),
    preheader: z.string().min(1),
    body: z.array(z.string().min(1)).min(1),
    action: z.string().min(1).optional(),
    cancel: z.string().min(1).optional(),
    stages: z.record(z.string(), z.string().min(1)).optional(),
  })
  .strict();

/** One template's messages. */
export type EmailMessage = z.output<typeof emailMessageSchema>;

/** A locale's email bundle; `en` must be complete, others may leave templates out. */
export type EmailBundle = Partial<Record<EmailTemplate, EmailMessage>>;

const bundleSchema = z.partialRecord(z.enum(EMAIL_TEMPLATES), emailMessageSchema);

/** Every bundle, validated when the module loads — a malformed file stops the service at boot. */
export const EMAIL_BUNDLES: Readonly<Record<TouristLocale, EmailBundle>> = Object.fromEntries(
  committedLocales('email').map((locale) => [
    locale,
    bundleSchema.parse(readBundle(locale, 'email')) as EmailBundle,
  ]),
) as Record<TouristLocale, EmailBundle>;

/** A template's messages in a locale, falling back to `en` per key. */
export function emailMessage(template: EmailTemplate, locale: TouristLocale): EmailMessage {
  const fallback = EMAIL_BUNDLES.en[template];
  if (fallback === undefined) throw new Error(`The en bundle has no ${template} messages`);
  return { ...fallback, ...EMAIL_BUNDLES[locale][template] };
}

/** The templates and keys a locale lacks, as `TEMPLATE.key` — for the completeness test. */
export function missingEmailKeys(locale: TouristLocale): string[] {
  const missing: string[] = [];
  for (const template of EMAIL_TEMPLATES) {
    const base = EMAIL_BUNDLES.en[template] ?? {};
    const own = EMAIL_BUNDLES[locale][template] ?? {};
    for (const key of Object.keys(base)) {
      if (!(key in own)) missing.push(`${template}.${key}`);
    }
  }
  return missing;
}
