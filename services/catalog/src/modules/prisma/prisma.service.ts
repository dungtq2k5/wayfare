import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { timedPool } from '@wayfare/nest-common';
import type { ReadinessCheck } from '@wayfare/nest-common';
import { Prisma, PrismaClient } from '../../../generated/prisma/client';
import type { Env } from '../../config/env.schema';

/**
 * catalog's Prisma client over the `pg` driver adapter (ADR 0014). Registered as a class so Nest
 * runs its lifecycle hooks — a `useFactory` value would leak its pool on every restart.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super({
      // Timed, so a slow gRPC call says how long it waited for a connection (`SlowCallInterceptor`).
      adapter: new PrismaPg(timedPool(config.get('DATABASE_URL', { infer: true })), {
        disposeExternalPool: true,
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Readiness: the database answers a trivial query. */
  readinessCheck(): ReadinessCheck {
    return {
      name: 'database',
      check: async () => {
        await this.$queryRaw`SELECT 1`;
      },
    };
  }
}

/** A WGS 84 point as PostGIS geography, longitude first (conventions §8.6). */
export function geographyPoint(point: { readonly lat: number; readonly lng: number }): Prisma.Sql {
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography`;
}
