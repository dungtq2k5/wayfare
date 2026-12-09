import { Global, Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient, IDEMPOTENCY_REDIS, IdempotencyInterceptor } from '@wayfare/nest-common';
import { REDIS } from '../ops/redis.module';
import { BILLING_GRPC, BillingServiceGrpcClient } from './billing-service-grpc.client';

/**
 * The one connection to billing, shared by every route billing backs — and the idempotency store
 * its ⟳ routes use, over the gateway's Redis (api-endpoints-plan §0.8).
 */
@Global()
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(BILLING_GRPC, 'billing')])],
  providers: [
    BillingServiceGrpcClient,
    { provide: IDEMPOTENCY_REDIS, useExisting: REDIS },
    IdempotencyInterceptor,
  ],
  exports: [BillingServiceGrpcClient, IDEMPOTENCY_REDIS, IdempotencyInterceptor],
})
export class BillingModule {}
