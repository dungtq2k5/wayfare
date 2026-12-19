import { Logger } from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import pg from 'pg';
import { firstValueFrom, from, Observable, of, throwError } from 'rxjs';
import { RpcException } from '@nestjs/microservices';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fillPools,
  inGrpcCall,
  SLOW_CALL_MS,
  SlowCallInterceptor,
  StallSampler,
  TimedPool,
  timedPool,
} from './slow-calls';

class PlaceQueries {
  getPlaceByCode(): void {}
}

const rpc = (type = 'rpc') =>
  ({
    getType: () => type,
    getClass: () => PlaceQueries,
    getHandler: () => PlaceQueries.prototype.getPlaceByCode,
  }) as unknown as ExecutionContext;

/** A handler that takes `ms` by the clock the interceptor reads. */
function taking(ms: number): CallHandler {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return {
    handle: () => {
      now += ms;
      return of('answer');
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe('SlowCallInterceptor', () => {
  it('says where a slow gRPC call spent its time', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const answer = await firstValueFrom(
      new SlowCallInterceptor().intercept(rpc(), taking(SLOW_CALL_MS + 500)),
    );
    expect(answer).toBe('answer');
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'PlaceQueries.getPlaceByCode',
        totalMs: 1_500,
        poolWaitMs: 0,
        queryMs: 0,
        otherMs: 1_500,
        outcome: 'answered',
        // Off unless main.ts asks: no timers in a test or a script.
        loopMaxMs: null,
        poolMaxMs: null,
      }),
      'slow call: PlaceQueries.getPlaceByCode answered after 1500 ms',
    );
  });

  it('reports a call its caller cancelled, when it gives up', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const never = new SlowCallInterceptor()
      .intercept(rpc(), { handle: () => new Observable(() => undefined) })
      .subscribe();
    now = 2_000;
    never.unsubscribe();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'cancelled', totalMs: 2_000 }),
      'slow call: PlaceQueries.getPlaceByCode cancelled after 2000 ms',
    );
  });

  it('is quiet for a quick call, and for anything but gRPC', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await firstValueFrom(new SlowCallInterceptor().intercept(rpc(), taking(SLOW_CALL_MS - 1)));
    await firstValueFrom(new SlowCallInterceptor().intercept(rpc('http'), taking(5_000)));
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('StallSampler', () => {
  it('reports the worst loop delay and pool wait inside the call’s window, a waiting probe included', () => {
    const stalls = new StallSampler();
    stalls.noteSecond(1_000, 30);
    stalls.noteSecond(2_000, 1_900); // the second 1 000–2 000, inside a call from 1 500
    stalls.noteSecond(9_000, 4_000); // long after it
    stalls.noteProbe(1_000, 2);
    stalls.noteProbe(2_000, 600);
    expect(stalls.over(1_500, 3_500, 10)).toEqual({ loopMaxMs: 1_900, poolMaxMs: 600 });
    expect(stalls.over(3_100, 3_500, 10)).toEqual({ loopMaxMs: 10, poolMaxMs: 0 });
    stalls.probePending(3_000);
    expect(stalls.isProbing).toBe(true);
    expect(stalls.over(3_100, 3_500, 0).poolMaxMs).toBe(500);
  });
});

describe('SlowCallInterceptor with sampling', () => {
  it('names a blocked event loop as the stall’s cause', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const blocking: CallHandler = {
      handle: () =>
        new Observable((subscriber) => {
          const until = Date.now() + SLOW_CALL_MS + 200;
          while (Date.now() < until) {
            // a synchronous stall
          }
          setTimeout(() => {
            subscriber.next('answer');
            subscriber.complete();
          }, 50);
        }),
    };
    // Sampling starts at boot in a service; here it gets a moment to run before the stall.
    const interceptor = new SlowCallInterceptor({ sampleStalls: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    await firstValueFrom(interceptor.intercept(rpc(), blocking));
    const [fields] = warn.mock.calls[0] as [{ loopMaxMs: number; poolMaxMs: number }];
    expect(fields.loopMaxMs).toBeGreaterThanOrEqual(1_000);
    expect(fields.poolMaxMs).toBeGreaterThanOrEqual(0);
  });
});

describe('TimedPool', () => {
  /** pg's own pool, answering at once: a query takes 300 ms, a connection 200 ms (100 by callback). */
  function fakePg() {
    const clock = { now: 0 };
    vi.spyOn(performance, 'now').mockImplementation(() => clock.now);
    const release = vi.fn();
    /** A transaction's statement: it waits until `unblock` is called, as one behind a lock does. */
    let unblock: () => void = () => undefined;
    const client = {
      release,
      // The session's lock bound, set at checkout, answers at once.
      query: (text: unknown) =>
        typeof text === 'string' && /^(SET|RESET) lock_timeout/.test(text)
          ? Promise.resolve({})
          : new Promise((resolve) => {
              unblock = () => resolve({ rows: [] });
            }),
    } as unknown as pg.PoolClient;
    const query = (...args: unknown[]): unknown => {
      if (typeof args.at(-1) === 'function') return undefined;
      return new Promise((resolve) =>
        setTimeout(() => {
          clock.now += 300;
          resolve({ rows: [] });
        }, 0),
      );
    };
    vi.spyOn(pg.Pool.prototype, 'query').mockImplementation(query);
    const connect = vi.spyOn(pg.Pool.prototype, 'connect').mockImplementation(((
      callback?: (error: undefined, client: pg.PoolClient, done: () => void) => void,
    ) => {
      if (callback !== undefined) {
        clock.now += 100;
        callback(undefined, client, () => undefined);
        return undefined;
      }
      clock.now += 200;
      return Promise.resolve(client);
    }) as never);
    return { clock, release, connect, client, unblock: () => unblock() };
  }

  it('charges a slow call with its connection waits and its query time', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { clock } = fakePg();
    const pool = new TimedPool({ max: 1 });
    const handler: CallHandler = {
      handle: () =>
        from(
          (async () => {
            await pool.query('SELECT 1');
            await pool.connect();
            await new Promise<void>((resolve) => pool.connect(() => resolve()));
            clock.now += SLOW_CALL_MS;
            return 'answer';
          })(),
        ),
    };
    expect(await firstValueFrom(new SlowCallInterceptor().intercept(rpc(), handler))).toBe(
      'answer',
    );
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        poolWaitMs: 300,
        queryMs: 300,
        queries: 1,
        otherMs: SLOW_CALL_MS,
        txMs: 0,
        inFlight: { waiting: 0, querying: 0, inTransaction: 0 },
      }),
      expect.any(String),
    );
  });

  it('says when the time went to a transaction statement still waiting, as one behind a lock does', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { clock, unblock } = fakePg();
    const pool = new TimedPool({ max: 1 });
    const handler: CallHandler = {
      handle: () =>
        from(
          (async () => {
            const client = await pool.connect(); // 200 ms
            await client.query('UPDATE sessions SET rotated_at = now()'); // blocked
            return 'answer';
          })(),
        ),
    };
    const subscription = new SlowCallInterceptor().intercept(rpc(), handler).subscribe();
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        clock.now += 1_800; // the caller gives up at its deadline, the statement still waiting
        subscription.unsubscribe();
        expect(warn).toHaveBeenCalledWith(
          expect.objectContaining({
            outcome: 'cancelled',
            totalMs: 2_000,
            poolWaitMs: 200,
            queryMs: 0,
            txMs: 1_800,
            otherMs: 0,
            inFlight: { waiting: 0, querying: 0, inTransaction: 1 },
          }),
          expect.any(String),
        );
        unblock();
        resolve();
      }, 0);
    });
  });

  it('hands a released client back without its timing', async () => {
    const { client } = fakePg();
    const original = client.query;
    const pool = new TimedPool({ max: 1 });
    const handler: CallHandler = {
      handle: () =>
        from(
          (async () => {
            const taken = await pool.connect();
            expect(taken.query).not.toBe(original);
            taken.release();
            return 'answer';
          })(),
        ),
    };
    await firstValueFrom(new SlowCallInterceptor().intercept(rpc(), handler));
    expect(client.query).toBe(original);
  });

  it('charges nothing outside a gRPC call, and hands a callback query back as pg answers it', async () => {
    fakePg();
    const pool = timedPool('postgres://unused@localhost/none');
    await expect(pool.query('SELECT 1')).resolves.toEqual({ rows: [] });
    expect(pool.query('SELECT 1', () => undefined)).toBeUndefined();
    await expect(pool.connect()).resolves.toBeDefined();
  });

  it('fills every pool with all the connections it may hold, handing them back idle', async () => {
    const { release, connect } = fakePg();
    new TimedPool({ max: 3 });
    await fillPools();
    expect(connect.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(release).toHaveBeenCalledTimes(connect.mock.calls.length);
  });
});

