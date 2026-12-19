// The scheduled jobs (round 41's J1–J7). A job's health is days in the making, so the list is the
// browser's own read answered: the frames' twelve real jobs, on the frames' clock (Friday 19 Dec
// 2026, 14:06 in the city). Run now's outcomes are its POST answered. Nothing here writes.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/test';
import { resetRateLimits } from '../support/stack';
import { hold, refuse, reply } from './answers';
import { look } from './look';
import { as } from './people';
import { PEOPLE } from './setup';

test.beforeEach(() => resetRateLimits());

const NOW = new Date('2026-12-19T07:06:00Z');
/** A moment in the city's time, as "2026-12-19 14:05". */
const at = (local: string) => new Date(`${local.replace(' ', 'T')}:00+07:00`).toISOString();
const DAY = 86_400_000;

const ok = (name: string, everyMs: number, ran: string, took: number, cron?: string) => ({
  name,
  everyMs,
  ...(cron === undefined ? {} : { cron }),
  health: 'healthy',
  lastStartedAt: at(ran),
  lastSucceededAt: at(ran),
  lastFailedAt: null,
  consecutiveFailures: 0,
  lastDurationMs: took,
  lastError: null,
  running: false,
});

const LONG_ERROR =
  'StripeConnectionError: request to https://api.stripe.com/v1/subscriptions?customer=cus_R2x9&limit=100 failed, reason: connect ETIMEDOUT 54.187.216.72:443\n    at BillingAccountsReconcileJob.page (billing-accounts-reconcile.job.ts:61:13)\n    at BillingAccountsReconcileJob.run (billing-accounts-reconcile.job.ts:38:20)';

/** The frames' twelve jobs, in the API's order: by service, then by name. */
const JOBS = [
  {
    service: 'identity',
    ...ok('account-recoveries-advance', 15 * 60_000, '2026-12-19 14:00', 412),
  },
  { service: 'identity', ...ok('pack-updates-push', DAY, '2026-12-19 09:00', 2_310, '0 9 * * *') },
  { service: 'identity', ...ok('sessions-prune', DAY, '2026-12-19 03:12', 1_840) },
  {
    service: 'catalog',
    ...ok('pending-uploads-reap', 15 * 60_000, '2026-12-19 14:02', 96),
    running: true,
    lastStartedAt: at('2026-12-19 14:05'),
  },
  {
    service: 'catalog',
    ...ok('map-packs-prune', DAY, '2026-12-16 03:12', 5_420),
    health: 'stale',
  },
  { service: 'catalog', ...ok('photo-objects-cleanup', 15 * 60_000, '2026-12-19 13:58', 1_204) },
  { service: 'narration', ...ok('audio-assets-gc', DAY, '2026-12-18 03:00', 48_200) },
  { service: 'narration', ...ok('synthesis-recover', 5 * 60_000, '2026-12-19 14:04', 230) },
  {
    service: 'billing',
    ...ok('billing-accounts-reconcile', DAY, '2026-12-16 03:00', 12_400),
    health: 'failing',
    lastStartedAt: at('2026-12-19 03:00'),
    lastFailedAt: at('2026-12-19 03:00'),
    consecutiveFailures: 3,
    lastDurationMs: 30_000,
    lastError: LONG_ERROR,
  },
  { service: 'billing', ...ok('billing-webhooks-recover', 5 * 60_000, '2026-12-19 14:05', 318) },
  { service: 'analytics', ...ok('daily-rollup', DAY, '2026-12-19 03:00', 185_000, '0 3 * * *') },
  {
    service: 'analytics',
    ...ok('heatmap-flush', 3_600_000, '2026-12-19 14:05', 0, '5 * * * *'),
    health: 'never-ran',
    lastStartedAt: null,
    lastSucceededAt: null,
    lastDurationMs: null,
  },
];

