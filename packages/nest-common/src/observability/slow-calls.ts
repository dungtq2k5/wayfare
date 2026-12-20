import { AsyncLocalStorage } from 'node:async_hooks';
import { pbkdf2 } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Injectable, Logger } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { trace } from '@opentelemetry/api';
import pg from 'pg';
import { Observable } from 'rxjs';
import { rpcError } from '../errors/rpc-error';
import { isLockTimeout, PG_POOL_OPTIONS, REQUEST_LOCK_TIMEOUT_MS } from '../prisma/helpers';

/** A gRPC call slower than this logs where its time went. */
export const SLOW_CALL_MS = 1_000;

/**
 * One gRPC call's database time, summed as it runs (parallel queries each count in full), with the
 * waits and statements still running: a call the gateway cancelled at its deadline is reported
 * then. Plain queries (`pool.query`) and the statements of a transaction (on a client the call took
 * with `pool.connect()`) are counted apart: a statement waiting on another transaction's lock is
 * transaction time, still in flight.
 */
interface CallTimes {
  waitMs: number;
  queryMs: number;
  queries: number;
  txMs: number;
  txStatements: number;
  readonly waiting: Set<number>;
  readonly querying: Set<number>;
  readonly inTransaction: Set<number>;
}

const newTimes = (): CallTimes => ({
  waitMs: 0,
  queryMs: 0,
  queries: 0,
  txMs: 0,
  txStatements: 0,
  waiting: new Set(),
  querying: new Set(),
  inTransaction: new Set(),
});

/**
 * Times every statement `client` runs for the call that took it, until it is released: Prisma runs
 * a transaction's statements on the client `pool.connect()` handed it. Only the promise form, the
 * adapter's, is timed.
 */
/** The statement Prisma's pg adapter opens every transaction with, on the client it checked out. */
const isBegin = (args: unknown[]): boolean => {
  const [query] = args;
  const text = typeof query === 'string' ? query : (query as { text?: unknown } | undefined)?.text;
  return typeof text === 'string' && text.trim().toUpperCase() === 'BEGIN';
};

/**
 * Bounds the lock waits of every transaction opened while serving a gRPC call: under the caller's
 * deadline, a statement waiting on another transaction's lock fails, the transaction rolls back,
 * and the call answers `UPSTREAM_UNAVAILABLE`, instead of committing after its caller gave up.
 * Jobs, consumers and boot code run outside any call and wait as long as they need.
 *
 * It rests on how @prisma/adapter-pg opens a transaction (`BEGIN` on the client it took from this
 * pool, interactive and batch alike); the lock-bound integration spec, which asks the transaction
 * for its `lock_timeout` through a real Prisma client, fails if that changes.
 *
 * A statement outside a transaction — a single autocommit write, or a `$transaction` batch of one
 * operation, which Prisma runs as a plain statement with no `BEGIN` — is bound by the session
 * (`bindSession`).
 */
const LOCK_BOUND = `SET LOCAL lock_timeout = '${REQUEST_LOCK_TIMEOUT_MS}ms'`;

/** Connections whose session carries the request lock bound. */
const sessionBound = new WeakSet<pg.PoolClient>();

/**
 * Gives a connection's session the request lock bound while a gRPC call holds it, and takes it
 * off before anything else does: a lone statement in a call then gives up on a lock after
 * `REQUEST_LOCK_TIMEOUT_MS` like a transaction's, while a job, a consumer or boot code still waits
 * as long as it must. The mark sticks to the connection, so a round trip is paid only when a
 * connection passes between a call and the rest. Runs at checkout, outside any transaction.
 */
async function bindSession(client: pg.PoolClient, inCall: boolean): Promise<void> {
  if (inCall === sessionBound.has(client)) return;
  if (inCall) {
    await client.query(`SET lock_timeout = '${REQUEST_LOCK_TIMEOUT_MS}ms'`);
    sessionBound.add(client);
  } else {
    await client.query('RESET lock_timeout');
    sessionBound.delete(client);
  }
}

/** `bindSession`, releasing a connection it failed on: a session in an unknown state goes. */
async function checkedOut(client: pg.PoolClient, inCall: boolean): Promise<pg.PoolClient> {
  try {
    await bindSession(client, inCall);
    return client;
  } catch (error) {
    client.release(error as Error);
    throw error;
  }
}

