import { serviceEnvBase } from '@wayfare/nest-common';
import type { TypedConfigService } from '@wayfare/nest-common';
import { z } from 'zod';

/** analytics' environment, parsed once at boot (conventions §13). */
export const envSchema = z.object({
  // The base's REDIS_URL: BullMQ (the rollup jobs) and the heatmap's and the runtime lane's counters.
  ...serviceEnvBase,
  // The scheduled jobs (the nightly rollup, the hourly flushes). Off only on the screens' stack,
  // whose numbers are the seed's: a job firing mid-run would move them under its baselines.
  JOBS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

/** The validated environment. */
export type Env = z.output<typeof envSchema>;

/**
 * analytics' configuration, as injected (conventions §13). For `app.get` and factory parameters
 * only: a constructor parameter is typed `ConfigService<Env, true>`, which SWC can emit as a DI token.
 */
export type AnalyticsConfig = TypedConfigService<Env>;
