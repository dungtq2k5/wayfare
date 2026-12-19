import { zJobsList } from '@wayfare/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** `GET /admin/jobs`'s `data`. */
export class JobsListResponseDto extends createZodDto(zJobsList) {}

/** `POST /admin/jobs/:service/:name/run`'s `data`: the run is queued. */
export const jobRunAcceptedSchema = z.object({ accepted: z.literal(true) }).strict();

/** What run-now answers under `data`. */
export class JobRunAcceptedResponseDto extends createZodDto(jobRunAcceptedSchema) {}
