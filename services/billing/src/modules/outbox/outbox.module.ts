import { Module } from '@nestjs/common';
import { EventSpineModule } from '@wayfare/nest-common';
import type { StreamName } from '@wayfare/contracts';
import { PrismaService } from '../prisma/prisma.service';

export { CONSUMERS, EventSpine } from '@wayfare/nest-common';

/** The service name used in durable names and dead-letter subjects. */
export const SERVICE_NAME = 'billing';

/**
 * Streams billing declares at boot: every stream it publishes to — its own, the audit and
 * notification subjects, the dead letters — and identity's and catalog's, which it consumes
 * (api-endpoints-plan §10). `ensureStreams` creates a missing one and verifies an existing one.
 */
export const BILLING_STREAMS: readonly StreamName[] = [
  'BILLING',
  'IDENTITY',
  'CATALOG',
  'AUDIT',
  'NOTIFICATION',
  'DLQ',
];

/** Outbox writing and relaying, plus the process's NATS connection (ADR 0039). */
@Module({
  imports: [
    EventSpineModule.forService({
      service: SERVICE_NAME,
      streams: BILLING_STREAMS,
      prisma: PrismaService,
    }),
  ],
})
export class OutboxModule {}
