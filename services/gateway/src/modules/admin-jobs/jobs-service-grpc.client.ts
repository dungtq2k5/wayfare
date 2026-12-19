import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import type { JobService } from '@wayfare/contracts';
import { jobsGrpc } from '@wayfare/contracts/grpc';
import { GrpcServiceCaller } from '@wayfare/nest-common';

/** Injection tokens for each service's `wayfare.jobs` connection. */
export const JOBS_GRPC = {
  identity: Symbol('IDENTITY_JOBS_GRPC'),
  catalog: Symbol('CATALOG_JOBS_GRPC'),
  narration: Symbol('NARRATION_JOBS_GRPC'),
  billing: Symbol('BILLING_JOBS_GRPC'),
  analytics: Symbol('ANALYTICS_JOBS_GRPC'),
} as const satisfies Record<JobService, symbol>;

/** Every service's scheduled jobs as the gateway calls them: one caller per service. */
@Injectable()
export class JobsServiceGrpcClient implements OnModuleInit {
  readonly of: Readonly<Record<JobService, GrpcServiceCaller<jobsGrpc.JobsServiceClient>>>;

  constructor(
    @Inject(JOBS_GRPC.identity) identity: ClientGrpc,
    @Inject(JOBS_GRPC.catalog) catalog: ClientGrpc,
    @Inject(JOBS_GRPC.narration) narration: ClientGrpc,
    @Inject(JOBS_GRPC.billing) billing: ClientGrpc,
    @Inject(JOBS_GRPC.analytics) analytics: ClientGrpc,
  ) {
    const caller = (grpc: ClientGrpc) => new GrpcServiceCaller(grpc, jobsGrpc.JOBS_SERVICE_NAME);
    this.of = {
      identity: caller(identity),
      catalog: caller(catalog),
      narration: caller(narration),
      billing: caller(billing),
      analytics: caller(analytics),
    };
  }

  onModuleInit(): void {
    for (const caller of Object.values(this.of)) caller.init();
  }
}
