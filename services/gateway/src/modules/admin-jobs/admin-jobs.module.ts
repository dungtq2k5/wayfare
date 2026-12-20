import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { JOB_SERVICES } from '@wayfare/contracts';
import { grpcJobsClient } from '@wayfare/nest-common';
import { IdentityModule } from '../identity/identity.module';
import { AdminJobsController } from './admin-jobs.controller';
import { AdminJobsService } from './admin-jobs.service';
import { JOBS_GRPC, JobsServiceGrpcClient } from './jobs-service-grpc.client';

/** `/admin/jobs` (api-endpoints-plan §13): one `wayfare.jobs` client per service. */
@Module({
  imports: [
    ClientsModule.registerAsync(
      JOB_SERVICES.map((service) => grpcJobsClient(JOBS_GRPC[service], service)),
    ),
    IdentityModule,
  ],
  controllers: [AdminJobsController],
  providers: [JobsServiceGrpcClient, AdminJobsService],
})
export class AdminJobsModule {}
