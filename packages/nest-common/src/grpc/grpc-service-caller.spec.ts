import {
  connectivityState as ConnectivityState,
  credentials,
  makeGenericClientConstructor,
  Metadata,
  Server,
  ServerCredentials,
  status,
} from '@grpc/grpc-js';
import type { CallOptions, Client, ServiceDefinition, ServiceError } from '@grpc/grpc-js';
import { Logger } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { newId } from '@wayfare/contracts';
import { Observable, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unpackCallerContext } from './caller-context';
import { BaseGrpcClient } from './base-grpc.client';
import { DEFAULT_GRPC_DEADLINE_MS, GrpcServiceCaller } from './grpc-service-caller';

interface EchoService {
  echo(request: { value: string }, metadata?: Metadata): Observable<{ value: string }>;
}

const caller = () =>
  ({ kind: 'device', deviceId, origin: { ip: '203.0.113.1', userAgent: null } }) as const;

/** The caller under test, with the one-method surface the cases use. */
class EchoClient {
  private readonly echoCaller: GrpcServiceCaller<EchoService>;

  constructor(grpc: ClientGrpc) {
    this.echoCaller = new GrpcServiceCaller<EchoService>(grpc, 'EchoService');
  }

  onModuleInit(): void {
    this.echoCaller.init();
  }

  echo(value: string) {
    return this.echoCaller.call('echo', { value }, caller());
  }
}

/** A single-stub client, which only delegates. */
class LegacyEchoClient extends BaseGrpcClient<EchoService> {
  constructor(grpc: ClientGrpc) {
    super(grpc, 'EchoService');
  }

  echo(value: string) {
    return this.call('echo', { value }, caller());
  }
}

const deviceId = newId();

function grpcError(code: status): Error {
  return Object.assign(new Error('x'), {
    code,
    details: 'Deadline exceeded',
    metadata: new Metadata(),
  });
}

function fakeGrpc(
  implementation: (
    request: { value: string },
    metadata: Metadata,
    options: { deadline: number },
  ) => Observable<{ value: string }>,
  channelState: number,
): ClientGrpc {
  return {
    getService: () => ({ echo: implementation }) as never,
    getClientByServiceName: () =>
      ({
        getChannel: () => ({
          getConnectivityState: () => channelState,
          watchConnectivityState: () => undefined,
        }),
      }) as never,
  } as ClientGrpc;
}

/** A channel whose state the test moves, as grpc-js would, recording each ask to connect. */
class FakeChannel {
  connects = 0;
  private watcher: (() => void) | null = null;

  constructor(private state: ConnectivityState) {}

  getConnectivityState(tryToConnect: boolean): ConnectivityState {
    if (tryToConnect && this.state === ConnectivityState.IDLE) {
      this.connects += 1;
      this.state = ConnectivityState.CONNECTING;
    }
    return this.state;
  }

  watchConnectivityState(
    _current: ConnectivityState,
    deadline: number,
    callback: () => void,
  ): void {
    expect(deadline).toBe(Infinity);
    this.watcher = callback;
  }

  moveTo(state: ConnectivityState): void {
    this.state = state;
    const watcher = this.watcher;
    this.watcher = null;
    watcher?.();
  }
}

const withChannel = (channel: FakeChannel): ClientGrpc =>
  ({
    getService: () => ({ echo: (request: { value: string }) => of(request) }) as never,
    getClientByServiceName: () => ({ getChannel: () => channel }) as never,
  }) as ClientGrpc;

describe('GrpcServiceCaller keeps its channel connected', () => {
  it('connects at init, not on the first call', () => {
    const channel = new FakeChannel(ConnectivityState.IDLE);
    new EchoClient(withChannel(channel)).onModuleInit();
    expect(channel.connects).toBe(1);
  });

  it('connects again when the channel falls idle', () => {
    const channel = new FakeChannel(ConnectivityState.IDLE);
    new EchoClient(withChannel(channel)).onModuleInit();
    channel.moveTo(ConnectivityState.READY);
    channel.moveTo(ConnectivityState.IDLE);
    expect(channel.connects).toBe(2);
  });

  it('stops watching once the channel shuts down', () => {
    const channel = new FakeChannel(ConnectivityState.READY);
    new EchoClient(withChannel(channel)).onModuleInit();
    channel.moveTo(ConnectivityState.SHUTDOWN);
    channel.moveTo(ConnectivityState.IDLE);
    expect(channel.connects).toBe(0);
  });
});

