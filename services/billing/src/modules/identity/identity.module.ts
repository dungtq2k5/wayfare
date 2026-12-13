import { Global, Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { IDENTITY_GRPC, IdentityServiceGrpcClient } from './identity-service-grpc.client';

/** The one connection to identity (api-endpoints-plan §12.2). */
@Global()
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(IDENTITY_GRPC, 'identity')])],
  providers: [IdentityServiceGrpcClient],
  exports: [IdentityServiceGrpcClient],
})
export class IdentityModule {}
