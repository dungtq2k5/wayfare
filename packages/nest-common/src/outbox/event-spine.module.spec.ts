import { describe, expect, it, vi } from 'vitest';
import type { ConsumerRunner, JetStreamConsumer } from '../jetstream/consumer.runner';
import type { NatsClient } from '../jetstream/nats.client';
import * as streams from '../jetstream/streams';
import { EventSpine, EventSpineModule } from './event-spine.module';
import type { OutboxRelay } from './outbox.relay';

function spine() {
  const calls: string[] = [];
  const nats = { jsm: 'jsm', close: () => (calls.push('nats.close'), Promise.resolve()) };
  const relay = {
    start: () => calls.push('relay.start'),
    stop: () => (calls.push('relay.stop'), Promise.resolve()),
  };
  const runner = {
    start: () => (calls.push('runner.start'), Promise.resolve()),
    stop: () => (calls.push('runner.stop'), Promise.resolve()),
  };
  const consumers = [] as JetStreamConsumer[];
  const built = new EventSpine(
    nats as unknown as NatsClient,
    relay as unknown as OutboxRelay,
    runner as unknown as ConsumerRunner,
    consumers,
    ['CATALOG', 'AUDIT'],
  );
  return { built, calls };
}

describe('EventSpine', () => {
  it('declares the service’s own streams', async () => {
    const ensure = vi.spyOn(streams, 'ensureStreams').mockResolvedValue(undefined);
    await spine().built.ensureStreams();
    expect(ensure).toHaveBeenCalledWith('jsm', ['CATALOG', 'AUDIT']);
  });

  it('starts the relay then the consumers, and stops them in reverse before closing NATS', async () => {
    const { built, calls } = spine();
    await built.start();
    await built.onApplicationShutdown();
    expect(calls).toEqual([
      'relay.start',
      'runner.start',
      'runner.stop',
      'relay.stop',
      'nats.close',
    ]);
  });

  it('only closes NATS when it never started', async () => {
    const { built, calls } = spine();
    await built.onApplicationShutdown();
    expect(calls).toEqual(['nats.close']);
  });
});

describe('EventSpineModule.forService', () => {
  it('is global and exports the outbox, the streams, NATS, the relay and the runner', () => {
    const module = EventSpineModule.forService({
      service: 'catalog',
      streams: ['CATALOG'],
      prisma: class {} as never,
    });
    expect(module.global).toBe(true);
    expect(module.exports).toHaveLength(5);
  });
});