describe('GrpcServiceCaller.call', () => {
  it('attaches the caller as metadata and a deadline', async () => {
    let seen: { metadata?: Metadata; deadline?: number } = {};
    const client = new EchoClient(
      fakeGrpc((request, metadata, options) => {
        seen = { metadata, deadline: options.deadline };
        return of(request);
      }, ConnectivityState.READY),
    );
    client.onModuleInit();
    const before = Date.now();
    expect(await client.echo('hi')).toEqual({ value: 'hi' });
    expect(unpackCallerContext(seen.metadata)).toMatchObject({ kind: 'device', deviceId });
    expect(seen.deadline).toBeGreaterThanOrEqual(before + DEFAULT_GRPC_DEADLINE_MS);
  });

  it('reports a deadline on a channel that never CONNECTED as UNAVAILABLE — the peer is down', async () => {
    const client = new EchoClient(
      fakeGrpc(
        () => throwError(() => grpcError(status.DEADLINE_EXCEEDED)),
        ConnectivityState.CONNECTING,
      ),
    );
    client.onModuleInit();
    await expect(client.echo('hi')).rejects.toMatchObject({ code: status.UNAVAILABLE });
  });

  it('keeps DEADLINE_EXCEEDED for a connected peer that was merely slow', async () => {
    const client = new EchoClient(
      fakeGrpc(
        () => throwError(() => grpcError(status.DEADLINE_EXCEEDED)),
        ConnectivityState.READY,
      ),
    );
    client.onModuleInit();
    await expect(client.echo('hi')).rejects.toMatchObject({ code: status.DEADLINE_EXCEEDED });
  });

  it('passes every other error through unchanged', async () => {
    const client = new EchoClient(
      fakeGrpc(() => throwError(() => grpcError(status.NOT_FOUND)), ConnectivityState.CONNECTING),
    );
    client.onModuleInit();
    await expect(client.echo('hi')).rejects.toMatchObject({ code: status.NOT_FOUND });
  });

  it('refuses to call before module init', async () => {
    const client = new EchoClient(fakeGrpc(() => of({ value: '' }), ConnectivityState.READY));
    await expect(client.echo('hi')).rejects.toThrow(/before module init/);
  });
});

