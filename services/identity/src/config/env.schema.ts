import { createPrivateKey } from 'node:crypto';
import { normalizeEmail, zEmail } from '@wayfare/contracts';
import { serviceEnvBase, zKeyId, zOptionalEnv, zPrivateKeyEnv } from '@wayfare/nest-common';
import type { TypedConfigService } from '@wayfare/nest-common';
import { z } from 'zod';

/** One restricted-delivery entry: an exact address, or `*@domain`. */
const zAllowlistEntry = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.union([z.email(), z.string().regex(/^\*@[a-z0-9.-]+\.[a-z]{2,}$/)]));

/** `EMAIL_HASH_KEY`: at least 32 random bytes, base64 — the `keyedHash` key for addresses. */
const zHashKey = z
  .string()
  .min(1, 'Required — run `pnpm keys:dev` locally')
  .transform((value, ctx) => {
    const key = Buffer.from(value, 'base64');
    if (key.length < 32) {
      ctx.addIssue({ code: 'custom', message: 'Must be at least 32 bytes, base64-encoded' });
      return z.NEVER;
    }
    return key;
  });

/** `PII_ENCRYPTION_KEY`: exactly 32 bytes, base64 — the AES-256-GCM key behind `v1:` values. */
const zPiiKey = z
  .string()
  .min(1, 'Required — run `pnpm keys:dev` locally')
  .transform((value, ctx) => {
    const key = Buffer.from(value, 'base64');
    if (key.length !== 32) {
      ctx.addIssue({ code: 'custom', message: 'Must be exactly 32 bytes, base64-encoded' });
      return z.NEVER;
    }
    return key;
  });

/** `GOOGLE_FAKE_SIGNING_KEY`: an RSA private key, PEM then base64 — the fake Google issuer's. */
const zRsaPrivateKey = z
  .string()
  .min(1)
  .transform((value, ctx) => {
    try {
      const key = createPrivateKey(Buffer.from(value, 'base64').toString('utf8'));
      if (key.asymmetricKeyType === 'rsa') return key;
    } catch {
      // Reported below.
    }
    ctx.addIssue({ code: 'custom', message: 'Expected an RSA private key, PEM then base64' });
    return z.NEVER;
  });

/** identity's environment, parsed once at boot (conventions §13). */
export const envSchema = z
  .object({
    // The base's REDIS_URL: Revocation state for the gateway (api-endpoints-plan §0.1).
    ...serviceEnvBase,
    NATS_URL: z.url(),
    // The access-token signing key, required in every environment (ADR 0043); `pnpm keys:dev` locally.
    JWT_PRIVATE_KEY: zPrivateKeyEnv,
    JWT_KEY_ID: zKeyId,
    // billing's gRPC address: live obligations before an owner is deactivated (api-endpoints-plan §12.2).
    BILLING_GRPC_URL: z.string().min(1),
    // catalog's gRPC address: where each area's pack stands, for the pack-update push (ADR 0068).
    CATALOG_GRPC_URL: z.string().min(1),
    // Transactional email (conventions §11.4).
    EMAIL_PROVIDER: z.enum(['resend', 'smtp']),
    EMAIL_FROM: z.string().regex(/^[^<>]+ <[^<>\s@]+@[^<>\s]+>$/, 'Expected `Name <address>`'),
    // Required with no default: staging runs as production, so NODE_ENV cannot decide this.
    EMAIL_DELIVERY_MODE: z.enum(['restricted', 'open']),
    EMAIL_NONPROD_ALLOWLIST: zOptionalEnv(
      z
        .string()
        .transform((value) => value.split(',').filter((entry) => entry.trim() !== ''))
        .pipe(z.array(zAllowlistEntry).min(1)),
    ),
    EMAIL_NONPROD_CATCHALL: zOptionalEnv(zEmail),
    EMAIL_HASH_KEY: zHashKey,
    PII_ENCRYPTION_KEY: zPiiKey,
    // A sending-only key; the tracking check runs as a deploy step with its own key.
    RESEND_API_KEY: zOptionalEnv(z.string().min(1)),
    RESEND_WEBHOOK_SECRET: zOptionalEnv(z.string().startsWith('whsec_')),
    SMTP_URL: zOptionalEnv(z.url({ protocol: /^smtps?$/ })),
    // Bases of emailed links: the console for staff and owners, the web app for everyone else.
    CONSOLE_URL: z.url(),
    WEB_URL: z.url(),
    // Continue with Google (ADR 0063): Google's keys, or locally a fake issuer with its own key.
    // Required with no default, so a deploy never falls into the fake.
    GOOGLE_ISSUER: z.enum(['google', 'fake']),
    GOOGLE_SERVER_CLIENT_ID: zOptionalEnv(z.string().min(1)),
    GOOGLE_FAKE_SIGNING_KEY: zOptionalEnv(zRsaPrivateKey),
    // Pushes through FCM's HTTP v1 API (ADR 0068): both or neither; neither is the fake sender,
    // which records instead of sending. The service account file is a secret, read by path.
    FCM_PROJECT_ID: zOptionalEnv(z.string().min(1)),
    FCM_SERVICE_ACCOUNT_JSON: zOptionalEnv(z.string().min(1)),
  })
  .superRefine((env, ctx) => {
    const require = (key: keyof typeof env, when: string) => {
      if (env[key] === undefined) {
        ctx.addIssue({ code: 'custom', path: [key], message: `Required when ${when}` });
      }
    };
    if (env.EMAIL_DELIVERY_MODE === 'restricted') {
      require('EMAIL_NONPROD_ALLOWLIST', 'EMAIL_DELIVERY_MODE=restricted');
      require('EMAIL_NONPROD_CATCHALL', 'EMAIL_DELIVERY_MODE=restricted');
    }
    if (env.EMAIL_PROVIDER === 'resend') {
      require('RESEND_API_KEY', 'EMAIL_PROVIDER=resend');
      require('RESEND_WEBHOOK_SECRET', 'EMAIL_PROVIDER=resend');
    }
    if (env.EMAIL_PROVIDER === 'smtp') require('SMTP_URL', 'EMAIL_PROVIDER=smtp');
    if (env.GOOGLE_ISSUER === 'google') require('GOOGLE_SERVER_CLIENT_ID', 'GOOGLE_ISSUER=google');
    if (env.GOOGLE_ISSUER === 'fake') require('GOOGLE_FAKE_SIGNING_KEY', 'GOOGLE_ISSUER=fake');
    if (env.NODE_ENV === 'production' && env.GOOGLE_ISSUER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_ISSUER'],
        message: 'GOOGLE_ISSUER=fake is refused in production',
      });
    }
    if ((env.FCM_PROJECT_ID === undefined) !== (env.FCM_SERVICE_ACCOUNT_JSON === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['FCM_PROJECT_ID'],
        message: 'FCM_PROJECT_ID and FCM_SERVICE_ACCOUNT_JSON are set together',
      });
    }
    if (env.NODE_ENV === 'production') {
      require('FCM_PROJECT_ID', 'NODE_ENV=production');
      require('FCM_SERVICE_ACCOUNT_JSON', 'NODE_ENV=production');
    }
    if (env.NODE_ENV === 'production' && env.EMAIL_PROVIDER === 'smtp') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'EMAIL_PROVIDER must be resend in production',
      });
    }
  });

/** The validated environment. */
export type Env = z.output<typeof envSchema>;

/**
 * identity's configuration, as injected (conventions §13). For `app.get` and factory parameters only:
 * a constructor parameter is typed `ConfigService<Env, true>`, which SWC can emit as a DI token.
 */
export type IdentityConfig = TypedConfigService<Env>;
