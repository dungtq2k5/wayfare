import { describe, expect, it } from 'vitest';
import { assertSchedule, bullConnection } from './jobs.module';
import type { ScheduledJob } from './jobs.module';

describe('bullConnection', () => {
  it('reads a plain URL', () => {
    expect(bullConnection('redis://localhost:16379', 'svc')).toEqual({
      host: 'localhost',
      port: 16379,
      db: 0,
      connectionName: 'svc',
      maxRetriesPerRequest: null,
    });
  });

  it('reads credentials, a database and TLS', () => {
    expect(bullConnection('rediss://user:p%40ss@cache.internal/2', 'svc')).toEqual({
      host: 'cache.internal',
      port: 6379,
      username: 'user',
      password: 'p@ss',
      db: 2,
      tls: {},
      connectionName: 'svc',
      maxRetriesPerRequest: null,
    });
  });
});

describe('assertSchedule', () => {
  const job = (name: string): ScheduledJob => ({
    name,
    everyMs: 60_000,
    run: () => Promise.resolve(),
  });
  const check = (names: string[], expected: string[]) => () => {
    assertSchedule({ service: 'catalog', jobs: names.map(job), expected });
  };

  it('accepts the scheduled jobs when they are exactly SCHEDULED_JOBS, in any order', () => {
    expect(check(['b-prune', 'a-reap'], ['a-reap', 'b-prune'])).not.toThrow();
  });

  it('refuses a job listed but not scheduled, scheduled but not listed, or scheduled twice', () => {
    expect(check(['a-reap'], ['a-reap', 'b-prune'])).toThrow('listed, not scheduled: b-prune');
    expect(check(['a-reap', 'c-new'], ['a-reap'])).toThrow('scheduled, not listed: c-new');
    expect(check(['a-reap', 'a-reap'], ['a-reap'])).toThrow('scheduled twice: a-reap');
  });
});
