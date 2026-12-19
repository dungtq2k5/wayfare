import { Injectable, Logger } from '@nestjs/common';
import { JOB_SERVICES, jobHealth } from '@wayfare/contracts';
import type { JobService, JobsList, JobState } from '@wayfare/contracts';
import type { jobsGrpc } from '@wayfare/contracts/grpc';
import { fromOptionalProtoTimestamp } from '@wayfare/nest-common';
import type { AccountContext } from '@wayfare/nest-common';
import { IdentityServiceGrpcClient } from '../identity/identity-service-grpc.client';
import { JobsServiceGrpcClient } from './jobs-service-grpc.client';

/** How long one service may take to list its jobs before it counts as unreachable. */
export const LIST_JOBS_DEADLINE_MS = 2_000;

/**
 * `/admin/jobs` (api-endpoints-plan §13): every service's expected jobs with their health, and a
 * run on demand through the owning service's own queue.
 */
@Injectable()
export class AdminJobsService {
  private readonly logger = new Logger(AdminJobsService.name);

  constructor(
    private readonly jobs: JobsServiceGrpcClient,
    private readonly identity: IdentityServiceGrpcClient,
  ) {}

  /** Each service asked at once; one that doesn't answer is named, and the rest still answer. */
  async list(context: AccountContext, now = new Date()): Promise<JobsList> {
    const answers = await Promise.allSettled(
      JOB_SERVICES.map((service) =>
        this.jobs.of[service].call('listJobs', {}, context, { deadlineMs: LIST_JOBS_DEADLINE_MS }),
      ),
    );
    const jobs: JobState[] = [];
    const unreachable: JobService[] = [];
    answers.forEach((answer, at) => {
      const service = JOB_SERVICES[at]!;
      if (answer.status === 'rejected') {
        unreachable.push(service);
        this.logger.warn(
          { service, err: answer.reason instanceof Error ? answer.reason.message : 'unknown' },
          'a service did not list its jobs',
        );
        return;
      }
      for (const job of answer.value.jobs) jobs.push(toJobState(service, job, now));
    });
    jobs.sort((a, b) =>
      a.service === b.service ? compare(a.name, b.name) : compare(a.service, b.service),
    );
    return { jobs, unreachable: unreachable.toSorted(compare) };
  }

  /**
   * Queues one run on the owning service, then has identity record it. An accepted run is never
   * failed over its audit row: a missed one is logged at error level.
   */
  async run(
    context: AccountContext,
    service: JobService,
    name: string,
  ): Promise<{ accepted: true }> {
    await this.jobs.of[service].call('runJob', { name }, context);
    try {
      await this.identity.audit.call('recordJobRunRequested', { service, name }, context);
    } catch (error) {
      this.logger.error(
        { service, name, err: error instanceof Error ? error.message : 'unknown' },
        'a job run was queued but its audit row was not recorded',
      );
    }
    return { accepted: true };
  }
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A service's job on the wire → the console's shape, with its health worked out here. */
export function toJobState(
  service: JobService,
  job: jobsGrpc.ScheduledJobState,
  now: Date,
): JobState {
  const lastStartedAt = fromOptionalProtoTimestamp(job.lastStartedAt, 'lastStartedAt');
  const lastSucceededAt = fromOptionalProtoTimestamp(job.lastSucceededAt, 'lastSucceededAt');
  const lastFailedAt = fromOptionalProtoTimestamp(job.lastFailedAt, 'lastFailedAt');
  const everyMs = Number(job.everyMs);
  return {
    service,
    name: job.name,
    everyMs,
    ...(job.cron === undefined ? {} : { cron: job.cron }),
    health: jobHealth(
      {
        everyMs,
        hasRunRow: job.hasRunRow,
        lastSucceededAt,
        lastFailedAt,
        consecutiveFailures: job.consecutiveFailures,
      },
      now,
    ),
    lastStartedAt: lastStartedAt?.toISOString() ?? null,
    lastSucceededAt: lastSucceededAt?.toISOString() ?? null,
    lastFailedAt: lastFailedAt?.toISOString() ?? null,
    consecutiveFailures: job.consecutiveFailures,
    lastDurationMs: job.lastDurationMs ?? null,
    lastError: job.lastError ?? null,
    running: job.running,
  };
}
