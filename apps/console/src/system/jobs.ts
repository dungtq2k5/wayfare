import { ApiError } from '@wayfare/api-client';
import { BUSINESS_TIME_ZONE, JOB_SERVICES } from '@wayfare/contracts';
import type { JobHealth, JobService, JobState, JobsList } from '@wayfare/contracts';
import { intlLocale } from '../i18n/format';
import type { ConsoleLocale, Translator } from '../i18n/messages';

/** A service's name as the page shows it: a proper name, never translated (handoff §5). */
export const SERVICE_NAMES: Record<JobService, string> = {
  identity: 'Identity',
  catalog: 'Catalog',
  narration: 'Narration',
  billing: 'Billing',
  analytics: 'Analytics',
};

/** The Health filter's order (handoff §2): what needs a look first. */
export const HEALTH_FILTER: readonly JobHealth[] = ['failing', 'stale', 'never-ran', 'healthy'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * How often a job runs (handoff §2): the two cron shapes the jobs use, `M * * * *` and
 * `M H * * *`, else its `everyMs`.
 */
export function cadence(job: Pick<JobState, 'everyMs' | 'cron'>, { t }: Translator): string {
  const hourly = /^(\d{1,2}) \* \* \* \*$/.exec(job.cron ?? '');
  if (hourly) return t('sched.cadence.hourAt', { minute: hourly[1]!.padStart(2, '0') });
  const daily = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(job.cron ?? '');
  if (daily) {
    const time = `${daily[2]!.padStart(2, '0')}:${daily[1]!.padStart(2, '0')}`;
    return t('sched.cadence.dayAt', { time });
  }
  if (job.everyMs === DAY) return t('sched.cadence.day');
  if (job.everyMs === HOUR) return t('sched.cadence.hour');
  if (job.everyMs > HOUR && job.everyMs % HOUR === 0)
    return t('sched.cadence.hours', { count: job.everyMs / HOUR });
  return t('sched.cadence.minutes', { count: Math.max(1, Math.round(job.everyMs / MINUTE)) });
}

/** "850 ms", "2.4 s", "42 s", "3 min 5 s" (handoff §2). */
export function duration(ms: number, locale: ConsoleLocale): string {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 10_000) {
    const seconds = new Intl.NumberFormat(intlLocale(locale), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      roundingMode: 'trunc',
    }).format(ms / 1000);
    return `${seconds} s`;
  }
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** A day in the business time zone, as days since the epoch: today and yesterday are told by it. */
function businessDay(at: Date): number {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(at)
    .split('-')
    .map(Number);
  return Date.UTC(year!, month! - 1, day) / DAY;
}

/** "Today 14:05", "Yesterday 03:00", "16 Dec, 03:12", in the business time zone (handoff §2). */
function clock(at: Date, locale: Translator['locale']): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: BUSINESS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

export function when(iso: string, now: Date, { t, locale }: Translator): string {
  const at = new Date(iso);
  const time = clock(at, locale);
  const days = businessDay(now) - businessDay(at);
  if (days === 0) return t('sched.today', { time });
  if (days === 1) return t('sched.yesterday', { time });
  const date = new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: BUSINESS_TIME_ZONE,
    day: 'numeric',
    month: 'short',
  }).format(at);
  return t('sched.dated', { date, time });
}

/** "Started {time}" under _Running_: the bare time today, else as `when` gives it. */
export function startedWhen(iso: string, now: Date, translator: Translator): string {
  const at = new Date(iso);
  return businessDay(now) === businessDay(at)
    ? clock(at, translator.locale)
    : when(iso, now, translator);
}

/** Whole days since a success, when it is over a day ago: the line under *Last success*. */
export function daysSince(iso: string, now: Date): number | null {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / DAY);
  return days >= 1 ? days : null;
}

/** A list in the reader's language: "Billing and Analytics", "Billing và Analytics". */
export function listOf(items: readonly string[], locale: ConsoleLocale): string {
  return new Intl.ListFormat(intlLocale(locale), { type: 'conjunction' }).format(items);
}

/**
 * The line under the title (handoff §2): how many jobs on how many answering services, and only
 * the healths that aren't healthy.
 */
export function summary(list: JobsList, { t, locale }: Translator): string {
  const counted = {
    count: list.jobs.length,
    services: JOB_SERVICES.length - list.unreachable.length,
  };
  const tally = (health: JobHealth) => list.jobs.filter((job) => job.health === health).length;
  const parts = [
    ['failing', 'sched.part.failing'],
    ['stale', 'sched.part.stale'],
    ['never-ran', 'sched.part.neverRan'],
  ] as const;
  const problems = parts
    .map(([health, key]) => ({ count: tally(health), key }))
    .filter(({ count }) => count > 0)
    .map(({ count, key }) => t(key, { count }));
  if (problems.length === 0) return t('sched.summaryHealthy', counted);
  const joined = new Intl.ListFormat(intlLocale(locale), { type: 'unit', style: 'short' }).format(
    problems,
  );
  return t('sched.summary', { ...counted, problems: joined });
}

export interface JobFilters {
  readonly health: JobHealth | null;
  readonly service: JobService | null;
}

/** The rows by service, in the API's order; a service with no matching row has no group. */
export function grouped(
  jobs: readonly JobState[],
  { health, service }: JobFilters,
): { service: JobService; jobs: JobState[] }[] {
  const groups: { service: JobService; jobs: JobState[] }[] = [];
  for (const job of jobs) {
    if ((health !== null && job.health !== health) || (service !== null && job.service !== service))
      continue;
    const last = groups.at(-1);
    if (last?.service === job.service) last.jobs.push(job);
    else groups.push({ service: job.service, jobs: [job] });
  }
  return groups;
}

/** The banner over the table when services didn't answer (J3), or null when all did. */
export function unreachableText(list: JobsList, { t, locale }: Translator): string | null {
  if (list.unreachable.length === 0) return null;
  if (list.unreachable.length === JOB_SERVICES.length) return t('sched.unreachableAll');
  return t('sched.unreachable', {
    services: listOf(
      list.unreachable.map((service) => SERVICE_NAMES[service]),
      locale,
    ),
    count: list.unreachable.length,
  });
}

/** What a *Run now* came to (J5b–J5d): its toast's kind, title and body. */
export interface RunOutcome {
  readonly kind: 'success' | 'info' | 'error';
  readonly title: string;
  readonly body: string;
}

/**
 * *Run now*'s answer as its toast (handoff §2): 202 queued, 409 already running, 404 gone; any
 * other failure is the standard error with its request ID.
 */
export async function runOutcome(
  job: Pick<JobState, 'name'>,
  run: () => Promise<unknown>,
  translator: Translator,
  sayError: (error: unknown) => string,
): Promise<RunOutcome> {
  const { t } = translator;
  const name = job.name;
  try {
    await run();
    return {
      kind: 'success',
      title: t('sched.queuedTitle', { name }),
      body: t('sched.queuedBody'),
    };
  } catch (error) {
    if (error instanceof ApiError && error.code === 'JOB_ALREADY_RUNNING')
      return {
        kind: 'info',
        title: t('sched.runningTitle', { name }),
        body: t('sched.runningBody'),
      };
    if (error instanceof ApiError && error.status === 404)
      return { kind: 'error', title: t('sched.goneTitle', { name }), body: t('sched.goneBody') };
    const requestId = error instanceof ApiError ? error.requestId : undefined;
    return {
      kind: 'error',
      title: sayError(error),
      body: requestId === undefined ? '' : `${t('state.requestId')} ${requestId}`,
    };
  }
}