const ALL_HEALTHY = JOBS.map((job) => ({
  ...job,
  health: 'healthy',
  running: false,
  consecutiveFailures: 0,
  lastError: null,
  ...(job.lastSucceededAt === null
    ? {
        lastStartedAt: at('2026-12-19 14:05'),
        lastSucceededAt: at('2026-12-19 14:05'),
        lastDurationMs: 840,
      }
    : {}),
  lastFailedAt: null,
}));

/** The page on the frames' clock, its list answered with `jobs`. */
async function open(
  page: Page,
  jobs: unknown[],
  unreachable: string[] = [],
  who: string = PEOPLE.lan,
) {
  await page.clock.setSystemTime(NOW);
  await reply(page, 'GET', '/admin/jobs', { jobs, unreachable });
  await as(page, who);
  await page.goto('/jobs');
  await expect(page.getByRole('heading', { name: 'Scheduled jobs', level: 1 })).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(`^${name} `) });

test('J1 mixed health', async ({ page }) => {
  await open(page, JOBS);
  await expect(
    page.getByText('12 jobs across 5 services: 1 failing, 1 overdue, 1 never ran'),
  ).toBeVisible();
  // Grouped by service in the API's order.
  await expect(page.getByRole('rowheader')).toHaveText([
    'Identity · 3 jobs',
    'Catalog · 3 jobs',
    'Narration · 2 jobs',
    'Billing · 2 jobs',
    'Analytics · 2 jobs',
  ]);
  const failing = row(page, 'billing-accounts-reconcile');
  await expect(failing.getByText('Failing')).toBeVisible();
  await expect(failing.getByText('3 failures in a row')).toBeVisible();
  await expect(failing.getByText('Failed after 30 s')).toBeVisible();
  await expect(page.getByText('Last error:')).toHaveCount(1);
  const running = row(page, 'pending-uploads-reap');
  await expect(running.getByText('Running')).toBeVisible();
  await expect(
    running.getByRole('button', { name: 'Run now: pending-uploads-reap' }),
  ).toHaveAttribute('aria-disabled', 'true');
  await expect(row(page, 'map-packs-prune').getByText('Overdue')).toBeVisible();
  await expect(row(page, 'heatmap-flush').getByText('Never ran')).toBeVisible();
  await expect(row(page, 'heatmap-flush').getByText('Every hour at :05')).toBeVisible();
  await look(page, 'j1-mixed-health', { extra: ['1024'] });
});

test('J2 all healthy', async ({ page }) => {
  await open(page, ALL_HEALTHY);
  await expect(page.getByText('12 jobs across 5 services, all healthy.')).toBeVisible();
  await expect(page.getByText('Last error:')).toHaveCount(0);
  await look(page, 'j2-all-healthy');
});

test('J3 one service unreachable', async ({ page }) => {
  const answered = JOBS.filter((job) => job.service !== 'billing');
  await open(page, answered, ['billing']);
  const banner = page.getByRole('status').filter({ hasText: 'didn’t answer in time' });
  await expect(banner).toHaveText(
    /Billing didn’t answer in time, so its jobs aren’t listed\. The jobs below are from the other services\./,
  );
  await expect(page.getByRole('rowheader', { name: /^Billing/ })).toHaveCount(0);
  await expect(page.getByText('10 jobs across 4 services: 1 overdue, 1 never ran')).toBeVisible();
  await look(page, 'j3-unreachable');
  // Try again reads the list again.
  const again = page.waitForRequest((request) => request.url().endsWith('/admin/jobs'));
  await banner.getByRole('button', { name: 'Try again' }).click();
  await again;
});

test('J4 loading, and J4b the page failed to load', async ({ page }) => {
  await page.clock.setSystemTime(NOW);
  await hold(page, 'GET', '/admin/jobs');
  await as(page, PEOPLE.lan);
  await page.goto('/jobs');
  await expect(page.getByRole('table', { name: 'Loading scheduled jobs' })).toBeVisible();
  await look(page, 'j4-loading');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await refuse(page, 'GET', '/admin/jobs', 500, 'INTERNAL');
  await page.reload();
  const failed = page.getByRole('alert').filter({ hasText: 'Scheduled jobs didn’t load' });
  await expect(failed).toBeVisible();
  await expect(failed.getByText('req_screens_0001')).toBeVisible();
  await look(page, 'j4b-failed');
  const again = page.waitForRequest((request) => request.url().endsWith('/admin/jobs'));
  await failed.getByRole('button', { name: 'Try again' }).click();
  await again;
});

