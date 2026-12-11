import { Injectable } from '@nestjs/common';
import { DAY_MS, AUDIT_RETENTION_DAYS } from '@wayfare/contracts';
import { inBatches, PRUNE_BATCH } from '@wayfare/nest-common';
import type { ScheduledJob } from '@wayfare/nest-common';
import { PrismaService } from '../prisma/prisma.service';

/** Deletes audit records that happened more than `AUDIT_RETENTION_DAYS` ago (rdm-spec §7). */
@Injectable()
export class AuditPruneJob implements ScheduledJob {
  readonly name = 'audit-prune';
  readonly everyMs = DAY_MS;

  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - AUDIT_RETENTION_DAYS * DAY_MS);
    const deleted = await inBatches(
      () => this.prisma.$executeRaw`
        DELETE FROM audit_logs
        WHERE id IN (SELECT id FROM audit_logs WHERE occurred_at < ${cutoff} LIMIT ${PRUNE_BATCH})`,
    );
    return { deleted };
  }
}
