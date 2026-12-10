import { Module } from '@nestjs/common';
import { EventSpineModule } from '@wayfare/nest-common';
import type { StreamName } from '@wayfare/contracts';
import { PrismaService } from '../prisma/prisma.service';

export { CONSUMERS, EventSpine } from '@wayfare/nest-common';

/** The service name used in durable names and dead-letter subjects. */
export const SERVICE_NAME = 'catalog';

/**
 * Streams catalog declares at boot: every stream it publishes to — its own, the audit and
 * notification subjects, the dead letters — and narration's, billing's and identity's, which it consumes
 * (api-endpoints-plan §10). `ensureStreams` creates a missing one and verifies an existing one.
 */
export const CATALOG_STREAMS: readonly StreamName[] = [
  'CATALOG',
  'NARRATION',
  'BILLING',
  'IDENTITY',
  'AUDIT',
  'NOTIFICATION',
  'DLQ',
];

/** Outbox writing and relaying, plus the process's NATS connection (ADR 0039). */
@Module({
  imports: [
    EventSpineModule.forService({
      service: SERVICE_NAME,
      streams: CATALOG_STREAMS,
      prisma: PrismaService,
    }),
  ],
})
export class OutboxModule {}
