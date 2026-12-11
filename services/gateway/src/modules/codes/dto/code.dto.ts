import { zPublicCode } from '@wayfare/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/**
 * `/codes/:publicCode`: any printed form — dashes, case and Crockford's look-alikes are
 * canonicalized; anything that cannot be a code is refused here.
 */
export const codeParamSchema = z.object({ publicCode: zPublicCode }).strict();

/** Validated code parameter. */
export class CodeParamDto extends createZodDto(codeParamSchema) {}
