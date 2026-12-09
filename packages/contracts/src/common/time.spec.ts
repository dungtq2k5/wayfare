import { describe, expect, it } from 'vitest';
import { dateOf, DAY_MS, dayOf, daysBefore, HOUR_MS, MINUTE_MS } from './time';

describe('time constants', () => {
  it('are a minute, an hour and a day in milliseconds', () => {
    expect([MINUTE_MS, HOUR_MS, DAY_MS]).toEqual([60_000, 3_600_000, 86_400_000]);
  });
});

describe('daysBefore', () => {
  it('goes back whole 24-hour days', () => {
    const now = new Date('2026-12-09T10:30:00Z');
    expect(daysBefore(now, 30).toISOString()).toBe('2026-11-09T10:30:00.000Z');
    expect(daysBefore(now, 0)).toEqual(now);
  });
});

describe('dayOf and dateOf', () => {
  it('turn a DATE column’s value into its day and back', () => {
    expect(dateOf('2026-12-09').toISOString()).toBe('2026-12-09T00:00:00.000Z');
    expect(dayOf(dateOf('2026-02-28'))).toBe('2026-02-28');
  });
});