function timeStatements(client: pg.PoolClient, times: CallTimes): pg.PoolClient {
  const query = client.query.bind(client) as (...args: unknown[]) => unknown;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- put back on the same client on release, never called detached
  const original = client.query;
  const release = client.release.bind(client);
  client.query = ((...args: unknown[]) => {
    const sent = query(...args);
    const result =
      sent instanceof Promise && isBegin(args)
        ? sent.then((answer: unknown) => (query(LOCK_BOUND) as Promise<unknown>).then(() => answer))
        : sent;
    if (!(result instanceof Promise)) return result;
    const started = performance.now();
    times.inTransaction.add(started);
    return result.finally(() => {
      times.inTransaction.delete(started);
      times.txStatements += 1;
      times.txMs += performance.now() - started;
    });
  }) as pg.PoolClient['query'];
  client.release = (...args: Parameters<pg.PoolClient['release']>) => {
    client.query = original;
    client.release = release;
    release(...args);
  };
  return client;
}

/** The time spent so far by what started at `starts`. */
const sinceEach = (starts: ReadonlySet<number>, now: number): number =>
  [...starts].reduce((sum, start) => sum + now - start, 0);

const calls = new AsyncLocalStorage<CallTimes>();
const pools = new Set<TimedPool>();

/**
 * A `pg` pool that charges the gRPC call it serves with the time spent waiting for a connection
 * and the time its queries took. Prisma's adapter runs plain queries through `pool.query` and
 * transactions on `pool.connect()`'s client, so waits are counted for both and query time for
 * the plain ones.
 */
export class TimedPool extends pg.Pool {
  constructor(config: pg.PoolConfig) {
    super(config);
    pools.add(this);
    // `pool.query`, wrapped rather than overridden (its overloads): only the promise form — the
    // adapter's — is timed; waiting inside it is the connection's, already charged.
    const query = this.query.bind(this) as (...args: unknown[]) => unknown;
    this.query = ((...args: unknown[]) => {
      const times = calls.getStore();
      const result = query(...args);
      if (times === undefined || !(result instanceof Promise)) return result;
      const started = performance.now();
      const waitedBefore = times.waitMs;
      times.querying.add(started);
      return result.finally(() => {
        times.querying.delete(started);
        times.queries += 1;
        times.queryMs += performance.now() - started - (times.waitMs - waitedBefore);
      });
    }) as pg.Pool['query'];
  }

  override connect(): Promise<pg.PoolClient>;
  override connect(
    callback: (
      error: Error | undefined,
      client: pg.PoolClient | undefined,
      done: () => void,
    ) => void,
  ): void;
  override connect(
    callback?: (
      error: Error | undefined,
      client: pg.PoolClient | undefined,
      done: () => void,
    ) => void,
  ): Promise<pg.PoolClient> | void {
    const times = calls.getStore();
    const started = performance.now();
    times?.waiting.add(started);
    const charge = () => {
      if (times === undefined) return;
      times.waiting.delete(started);
      times.waitMs += performance.now() - started;
    };
    const inCall = times !== undefined;
    if (callback !== undefined) {
      super.connect((error, client, done) => {
        charge();
        if (error !== undefined || client === undefined) {
          callback(error, client, done);
          return;
        }
        checkedOut(client, inCall).then(
          (ready) =>
            callback(undefined, times === undefined ? ready : timeStatements(ready, times), done),
          (failed: unknown) => callback(failed as Error, undefined, done),
        );
      });
      return;
    }
    return super
      .connect()
      .finally(charge)
      .then((client) => checkedOut(client, inCall))
      .then((client) => (times === undefined ? client : timeStatements(client, times)));
  }

  /**
   * Opens every connection the pool may hold (`max`), then hands them back idle. Opening one costs
   * a name lookup and the password's hash on libuv's thread pool, which an image job can hold for
   * seconds: a call that had to open one waited past the gateway's 2 s deadline. Idle connections
   * are never closed (`PG_POOL_OPTIONS`), so after this a call only takes one.
   */
  async fill(): Promise<void> {
    const max = this.options.max ?? 10;
    const opened = await Promise.all(Array.from({ length: max }, () => super.connect()));
    for (const client of opened) client.release();
  }
}

