import { connectivityState, status } from '@grpc/grpc-js';
import type { CallOptions, Metadata } from '@grpc/grpc-js';
import { Logger } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { trace } from '@opentelemetry/api';
import { firstValueFrom } from 'rxjs';
import type { Observable } from 'rxjs';
import type { RequestContext } from '../context/request-context';
import { isGrpcServiceError } from '../errors/grpc-service-error';
import { loopMaxSince, sampleStalls, SLOW_CALL_MS } from '../observability/slow-calls';
import { packCallerContext } from './caller-context';

/** Default deadline for a service call (conventions §6.2). Override per call; never remove. */
export const DEFAULT_GRPC_DEADLINE_MS = 2_000;

/** A generated client method as Nest exposes it: request, metadata and grpc-js call options. */
type UnaryMethod = (request: never, metadata?: Metadata) => Observable<unknown>;

/** Names of the service's unary methods. */
export type MethodName<Service> = {
  [K in keyof Service]: Service[K] extends UnaryMethod ? K : never;
}[keyof Service];

/** A method's request type. */
export type RequestOf<M> = M extends (request: infer R, ...rest: never[]) => unknown ? R : never;
/** A method's response type. */
export type ResponseOf<M> = M extends (...args: never[]) => Observable<infer R> ? R : never;

/** Per-call options. */
export interface GrpcCallOptions {
  readonly deadlineMs?: number;
}

/** A grpc-js channel state (grpc-js exports the enum as `connectivityState`). */
type ChannelState = (typeof connectivityState)[keyof typeof connectivityState];

/** The part of a grpc-js channel the caller uses: its state, and a wait for it to change. */
interface CallerChannel {
  getConnectivityState(tryToConnect: boolean): ChannelState;
  watchConnectivityState(
    currentState: ChannelState,
    deadline: Date | number,
    callback: (error?: Error) => void,
  ): void;
}

/** A grpc-js client, as Nest holds one per stub. */
interface ChannelOwner {
  getChannel(): CallerChannel;
}

/**
 * One peer service stub, as every gateway call reaches it. `call()` applies the deadline and
 * attaches the caller as metadata; trace context is propagated by the gRPC instrumentation. A
 * peer client (`<peer>-service-grpc.client.ts`) holds one caller per stub of its peer.
 * A failed call rejects with the grpc-js `ServiceError` for the gateway's error filter to map.
 *
 * Down versus slow: grpc-js fails fast with `UNAVAILABLE` when a connection is refused, but an
 * address that silently drops packets (a stopped container) only surfaces as the deadline
 * passing while the channel is still connecting. A deadline that expires on a channel that never
 * became `READY` is therefore reported as `UNAVAILABLE` (503), not `DEADLINE_EXCEEDED` (504) —
 * a slow peer that did answer the connection keeps its 504.
 */
export class GrpcServiceCaller<Service extends object> {
  private readonly logger = new Logger('SlowCall');
  private service: Service | undefined;

  constructor(
    private readonly grpc: ClientGrpc,
    readonly serviceName: string,
  ) {}

  /** Resolves the stub — once, from the owning client's `onModuleInit` — and keeps it connected. */
  init(): void {
    this.service = this.grpc.getService<Service>(this.serviceName);
    this.keepConnected();
    sampleStalls();
  }

  /**
   * Connects the stub's channel now, and again whenever it falls idle (grpc-js idles a channel
   * after 30 minutes without a call). A lazy channel resolves the peer's name and connects inside
   * the first call's deadline; on a loaded host, Docker's name lookup alone can outlast the 2 s,
   * so every new or idle stub's first call failed `504` or `503`. Warm, a call waits for neither.
   */
  private keepConnected(): void {
    const channel = this.channel();
    if (channel === null) return;
    const watch = (): void => {
      const state = channel.getConnectivityState(true);
      if (state === connectivityState.SHUTDOWN) return;
      channel.watchConnectivityState(state, Infinity, (error) => {
        if (error === undefined) watch();
      });
    };
    watch();
  }

  private channel(): CallerChannel | null {
    try {
      return this.grpc.getClientByServiceName<ChannelOwner>(this.serviceName).getChannel();
    } catch {
      return null;
    }
  }

  /** Calls one unary method of the peer, by name. */
  async call<Name extends MethodName<Service>>(
    name: Name,
    request: RequestOf<Service[Name]>,
    context: RequestContext,
    options: GrpcCallOptions = {},
  ): Promise<ResponseOf<Service[Name]>> {
    const service = this.service;
    if (service === undefined) {
      throw new Error(`${this.serviceName} client used before module init`);
    }
    // Nest forwards (request, metadata, callOptions) straight to grpc-js.
    const method = service[name] as unknown as (
      this: Service,
      request: RequestOf<Service[Name]>,
      metadata: Metadata,
      callOptions: CallOptions,
    ) => Observable<ResponseOf<Service[Name]>>;
    const deadline = Date.now() + (options.deadlineMs ?? DEFAULT_GRPC_DEADLINE_MS);
    const started = performance.now();
    const state = this.channelState();
    try {
      const answer = await firstValueFrom(
        method.call(service, request, packCallerContext(context), { deadline }),
      );
      this.reportSlow(String(name), state, started, 'answered');
      return answer;
    } catch (error) {
      this.reportSlow(
        String(name),
        state,
        started,
        isGrpcServiceError(error) ? status[error.code] : 'failed',
      );
      if (
        isGrpcServiceError(error) &&
        error.code === status.DEADLINE_EXCEEDED &&
        this.channelState() !== connectivityState.READY
      ) {
        throw Object.assign(error, {
          code: status.UNAVAILABLE,
          details: `${error.details} (peer unreachable)`,
        });
      }
      throw error;
    }
  }

  /**
   * The caller's side of a slow call (`SlowCallInterceptor` logs the callee's): a call over
   * `SLOW_CALL_MS`, or one its deadline ended, logs its method, trace, how it ended, the channel's
   * state when it started (`CONNECTING`: the time went to reaching the peer), and the caller's own
   * event loop's worst delay meanwhile (a blocked loop reads the answer late). A deadline with no
   * slow-call line from the callee then says which side the time went to.
   */
  private reportSlow(
    method: string,
    state: ChannelState | null,
    started: number,
    outcome: string,
  ): void {
    const totalMs = performance.now() - started;
    if (totalMs < SLOW_CALL_MS && outcome !== 'DEADLINE_EXCEEDED') return;
    this.logger.warn(
      {
        method: `${this.serviceName}.${method}`,
        traceId: trace.getActiveSpan()?.spanContext().traceId ?? null,
        outcome,
        state: state === null ? null : connectivityState[state],
        totalMs: Math.round(totalMs),
        loopMaxMs: loopMaxSince(started),
      },
      `slow outbound call: ${this.serviceName}.${method} ${outcome} after ${Math.round(totalMs)} ms`,
    );
  }

  private channelState(): ChannelState | null {
    // No client to ask: leave the error as the peer reported it.
    return this.channel()?.getConnectivityState(false) ?? null;
  }
}
