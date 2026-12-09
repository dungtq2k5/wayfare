import { NarrationLanguageScope } from '@wayfare/contracts';
import type { SubmissionKind } from '@wayfare/contracts';
import {
  audioStatusProto,
  placeInactiveReasonProto,
  placeStatusProto,
  submissionKindProto,
} from '@wayfare/contracts/grpc';
import type { catalogGrpc } from '@wayfare/contracts/grpc';
import { fromProtoTimestamp, responseProtoEnum } from '@wayfare/nest-common';
import { toPhotoView } from '../catalog/catalog.mapper';
import type { OwnerLimitsResponseDto, OwnerPlaceResponseDto } from './dto/owner-place-response.dto';

/** One owner Venue row, its `boosted` composed by the service from billing. */
export function toOwnerPlaceResponseDto(place: catalogGrpc.OwnerPlace): OwnerPlaceResponseDto {
  const pending = place.pendingSubmission;
  return {
    id: place.id,
    publicCode: place.publicCode,
    nameVi: place.nameVi,
    categoryCode: place.categoryCode,
    areaCode: place.areaCode,
    status: responseProtoEnum(placeStatusProto, place.status, 'catalog', 'status'),
    inactiveReason:
      place.inactiveReason == null
        ? null
        : responseProtoEnum(
            placeInactiveReasonProto,
            place.inactiveReason,
            'catalog',
            'inactiveReason',
          ),
    autoNarration: place.autoNarration,
    statusChangedAt: fromProtoTimestamp(place.statusChangedAt, 'statusChangedAt').toISOString(),
    cover: place.cover == null ? null : toPhotoView(place.cover),
    localizations: place.localizations.map((localization) => ({
      lang: localization.lang,
      textReady: localization.textReady,
      stale: localization.stale,
      audioStatus: responseProtoEnum(
        audioStatusProto,
        localization.audioStatus,
        'catalog',
        'audioStatus',
      ),
      audioStale: localization.audioStale,
    })),
    pendingSubmission:
      pending == null
        ? null
        : {
            id: pending.id,
            kind: responseProtoEnum<SubmissionKind>(
              submissionKindProto,
              pending.kind,
              'catalog',
              'kind',
            ),
            submittedAt: fromProtoTimestamp(pending.submittedAt, 'submittedAt').toISOString(),
          },
    updatedAt: fromProtoTimestamp(place.updatedAt, 'updatedAt').toISOString(),
  };
}

/** The effective limits; the scope is one this build knows. */
export function toOwnerLimitsResponseDto(
  limits: catalogGrpc.GetMyLimitsResponse,
): OwnerLimitsResponseDto {
  const scope = limits.narrationLanguageScope as NarrationLanguageScope;
  if (!Object.values(NarrationLanguageScope).includes(scope)) {
    throw new Error(`catalog sent an unknown scope: ${limits.narrationLanguageScope}`);
  }
  return {
    maxPlaces: limits.maxPlaces,
    used: limits.used,
    reservedByPendingSubmissions: limits.reservedByPendingSubmissions,
    maxPhotosPerPlace: limits.maxPhotosPerPlace,
    maxMenuItemsPerPlace: limits.maxMenuItemsPerPlace,
    narrationLanguageScope: scope,
    autoNarration: limits.autoNarration,
  };
}
