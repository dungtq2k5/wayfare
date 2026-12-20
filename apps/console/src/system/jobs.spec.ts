import { ApiError } from '@wayfare/api-client';
import type { JobState, JobsList } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/messages';
import {
  startedWhen,
  cadence,
  daysSince,
  duration,
  grouped,
  listOf,
  runOutcome,
  summary,
  unreachableText,
  when,
} from './jobs';

const en = createTranslator('en');
const vi = createTranslator('vi');
/** Friday 19 Dec 2026, 14:06 in Ho Chi Minh City (UTC+7): the frames' time. */
const NOW = new Date('2026-12-19T07:06:00Z');

const job = (over: Partial<JobState> = {}): JobState => ({
  service: 'identity',
  name: 'sessions-sweep',
  everyMs: 3_600_000,
  health: 'healthy',
  lastStartedAt: null,
  lastSucceededAt: null,
  lastFailedAt: null,
  consecutiveFailures: 0,
  lastDurationMs: null,
  lastError: null,
  running: false,
  ...over,
});
const list = (jobs: JobState[], unreachable: JobsList['unreachable'] = []): JobsList => ({
  jobs,
  unreachable,
});

describe('a job’s cadence (handoff §2)', () => {
  it.each([
    [{ everyMs: 60_000 }, 'Every 1 min'],
    [{ everyMs: 300_000 }, 'Every 5 min'],
    [{ everyMs: 3_600_000 }, 'Every hour'],
    [{ everyMs: 6 * 3_600_000 }, 'Every 6 hours'],
    [{ everyMs: 86_400_000 }, 'Every day'],
    [{ everyMs: 3_600_000, cron: '5 * * * *' }, 'Every hour at :05'],
    [{ everyMs: 86_400_000, cron: '0 3 * * *' }, 'Every day at 03:00'],
    [{ everyMs: 86_400_000, cron: '30 14 * * *' }, 'Every day at 14:30'],
    // Any other cron reads as its `everyMs`.
    [{ everyMs: 604_800_000, cron: '0 3 * * 1' }, 'Every 168 hours'],
    [{ everyMs: 300_000, cron: '*/5 * * * *' }, 'Every 5 min'],
  ])('%o is "%s"', (facts, text) => {
    expect(cadence(facts, en)).toBe(text);
  });

  it('reads in Vietnamese too', () => {
    expect(cadence({ everyMs: 86_400_000, cron: '0 3 * * *' }, vi)).toBe('Mỗi ngày lúc 03:00');
  });
});

describe('a duration (handoff §2)', () => {
  it.each([
    [0, '0 ms'],
    [850, '850 ms'],
    [1_000, '1.0 s'],
    [2_480, '2.4 s'],
    [9_999, '9.9 s'],
    [10_000, '10 s'],
    [59_999, '59 s'],
    [60_000, '1 min 0 s'],
    [185_000, '3 min 5 s'],
  ])('%i ms is "%s"', (ms, text) => {
    expect(duration(ms, 'en')).toBe(text);
  });

  it('writes the decimal as the reader does', () => {
    expect(duration(2_480, 'vi')).toBe('2,4 s');
  });
});

describe('a time, in the business time zone (handoff §2)', () => {
  it('says today and yesterday by the city’s calendar, not UTC’s', () => {
    expect(when('2026-12-19T07:05:00Z', NOW, en)).toBe('Today 14:05');
    // 18 Dec 20:00 UTC is already 19 Dec 03:00 in the city.
    expect(when('2026-12-18T20:00:00Z', NOW, en)).toBe('Today 03:00');
    expect(when('2026-12-17T20:00:00Z', NOW, en)).toBe('Yesterday 03:00');
    expect(when('2026-12-15T20:12:00Z', NOW, en)).toBe('16 Dec, 03:12');
    expect(when('2026-12-17T20:00:00Z', NOW, vi)).toBe('Hôm qua 03:00');
  });

  it('says only the time a run started today, and the date for an earlier day', () => {
    expect(startedWhen('2026-12-19T07:05:00Z', NOW, en)).toBe('14:05');
    expect(startedWhen('2026-12-15T20:12:00Z', NOW, en)).toBe('16 Dec, 03:12');
  });

  it('counts whole days since a success, only past one', () => {
    expect(daysSince('2026-12-19T00:00:00Z', NOW)).toBeNull();
    expect(daysSince('2026-12-18T07:06:00Z', NOW)).toBe(1);
    expect(daysSince('2026-12-15T20:12:00Z', NOW)).toBe(3);
  });
});

