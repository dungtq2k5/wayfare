import { JOB_SERVICES } from '@wayfare/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** `/admin/jobs/:service/:name/run`: a service with jobs, and a job id as `SCHEDULED_JOBS` names it. */
export const jobRunParamSchema = z
  .object({
    service: z.enum(JOB_SERVICES),
    name: z
      .string()
      .max(64)
      .regex(/^[a-z][a-z0-9-]*$/),
  })
  .strict();

/** Validated run-now path parameters. */
export class JobRunParamDto extends createZodDto(jobRunParamSchema) {}
