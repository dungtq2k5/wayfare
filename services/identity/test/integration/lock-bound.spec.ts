// The request lock bound (nest-common `TimedPool`): every statement run while serving a gRPC call,
// in a transaction or alone, waits at most REQUEST_LOCK_TIMEOUT_MS on a lock; outside a call — a
// job, a consumer, boot — it waits as long as it must. Asked through a real Prisma client, so a Prisma upgrade that changes
// how a transaction opens fails here.
import { inGrpcCall, isLockTimeout, REQUEST_LOCK_TIMEOUT_MS } from '@wayfare/nest-common';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testPrisma, truncateAll } from '../setup/database';
import { freshEmail } from '../setup/fixtures';

const prisma = testPrisma();
beforeEach(() => truncateAll(prisma));
afterAll(() => prisma.$disconnect());

const BOUND = `${REQUEST_LOCK_TIMEOUT_MS}ms`;
const lockTimeout = async (rows: Promise<{ lock_timeout: string }[]>) =>
  (await rows)[0]!.lock_timeout;

/** Holds a user's row FOR UPDATE from another transaction until `free` is called. */
async function holdUser() {
  const { id } = await prisma.user.create({ data: { email: freshEmail() }, select: { id: true } });
  let free: () => void = () => undefined;
  const freed = new Promise<void>((resolve) => (free = resolve));
  const holder = prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
      await freed;
    },
    { timeout: 15_000 },
  );
  await new Promise((resolve) => setTimeout(resolve, 100)); // the holder has its lock
  return { id, release: async () => (free(), holder) };
}

const touch = (id: string) =>
  prisma.$transaction(
    (tx) => tx.$executeRaw`UPDATE users SET updated_at = now() WHERE id = ${id}::uuid`,
  );

describe('the request lock bound', () => {
  it('is set on a transaction opened in a gRPC call, interactive or batch, and not outside one', async () => {
    const show = () => prisma.$queryRaw<{ lock_timeout: string }[]>`SHOW lock_timeout`;
    // Two operations: Prisma runs a batch of one as a plain statement, with no transaction at all.
    await inGrpcCall(async () => {
      expect(await lockTimeout(prisma.$transaction((tx) => tx.$queryRaw`SHOW lock_timeout`))).toBe(
        BOUND,
      );
      const [batched] = await prisma.$transaction([show(), prisma.$queryRaw`SELECT 1`]);
      expect(batched[0]!.lock_timeout).toBe(BOUND);
    });
    expect(await lockTimeout(prisma.$transaction((tx) => tx.$queryRaw`SHOW lock_timeout`))).toBe(
      '0',
    );
    const [batched] = await prisma.$transaction([show(), prisma.$queryRaw`SELECT 1`]);
    expect(batched[0]!.lock_timeout).toBe('0');
  });

  it('leaves an asked-for isolation level in place', async () => {
    await inGrpcCall(async () => {
      const [timeout, isolation] = await prisma.$transaction(
        async (tx) => [
          await lockTimeout(tx.$queryRaw`SHOW lock_timeout`),
          (await tx.$queryRaw<{ transaction_isolation: string }[]>`SHOW transaction_isolation`)[0]!
            .transaction_isolation,
        ],
        { isolationLevel: 'Serializable' },
      );
      expect(timeout).toBe(BOUND);
      expect(isolation).toBe('serializable');
    });
  });

  it('gives up on a held row inside a call, committing nothing, and a retry works once it is free', async () => {
    const { id, release } = await holdUser();
    const before = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    const started = performance.now();
    const error: unknown = await inGrpcCall(() => touch(id)).catch((caught: unknown) => caught);
    expect(isLockTimeout(error)).toBe(true);
    // The bound took effect: the row is held until after this line, so waiting for its release
    // cannot pass. Not the gateway's deadline: on a loaded host the call's other work can pass it,
    // and a 503 then still commits nothing.
    expect(performance.now() - started).toBeLessThan(REQUEST_LOCK_TIMEOUT_MS + 1_000);
    await release();
    const after = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    expect(after.updatedAt).toEqual(before.updatedAt);
    await expect(inGrpcCall(() => touch(id))).resolves.toBe(1);
  });

  it('gives up on a held row with a lone write inside a call, writing nothing', async () => {
    const { id, release } = await holdUser();
    const before = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    const started = performance.now();
    // Awaited inside the call, as a handler does: a Prisma query only runs once awaited.
    const error: unknown = await inGrpcCall(
      async () =>
        await prisma.$executeRaw`UPDATE users SET updated_at = now() WHERE id = ${id}::uuid`,
    ).catch((caught: unknown) => caught);
    expect(isLockTimeout(error)).toBe(true);
    expect(performance.now() - started).toBeGreaterThan(REQUEST_LOCK_TIMEOUT_MS - 100);
    expect(performance.now() - started).toBeLessThan(REQUEST_LOCK_TIMEOUT_MS + 1_000);
    await release();
    const after = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: { updatedAt: true },
    });
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it('takes the bound off a connection a call used before a job’s statement runs on it', async () => {
    type Session = { pid: number; lock_timeout: string }[];
    const session = () =>
      prisma.$queryRaw<Session>`SELECT pg_backend_pid() AS pid, current_setting('lock_timeout') AS lock_timeout`;
    const [inCall] = await inGrpcCall(async () => await session());
    expect(inCall!.lock_timeout).toBe(BOUND);
    // The pool hands back the connection released last, so the job's statement meets the same one.
    const [job] = await session();
    expect(job!.pid).toBe(inCall!.pid);
    expect(job!.lock_timeout).toBe('0');
  });

  it('lets a transaction outside any call — a job’s — wait until the row is free', async () => {
    const { id, release } = await holdUser();
    const started = performance.now();
    const waiting = touch(id);
    setTimeout(() => void release(), 2_500);
    await expect(waiting).resolves.toBe(1);
    expect(performance.now() - started).toBeGreaterThan(2_000);
  });
});
