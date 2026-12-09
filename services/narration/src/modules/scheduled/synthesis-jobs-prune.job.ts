import { Injectable } from '@nestjs/common';
import { DAY_MS, daysBefore, JOB_RETENTION_DAYS } from '@wayfare/contracts';
import type { ScheduledJob } from '@wayfare/nest-common';
import { TERMINAL_JOB_STATUSES } from '../jobs/domain/job-status';
import { PrismaService } from '../prisma/prisma.service';

/** Deletes finished jobs after `JOB_RETENTION_DAYS`; their tasks go with them (rdm-spec §7). */
@Injectable()
export class SynthesisJobsPruneJob implements ScheduledJob {
  readonly name = 'synthesis-jobs-prune';
  readonly everyMs = DAY_MS;

  constructor(private readonly prisma: PrismaService) {}

  async run(now: Date = new Date()): Promise<{ deleted: number }> {
    const { count } = await this.prisma.synthesisJob.deleteMany({
      where: {
        status: { in: [...TERMINAL_JOB_STATUSES] },
        finishedAt: { lt: daysBefore(now, JOB_RETENTION_DAYS) },
      },
    });
    return { deleted: count };
  }
}
