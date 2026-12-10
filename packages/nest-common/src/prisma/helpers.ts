/**
 * True for Prisma's unique-constraint violation (`P2002`). The index is the enforcement; a
 * pre-check is only the error message (conventions §8.5).
 */
export function isUniqueConstraintViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

/** `\`, `%` and `_` taken literally by `ILIKE … ESCAPE '\'`. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** A value Prisma accepts for a JSONB column. */
export type JsonInput = string | number | boolean | { [key: string]: JsonInput } | JsonInput[];

/** The `outbox_events` row `OutboxService.add` writes (rdm-spec §2.10). */
export interface OutboxEventCreateData {
  id: string;
  subject: string;
  payload: JsonInput;
  aggregateId: string;
  traceParent: string | null;
}

/**
 * The part of a service's `Prisma.TransactionClient` the outbox needs. Structural, because each
 * service generates its own client and nest-common can import none of them.
 */
export interface OutboxTx {
  outboxEvent: {
    create(args: { data: OutboxEventCreateData; select: { id: true } }): PromiseLike<unknown>;
  };
}

/** An `OutboxTx` that can also insert many rows in one statement. */
export interface OutboxBatchTx extends OutboxTx {
  outboxEvent: OutboxTx['outboxEvent'] & {
    createMany(args: { data: OutboxEventCreateData[] }): PromiseLike<unknown>;
  };
}

/** Raw-SQL access used by the relay and the job recorder — physical column names only. */
export interface RawSqlTx {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): PromiseLike<T>;
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): PromiseLike<number>;
}

/** The part of a service's `PrismaService` the relay needs. */
export interface RelayDb extends RawSqlTx {
  $transaction<R>(
    fn: (tx: RawSqlTx) => Promise<R>,
    options?: { maxWait?: number; timeout?: number },
  ): Promise<R>;
}

/**
 * The `pg` pool every service's Prisma adapter opens (architecture §12). Its connections stay
 * open: `pg` closes an idle one after 10 s by default, and the next query then opens a new one —
 * a name lookup and a handshake inside a call that has 2 s to answer, which a loaded host can
 * outlast. Keep-alive finds a connection the network dropped. At most `max` (10) per service.
 */
export const PG_POOL_OPTIONS = { idleTimeoutMillis: 0, keepAlive: true } as const;

/**
 * How long a statement in a request's transaction may wait on another transaction's lock: under
 * the gateway's 2 s deadline (`DEFAULT_GRPC_DEADLINE_MS`), so a call blocked by a lock fails and
 * rolls back while its caller still waits, instead of committing after the caller gave up.
 */
export const REQUEST_LOCK_TIMEOUT_MS = 1_500;

/** Bounds the current transaction's lock waits by `REQUEST_LOCK_TIMEOUT_MS`; its first statement. */
export async function boundLockWaits(tx: RawSqlTx): Promise<void> {
  await tx.$queryRaw`SELECT set_config('lock_timeout', ${`${REQUEST_LOCK_TIMEOUT_MS}ms`}, true)`;
}

/** True for Postgres's `lock_not_available` (55P03): a statement gave up waiting on a lock. */
export function isLockTimeout(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { meta, message } = error as { meta?: unknown; message?: unknown };
  const cause = (
    meta as { driverAdapterError?: { cause?: { originalCode?: unknown } } } | undefined
  )?.driverAdapterError?.cause;
  return (
    cause?.originalCode === '55P03' ||
    (typeof message === 'string' && message.includes('canceling statement due to lock timeout'))
  );
}