/**
 * Runs `fn` as if serving a gRPC call: its transactions get the request lock bound and its time is
 * counted, as under `SlowCallInterceptor`. For specs that call a service directly. A Prisma query
 * runs only once awaited: await it inside `fn`, as a handler does, or it runs outside the call.
 */
export function inGrpcCall<T>(fn: () => T): T {
  return calls.run(newTimes(), fn);
}

/** Fills every timed pool in the process (`TimedPool.fill`). */
export async function fillPools(): Promise<void> {
  await Promise.all([...pools].map((pool) => pool.fill()));
}

/** A service's Prisma pool, timed: `new PrismaPg(timedPool(url), { disposeExternalPool: true })`. */
export function timedPool(connectionString: string): TimedPool {
  return new TimedPool({ connectionString, ...PG_POOL_OPTIONS });
}

/** A slow call's window as the stall sampler saw it: `null` where sampling is off. */
interface StallWindow {
  readonly loopMaxMs: number | null;
  readonly poolMaxMs: number | null;
}

/**
 * Once a second, the event loop's worst delay over that second and how long a trivial task waited
 * for libuv's thread pool (a one-iteration pbkdf2: the pool argon2, name lookups and zlib share),
 * kept for a minute. A slow call then says whether, while it ran, the loop was blocked, the pool
 * was busy, or neither. A probe still waiting counts as long as it has waited. The pool is probed
 * once a second, so `poolMaxMs` is a lower bound on the queue a call met, not its whole wait.
 */
export class StallSampler {
  private readonly seconds: { at: number; loopMaxMs: number }[] = [];
  private readonly probes: { at: number; ms: number }[] = [];
  private probeSince: number | null = null;

  /** One second's worst loop delay, ending at `at`. */
  noteSecond(at: number, loopMaxMs: number): void {
    this.seconds.push({ at, loopMaxMs });
    this.trim(this.seconds, at);
  }

  /** A pool probe sent at `at` that came back after `ms`. */
  noteProbe(at: number, ms: number): void {
    this.probes.push({ at, ms });
    this.trim(this.probes, at);
  }

  /** Whether a probe is out: the next waits for it rather than queue behind it. */
  get isProbing(): boolean {
    return this.probeSince !== null;
  }

  /** A probe sent at `at` and not back yet (`null` once it is). */
  probePending(at: number | null): void {
    this.probeSince = at;
  }

  /** The worst of each over `[from, to]`; `currentLoopMs` is the loop's worst since the last second. */
  over(from: number, to: number, currentLoopMs: number): StallWindow {
    const loops = this.seconds
      .filter((s) => s.at >= from && s.at - 1_000 <= to)
      .map((s) => s.loopMaxMs);
    const pools = this.probes.filter((p) => p.at + p.ms >= from && p.at <= to).map((p) => p.ms);
    if (this.probeSince !== null && this.probeSince <= to) pools.push(to - this.probeSince);
    return {
      loopMaxMs: Math.round(Math.max(currentLoopMs, ...loops, 0)),
      poolMaxMs: Math.round(Math.max(...pools, 0)),
    };
  }

  private trim(list: { at: number }[], now: number): void {
    while (list.length > 0 && list[0]!.at < now - 60_000) list.shift();
  }
}

/** The process's sampler and the loop's worst delay since its last second. */
interface Sampling {
  readonly stalls: StallSampler;
  currentLoopMs(): number;
}

/** Started by the first interceptor asked to sample; one per process. */
let sampler: Sampling | null = null;

function startSampling(): Sampling {
  if (sampler !== null) return sampler;
  const stalls = new StallSampler();
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const currentLoopMs = () => (loop.count > 0 ? loop.max / 1e6 : 0);
  setInterval(() => {
    const at = performance.now();
    stalls.noteSecond(at, currentLoopMs());
    loop.reset();
    if (stalls.isProbing) return;
    stalls.probePending(at);
    pbkdf2('', '', 1, 1, 'sha256', () => {
      stalls.probePending(null);
      stalls.noteProbe(at, performance.now() - at);
    });
  }, 1_000).unref();
  sampler = { stalls, currentLoopMs };
  return sampler;
}

