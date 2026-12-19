// `/admin/jobs` (api-endpoints-plan §13): every service's scheduled jobs with their health, a
// service that doesn't answer named rather than failing the page, and a run on demand.
import { status } from '@grpc/grpc-js';
import { newId } from '@wayfare/contracts';
import { toProtoTimestamp } from '@wayfare/nest-common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accountToken, bootGateway, serviceError } from '../support/app';
import type { E2eApp } from '../support/app';

let gateway: E2eApp;
const server = () => gateway.app.getHttpServer();
const userId = newId();
const HOUR = 3_600_000;

const call = (method: 'get' | 'post', path: string, perms: string[]) => {
  const agent = request(server());
  return agent[method](`/api/v1${path}`)
    .set('X-Wayfare-Client', 'console')
    .set('Cookie', `wf_at=${accountToken({ userId, perms })}`);
};

beforeAll(async () => {
  gateway = await bootGateway();
});
afterAll(() => gateway.app.close());
beforeEach(() => {
  gateway.identity.reset();
  gateway.jobs.reset();
  for (const caller of Object.values(gateway.jobs.of))
    caller.handlers.listJobs = () => Promise.resolve({ jobs: [] });
});

const ago = (ms: number) => toProtoTimestamp(new Date(Date.now() - ms));

describe('GET /admin/jobs', () => {
  it('lists every service’s jobs with their health, sorted, and names a service that didn’t answer', async () => {
    gateway.jobs.of.catalog.handlers.listJobs = () =>
      Promise.resolve({
        jobs: [
          {
            name: 'uploads-reap',
            everyMs: String(HOUR),
            lastStartedAt: ago(HOUR),
            lastSucceededAt: ago(HOUR),
            consecutiveFailures: 0,
            lastDurationMs: 120,
            running: false,
            hasRunRow: true,
          },
          {
            name: 'map-packs-prune',
            everyMs: String(24 * HOUR),
            cron: '0 3 * * *',
            consecutiveFailures: 0,
            running: false,
            hasRunRow: false,
          },
        ],
      });
    gateway.jobs.of.identity.handlers.listJobs = () =>
      Promise.resolve({
        jobs: [
          {
            name: 'sessions-prune',
            everyMs: String(HOUR),
            lastStartedAt: ago(1_000),
            lastSucceededAt: ago(3 * HOUR),
            lastFailedAt: ago(1_000),
            consecutiveFailures: 2,
            lastError: 'connection reset',
            running: true,
            hasRunRow: true,
          },
        ],
      });
    gateway.jobs.of.analytics.handlers.listJobs = () =>
      Promise.reject(serviceError(status.UNAVAILABLE));

    const res = await call('get', '/admin/jobs', ['job.read']);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    const { jobs, unreachable } = res.body.data as {
      jobs: { service: string; name: string; health: string }[];
      unreachable: string[];
    };
    expect(unreachable).toEqual(['analytics']);
    expect(jobs.map((job) => [job.service, job.name, job.health])).toEqual([
      ['catalog', 'map-packs-prune', 'never-ran'],
      ['catalog', 'uploads-reap', 'healthy'],
      ['identity', 'sessions-prune', 'failing'],
    ]);
    expect(jobs[0]).toMatchObject({ cron: '0 3 * * *', lastStartedAt: null, running: false });
    expect(jobs[2]).toMatchObject({ lastError: 'connection reset', running: true });
  });

  it('needs job.read', async () => {
    expect((await call('get', '/admin/jobs', ['audit.read'])).status).toBe(403);
    expect((await call('get', '/admin/jobs', ['job.manage'])).status).toBe(403);
  });
});

describe('POST /admin/jobs/:service/:name/run', () => {
  it('queues a run on the owning service, has identity audit it, and answers 202', async () => {
    gateway.jobs.of.billing.handlers.runJob = () => Promise.resolve({});
    gateway.identity.audit.handlers.recordJobRunRequested = () => Promise.resolve({});
    const res = await call('post', '/admin/jobs/billing/boosts-expire/run', ['job.manage']);
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ accepted: true });
    expect(gateway.jobs.of.billing.calls.at(-1)?.request).toEqual({ name: 'boosts-expire' });
    expect(gateway.identity.audit.calls.at(-1)?.request).toEqual({
      service: 'billing',
      name: 'boosts-expire',
    });
  });

  it('still answers 202 when the audit row could not be recorded', async () => {
    gateway.jobs.of.catalog.handlers.runJob = () => Promise.resolve({});
    gateway.identity.audit.handlers.recordJobRunRequested = () =>
      Promise.reject(serviceError(status.UNAVAILABLE));
    expect(
      (await call('post', '/admin/jobs/catalog/uploads-reap/run', ['job.manage'])).status,
    ).toBe(202);
  });

  it('refuses a job already running, an unknown job, and audits neither', async () => {
    gateway.jobs.of.narration.handlers.runJob = () =>
      Promise.reject(
        serviceError(status.FAILED_PRECONDITION, { 'wf-error-code': 'JOB_ALREADY_RUNNING' }),
      );
    const running = await call('post', '/admin/jobs/narration/audio-assets-gc/run', ['job.manage']);
    expect(running.status).toBe(409);
    expect(running.body.error.code).toBe('JOB_ALREADY_RUNNING');
    gateway.jobs.of.narration.handlers.runJob = () =>
      Promise.reject(
        serviceError(status.NOT_FOUND, {
          'wf-error-code': 'RESOURCE_NOT_FOUND',
          'wf-error-details': JSON.stringify({ resource: 'JOB' }),
        }),
      );
    const unknown = await call('post', '/admin/jobs/narration/no-such-job/run', ['job.manage']);
    expect(unknown.status).toBe(404);
    expect(gateway.identity.audit.calls).toHaveLength(0);
  });

  it('needs job.manage, and refuses a service without jobs before calling any', async () => {
    expect((await call('post', '/admin/jobs/catalog/uploads-reap/run', ['job.read'])).status).toBe(
      403,
    );
    expect((await call('post', '/admin/jobs/gateway/x/run', ['job.manage'])).status).toBe(400);
    expect((await call('post', '/admin/jobs/catalog/Not_A_Job/run', ['job.manage'])).status).toBe(
      400,
    );
    for (const caller of Object.values(gateway.jobs.of)) expect(caller.calls).toHaveLength(0);
  });
});
