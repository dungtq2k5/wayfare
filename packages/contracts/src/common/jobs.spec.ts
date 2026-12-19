import { describe, expect, it } from 'vitest';
import { jobHealth } from './jobs';

const HOUR = 3_600_000;
const now = new Date('2026-12-19T12:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const job = (over: Partial<Parameters<typeof jobHealth>[0]> = {}) => ({
  everyMs: HOUR,
  hasRunRow: true,
  lastSucceededAt: ago(HOUR),
  lastFailedAt: null,
  consecutiveFailures: 0,
  ...over,
});

describe('a scheduled job’s health (api-endpoints-plan §13)', () => {
  it('is never-ran with no row, or a row with neither a success nor a failure', () => {
    expect(jobHealth(job({ hasRunRow: false }), now)).toBe('never-ran');
    expect(jobHealth(job({ lastSucceededAt: null }), now)).toBe('never-ran');
  });

  it('is failing on a failure streak, ahead of stale', () => {
    expect(jobHealth(job({ consecutiveFailures: 1, lastFailedAt: ago(1) }), now)).toBe('failing');
    expect(
      jobHealth(
        job({ consecutiveFailures: 3, lastFailedAt: ago(1), lastSucceededAt: ago(10 * HOUR) }),
        now,
      ),
    ).toBe('failing');
    // Only failures so far: a row, never a success.
    expect(
      jobHealth(job({ lastSucceededAt: null, lastFailedAt: ago(1), consecutiveFailures: 1 }), now),
    ).toBe('failing');
  });

  it('is stale past twice its cadence, and healthy at exactly twice', () => {
    expect(jobHealth(job({ lastSucceededAt: ago(2 * HOUR) }), now)).toBe('healthy');
    expect(jobHealth(job({ lastSucceededAt: ago(2 * HOUR + 1) }), now)).toBe('stale');
    expect(jobHealth(job({ lastSucceededAt: ago(0) }), now)).toBe('healthy');
  });

  it('judges a recovered job by its last success', () => {
    expect(jobHealth(job({ lastFailedAt: ago(3 * HOUR), lastSucceededAt: ago(HOUR) }), now)).toBe(
      'healthy',
    );
  });
});
