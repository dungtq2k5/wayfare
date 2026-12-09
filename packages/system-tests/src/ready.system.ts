// Every service answers ready, and every JetStream consumer the services declare is on the broker:
// a service that booted without one of its consumers would otherwise pass every read.
import { describe, expect, it } from 'vitest';
import { SYSTEM } from './support/env';
import { expectedDurables, liveDurables } from './support/nats';
import { waitFor } from './support/wait';

describe('the stack', () => {
  it.each([...Object.entries(SYSTEM.ops), ['gateway', SYSTEM.gateway]])(
    '%s is ready',
    async (name, url) => {
      await waitFor(`${name}'s /health/ready`, async () => {
        const response = await fetch(`${url}/health/ready`);
        return response.ok ? true : undefined;
      });
    },
  );

  it('holds every consumer the services declare', async () => {
    const expected = expectedDurables();
    expect(expected.length).toBeGreaterThan(10);
    const missing = await waitFor('every declared JetStream consumer', async () => {
      const live = await liveDurables();
      const absent = expected.filter((d) => !live.has(`${d.stream}/${d.durable}`));
      if (absent.length > 0)
        throw new Error(`missing ${absent.map((d) => `${d.stream}/${d.durable}`).join(', ')}`);
      return absent;
    });
    expect(missing).toEqual([]);
  });
});
