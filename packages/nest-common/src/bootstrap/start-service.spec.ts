import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { ShutdownRegistry } from '../health/shutdown-registry';
import { PinoLogger } from '../observability/logger';
import { EventSpine } from '../outbox/event-spine.module';
import { startService } from './start-service';

/** An app that records, in order, every step a service's start takes. */
function fakeApp(calls: string[]) {
  const config = {
    getOrThrow: (key: string) =>
      ({ GRPC_URL: '0.0.0.0:50052', METRICS_PORT: 9464, OPS_PORT: 3102 })[key],
  };
  const spine = {
    ensureStreams: () => (calls.push('spine.ensureStreams'), Promise.resolve()),
    start: () => (calls.push('spine.start'), Promise.resolve()),
  };
  const shutdown = { add: () => calls.push('shutdown.add') };
  const tokens = new Map<unknown, unknown>([
    [ConfigService, config],
    [PinoLogger, {}],
    [EventSpine, spine],
    [ShutdownRegistry, shutdown],
  ]);
  const app = {
    get: (token: unknown) => tokens.get(token),
    useLogger: () => calls.push('useLogger'),
    enableShutdownHooks: () => calls.push('enableShutdownHooks'),
    useGlobalInterceptors: () => calls.push('useGlobalInterceptors'),
    connectMicroservice: (options: { options: { package: string[] } }, hybrid: object) =>
      calls.push(
        `connectMicroservice ${options.options.package.join(',')} ${JSON.stringify(hybrid)}`,
      ),
    init: () => (calls.push('init'), Promise.resolve()),
    startAllMicroservices: () => (calls.push('startAllMicroservices'), Promise.resolve()),
    listen: (port: number) => (calls.push(`listen ${port}`), Promise.resolve()),
    getUrl: () => Promise.resolve('http://[::1]:3102'),
  };
  return app as unknown as INestApplication;
}

const deps = (calls: string[]) => ({
  shutdownTracing: () => Promise.resolve(),
  startMetricsServer: (port: number) => {
    calls.push(`metrics ${port}`);
    return Promise.resolve({ close: () => undefined } as unknown as Server);
  },
});

describe('startService', () => {
  it('keeps the order: streams before init, warm-up before either port, consumers last', async () => {
    const calls: string[] = [];
    await startService(
      fakeApp(calls),
      {
        name: 'catalog',
        events: true,
        warmUp: () => {
          calls.push('warmUp');
          return [];
        },
      },
      deps(calls),
    );
    expect(calls).toEqual([
      'useLogger',
      'enableShutdownHooks',
      'useGlobalInterceptors',
      'connectMicroservice wayfare.catalog,grpc.health.v1,wayfare.jobs {"inheritAppConfig":true}',
      'spine.ensureStreams',
      'shutdown.add', // tracing, first, so it runs last
      'metrics 9464',
      'shutdown.add',
      'init',
      'warmUp',
      'startAllMicroservices',
      'listen 3102',
      'spine.start',
    ]);
  });

  it('has no spine to start for a service without events, and awaits an async warm-up', async () => {
    const calls: string[] = [];
    await startService(
      fakeApp(calls),
      {
        name: 'analytics',
        events: false,
        warmUp: async () => {
          await Promise.resolve();
          calls.push('warmUp');
          return [];
        },
      },
      deps(calls),
    );
    expect(calls.filter((call) => call.startsWith('spine'))).toEqual([]);
    expect(calls.indexOf('warmUp')).toBeLessThan(calls.indexOf('startAllMicroservices'));
  });
});