/** Starts the process's stall sampler, if it isn't yet: a caller's line then reads `loopMaxSince`. */
export function sampleStalls(): void {
  startSampling();
}

/** The event loop's worst delay from `from` (`performance.now()`) until now, from the one sampler. */
export function loopMaxSince(from: number): number {
  const sampling = startSampling();
  return sampling.stalls.over(from, performance.now(), sampling.currentLoopMs()).loopMaxMs ?? 0;
}

type Outcome = 'answered' | 'failed' | 'cancelled';

/**
 * Every gRPC call slower than `SLOW_CALL_MS` logs one warning: its method, its trace, how it ended
 * (answered, failed, or cancelled by the caller — the gateway at its deadline), and where the time
 * went — waiting for a database connection, in plain queries, in a transaction's statements, the
 * rest — with what was still in flight
 * and each pool's waiting, total and idle counts at that moment; and, where sampling is on, the event
 * loop's worst delay and libuv's pool's worst wait while it ran. For a stall to name its cause.
 * Set on the app before the gRPC microservice connects, with `inheritAppConfig`: a microservice
 * registers its handlers as it connects, and ignores a global interceptor set on it later.
 */
@Injectable()
export class SlowCallInterceptor implements NestInterceptor {
  private readonly logger = new Logger('SlowCall');
  private readonly sampling: Sampling | null;

  /** `sampleStalls`: also report the loop's and the pool's worst while the call ran (main.ts only). */
  constructor(options: { readonly sampleStalls?: boolean } = {}) {
    this.sampling = options.sampleStalls === true ? startSampling() : null;
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'rpc') return next.handle();
    const method = `${context.getClass().name}.${context.getHandler().name}`;
    const traceId = trace.getActiveSpan()?.spanContext().traceId ?? null;
    const times = newTimes();
    const started = performance.now();
    let reported = false;
    const report = (outcome: Outcome) => {
      if (reported) return;
      reported = true;
      const now = performance.now();
      const totalMs = now - started;
      if (totalMs < SLOW_CALL_MS) return;
      const stall: StallWindow =
        this.sampling === null
          ? { loopMaxMs: null, poolMaxMs: null }
          : this.sampling.stalls.over(started, now, this.sampling.currentLoopMs());
      const waitMs = times.waitMs + sinceEach(times.waiting, now);
      const queryMs = times.queryMs + sinceEach(times.querying, now);
      const txMs = times.txMs + sinceEach(times.inTransaction, now);
      this.logger.warn(
        {
          method,
          traceId,
          outcome,
          totalMs: Math.round(totalMs),
          poolWaitMs: Math.round(waitMs),
          queryMs: Math.round(queryMs),
          queries: times.queries,
          txMs: Math.round(txMs),
          txStatements: times.txStatements,
          inFlight: {
            waiting: times.waiting.size,
            querying: times.querying.size,
            inTransaction: times.inTransaction.size,
          },
          otherMs: Math.round(Math.max(0, totalMs - waitMs - queryMs - txMs)),
          loopMaxMs: stall.loopMaxMs,
          poolMaxMs: stall.poolMaxMs,
          pools: [...pools].map((pool) => ({
            waiting: pool.waitingCount,
            total: pool.totalCount,
            idle: pool.idleCount,
          })),
        },
        `slow call: ${method} ${outcome} after ${Math.round(totalMs)} ms`,
      );
    };
    return new Observable((subscriber) => {
      const inner = calls.run(times, () =>
        next.handle().subscribe({
          next: (value) => subscriber.next(value),
          error: (error: unknown) => {
            report('failed');
            // A statement gave up on a lock (the bound above): retryable, and nothing committed.
            subscriber.error(isLockTimeout(error) ? rpcError('UPSTREAM_UNAVAILABLE') : error);
          },
          complete: () => {
            report('answered');
            subscriber.complete();
          },
        }),
      );
      // Unsubscribed before an answer: the caller gave up, at its deadline or by cancelling.
      return () => {
        report('cancelled');
        inner.unsubscribe();
      };
    });
  }
}
