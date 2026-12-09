import { z } from 'zod';

/** The runtime modes a service accepts in `NODE_ENV`. */
export const NODE_ENVS = ['development', 'test', 'production'] as const;
/** A service's runtime mode. */
export type NodeEnv = (typeof NODE_ENVS)[number];

/** pino's levels, most to least severe. */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;
/** A pino log level. */
export type LogLevel = (typeof LOG_LEVELS)[number];

/** `NODE_ENV`, required — a service never guesses its mode. */
export const zNodeEnv = z.enum(NODE_ENVS);
/** `LOG_LEVEL`, `info` when unset. */
export const zLogLevel = z.enum(LOG_LEVELS).default('info');
/** A TCP port from an env string. */
export const zPort = z.coerce.number().int().min(1).max(65535);

/** True in production — where messages are generic and Swagger is off. */
export function isProductionEnv(nodeEnv: NodeEnv): boolean {
  return nodeEnv === 'production';
}

/** An optional variable; the empty value `.env.example` ships counts as unset. */
export const zOptionalEnv = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/**
 * The fields every domain service reads, identically (conventions §13): spread into its own
 * `z.object({ ...serviceEnvBase, … })`. A field one service reads differently stays in that
 * service's schema.
 */
export const serviceEnvBase = {
  NODE_ENV: zNodeEnv,
  LOG_LEVEL: zLogLevel,
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  GRPC_URL: z.string().min(1),
  OPS_PORT: zPort,
  METRICS_PORT: zPort,
  // Build identity for /version, stamped into the image; defaults keep local runs working.
  APP_VERSION: z.string().default('0.0.0-dev'),
  GIT_SHA: z.string().default('unknown'),
  BUILT_AT: z.string().default('unknown'),
};