describe('GrpcServiceCaller’s slow-call line', () => {
  afterEach(() => vi.restoreAllMocks());
  const warnings = () => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

  it('names a call its deadline ended: method, trace, outcome, starting state, time, loop', async () => {
    const warn = warnings();
    const client = new EchoClient(
      fakeGrpc(
        () => throwError(() => grpcError(status.DEADLINE_EXCEEDED)),
        ConnectivityState.CONNECTING,
      ),
    );
    client.onModuleInit();
    await expect(client.echo('hi')).rejects.toMatchObject({ code: status.UNAVAILABLE });
    expect(warn).toHaveBeenCalledTimes(1);
    const [fields, message] = warn.mock.calls[0]! as [Record<string, unknown>, string];
    expect(fields).toEqual({
      method: 'EchoService.echo',
      traceId: null,
      outcome: 'DEADLINE_EXCEEDED', // as the peer ended it, before it is reported UNAVAILABLE
      state: 'CONNECTING',
      totalMs: expect.any(Number) as number,
      loopMaxMs: expect.any(Number) as number,
    });
    expect(message).toMatch(
      /^slow outbound call: EchoService\.echo DEADLINE_EXCEEDED after \d+ ms$/,
    );
  });

  it('names a call answered after SLOW_CALL_MS, and stays quiet for a quick one', async () => {
    const warn = warnings();
    const client = new EchoClient(fakeGrpc((request) => of(request), ConnectivityState.READY));
    client.onModuleInit();
    await client.echo('quick');
    expect(warn).not.toHaveBeenCalled();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1_500));
    await client.echo('slow');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatchObject({ outcome: 'answered', state: 'READY' });
  });

  it('stays quiet for a quick failure other than a deadline', async () => {
    const warn = warnings();
    const client = new EchoClient(
      fakeGrpc(() => throwError(() => grpcError(status.NOT_FOUND)), ConnectivityState.READY),
    );
    client.onModuleInit();
    await expect(client.echo('hi')).rejects.toMatchObject({ code: status.NOT_FOUND });
    expect(warn).not.toHaveBeenCalled();
  });

  it('logs once, through a real channel, for a peer that sleeps past the deadline while the loop is blocked', async () => {
    const warn = warnings();
    const json = {
      requestSerialize: (value: unknown) => Buffer.from(JSON.stringify(value)),
      requestDeserialize: (bytes: Buffer) => JSON.parse(bytes.toString()) as unknown,
      responseSerialize: (value: unknown) => Buffer.from(JSON.stringify(value)),
      responseDeserialize: (bytes: Buffer) => JSON.parse(bytes.toString()) as unknown,
    };
    const definition = {
      echo: { path: '/test.Echo/Echo', requestStream: false, responseStream: false, ...json },
    } as ServiceDefinition;
    const server = new Server();
    server.addService(definition, {
      echo: (call: { request: unknown }, done: (error: null, answer: unknown) => void) => {
        setTimeout(() => done(null, call.request), 1_000);
      },
    });
    const port = await new Promise<number>((resolve, reject) =>
      server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, bound) =>
        error === null ? resolve(bound) : reject(error),
      ),
    );
    const EchoGrpc = makeGenericClientConstructor(definition, 'Echo');
    const channel = new EchoGrpc(
      `127.0.0.1:${port}`,
      credentials.createInsecure(),
    ) as unknown as Client & {
      echo(
        request: unknown,
        metadata: Metadata,
        options: CallOptions,
        done: (error: ServiceError | null, answer?: unknown) => void,
      ): { cancel(): void };
    };
    const grpc = {
      getService: () => ({
        echo: (request: unknown, metadata: Metadata, options: CallOptions) =>
          new Observable((subscriber) => {
            const call = channel.echo(request, metadata, options, (error, answer) => {
              if (error !== null) subscriber.error(error);
              else {
                subscriber.next(answer);
                subscriber.complete();
              }
            });
            return () => call.cancel();
          }),
      }),
      getClientByServiceName: () => channel,
    } as unknown as ClientGrpc;
    try {
      const echo = new GrpcServiceCaller<EchoService>(grpc, 'EchoService');
      echo.init();
      await new Promise<void>((resolve, reject) =>
        channel.waitForReady(Date.now() + 5_000, (error) =>
          error === undefined ? resolve() : reject(error),
        ),
      );
      // The caller's loop blocked for 300 ms while the call waits: its line should say so.
      setTimeout(() => {
        const until = performance.now() + 300;
        while (performance.now() < until);
      }, 20);
      await expect(
        echo.call('echo', { value: 'hi' }, caller(), { deadlineMs: 500 }),
      ).rejects.toMatchObject({ code: status.DEADLINE_EXCEEDED });
      expect(warn).toHaveBeenCalledTimes(1);
      const [fields] = warn.mock.calls[0]! as [Record<string, number | string>];
      expect(fields).toMatchObject({ outcome: 'DEADLINE_EXCEEDED', state: 'READY' });
      expect(fields.loopMaxMs).toBeGreaterThanOrEqual(250);
    } finally {
      channel.close();
      server.forceShutdown();
    }
  });
});

describe('BaseGrpcClient', () => {
  it('delegates to one caller, deadline and metadata included', async () => {
    let seen: Metadata | undefined;
    const client = new LegacyEchoClient(
      fakeGrpc((request, metadata) => {
        seen = metadata;
        return of(request);
      }, ConnectivityState.READY),
    );
    client.onModuleInit();
    expect(await client.echo('hi')).toEqual({ value: 'hi' });
    expect(unpackCallerContext(seen)).toMatchObject({ kind: 'device', deviceId });
  });
});
