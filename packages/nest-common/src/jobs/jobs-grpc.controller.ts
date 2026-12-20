import type { Metadata } from '@grpc/grpc-js';
import { Controller, forwardRef, Inject } from '@nestjs/common';
import { jobsGrpc } from '@wayfare/contracts/grpc';
import { requireAccountContext, unpackCallerContext } from '../grpc/caller-context';
import { toProtoTimestamp } from '../grpc/timestamp';
import { rpcError } from '../errors/rpc-error';
import { JobScheduler } from './jobs.module';
import type { ExpectedJob } from './jobs.module';

/**
 * `wayfare.jobs.JobsService` (api-endpoints-plan §13): every service's scheduled jobs, for the
 * gateway's `/admin/jobs`. The gateway checks `job.read` and `job.manage`; a call here must still
 * come from an account.
 */
@Controller()
@jobsGrpc.JobsServiceControllerMethods()
export class JobsGrpcController implements jobsGrpc.JobsServiceController {
  constructor(@Inject(forwardRef(() => JobScheduler)) private readonly scheduler: JobScheduler) {}

  async listJobs(
    _request: jobsGrpc.ListJobsRequest,
    metadata?: Metadata,
  ): Promise<jobsGrpc.ListJobsResponse> {
    requireAccountContext(unpackCallerContext(metadata));
    return { jobs: (await this.scheduler.list()).map(toJobState) };
  }

  async runJob(
    request: jobsGrpc.RunJobRequest,
    metadata?: Metadata,
  ): Promise<jobsGrpc.RunJobResponse> {
    requireAccountContext(unpackCallerContext(metadata));
    const outcome = await this.scheduler.runNow(request.name);
    if (outcome === 'unknown') throw rpcError('RESOURCE_NOT_FOUND', { resource: 'JOB' });
    if (outcome === 'running') throw rpcError('JOB_ALREADY_RUNNING');
    // No worker in this process: a queued run would never start.
    if (outcome === 'disabled') throw rpcError('UPSTREAM_UNAVAILABLE');
    return {};
  }
}

/** A job's state on the wire; the `last_*` fields stay absent while it has none. */
export function toJobState(job: ExpectedJob): jobsGrpc.ScheduledJobState {
  const run = job.run;
  return {
    name: job.name,
    everyMs: String(job.everyMs),
    ...(job.cron === undefined ? {} : { cron: job.cron }),
    lastStartedAt: optionalTimestamp(run?.lastStartedAt),
    lastSucceededAt: optionalTimestamp(run?.lastSucceededAt),
    lastFailedAt: optionalTimestamp(run?.lastFailedAt),
    consecutiveFailures: run?.consecutiveFailures ?? 0,
    ...(run?.lastDurationMs == null ? {} : { lastDurationMs: run.lastDurationMs }),
    ...(run?.lastError == null ? {} : { lastError: run.lastError }),
    running: job.running,
    hasRunRow: run !== null,
  };
}

const optionalTimestamp = (date: Date | null | undefined) =>
  date == null ? undefined : toProtoTimestamp(date);
