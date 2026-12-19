import { z } from 'zod';
import { zInstant } from './time';

/** The services with scheduled jobs (api-endpoints-plan §13), each serving `wayfare.jobs`. */
export const JOB_SERVICES = ['identity', 'catalog', 'narration', 'billing', 'analytics'] as const;

/** A service that runs scheduled jobs. */
export type JobService = (typeof JOB_SERVICES)[number];

/** A scheduled job's health (api-endpoints-plan §13, rdm-spec §2.12). */
export const JOB_HEALTHS = ['healthy', 'stale', 'failing', 'never-ran'] as const;

/** One of `JOB_HEALTHS`. */
export type JobHealth = (typeof JOB_HEALTHS)[number];

/** What health is judged from: the job's cadence and its `job_runs` row, if it has one. */
export interface JobHealthFacts {
  readonly everyMs: number;
  /** False while the job has no `job_runs` row. */
  readonly hasRunRow: boolean;
  readonly lastSucceededAt: Date | null;
  readonly lastFailedAt: Date | null;
  readonly consecutiveFailures: number;
}

/**
 * A job's health, in this order (api-endpoints-plan §13): `never-ran` with no row, or a row with
 * neither a success nor a failure; `failing` on a failure streak; `stale` when the last success is
 * more than twice the cadence ago (exactly twice is healthy; a cron job's cadence is its `everyMs`);
 * else `healthy`.
 */
export function jobHealth(job: JobHealthFacts, now: Date): JobHealth {
  if (!job.hasRunRow || (job.lastSucceededAt === null && job.lastFailedAt === null)) {
    return 'never-ran';
  }
  if (job.consecutiveFailures >= 1) return 'failing';
  if (
    job.lastSucceededAt === null ||
    now.getTime() - job.lastSucceededAt.getTime() > 2 * job.everyMs
  ) {
    return 'stale';
  }
  return 'healthy';
}

/** One job as `GET /admin/jobs` answers it. */
export const zJobState = z
  .object({
    service: z.enum(JOB_SERVICES),
    name: z.string(),
    everyMs: z.number().int().positive(),
    cron: z.string().optional(),
    health: z.enum(JOB_HEALTHS),
    lastStartedAt: zInstant.nullable(),
    lastSucceededAt: zInstant.nullable(),
    lastFailedAt: zInstant.nullable(),
    consecutiveFailures: z.number().int().nonnegative(),
    lastDurationMs: z.number().int().nonnegative().nullable(),
    lastError: z.string().nullable(),
    running: z.boolean(),
  })
  .strict();

/** One job's state. */
export type JobState = z.infer<typeof zJobState>;

/** `GET /admin/jobs`: every expected job, and the services that didn't answer. */
export const zJobsList = z
  .object({
    jobs: z.array(zJobState),
    unreachable: z.array(z.enum(JOB_SERVICES)),
  })
  .strict();

/** `GET /admin/jobs`'s `data`. */
export type JobsList = z.infer<typeof zJobsList>;
