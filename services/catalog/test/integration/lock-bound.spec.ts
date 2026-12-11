// The request lock bound in catalog's style: a Place write served as a gRPC call gives up on a
// held row inside the gateway's deadline and commits nothing; outside a call it waits.
import { inGrpcCall, isLockTimeout, REQUEST_LOCK_TIMEOUT_MS } from '@wayfare/nest-common';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testPrisma, truncateAll } from '../setup/database';
import { createRequest, staff, taxonomy } from '../setup/fixtures';
import { catalogServices } from '../setup/services';

const prisma = testPrisma();
const { places } = catalogServices(prisma);

beforeEach(async () => {
  await truncateAll(prisma);
  await taxonomy(prisma);
});
afterAll(() => prisma.$disconnect());

/** Holds a Place's row FOR UPDATE from another transaction until `release` is called. */
async function holdPlace(id: string) {
  let free: () => void = () => undefined;
  const freed = new Promise<void>((resolve) => (free = resolve));
  const holder = prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM places WHERE id = ${id}::uuid FOR UPDATE`;
      await freed;
    },
    { timeout: 15_000 },
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  return async () => (free(), holder);
}

describe('a Place write under contention', () => {
  it('gives up inside the deadline when served as a call, and works once the row is free', async () => {
    const { place } = await places.createEditorialPlace(createRequest(), staff());
    const id = place!.id;
    const edit = () => places.updateEditorial({ placeId: id, triggerRadiusM: 50 }, staff());
    const release = await holdPlace(id);
    const started = performance.now();
    const error: unknown = await inGrpcCall(edit).catch((caught: unknown) => caught);
    expect(isLockTimeout(error)).toBe(true);
    // The bound took effect: the row is held until after this line, so waiting for its release
    // cannot pass. Not the gateway's deadline: on a loaded host the call's other work can pass it,
    // and a 503 then still commits nothing.
    expect(performance.now() - started).toBeLessThan(REQUEST_LOCK_TIMEOUT_MS + 1_000);
    await release();
    const row = await prisma.place.findUniqueOrThrow({
      where: { id },
      select: { triggerRadiusM: true },
    });
    expect(row.triggerRadiusM).not.toBe(50); // nothing committed
    await inGrpcCall(edit);
    expect(
      (await prisma.place.findUniqueOrThrow({ where: { id }, select: { triggerRadiusM: true } }))
        .triggerRadiusM,
    ).toBe(50);
  });
});
