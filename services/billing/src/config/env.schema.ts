import { trimTrailingSlashes } from '@wayfare/contracts';
import { serviceEnvBase, zOptionalEnv } from '@wayfare/nest-common';
import type { TypedConfigService } from '@wayfare/nest-common';
import { z } from 'zod';

/** Which Stripe a deployment talks to (architecture §5): stated here, and agreeing with the key. */
export const STRIPE_MODES = ['test', 'live'] as const;
/** A Stripe mode. */
export type StripeMode = (typeof STRIPE_MODES)[number];

/** The key prefix each mode accepts: restricted keys only, never `sk_` (architecture §14). */
const KEY_PREFIX: Readonly<Record<StripeMode, string>> = { test: 'rk_test_', live: 'rk_live_' };

/** billing's environment, parsed once at boot (conventions §13). */
export const envSchema = z
  .object({
    // The base's REDIS_URL: BullMQ (the webhook queue) and the invoice cache.
    ...serviceEnvBase,
    NATS_URL: z.url(),
    CATALOG_GRPC_URL: z.string().min(1),
    IDENTITY_GRPC_URL: z.string().min(1),
    // Checkout's success and cancel pages, the portal's return page.
    CONSOLE_URL: z.url().transform((value) => trimTrailingSlashes(value)),
    // The waits before a webhook's attempts 2 and 3, in ms (api-endpoints-plan §6.3). The test
    // stacks shorten them so a failing event ends FAILED in seconds.
    WEBHOOK_RETRY_DELAYS_MS: z
      .string()
      .default('10000,60000')
      .transform((value) => value.split(',').map((part) => Number(part.trim())))
      .pipe(z.array(z.number().int().min(0)).length(2)),
    STRIPE_MODE: z.preprocess(
      (value) => (value === '' || value === undefined ? 'test' : value),
      z.enum(STRIPE_MODES),
    ),
    // `fake`: an in-memory Stripe with fixed test prices, for the local and CI stacks (never production).
    PAYMENTS_PROVIDER: z.preprocess(
      (value) => (value === '' || value === undefined ? 'stripe' : value),
      z.enum(['stripe', 'fake']),
    ),
    STRIPE_SECRET_KEY: zOptionalEnv(z.string().min(1)),
    STRIPE_WEBHOOK_SECRET: z
      .string()
      .min(1, 'Required — run `pnpm keys:dev` locally')
      .startsWith('whsec_'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.PAYMENTS_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENTS_PROVIDER'],
        message: 'The fake payments provider is refused in production',
      });
    }
    const key = env.STRIPE_SECRET_KEY;
    if (key === undefined) {
      // Without a key the service runs; the Stripe-backed owner routes answer 503. Never in live mode.
      if (env.STRIPE_MODE === 'live') {
        ctx.addIssue({
          code: 'custom',
          path: ['STRIPE_SECRET_KEY'],
          message: 'Required in live mode',
        });
      }
      return;
    }
    if (!key.startsWith(KEY_PREFIX[env.STRIPE_MODE])) {
      ctx.addIssue({
        code: 'custom',
        path: ['STRIPE_SECRET_KEY'],
        message: `STRIPE_MODE=${env.STRIPE_MODE} takes a ${KEY_PREFIX[env.STRIPE_MODE]}… restricted key (never sk_)`,
      });
    }
  });

/** The validated environment. */
export type Env = z.output<typeof envSchema>;

/**
 * billing's configuration, as injected (conventions §13). For `app.get` and factory parameters
 * only: a constructor parameter is typed `ConfigService<Env, true>`, which SWC can emit as a DI token.
 */
export type BillingConfig = TypedConfigService<Env>;
