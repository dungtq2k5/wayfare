import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { NARRATION_GRPC, NarrationServiceGrpcClient } from './narration-service-grpc.client';

/** The one connection to narration, shared by the tourist routes, the monitor and the socket. */
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(NARRATION_GRPC, 'narration')])],
  providers: [NarrationServiceGrpcClient],
  exports: [NarrationServiceGrpcClient],
})
export class NarrationClientModule {}
