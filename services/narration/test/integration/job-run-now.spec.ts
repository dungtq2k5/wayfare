// nest-common's run now against a real Redis (api-endpoints-plan §13): BullMQ's own rules on job
// ids are checked here, which the unit spec's mocked queue can't do.
import { JobScheduler } from '@wayfare/nest-common';
import { Redis } from 'ioredis';
import { afterEach, describe, expect, it } from 'vitest';
import { testConfig } from '../setup/database';

const redisUrl = testConfig().get('REDIS_URL', { infer: true });
const service = `narration-test-${Date.now()}`;
let scheduler: JobScheduler | null = null;

afterEach(async () => {
  await scheduler?.onApplicationShutdown();
  scheduler = null;
  const redis = new Redis(redisUrl);
  const keys = await redis.keys(`bull:${service}-jobs:*`);
  if (keys.length > 0) await redis.del(...keys);
  await redis.quit();
});

describe('JobScheduler.runNow', () => {
  it('queues one run, and refuses a second while the first waits', async () => {
    // No bootstrap: no worker takes the run, so it stays waiting.
    scheduler = new JobScheduler({
      service,
      redisUrl,
      db: { $queryRaw: () => Promise.resolve([]) as never, $executeRaw: () => Promise.resolve(0) },
      jobs: [{ name: 'tasks-sweep', everyMs: 60_000, run: () => Promise.resolve() }],
      expected: ['tasks-sweep'],
      enabled: true,
    });
    expect(await scheduler.runNow('tasks-sweep')).toBe('accepted');
    expect(await scheduler.runNow('tasks-sweep')).toBe('running');
  });
});
