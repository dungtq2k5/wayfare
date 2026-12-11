import { Global, Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { BILLING_GRPC, BillingServiceGrpcClient } from './billing-service-grpc.client';

/** The one connection to billing (api-endpoints-plan §12.2). */
@Global()
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(BILLING_GRPC, 'billing')])],
  providers: [BillingServiceGrpcClient],
  exports: [BillingServiceGrpcClient],
})
export class BillingModule {}
