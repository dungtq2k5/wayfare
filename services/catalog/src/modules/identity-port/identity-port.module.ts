import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { IdentityPortService } from './identity-port.service';
import { IDENTITY_GRPC, IdentityServiceGrpcClient } from './identity-service-grpc.client';

/** catalog's port to identity, over its one connection (api-endpoints-plan §12.2). */
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(IDENTITY_GRPC, 'identity')])],
  providers: [IdentityServiceGrpcClient, IdentityPortService],
  exports: [IdentityPortService],
})
export class IdentityPortModule {}
