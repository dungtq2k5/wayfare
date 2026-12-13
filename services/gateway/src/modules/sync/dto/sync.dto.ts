import { zDatasetVersionParam, zRequestedLanguage, zUuidV7 } from '@wayfare/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** `GET /sync/places` query (api-endpoints-plan §2.1). `since` omitted is a full snapshot. */
export const syncPlacesQuerySchema = z
  .object({ areaId: zUuidV7, lang: zRequestedLanguage, since: zDatasetVersionParam.optional() })
  .strict();

/** Validated `GET /sync/places` query. */
export class SyncPlacesQueryDto extends createZodDto(syncPlacesQuerySchema) {}

/** `GET /sync/tours` query (api-endpoints-plan §2.1): an area's tours, by the same versions. */
export class SyncToursQueryDto extends createZodDto(syncPlacesQuerySchema) {}
