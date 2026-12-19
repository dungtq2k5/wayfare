import { Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Transport } from '@nestjs/microservices';
import type { MicroserviceOptions } from '@nestjs/microservices';
import { GRPC_PACKAGES } from '@wayfare/contracts';
import type { Server } from 'node:http';
import { GRPC_LOADER_OPTIONS, protoPaths } from '../grpc/proto';
import { ShutdownRegistry } from '../health/shutdown-registry';
import { warmUp } from '../health/warm-up';
import type { WarmUpStep } from '../health/warm-up';
import { PinoLogger } from '../observability/logger';
import { SlowCallInterceptor } from '../observability/slow-calls';
import { EventSpine } from '../outbox/event-spine.module';

/** A backend service, as `bootstrapService` starts it. */
export interface ServiceBoot {
  readonly name: 'identity' | 'catalog' | 'narration' | 'billing' | 'analytics';
  /** Each hot read once, before either port answers. */
  readonly warmUp: (
    app: INestApplication,
  ) => readonly WarmUpStep[] | Promise<readonly WarmUpStep[]>;
  /** Whether it publishes or consumes events: declares its streams and starts its spine. */
  readonly events: boolean;
}

/** What starting needs from outside the app; a spec hands in fakes. */
export interface StartDeps {
  readonly shutdownTracing: () => Promise<void>;
  readonly startMetricsServer: (port: number) => Promise<Server>;
}

/**
 * Starts a created app, in the order every service relies on: gRPC never answers before the
 * service could serve it, and the spine's consumers start last, once the app is listening.
 */
export async function startService(
  app: INestApplication,
  service: ServiceBoot,
  deps: StartDeps,
): Promise<void> {
  const config = app.get(ConfigService);
  app.useLogger(app.get(PinoLogger));
  app.enableShutdownHooks();

  const grpcUrl = config.getOrThrow<string>('GRPC_URL');
  // Every gRPC call slower than a second says where its time went. Set on the app and inherited:
  // a microservice registers its handlers as it connects, so one set on it afterwards is ignored.
  app.useGlobalInterceptors(new SlowCallInterceptor({ sampleStalls: true }));
  app.connectMicroservice<MicroserviceOptions>(
    {
      transport: Transport.GRPC,
      options: {
        // Its own package, the health check, and its scheduled jobs (api-endpoints-plan §13).
        package: [GRPC_PACKAGES[service.name], GRPC_PACKAGES.health, GRPC_PACKAGES.jobs],
        protoPath: protoPaths(service.name, 'health', 'jobs'),
        url: grpcUrl,
        loader: GRPC_LOADER_OPTIONS,
      },
    },
    { inheritAppConfig: true },
  );

  // Both publishers and consumers declare their streams: a publish no stream captures is lost.
  const spine = service.events ? app.get(EventSpine) : null;
  await spine?.ensureStreams();

  const shutdown = app.get(ShutdownRegistry);
  shutdown.add(deps.shutdownTracing); // registered first, so it runs last and flushes every span
  const metrics = await deps.startMetricsServer(config.getOrThrow<number>('METRICS_PORT'));
  shutdown.add(() => new Promise<void>((resolve) => metrics.close(() => resolve())));
  // Initialised first — the database connected, the schema checked, each peer client ready — so
  // gRPC never answers before the service could serve it (`listen()` would init only after).
  await app.init();
  // Each hot read once before either port answers: a cold first call can pass the gateway's 2 s
  // deadline on a starved CPU, and `/health/ready` holds traffic until this is done.
  await warmUp(await service.warmUp(app));
  await app.startAllMicroservices();
  await app.listen(config.getOrThrow<number>('OPS_PORT'));
  new Logger('Bootstrap').log(
    `${service.name} listening on gRPC ${grpcUrl}, ops ${await app.getUrl()}`,
  );
  await spine?.start();
}