test('J5 Run now: confirm, and its three outcomes', async ({ page }) => {
  await open(page, JOBS);
  const path = '/admin/jobs/identity/sessions-prune/run';
  await row(page, 'sessions-prune')
    .getByRole('button', { name: 'Run now: sessions-prune' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Run sessions-prune now?' });
  await expect(dialog.getByText(/^It runs once on Identity/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await look(page, 'j5-confirm', { extra: ['1024'] });

  // 202: queued, and the list read again shows it running.
  await reply(page, 'POST', path, { accepted: true });
  await page.unroute('**/api/v1/admin/jobs');
  await reply(page, 'GET', '/admin/jobs', {
    jobs: JOBS.map((job) =>
      job.name === 'sessions-prune'
        ? { ...job, running: true, lastStartedAt: at('2026-12-19 14:06') }
        : job,
    ),
    unreachable: [],
  });
  await dialog.getByRole('button', { name: 'Run now' }).click();
  await expect(page.getByText('sessions-prune is queued')).toBeVisible();
  await expect(row(page, 'sessions-prune').getByText('Running')).toBeVisible();
  await look(page, 'j5b-accepted', { viewportOnly: true });

  // 409: someone else's run came first.
  await page.reload();
  await refuse(
    page,
    'POST',
    '/admin/jobs/narration/synthesis-recover/run',
    409,
    'JOB_ALREADY_RUNNING',
  );
  await row(page, 'synthesis-recover')
    .getByRole('button', { name: 'Run now: synthesis-recover' })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Run now' }).click();
  await expect(page.getByText('synthesis-recover is already running')).toBeVisible();
  await look(page, 'j5c-already-running', { viewportOnly: true });

  // 404: the job was removed in a newer version; the list read again no longer has it.
  await page.reload();
  await refuse(page, 'POST', '/admin/jobs/catalog/map-packs-prune/run', 404, 'RESOURCE_NOT_FOUND');
  await row(page, 'map-packs-prune')
    .getByRole('button', { name: 'Run now: map-packs-prune' })
    .click();
  // The list's next read, once the page has read it with the job.
  await page.unroute('**/api/v1/admin/jobs');
  await reply(page, 'GET', '/admin/jobs', {
    jobs: JOBS.filter((job) => job.name !== 'map-packs-prune'),
    unreachable: [],
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Run now' }).click();
  const gone = page
    .locator('[data-sonner-toast]')
    .filter({ hasText: 'map-packs-prune no longer exists' });
  await expect(gone).toBeVisible();
  await expect(gone.getByRole('button', { name: /close/i })).toBeVisible();
  await expect(row(page, 'map-packs-prune')).toHaveCount(0);
  await look(page, 'j5d-gone', { viewportOnly: true });
});

test('J6 read-only, with job.read alone', async ({ page }) => {
  await open(page, JOBS, [], PEOPLE.ha);
  await expect(page.getByRole('columnheader')).toHaveText([
    'Job',
    'Health',
    'Last success',
    'Last run',
  ]);
  await expect(page.getByRole('button', { name: /^Run now/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible();
  await look(page, 'j6-read-only');
});

test('J7 a long last error, shown in full', async ({ page }) => {
  await open(page, JOBS);
  const toggle = page.getByRole('button', { name: 'Show all' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  const less = page.getByRole('button', { name: 'Show less' });
  await expect(less).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByText('Last error · Today 03:00 · failed after 30 s · 3 failures in a row'),
  ).toBeVisible();
  await look(page, 'j7-long-error', { extra: ['1024'] });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LONG_ERROR);
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await less.click();
  await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible();
});
