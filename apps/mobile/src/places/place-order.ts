import type { LatLng } from '@wayfare/core';
import { distanceMeters, walkingEtaMinutes } from '@wayfare/core';
import { compareStrings } from '@wayfare/contracts';
import { textComparer } from '@wayfare/i18n/client';
import type { collatorFor } from '@wayfare/i18n/client';
import type { Language, PlaceSyncRecordStored } from '@wayfare/contracts';

/** A synced Place with how far it is, when the phone knows where it is. */
export interface ListedPlace {
  readonly record: PlaceSyncRecordStored;
  readonly distanceM: number | null;
  readonly walkingMinutes: number | null;
}

/** Nearest first, with the distance and the walking time of each. */
export function byDistance(
  records: readonly PlaceSyncRecordStored[],
  origin: LatLng,
): ListedPlace[] {
  return records
    .map((record) => {
      const distanceM = distanceMeters(origin, record.location);
      return { record, distanceM, walkingMinutes: walkingEtaMinutes(distanceM) };
    })
    .sort((a, b) => a.distanceM - b.distanceM || compareStrings(a.record.id, b.record.id));
}

/** The area in view first, the others in their id order, and by name inside each; no distances. */
export function byAreaThenName(
  records: readonly PlaceSyncRecordStored[],
  currentAreaId: string | null,
  lang: Language,
  collatorOf?: typeof collatorFor,
): ListedPlace[] {
  const compare = textComparer(lang, collatorOf);
  const rank = (areaId: string) => (areaId === currentAreaId ? '' : areaId);
  return [...records]
    .sort((a, b) => {
      const area = compareStrings(rank(a.areaId), rank(b.areaId));
      return area === 0 ? compare(a.localization.name, b.localization.name) : area;
    })
    .map((record) => ({ record, distanceM: null, walkingMinutes: null }));
}
