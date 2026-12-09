import { trimTrailingSlashes } from '@wayfare/contracts';
import { serviceEnvBase, zOptionalEnv } from '@wayfare/nest-common';
import type { TypedConfigService } from '@wayfare/nest-common';
import { z } from 'zod';

/** catalog's environment, parsed once at boot (conventions §13). */
export const envSchema = z.object({
  // The base's REDIS_URL: BullMQ, for the cleanup jobs (conventions §7.3).
  ...serviceEnvBase,
  NATS_URL: z.url(),
  // billing's gRPC address: voucher counts before a Venue delete (api-endpoints-plan §12.2).
  BILLING_GRPC_URL: z.string().min(1),
  IDENTITY_GRPC_URL: z.string().min(1),
  // Media storage (architecture §3.6).
  GCS_BUCKET_MEDIA: z.string().min(3).max(222),
  // Local only: the emulator's origin. Unset, the client talks to Google.
  GCS_API_ENDPOINT: zOptionalEnv(z.url()),
  // Local only: a throwaway signing key file. Unset in Cloud Run, where IAM signBlob signs.
  GOOGLE_APPLICATION_CREDENTIALS: zOptionalEnv(z.string().min(1)),
  // Where clients fetch media: the CDN in front of the bucket; the emulator locally.
  GCS_PUBLIC_BASE_URL: z.url().transform((value) => trimTrailingSlashes(value)),
});

/** The validated environment. */
export type Env = z.output<typeof envSchema>;

/**
 * catalog's configuration, as injected (conventions §13). For `app.get` and factory parameters only:
 * a constructor parameter is typed `ConfigService<Env, true>`, which SWC can emit as a DI token.
 */
export type CatalogConfig = TypedConfigService<Env>;
