import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { grpcClient } from '@wayfare/nest-common';
import { ANALYTICS_GRPC, AnalyticsServiceGrpcClient } from './analytics-service-grpc.client';

/** The one connection to analytics, shared by the tourist's writes and the dashboards' reads. */
@Module({
  imports: [ClientsModule.registerAsync([grpcClient(ANALYTICS_GRPC, 'analytics')])],
  providers: [AnalyticsServiceGrpcClient],
  exports: [AnalyticsServiceGrpcClient],
})
export class AnalyticsClientModule {}
