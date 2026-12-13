import { Inject, Injectable, Module } from '@nestjs/common';
import type { DynamicModule, OnApplicationShutdown, Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { StreamName } from '@wayfare/contracts';
import type { JetStreamConsumer } from '../jetstream/consumer.runner';
import { ConsumerRunner } from '../jetstream/consumer.runner';
import { NatsClient } from '../jetstream/nats.client';
import { ensureStreams } from '../jetstream/streams';
import type { RelayDb } from '../prisma/helpers';
import { OutboxRelay } from './outbox.relay';
import { OutboxService } from './outbox.service';

/** Injection token for the consumers a service runs; its app module provides the list. */
export const CONSUMERS = Symbol('CONSUMERS');

/** Injection token for the streams a service declares at boot. */
export const EVENT_STREAMS = Symbol('EVENT_STREAMS');

/**
 * Starts and stops the event spine: streams, the outbox relay and the consumers. A provider of the
 * service's app module, beside its `CONSUMERS`; `main.ts` declares the streams before the
 * microservice starts and calls `start()` once the app is listening.
 */
@Injectable()
export class EventSpine implements OnApplicationShutdown {
  private started = false;

  constructor(
    private readonly nats: NatsClient,
    private readonly relay: OutboxRelay,
    private readonly runner: ConsumerRunner,
    @Inject(CONSUMERS) private readonly consumers: JetStreamConsumer[],
    @Inject(EVENT_STREAMS) private readonly streams: readonly StreamName[],
  ) {}

  /** Declares the streams this service touches: a missing one is created, an existing one checked. */
  ensureStreams(): Promise<void> {
    return ensureStreams(this.nats.jsm, this.streams);
  }

  /** Starts the relay and every consumer. */
  async start(): Promise<void> {
    this.relay.start();
    await this.runner.start(this.consumers);
    this.started = true;
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.started) {
      await this.runner.stop();
      await this.relay.stop();
    }
    await this.nats.close();
  }
}

/** What a service hands `EventSpineModule`. */
export interface EventSpineOptions {
  /** The service name: names its NATS connection (durable names come from its consumers). */
  readonly service: string;
  /** Every stream it publishes to or consumes from (api-endpoints-plan §10). */
  readonly streams: readonly StreamName[];
  /** The service's Prisma service class, which the relay reads the outbox through. */
  readonly prisma: Type<RelayDb>;
}

/** Outbox writing and relaying, plus the process's NATS connection (ADR 0039). */
@Module({})
export class EventSpineModule {
  /** Global, so any module injects the outbox, the NATS client and the runner. */
  static forService({ service, streams, prisma }: EventSpineOptions): DynamicModule {
    return {
      module: EventSpineModule,
      global: true,
      providers: [
        { provide: OutboxService, useValue: new OutboxService() },
        { provide: EVENT_STREAMS, useValue: streams },
        {
          provide: NatsClient,
          inject: [ConfigService],
          useFactory: (config: ConfigService) =>
            NatsClient.connect(config.getOrThrow<string>('NATS_URL'), service),
        },
        {
          provide: OutboxRelay,
          inject: [prisma, NatsClient],
          useFactory: (db: RelayDb, nats: NatsClient) => new OutboxRelay(db, nats),
        },
        {
          provide: ConsumerRunner,
          inject: [NatsClient],
          useFactory: (nats: NatsClient) => new ConsumerRunner(nats),
        },
      ],
      exports: [OutboxService, EVENT_STREAMS, NatsClient, OutboxRelay, ConsumerRunner],
    };
  }
}
