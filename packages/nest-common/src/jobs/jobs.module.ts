import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import type {
  DynamicModule,
  FactoryProvider,
  ModuleMetadata,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { BUSINESS_TIME_ZONE } from '@wayfare/contracts';
import { Queue, Worker } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import type { ReadinessCheck } from '../health/readiness';
import type { RawSqlTx } from '../prisma/helpers';
import { JobRunRecorder } from './job-run.recorder';
import { JobsGrpcController } from './jobs-grpc.controller';

/**
 * One scheduled job (conventions §7.3): a `<subject>-<verb>.job.ts` class whose `run(now)` is what
 * the worker calls and what tests call directly.
 */
export interface ScheduledJob {
  /** The stable job id — an entry of the service's `SCHEDULED_JOBS`. */
  readonly name: string;
  /** How often it runs: the interval, and the staleness health judges against. */
  readonly everyMs: number;
  /**
   * When it runs, as a cron pattern in the business time zone (`5 * * * *`, `0 3 * * *`); without
   * one, every `everyMs` from when it was first scheduled.
   */
  readonly cron?: string;
  run(now: Date): Promise<unknown>;
}

/** What a service hands `JobsModule`. */
export interface JobsOptions {
  /** The service name; the queue is `<service>-jobs`. */
  readonly service: string;
  readonly redisUrl: string;
  /** Where runs are recorded (rdm-spec §2.12). */
  readonly db: RawSqlTx;
  readonly jobs: readonly ScheduledJob[];
  /**
   * The service's `SCHEDULED_JOBS`, the list its health is judged against (rdm-spec §2.12): the
   * scheduled names must be exactly these, or the service refuses to start.
   */
  readonly expected: readonly string[];
  /** False in tests: nothing is scheduled and no worker starts. */
  readonly enabled: boolean;
}

const JOBS_OPTIONS = Symbol('JOBS_OPTIONS');

/** A job's `job_runs` row (rdm-spec §2.12), as read for `ListJobs`. */
export interface JobRunRow {
  readonly lastStartedAt: Date | null;
  readonly lastSucceededAt: Date | null;
  readonly lastFailedAt: Date | null;
  readonly consecutiveFailures: number;
  readonly lastDurationMs: number | null;
  readonly lastError: string | null;
}

/** One expected job, its last runs, and whether a run of it is active or queued now. */
export interface ExpectedJob {
  readonly name: string;
  readonly everyMs: number;
  readonly cron?: string;
  /** Null while the job has never started. */
  readonly run: JobRunRow | null;
  readonly running: boolean;
}

/** What asking for a run came to. */
export type RunNowOutcome = 'accepted' | 'unknown' | 'running' | 'disabled';

/** The BullMQ states a run is in while it is active or queued; `delayed` is the next scheduled run. */
const BUSY_STATES = ['active', 'waiting', 'prioritized', 'waiting-children'] as const;

/**
 * Throws unless the jobs handed to `JobsModule` are, by name, exactly the service's
 * `SCHEDULED_JOBS`, each once: a job listed but never scheduled, scheduled but never listed, or
 * named twice would otherwise go unnoticed until someone read `job_runs`.
 */
export function assertSchedule(options: Pick<JobsOptions, 'service' | 'jobs' | 'expected'>): void {
  const names = options.jobs.map((job) => job.name);
  const twice = names.filter((name, at) => names.indexOf(name) !== at);
  const missing = options.expected.filter((name) => !names.includes(name));
  const unlisted = names.filter((name) => !options.expected.includes(name));
  if (twice.length + missing.length + unlisted.length === 0) return;
  throw new Error(
    `${options.service}: the scheduled jobs don't match SCHEDULED_JOBS` +
      (missing.length > 0 ? `; listed, not scheduled: ${missing.join(', ')}` : '') +
      (unlisted.length > 0 ? `; scheduled, not listed: ${unlisted.join(', ')}` : '') +
      (twice.length > 0 ? `; scheduled twice: ${twice.join(', ')}` : ''),
  );
}

/** A `redis://` URL as BullMQ connection options. Workers need `maxRetriesPerRequest: null`. */
export function bullConnection(redisUrl: string, connectionName: string): ConnectionOptions {
  const url = new URL(redisUrl);
  const db = url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0;
  return {
    host: url.hostname,
    port: url.port === '' ? 6379 : Number(url.port),
    ...(url.username === '' ? {} : { username: decodeURIComponent(url.username) }),
    ...(url.password === '' ? {} : { password: decodeURIComponent(url.password) }),
    db,
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    connectionName,
    maxRetriesPerRequest: null,
  };
}

/**
 * Schedules a service's repeatable jobs by stable id, runs one worker, records every run through
 * `JobRunRecorder`, and closes both on shutdown (conventions §7.3). Starts after the schema check,
 * in `onApplicationBootstrap`.
 */
@Injectable()
export class JobScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobScheduler.name);
  private readonly queue: Queue | null;
  private worker: Worker | null = null;
  private readonly recorder: JobRunRecorder;

  constructor(@Inject(JOBS_OPTIONS) private readonly options: JobsOptions) {
    assertSchedule(options);
    this.recorder = new JobRunRecorder(options.db);
    this.queue = options.enabled
      ? new Queue(this.queueName, {
          connection: bullConnection(options.redisUrl, `${options.service}-jobs`),
        })
      : null;
  }

  private get queueName(): string {
    return `${this.options.service}-jobs`;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.queue === null) return;
    const wanted = new Map(this.options.jobs.map((job) => [job.name, job]));
    // A job removed from the code must stop firing.
    for (const scheduler of await this.queue.getJobSchedulers()) {
      if (!wanted.has(scheduler.key)) await this.queue.removeJobScheduler(scheduler.key);
    }
    for (const job of wanted.values()) {
      await this.queue.upsertJobScheduler(
        job.name,
        job.cron === undefined
          ? { every: job.everyMs }
          : { pattern: job.cron, tz: BUSINESS_TIME_ZONE },
        { name: job.name, opts: { removeOnComplete: 100, removeOnFail: 100 } },
      );
    }
    this.worker = new Worker(
      this.queueName,
      async (bullJob) => {
        const job = wanted.get(bullJob.name);
        if (job === undefined) {
          this.logger.warn({ job: bullJob.name }, 'unknown scheduled job ignored');
          return;
        }
        await this.recorder.track(job.name, () => job.run(new Date()));
      },
      {
        connection: bullConnection(this.options.redisUrl, `${this.options.service}-worker`),
        concurrency: 1,
      },
    );
    this.worker.on('error', (error) => this.logger.error({ err: error.message }, 'worker error'));
  }

  /** Every expected job, by name, with its `job_runs` row and whether it is running. */
  async list(): Promise<ExpectedJob[]> {
    const rows = await this.options.db.$queryRaw<
      (JobRunRow & { jobName: string })[]
    >`SELECT job_name AS "jobName", last_started_at AS "lastStartedAt",
             last_succeeded_at AS "lastSucceededAt", last_failed_at AS "lastFailedAt",
             consecutive_failures AS "consecutiveFailures", last_duration_ms AS "lastDurationMs",
             last_error AS "lastError"
      FROM job_runs`;
    const byName = new Map(rows.map(({ jobName, ...run }) => [jobName, run]));
    const busy = await this.busyNames();
    return this.options.jobs
      .map((job) => ({
        name: job.name,
        everyMs: job.everyMs,
        ...(job.cron === undefined ? {} : { cron: job.cron }),
        run: byName.get(job.name) ?? null,
        running: busy.has(job.name),
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  /**
   * Enqueues one run of a job on this service's queue (api-endpoints-plan §13): the one worker runs
   * it in turn with the scheduled runs and records it in `job_runs`. A run already active or queued
   * refuses it; the fixed job id keeps two requests at once from queueing two runs.
   */
  async runNow(name: string): Promise<RunNowOutcome> {
    if (!this.options.jobs.some((job) => job.name === name)) return 'unknown';
    if (this.queue === null) return 'disabled';
    if ((await this.busyNames()).has(name)) return 'running';
    await this.queue.add(
      name,
      {},
      { jobId: `run-now-${name}`, removeOnComplete: true, removeOnFail: true },
    );
    return 'accepted';
  }

  private async busyNames(): Promise<Set<string>> {
    if (this.queue === null) return new Set();
    const jobs = await this.queue.getJobs([...BUSY_STATES]);
    return new Set(jobs.filter((job) => job !== undefined).map((job) => job.name));
  }

  /** Readiness: the queue's Redis answers. Always ready when jobs are disabled. */
  readinessCheck(): ReadinessCheck {
    return {
      name: 'redis',
      check: async () => {
        if (this.queue === null) return;
        // Any command answered proves the connection.
        await this.queue.getJobSchedulersCount();
      },
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}

/** The BullMQ wiring every service with scheduled jobs imports (conventions §7.3). */
@Module({})
export class JobsModule {
  static forRootAsync(options: {
    imports?: ModuleMetadata['imports'];
    inject?: FactoryProvider['inject'];
    useFactory: (...args: never[]) => JobsOptions | Promise<JobsOptions>;
  }): DynamicModule {
    return {
      module: JobsModule,
      global: true,
      imports: options.imports ?? [],
      providers: [
        {
          provide: JOBS_OPTIONS,
          inject: options.inject ?? [],
          useFactory: options.useFactory,
        },
        JobScheduler,
      ],
      controllers: [JobsGrpcController],
      exports: [JobScheduler],
    };
  }
}
