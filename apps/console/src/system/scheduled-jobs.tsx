'use client';

import { useQuery } from '@tanstack/react-query';
import { adminJobsList, adminJobsRun } from '@wayfare/api-client';
import { JOB_SERVICES } from '@wayfare/contracts';
import type { JobHealth, JobService, JobState } from '@wayfare/contracts';
import { Button } from '@wayfare/ui/button';
import { ConfirmDialog } from '@wayfare/ui/dialogs';
import { JobHealthBadge, JobStatusBadge } from '@wayfare/ui/content';
import { PageHeader, ScrollBox } from '@wayfare/ui/list';
import { Banner, EmptyState, ErrorState } from '@wayfare/ui/states';
import { Skeleton } from '@wayfare/ui/surfaces';
import { toast } from '@wayfare/ui/toaster';
import {
  Check,
  CircleAlert,
  Copy,
  Info,
  Play,
  RotateCw,
  SearchX,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import { errorText, failureOf } from '../client/errors';
import { ClearFilters, Filter } from '../components/filter';
import { formatTime } from '../i18n/format';
import { useConsole } from '../i18n/provider';
import { useCan } from '../shell/can';
import {
  cadence,
  daysSince,
  startedWhen,
  duration,
  grouped,
  HEALTH_FILTER,
  runOutcome,
  SERVICE_NAMES,
  summary,
  unreachableText,
  when,
} from './jobs';

const KEY = ['admin-jobs'];

/**
 * Scheduled jobs (round 41's J1–J7): every job's health by service, in the API's order. Never
 * polled: *Refresh*, and a fetch again after every *Run now*.
 */
export function ScheduledJobs() {
  const translator = useConsole();
  const { t, tDynamic } = translator;
  const can = useCan();
  const manage = can('job.manage');
  const [health, setHealth] = useState<JobHealth | null>(null);
  const [service, setService] = useState<JobService | null>(null);
  const [asking, setAsking] = useState<JobState | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useQuery({ queryKey: KEY, queryFn: async () => (await adminJobsList()).data });
  const data = list.data;
  const now = new Date();
  const groups = data === undefined ? [] : grouped(data.jobs, { health, service });
  const banner = data === undefined ? null : unreachableText(data, translator);
  const filtered = health !== null || service !== null;

  const run = async (job: JobState) => {
    setBusy(true);
    const outcome = await runOutcome(
      job,
      () => adminJobsRun(job.service, job.name),
      translator,
      (error) => errorText(error, translator),
    );
    setBusy(false);
    setAsking(null);
    const options = { description: outcome.body || undefined };
    if (outcome.kind === 'success') toast.success(outcome.title, options);
    else if (outcome.kind === 'info')
      toast.info(outcome.title, { ...options, icon: <Info aria-hidden /> });
    else
      toast.error(outcome.title, {
        ...options,
        icon: <CircleAlert aria-hidden />,
        duration: Infinity,
        closeButton: true,
      });
    void list.refetch();
  };

  const columns = [
    { key: 'job', label: t('sched.col.job'), className: '' },
    { key: 'health', label: t('sched.col.health'), className: 'w-[124px] xl:w-[150px]' },
    { key: 'success', label: t('sched.col.lastSuccess'), className: 'w-[140px] xl:w-[150px]' },
    { key: 'run', label: t('sched.col.lastRun'), className: 'w-[150px] xl:w-[190px]' },
    ...(manage
      ? [{ key: 'action', label: t('sched.runNow'), className: 'w-[124px] xl:w-[128px]' }]
      : []),
  ];

  return (
    <>
      <PageHeader
        title={t('sched.title')}
        description={data === undefined || list.isError ? undefined : summary(data, translator)}
      />
      {data === undefined && !list.isError ? <Skeleton className="-mt-2 h-4 w-80" /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Filter
          name={t('sched.health')}
          allLabel={t('places.all')}
          value={health}
          options={HEALTH_FILTER.map((value) => ({ value, label: tDynamic(`jobHealth.${value}`) }))}
          onChange={setHealth}
        />
        <Filter
          name={t('sched.service')}
          allLabel={t('places.all')}
          value={service}
          options={JOB_SERVICES.map((value) => ({ value, label: SERVICE_NAMES[value] }))}
          onChange={setService}
        />
        {filtered ? (
          <ClearFilters
            label={t('places.clearFilters')}
            onClear={() => {
              setHealth(null);
              setService(null);
            }}
          />
        ) : null}
        <span className="ml-auto flex items-center gap-2">
          {data === undefined || list.isError ? null : (
            <span data-fixed-text className="text-sm text-muted-foreground">
              {t('sched.updated', {
                time: formatTime(new Date(list.dataUpdatedAt).toISOString(), translator.locale),
              })}
            </span>
          )}
          <Button variant="outline" onClick={() => void list.refetch()}>
            <RotateCw aria-hidden />
            {t('sched.refresh')}
          </Button>
        </span>
      </div>
      {banner === null ? null : (
        <div className="overflow-hidden rounded-lg">
          <Banner
            tone="warning"
            icon={<TriangleAlert aria-hidden />}
            message={banner}
            action={
              <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
                {t('action.retry')}
              </Button>
            }
          />
        </div>
      )}
      {list.isError ? (
        <ErrorState
          icon={<CircleAlert />}
          title={t('sched.failedTitle')}
          message={t('error.generic')}
          requestId={failureOf(list.error).requestId}
          labels={{
            requestId: t('state.requestId'),
            copy: t('action.copy'),
            copied: t('action.copied'),
            retry: t('action.retry'),
          }}
          onRetry={() => void list.refetch()}
        />
      ) : data !== undefined && groups.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={<SearchX />}
            title={t('sched.noMatch')}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setHealth(null);
                  setService(null);
                }}
              >
                {t('places.clearFilters')}
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Timer />} title={t('sched.unreachableAll')} />
        )
      ) : (
        // `data-fixed-text`: the screens draw these times on a fixed clock, as they are.
        <div data-fixed-text className="overflow-hidden rounded-lg border border-border bg-card">
          <ScrollBox label={t('sched.title')}>
            <table className="w-full table-fixed text-left text-sm" aria-busy={data === undefined}>
              <caption className="sr-only">
                {data === undefined ? t('sched.loading') : t('sched.title')}
              </caption>
              <thead className="bg-muted">
                <tr>
                  {columns.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      className={`px-4 py-3 text-xs font-medium text-muted-foreground ${column.className}`}
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              {data === undefined ? (
                <tbody>
                  {Array.from({ length: 8 }, (_, index) => (
                    <tr key={index} className="border-t border-border">
                      {columns.map((column) => (
                        <td key={column.key} className="px-4 py-5">
                          <Skeleton className="h-4 w-3/4" />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ) : (
                groups.map((group) => (
                  <tbody key={group.service}>
                    <tr className="border-t border-border">
                      <th
                        scope="rowgroup"
                        colSpan={columns.length}
                        className="px-4 pt-4 pb-2 text-sm font-semibold text-foreground"
                      >
                        {SERVICE_NAMES[group.service]}
                        <span className="font-normal text-muted-foreground">
                          {' · '}
                          {t('sched.serviceCount', { count: group.jobs.length })}
                        </span>
                      </th>
                    </tr>
                    {group.jobs.map((job) => (
                      <JobRow
                        key={job.name}
                        job={job}
                        now={now}
                        span={columns.length}
                        manage={manage}
                        onRun={() => setAsking(job)}
                      />
                    ))}
                  </tbody>
                ))
              )}
            </table>
          </ScrollBox>
        </div>
      )}
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setAsking(null);
        }}
        title={t('sched.confirmTitle', { name: asking?.name ?? '' })}
        description={t('sched.confirmBody', {
          service: asking === null ? '' : SERVICE_NAMES[asking.service],
        })}
        confirm={t('sched.runNow')}
        confirmIcon={<Play aria-hidden />}
        busy={busy ? t('sched.runNow') : undefined}
        labels={{ cancel: t('action.cancel'), close: t('action.close') }}
        onConfirm={() => {
          if (asking !== null) void run(asking);
        }}
      />
    </>
  );
}

function JobRow({
  job,
  now,
  span,
  manage,
  onRun,
}: {
  job: JobState;
  now: Date;
  span: number;
  manage: boolean;
  onRun: () => void;
}) {
  const translator = useConsole();
  const { t, tDynamic, locale } = translator;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const failing = job.health === 'failing' && job.lastError !== null;
  const region = `job-error-${job.service}-${job.name}`;
  const streak = t('sched.streak', { count: job.consecutiveFailures });
  const ago = job.lastSucceededAt === null ? null : daysSince(job.lastSucceededAt, now);
  const cell = 'px-4 py-3 align-middle';
  return (
    <Fragment>
      <tr className="border-t border-border">
        <td className={cell}>
          <div className="font-medium break-words text-foreground">{job.name}</div>
          <div className="text-xs text-muted-foreground">{cadence(job, translator)}</div>
        </td>
        <td className={cell}>
          <JobHealthBadge health={job.health}>{tDynamic(`jobHealth.${job.health}`)}</JobHealthBadge>
          {job.health === 'failing' ? (
            <div className="mt-1 text-xs text-muted-foreground">{streak}</div>
          ) : null}
        </td>
        <td className={cell}>
          <div className="whitespace-nowrap text-foreground">
            {job.lastSucceededAt === null
              ? t('sched.never')
              : when(job.lastSucceededAt, now, translator)}
          </div>
          {ago === null ? null : (
            <div className="text-xs text-muted-foreground">
              {t('sched.daysAgo', { count: ago })}
            </div>
          )}
        </td>
        <td className={cell}>
          <LastRun job={job} now={now} />
        </td>
        {manage ? (
          // The column is 124 px at 1024 (handoff §2): the button takes all but a small gutter.
          <td className="px-2 py-3 align-middle">
            <Button
              variant="outline"
              size="sm"
              aria-label={t('sched.runNamed', { name: job.name })}
              aria-disabled={job.running || undefined}
              title={job.running ? t('sched.alreadyRunning') : undefined}
              className={job.running ? 'cursor-not-allowed opacity-50' : undefined}
              onClick={() => {
                if (!job.running) onRun();
              }}
            >
              <Play aria-hidden />
              {t('sched.runNow')}
            </Button>
          </td>
        ) : null}
      </tr>
      {failing ? (
        <tr>
          <td colSpan={span} className="px-4 pb-3">
            {open ? (
              <div id={region} className="flex flex-col gap-2 rounded-md bg-muted p-3 text-sm">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
                  <span className="text-sm font-medium text-foreground">
                    {t('sched.lastErrorTitle')}
                  </span>
                  <span aria-hidden>·</span>
                  {t('sched.errorHead', {
                    when:
                      job.lastFailedAt === null
                        ? t('sched.never')
                        : when(job.lastFailedAt, now, translator),
                    duration:
                      job.lastDurationMs === null ? '—' : duration(job.lastDurationMs, locale),
                    streak,
                  })}
                </div>
                <pre className="font-mono text-xs break-words whitespace-pre-wrap text-foreground">
                  {job.lastError}
                </pre>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(job.lastError ?? '').then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      });
                    }}
                  >
                    {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                    {copied ? t('action.copied') : t('action.copy')}
                  </Button>
                  <Button
                    variant="link"
                    size="sm"
                    className="ml-auto h-auto p-0"
                    aria-expanded
                    aria-controls={region}
                    onClick={() => setOpen(false)}
                  >
                    {t('sched.showLess')}
                  </Button>
                </div>
                <p aria-live="polite" className="sr-only">
                  {copied ? t('action.copied') : ''}
                </p>
              </div>
            ) : (
              <div id={region} className="flex items-center gap-2 text-sm">
                <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
                <span className="shrink-0 font-medium text-foreground">{t('sched.lastError')}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                  {job.lastError}
                </span>
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto shrink-0 p-0"
                  aria-expanded={false}
                  aria-controls={region}
                  onClick={() => setOpen(true)}
                >
                  {t('sched.showAll')}
                </Button>
              </div>
            )}
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

/** *Last run*: _Running_ with when it started, else when it ended and how it went. */
function LastRun({ job, now }: { job: JobState; now: Date }) {
  const translator = useConsole();
  const { t, tDynamic, locale } = translator;
  if (job.running)
    return (
      <>
        <JobStatusBadge tone="running">{tDynamic('jobStatus.RUNNING')}</JobStatusBadge>
        {job.lastStartedAt === null ? null : (
          <div className="mt-1 text-xs text-muted-foreground">
            {t('sched.started', { time: startedWhen(job.lastStartedAt, now, translator) })}
          </div>
        )}
      </>
    );
  if (job.lastStartedAt === null)
    return <span className="text-muted-foreground">{t('sched.never')}</span>;
  const failed =
    job.lastFailedAt !== null &&
    (job.lastSucceededAt === null || job.lastFailedAt > job.lastSucceededAt);
  const took = job.lastDurationMs === null ? null : duration(job.lastDurationMs, locale);
  return (
    <>
      <div className="whitespace-nowrap text-foreground">
        {when(job.lastStartedAt, now, translator)}
      </div>
      {took === null ? null : (
        <div className={`text-xs ${failed ? 'text-destructive' : 'text-muted-foreground'}`}>
          {failed
            ? t('sched.failedAfter', { duration: took })
            : t('sched.took', { duration: took })}
        </div>
      )}
    </>
  );
}
