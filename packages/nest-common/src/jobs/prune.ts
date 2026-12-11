import { DAY_MS, OUTBOX_RETENTION_DAYS, PROCESSED_EVENT_RETENTION_MS } from '@wayfare/contracts';
import type { RawSqlTx } from '../prisma/helpers';
import type { ScheduledJob } from './jobs.module';

/** Rows one statement of a prune deletes; a run repeats until a statement deletes fewer. */
export const PRUNE_BATCH = 1_000;

/** Runs `step` (one batch of at most `PRUNE_BATCH` rows) until a batch comes back short; the total. */
export async function inBatches(step: () => PromiseLike<number>): Promise<number> {
  let total = 0;
  for (;;) {
    const batch = await step();
    total += batch;
    if (batch < PRUNE_BATCH) return total;
  }
}

/**
 * `outbox-prune`: deletes outbox rows published more than `OUTBOX_RETENTION_DAYS` ago (rdm-spec
 * §7). An unpublished row is never deleted, however old. One per publishing service.
 */
export function outboxPruneJob(db: RawSqlTx): ScheduledJob {
  return {
    name: 'outbox-prune',
    everyMs: DAY_MS,
    async run(now = new Date()) {
      const cutoff = new Date(now.getTime() - OUTBOX_RETENTION_DAYS * DAY_MS);
      const deleted = await inBatches(
        () => db.$executeRaw`
          DELETE FROM outbox_events
          WHERE id IN (SELECT id FROM outbox_events WHERE published_at < ${cutoff} LIMIT ${PRUNE_BATCH})`,
      );
      return { deleted };
    },
  };
}

/**
 * `processed-events-prune`: deletes a consumer's record of an event once the stream can no longer
 * redeliver it, its `max_age` plus a day (`PROCESSED_EVENT_RETENTION_MS`, rdm-spec §7). One per
 * service that dedupes through `processed_events`.
 */
export function processedEventsPruneJob(db: RawSqlTx): ScheduledJob {
  return {
    name: 'processed-events-prune',
    everyMs: DAY_MS,
    async run(now = new Date()) {
      const cutoff = new Date(now.getTime() - PROCESSED_EVENT_RETENTION_MS);
      const deleted = await inBatches(
        () => db.$executeRaw`
          DELETE FROM processed_events
          WHERE (consumer, event_id) IN (
            SELECT consumer, event_id FROM processed_events WHERE processed_at < ${cutoff}
            LIMIT ${PRUNE_BATCH})`,
      );
      return { deleted };
    },
  };
}
