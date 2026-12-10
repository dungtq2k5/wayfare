// `@wayfare/nest-common/bootstrap`: a service's whole `main.ts` after its instrumentation import.
// A subpath of its own because it loads the tracing SDK, which the package's main entry must not.
import type { DynamicModule } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { shutdownTracing } from '../observability/instrumentation';
import { startMetricsServer } from '../observability/metrics-server';
import { startService } from './start-service';
import type { ServiceBoot } from './start-service';

export type { ServiceBoot } from './start-service';

/** Creates the service's app and starts it; a failure to start is logged and exits 1. */
export function bootstrapService(service: ServiceBoot & { readonly module: DynamicModule }): void {
  void (async () => {
    const app = await NestFactory.create(service.module, {
      bufferLogs: true,
      // A configuration error is thrown from here: rethrown to the catch below (exit 1), never an abort.
      abortOnError: false,
    });
    await startService(app, service, { shutdownTracing, startMetricsServer });
  })().catch((error: unknown) => {
    console.error(`${service.name} failed to start`, error);
    process.exit(1);
  });
}
