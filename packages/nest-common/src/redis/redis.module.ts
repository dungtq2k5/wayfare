import { Inject, Injectable, Module } from '@nestjs/common';
import type { DynamicModule, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { ReadinessCheck } from '../health/readiness';

/** Injection token for the process's Redis client. */
export const REDIS = Symbol('REDIS');

/** Quits the client on shutdown, and offers its readiness check. */
@Injectable()
export class RedisLifecycle implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Readiness: Redis answers PING. */
  readinessCheck(): ReadinessCheck {
    return {
      name: 'redis',
      check: async () => {
        await this.redis.ping();
      },
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}

/**
 * A service's one Redis client, from `REDIS_URL`, and its readiness check. Offline commands fail
 * fast: the caller falls back (a cache asks its source, a consumer naks and is redelivered) rather
 * than waiting on a dead Redis.
 */
@Module({})
export class RedisModule {
  /** Global, so any module injects `REDIS`; `service` names the connection in `CLIENT LIST`. */
  static forService(service: string): DynamicModule {
    return {
      module: RedisModule,
      global: true,
      providers: [
        {
          provide: REDIS,
          inject: [ConfigService],
          useFactory: (config: ConfigService) =>
            new Redis(config.getOrThrow<string>('REDIS_URL'), {
              enableOfflineQueue: false,
              maxRetriesPerRequest: 1,
              connectionName: service,
            }),
        },
        RedisLifecycle,
      ],
      exports: [REDIS, RedisLifecycle],
    };
  }
}
