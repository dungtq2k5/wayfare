// Every service answers ready, and the broker holds exactly the JetStream consumers the services
// declare: a service that booted without one would otherwise pass every read, and one under a new
// name would replay its stream.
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

  it('holds every consumer the services declare, and no other', async () => {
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
    // A durable no service declares is one a rename left behind, or a refactor created by
    // accident: on a fresh stack the broker holds exactly the declared set.
    const declared = new Set(expected.map((d) => `${d.stream}/${d.durable}`));
    expect([...(await liveDurables())].filter((live) => !declared.has(live))).toEqual([]);
  });
});