describe('the request lock bound', () => {
  it('answers a statement that gave up on a lock as UPSTREAM_UNAVAILABLE', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const lockTimeout = Object.assign(new Error('canceling statement due to lock timeout'), {
      meta: { driverAdapterError: { cause: { originalCode: '55P03' } } },
    });
    const error: unknown = await firstValueFrom(
      new SlowCallInterceptor().intercept(rpc(), { handle: () => throwError(() => lockTimeout) }),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RpcException);
    const { metadata } = (error as RpcException).getError() as {
      metadata: { get(key: string): unknown[] };
    };
    expect(metadata.get('wf-error-code')).toEqual(['UPSTREAM_UNAVAILABLE']);

    const other = new Error('something else');
    await expect(
      firstValueFrom(
        new SlowCallInterceptor().intercept(rpc(), { handle: () => throwError(() => other) }),
      ),
    ).rejects.toBe(other);
  });

  it('bounds a transaction a streamed handler opens later, as a live stream publishes', async () => {
    const sent: string[] = [];
    const client = {
      release: vi.fn(),
      query: (query: string | { text: string }) => {
        sent.push(typeof query === 'string' ? query : query.text);
        return Promise.resolve({ rows: [] });
      },
    } as unknown as pg.PoolClient;
    vi.spyOn(pg.Pool.prototype, 'connect').mockImplementation((() =>
      Promise.resolve(client)) as never);
    const pool = new TimedPool({ max: 1 });
    const streamed: CallHandler = {
      handle: () =>
        new Observable((subscriber) => {
          // Later, on another turn of the loop: the stream's own work, as tts-stream's publish.
          setTimeout(() => {
            void (async () => {
              const taken = await pool.connect();
              await taken.query({ text: 'BEGIN' } as pg.QueryConfig);
              taken.release();
              subscriber.next('chunk');
              subscriber.complete();
            })();
          }, 10);
        }),
    };
    await firstValueFrom(new SlowCallInterceptor().intercept(rpc(), streamed));
    expect(sent).toEqual([
      "SET lock_timeout = '1500ms'",
      'BEGIN',
      "SET LOCAL lock_timeout = '1500ms'",
    ]);

    sent.length = 0;
    const outside = await pool.connect();
    await outside.query({ text: 'BEGIN' } as pg.QueryConfig);
    // No call, no bound: the session's bound comes off before a job's transaction waits.
    expect(sent).toEqual(['RESET lock_timeout', 'BEGIN']);
    sent.length = 0;
    await pool.connect();
    expect(sent).toEqual([]); // already off: no round trip
  });

  it('bounds the session of a connection a call takes, once, and lets one it failed on go', async () => {
    const sent: string[] = [];
    let fail = false;
    const release = vi.fn();
    const client = {
      release,
      query: (query: string) => {
        sent.push(query);
        return fail ? Promise.reject(new Error('connection lost')) : Promise.resolve({});
      },
    } as unknown as pg.PoolClient;
    vi.spyOn(pg.Pool.prototype, 'connect').mockImplementation(((
      callback: (error: undefined, client: pg.PoolClient, done: () => void) => void,
    ) => callback(undefined, client, () => undefined)) as never);
    const pool = new TimedPool({ max: 1 });
    const take = () =>
      new Promise<unknown>((resolve) => {
        pool.connect((error, taken) => resolve(error ?? taken));
      });

    await inGrpcCall(async () => {
      expect(await take()).toBe(client);
      expect(await take()).toBe(client);
    });
    expect(sent).toEqual(["SET lock_timeout = '1500ms'"]);

    fail = true;
    const error = await take();
    expect(error).toEqual(new Error('connection lost'));
    expect(release).toHaveBeenCalledWith(error);
  });
});
