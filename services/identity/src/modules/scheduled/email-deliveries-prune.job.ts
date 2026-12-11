import { Injectable } from '@nestjs/common';
import { DAY_MS, EMAIL_DELIVERY_RETENTION_DAYS } from '@wayfare/contracts';
import { inBatches, PRUNE_BATCH } from '@wayfare/nest-common';
import type { ScheduledJob } from '@wayfare/nest-common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Deletes email delivery records older than `EMAIL_DELIVERY_RETENTION_DAYS` (rdm-spec §7).
 * ponytail: no index on `created_at` alone, so each batch scans the table; add one if it grows.
 */
@Injectable()
export class EmailDeliveriesPruneJob implements ScheduledJob {
  readonly name = 'email-deliveries-prune';
  readonly everyMs = DAY_MS;

  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - EMAIL_DELIVERY_RETENTION_DAYS * DAY_MS);
    const deleted = await inBatches(
      () => this.prisma.$executeRaw`
        DELETE FROM email_deliveries
        WHERE id IN (SELECT id FROM email_deliveries WHERE created_at < ${cutoff} LIMIT ${PRUNE_BATCH})`,
    );
    return { deleted };
  }
}
