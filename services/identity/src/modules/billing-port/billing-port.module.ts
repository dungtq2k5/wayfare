import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { BillingPortService } from './billing-port.service';
import { BILLING_GRPC, BillingServiceGrpcClient } from './billing-service-grpc.client';

/** identity's port to billing, over its one connection (api-endpoints-plan §12.2). */
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(BILLING_GRPC, 'billing')])],
  providers: [BillingServiceGrpcClient, BillingPortService],
  exports: [BillingPortService],
})
export class BillingPortModule {}
