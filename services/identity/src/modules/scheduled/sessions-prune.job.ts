import { Injectable } from '@nestjs/common';
import { DAY_MS, SESSION_RETENTION_AFTER_EXPIRY_DAYS } from '@wayfare/contracts';
import { inBatches, PRUNE_BATCH } from '@wayfare/nest-common';
import type { ScheduledJob } from '@wayfare/nest-common';
import { PrismaService } from '../prisma/prisma.service';

/** Deletes sessions `SESSION_RETENTION_AFTER_EXPIRY_DAYS` past their expiry, revoked or not (rdm-spec §7). */
@Injectable()
export class SessionsPruneJob implements ScheduledJob {
  readonly name = 'sessions-prune';
  readonly everyMs = DAY_MS;

  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - SESSION_RETENTION_AFTER_EXPIRY_DAYS * DAY_MS);
    const deleted = await inBatches(
      () => this.prisma.$executeRaw`
        DELETE FROM sessions
        WHERE id IN (SELECT id FROM sessions WHERE expires_at < ${cutoff} LIMIT ${PRUNE_BATCH})`,
    );
    return { deleted };
  }
}
