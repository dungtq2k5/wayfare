// The request lock bound in narration's style: a write through `tasks.transact`, served as a gRPC
// call, gives up on a held row inside the gateway's deadline and commits nothing.
import { inGrpcCall, isLockTimeout, REQUEST_LOCK_TIMEOUT_MS } from '@wayfare/nest-common';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testPrisma, truncateAll } from '../setup/database';
import { narrationServices } from '../setup/services';

const prisma = testPrisma();
let services: ReturnType<typeof narrationServices>;

beforeEach(async () => {
  await truncateAll(prisma);
  services = narrationServices(prisma);
});
afterAll(() => prisma.$disconnect());

const JOB = 'lock-bound-spec';

describe('a tasks.transact write under contention', () => {
  it('gives up inside the deadline when served as a call, and works once the row is free', async () => {
    await prisma.jobRun.create({ data: { jobName: JOB } });
    let free: () => void = () => undefined;
    const freed = new Promise<void>((resolve) => (free = resolve));
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT job_name FROM job_runs WHERE job_name = ${JOB} FOR UPDATE`;
        await freed;
      },
      { timeout: 15_000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 100));

    const write = () =>
      services.tasks.transact(
        (tx) =>
          tx.$executeRaw`UPDATE job_runs SET consecutive_failures = 1 WHERE job_name = ${JOB}`,
      );
    const started = performance.now();
    const error: unknown = await inGrpcCall(write).catch((caught: unknown) => caught);
    expect(isLockTimeout(error)).toBe(true);
    // The bound took effect: the row is held until after this line, so waiting for its release
    // cannot pass. Not the gateway's deadline: on a loaded host the call's other work can pass it,
    // and a 503 then still commits nothing.
    expect(performance.now() - started).toBeLessThan(REQUEST_LOCK_TIMEOUT_MS + 1_000);
    free();
    await holder;
    const failures = async () =>
      (await prisma.jobRun.findUniqueOrThrow({ where: { jobName: JOB } })).consecutiveFailures;
    expect(await failures()).toBe(0); // nothing committed
    await inGrpcCall(write);
    expect(await failures()).toBe(1);
  });
});
