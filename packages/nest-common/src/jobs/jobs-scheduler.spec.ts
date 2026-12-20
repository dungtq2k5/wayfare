import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JobsGrpcController, toJobState } from './jobs-grpc.controller';
import { JobScheduler } from './jobs.module';
import type { JobsOptions, ScheduledJob } from './jobs.module';
import { buildAccountContext, buildDeviceContext } from '../testing/contexts';
import { packCallerContext } from '../grpc/caller-context';

// A queue whose busy jobs and adds the test sets and reads.
const queue = vi.hoisted(() => ({
  busy: [] as { name: string }[],
  added: [] as { name: string; opts: unknown }[],
}));
vi.mock('bullmq', () => ({
  Queue: class {
    getJobs = (states: string[]) =>
      Promise.resolve(states.includes('delayed') ? [] : queue.busy.map((job) => ({ ...job })));
    add = (name: string, _data: unknown, opts: unknown) => {
      queue.added.push({ name, opts });
      return Promise.resolve({});
    };
    close = () => Promise.resolve();
  },
  Worker: class {},
}));

const job = (name: string, cron?: string): ScheduledJob => ({
  name,
  everyMs: 3_600_000,
  ...(cron === undefined ? {} : { cron }),
  run: () => Promise.resolve(),
});

function scheduler(rows: unknown[], enabled = true) {
  const options: JobsOptions = {
    service: 'catalog',
    redisUrl: 'redis://localhost:6379',
    db: {
      $queryRaw: () => Promise.resolve(rows) as never,
      $executeRaw: () => Promise.resolve(0),
    },
    jobs: [job('uploads-reap'), job('map-packs-prune', '0 3 * * *')],
    expected: ['uploads-reap', 'map-packs-prune'],
    enabled,
  };
  return new JobScheduler(options);
}

beforeEach(() => {
  queue.busy = [];
  queue.added = [];
});

describe('JobScheduler.list', () => {
  it('lists every expected job by name, joined to its row, with whether it is running', async () => {
    const at = new Date('2026-12-19T03:00:00.000Z');
    const row = {
      jobName: 'uploads-reap',
      lastStartedAt: at,
      lastSucceededAt: at,
      lastFailedAt: null,
      consecutiveFailures: 0,
      lastDurationMs: 40,
      lastError: null,
    };
    queue.busy = [{ name: 'uploads-reap' }];
    const listed = await scheduler([row]).list();
    expect(listed.map((one) => [one.name, one.running, one.run !== null])).toEqual([
      ['map-packs-prune', false, false],
      ['uploads-reap', true, true],
    ]);
    expect(listed[0]).toMatchObject({ cron: '0 3 * * *', everyMs: 3_600_000 });
    expect(toJobState(listed[0]!)).toEqual({
      name: 'map-packs-prune',
      everyMs: '3600000',
      cron: '0 3 * * *',
      consecutiveFailures: 0,
      running: false,
      hasRunRow: false,
    });
    expect(toJobState(listed[1]!)).toMatchObject({
      lastStartedAt: { seconds: String(at.getTime() / 1000), nanos: 0 },
      lastDurationMs: 40,
      hasRunRow: true,
    });
  });
});

describe('JobScheduler.runNow', () => {
  it('queues one run under a fixed id, and refuses one active or queued, or unknown', async () => {
    const jobs = scheduler([]);
    expect(await jobs.runNow('uploads-reap')).toBe('accepted');
    expect(queue.added).toEqual([
      {
        name: 'uploads-reap',
        opts: { jobId: 'run-now-uploads-reap', removeOnComplete: true, removeOnFail: true },
      },
    ]);
    queue.busy = [{ name: 'uploads-reap' }];
    expect(await jobs.runNow('uploads-reap')).toBe('running');
    expect(await jobs.runNow('no-such-job')).toBe('unknown');
    expect(await scheduler([], false).runNow('uploads-reap')).toBe('disabled');
    expect(queue.added).toHaveLength(1);
  });
});

describe('JobsGrpcController', () => {
  const metadata = () => packCallerContext(buildAccountContext({ permissions: ['job.manage'] }));

  it('answers each refusal with its code, and needs an account', async () => {
    const controller = new JobsGrpcController(scheduler([]));
    queue.busy = [{ name: 'uploads-reap' }];
    expect(await codeOf(controller.runJob({ name: 'uploads-reap' }, metadata()))).toBe(
      'JOB_ALREADY_RUNNING',
    );
    expect(await codeOf(controller.runJob({ name: 'nope' }, metadata()))).toBe(
      'RESOURCE_NOT_FOUND',
    );
    const device = packCallerContext(buildDeviceContext());
    expect(await codeOf(controller.listJobs({}, device))).toBe('UNAUTHENTICATED');
    queue.busy = [];
    expect(await controller.runJob({ name: 'uploads-reap' }, metadata())).toEqual({});
  });
});

/** The registry code an `rpcError` carries as its message, or null when the call succeeded. */
const codeOf = (call: Promise<unknown>): Promise<string | null> =>
  call.then(
    () => null,
    (error: Error) => error.message,
  );
