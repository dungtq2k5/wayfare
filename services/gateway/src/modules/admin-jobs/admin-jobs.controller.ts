import { Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { JobsList } from '@wayfare/contracts';
import {
  ApiEnvelope,
  ApiErrors,
  Ctx,
  NoStore,
  RequirePermission,
  UsesUpstream,
} from '@wayfare/nest-common';
import type { AccountContext } from '@wayfare/nest-common';
import { ZodSerializerDto } from 'nestjs-zod';
import { AdminJobsService } from './admin-jobs.service';
import { JobRunAcceptedResponseDto, JobsListResponseDto } from './dto/admin-jobs-response.dto';
import { JobRunParamDto } from './dto/admin-jobs.dto';

/** `/admin/jobs` — every service's scheduled jobs, and a run on demand (api-endpoints-plan §13). */
@ApiTags('admin-jobs')
@UsesUpstream()
@Controller('admin/jobs')
export class AdminJobsController {
  constructor(private readonly jobs: AdminJobsService) {}

  @Get()
  @RequirePermission('job.read')
  @NoStore()
  @ApiOperation({
    summary:
      "Every scheduled job this build expects, with its health; a service that doesn't answer is listed in `unreachable`.",
  })
  @ApiEnvelope(JobsListResponseDto)
  @ZodSerializerDto(JobsListResponseDto)
  list(@Ctx() context: AccountContext): Promise<JobsList> {
    return this.jobs.list(context);
  }

  @Post(':service/:name/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission('job.manage')
  @NoStore()
  @ApiOperation({ summary: 'Run a scheduled job now, on its own service’s queue.' })
  @ApiEnvelope(JobRunAcceptedResponseDto, { status: HttpStatus.ACCEPTED })
  @ApiErrors('RESOURCE_NOT_FOUND', 'JOB_ALREADY_RUNNING')
  @ZodSerializerDto(JobRunAcceptedResponseDto)
  run(
    @Ctx() context: AccountContext,
    @Param() params: JobRunParamDto,
  ): Promise<{ accepted: true }> {
    return this.jobs.run(context, params.service, params.name);
  }
}