describe('the summary line (handoff §2)', () => {
  it('names only the healths that aren’t healthy', () => {
    const jobs = [
      job(),
      job({ health: 'failing' }),
      job({ health: 'stale' }),
      job({ health: 'never-ran' }),
      job({ health: 'failing' }),
    ];
    expect(summary(list(jobs), en)).toBe(
      '5 jobs across 5 services: 2 failing, 1 overdue, 1 never ran',
    );
    expect(summary(list([job(), job({ health: 'stale' })]), en)).toBe(
      '2 jobs across 5 services: 1 overdue',
    );
  });

  it('says all healthy when nothing is wrong', () => {
    expect(summary(list([job()]), en)).toBe('1 job across 5 services, all healthy.');
  });

  it('counts only the services that answered (J3)', () => {
    expect(summary(list([job()], ['billing']), en)).toBe('1 job across 4 services, all healthy.');
    expect(summary(list([job()], ['billing', 'catalog', 'narration', 'analytics']), en)).toBe(
      '1 job across 1 service, all healthy.',
    );
  });

  it('reads in Vietnamese', () => {
    expect(summary(list([job(), job({ health: 'failing' })]), vi)).toBe(
      '2 tác vụ trên 5 dịch vụ: 1 đang lỗi',
    );
  });
});

describe('the filters (handoff §2)', () => {
  const jobs = [
    job({ name: 'a', health: 'failing' }),
    job({ name: 'b' }),
    job({ service: 'catalog', name: 'c' }),
    job({ service: 'billing', name: 'd', health: 'failing' }),
  ];
  const names = (groups: ReturnType<typeof grouped>) =>
    groups.map((group) => [group.service, group.jobs.map((row) => row.name)]);

  it('groups by service in the API’s order, with no filter', () => {
    expect(names(grouped(jobs, { health: null, service: null }))).toEqual([
      ['identity', ['a', 'b']],
      ['catalog', ['c']],
      ['billing', ['d']],
    ]);
  });

  it('drops a service with no matching row, and never reorders', () => {
    expect(names(grouped(jobs, { health: 'failing', service: null }))).toEqual([
      ['identity', ['a']],
      ['billing', ['d']],
    ]);
    expect(names(grouped(jobs, { health: null, service: 'catalog' }))).toEqual([
      ['catalog', ['c']],
    ]);
    expect(grouped(jobs, { health: 'stale', service: null })).toEqual([]);
  });
});

describe('the unreachable banner (J3)', () => {
  it('is absent when every service answered', () => {
    expect(unreachableText(list([job()]), en)).toBeNull();
  });

  it('names the services, joined as the reader’s language joins them', () => {
    expect(unreachableText(list([job()], ['billing']), en)).toBe(
      'Billing didn’t answer in time, so its jobs aren’t listed. The jobs below are from the other services.',
    );
    expect(unreachableText(list([job()], ['billing', 'analytics']), en)).toMatch(
      /^Billing and Analytics didn’t answer in time, so their jobs aren’t listed\./,
    );
    expect(listOf(['Billing', 'Analytics'], 'vi')).toBe('Billing và Analytics');
  });

  it('says so when no service answered', () => {
    expect(
      unreachableText(list([], ['identity', 'catalog', 'narration', 'billing', 'analytics']), en),
    ).toBe('No service answered in time, so no jobs can be shown.');
  });
});

describe('Run now’s outcome (J5b–J5d)', () => {
  const said = (error: unknown) => `said:${(error as Error).message}`;
  const outcome = (run: () => Promise<unknown>) =>
    runOutcome({ name: 'sessions-sweep' }, run, en, said);

  it('202: queued, a success', async () => {
    expect(await outcome(() => Promise.resolve({}))).toEqual({
      kind: 'success',
      title: 'sessions-sweep is queued',
      body: 'It starts in a moment. This list shows it running.',
    });
  });

  it('409 JOB_ALREADY_RUNNING: already running, for information', async () => {
    const refused = new ApiError(409, 'JOB_ALREADY_RUNNING', 'busy', undefined, 'req_1');
    expect(await outcome(() => Promise.reject(refused))).toMatchObject({
      kind: 'info',
      title: 'sessions-sweep is already running',
    });
  });

  it('404: the job no longer exists', async () => {
    const gone = new ApiError(404, 'NOT_FOUND', 'gone', undefined, 'req_2');
    expect(await outcome(() => Promise.reject(gone))).toEqual({
      kind: 'error',
      title: 'sessions-sweep no longer exists',
      body: 'It was removed in a newer version, so nothing was run. The list is up to date now.',
    });
  });

  it('anything else: the standard error, with its request ID when there is one', async () => {
    const failed = new ApiError(500, 'INTERNAL', 'boom', undefined, 'req_3');
    expect(await outcome(() => Promise.reject(failed))).toEqual({
      kind: 'error',
      title: 'said:boom',
      body: 'Request ID req_3',
    });
    expect(await outcome(() => Promise.reject(new Error('offline')))).toEqual({
      kind: 'error',
      title: 'said:offline',
      body: '',
    });
  });
});
