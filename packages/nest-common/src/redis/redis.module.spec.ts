import { ConfigService } from '@nestjs/config';
import type { FactoryProvider } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { REDIS, RedisLifecycle, RedisModule } from './redis.module';

describe('RedisModule.forService', () => {
  const module = RedisModule.forService('catalog');
  const provider = module.providers!.find(
    (p) => typeof p === 'object' && 'provide' in p && p.provide === REDIS,
  ) as FactoryProvider;

  it('is global and exports the client and its lifecycle', () => {
    expect(module.global).toBe(true);
    expect(module.exports).toEqual([REDIS, RedisLifecycle]);
    expect(provider.inject).toEqual([ConfigService]);
  });

  it('connects to REDIS_URL, named for the service, failing fast while offline', () => {
    const config = new ConfigService({ REDIS_URL: 'redis://127.0.0.1:1' });
    const client = provider.useFactory(config) as Redis;
    try {
      expect(client.options).toMatchObject({
        host: '127.0.0.1',
        port: 1,
        connectionName: 'catalog',
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      });
    } finally {
      client.disconnect();
    }
  });

  it('refuses a service with no REDIS_URL', () => {
    expect(() => {
      provider.useFactory(new ConfigService({}));
    }).toThrow('REDIS_URL');
  });
});

describe('RedisLifecycle', () => {
  it('answers readiness with PING and quits on shutdown, even when Redis is gone', async () => {
    const redis = {
      ping: vi.fn(() => Promise.resolve('PONG')),
      quit: vi.fn(() => Promise.reject(new Error('gone'))),
    };
    const lifecycle = new RedisLifecycle(redis as never);
    await lifecycle.readinessCheck().check();
    expect(redis.ping).toHaveBeenCalledOnce();
    await expect(lifecycle.onApplicationShutdown()).resolves.toBeUndefined();
    expect(redis.quit).toHaveBeenCalledOnce();
  });
});
