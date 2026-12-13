import { Module } from '@nestjs/common';
import { EventSpineModule } from '@wayfare/nest-common';
import type { StreamName } from '@wayfare/contracts';
import { STREAM_NAMES } from '@wayfare/contracts';
import { PrismaService } from '../prisma/prisma.service';

export { CONSUMERS, EventSpine } from '@wayfare/nest-common';

/** The service name used in durable names and dead-letter subjects. */
export const SERVICE_NAME = 'identity';

/**
 * Streams identity declares at boot: every stream, since identity publishes to its own and
 * consumes from all the others (api-endpoints-plan §10). `ensureStreams` creates a missing one and
 * verifies an existing one.
 */
export const IDENTITY_STREAMS: readonly StreamName[] = STREAM_NAMES;

/** Outbox writing and relaying, plus the process's NATS connection (ADR 0039). */
@Module({
  imports: [
    EventSpineModule.forService({
      service: SERVICE_NAME,
      streams: IDENTITY_STREAMS,
      prisma: PrismaService,
    }),
  ],
})
export class OutboxModule {}
