import { Injectable } from '@nestjs/common';
import { DAY_MS, DEVICE_RETENTION_DAYS, IDENTITY_DEVICE_FORGOTTEN } from '@wayfare/contracts';
import { inBatches, OutboxService, PRUNE_BATCH } from '@wayfare/nest-common';
import type { ScheduledJob } from '@wayfare/nest-common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Deletes anonymous devices unseen for `DEVICE_RETENTION_DAYS` (rdm-spec §7): never a claimed one.
 * Their sessions lose the device and their legal acceptances go with it (the foreign keys). Each
 * device not already forgotten emits `identity.device.forgotten` in the same transaction, so
 * catalog drops its saved Places as it does for *Forget*.
 */
@Injectable()
export class DevicesPruneJob implements ScheduledJob {
  readonly name = 'devices-prune';
  readonly everyMs = DAY_MS;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async run(now: Date = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - DEVICE_RETENTION_DAYS * DAY_MS);
    const deleted = await inBatches(() =>
      this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string; revoked_at: Date | null }[]>`
          DELETE FROM devices
          WHERE id IN (SELECT id FROM devices WHERE user_id IS NULL AND last_seen_at < ${cutoff}
                       ORDER BY id LIMIT ${PRUNE_BATCH} FOR UPDATE SKIP LOCKED)
          RETURNING id, revoked_at`;
        await this.outbox.addMany(
          tx,
          IDENTITY_DEVICE_FORGOTTEN,
          rows
            .filter((row) => row.revoked_at === null)
            .map((row) => ({ occurredAt: now.toISOString(), deviceId: row.id })),
        );
        return rows.length;
      }),
    );
    return { deleted };
  }
}
