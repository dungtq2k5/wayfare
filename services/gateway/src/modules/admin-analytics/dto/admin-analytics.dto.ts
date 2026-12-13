import {
  RUNTIME_HOURS_MAX,
  TOP_METRICS,
  withRangeChecks,
  zAnalyticsRangeFields,
  zBooleanParam,
  zHourBand,
  zUuidV7,
} from '@wayfare/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** `?from=&to=`: business days, inclusive, at most 93 (api-endpoints-plan §7). */
export const adminAnalyticsRangeQuerySchema = withRangeChecks(
  z.object(zAnalyticsRangeFields).strict(),
);

/** The overview's range. */
export class AdminAnalyticsRangeQueryDto extends createZodDto(adminAnalyticsRangeQuerySchema) {}

/** The top Places' query: the range, what to rank by, how many (at most 50). */
export const adminTopPlacesQuerySchema = withRangeChecks(
  z
    .object({
      ...zAnalyticsRangeFields,
      metric: z.enum(TOP_METRICS).default('completed'),
      limit: z.coerce.number().int().min(1).max(50).default(10),
    })
    .strict(),
);

/** The top Places' query. */
export class AdminTopPlacesQueryDto extends createZodDto(adminTopPlacesQuerySchema) {}

/** The heatmap's query: an Area, the range, the hours of day in Vietnam time (`18-24`). */
export const adminHeatmapQuerySchema = withRangeChecks(
  z
    .object({
      ...zAnalyticsRangeFields,
      areaId: zUuidV7,
      hours: z.string().default('0-24').pipe(zHourBand),
    })
    .strict(),
);

/** The heatmap's query. */
export class AdminHeatmapQueryDto extends createZodDto(adminHeatmapQuerySchema) {}

/** The runtime lane's query: one Area's last hours (≤ 168, a week), or `current=true` for every Area now. */
export const adminRuntimeQuerySchema = z
  .object({
    areaId: zUuidV7.optional(),
    hours: z.coerce.number().int().min(1).max(RUNTIME_HOURS_MAX).default(24),
    current: zBooleanParam.default(false),
  })
  .strict()
  .refine((query) => query.current || query.areaId !== undefined, {
    path: ['areaId'],
    message: 'An Area, unless current=true',
  });

/** The runtime lane's query. */
export class AdminRuntimeQueryDto extends createZodDto(adminRuntimeQuerySchema) {}
