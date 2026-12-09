import type { PlaceDetailResponseDto } from '@wayfare/api-client';
import { CONTENT_TIERS, ContentTier, fromWire, PLACE_KINDS, PlaceKind } from '@wayfare/contracts';
import type { PlaceSyncRecordStored } from '@wayfare/contracts';
import type { LatLng, OpeningHoursRowInput } from '@wayfare/core';
import type { PlaceAudio, PlayerPlace } from '../data/player-place';

export interface PhotoView {
  readonly id: string;
  readonly card: string;
  readonly full: string;
  readonly alt: string | null;
  /** The card variant's hash, matched against a downloaded pack's photos. */
  readonly sha256?: string;
}

export interface MenuItemView {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly priceMinor: number | null;
  readonly isAvailable: boolean;
  readonly otherLanguage: boolean;
}

export type PlaceViewKind = PlaceKind | 'OTHER';
export type PlaceViewTier = ContentTier | 'OTHER';

/** A stored value reduced to one the screens know; anything else is `OTHER`, never a raw string. */
function reduce<T extends string>(known: readonly T[], value: string): T | 'OTHER' {
  return known.find((candidate) => candidate === value) ?? 'OTHER';
}

/**
 * What the detail shows, whichever source it came from. The online answer has all of it; the synced
 * record has the fields marked, and the rest are empty (the offline detail says what it lacks).
 */
export interface PlaceView {
  readonly id: string;
  readonly source: 'online' | 'offline';
  readonly kind: PlaceViewKind;
  readonly categoryCode: string;
  readonly name: string;
  readonly description: string;
  readonly address: string | null;
  readonly location: LatLng;
  readonly openingHours: readonly OpeningHoursRowInput[];
  readonly priceBand: number | null;
  readonly photos: readonly PhotoView[];
  readonly menu: { currency: string; items: readonly MenuItemView[] } | null;
  readonly phone: string | null;
  readonly websiteUrl: string | null;
  /** `OTHER` is a tier this build does not know: the note names the text's own language. */
  readonly contentTier: PlaceViewTier;
  readonly stale: boolean;
  readonly lang: string;
  readonly audioDurationMs: number | null;
  /** The narration file, when the server has made one for this text. */
  readonly audio: PlaceAudio | null;
  readonly areaId: string | null;
}

export function viewFromDetail(dto: PlaceDetailResponseDto): PlaceView {
  return {
    id: dto.id,
    source: 'online',
    kind: fromWire(PlaceKind, dto.kind),
    categoryCode: dto.categoryCode,
    name: dto.localization.name,
    description: dto.localization.description,
    address: dto.address,
    location: { lat: dto.location.lat, lng: dto.location.lng },
    openingHours: dto.openingHours,
    priceBand: dto.priceBand,
    photos: dto.photos.map((photo) => ({
      id: photo.id,
      card: photo.card.url,
      full: photo.full.url,
      alt: photo.altText,
      sha256: photo.card.sha256,
    })),
    menu:
      dto.menu === null
        ? null
        : {
            currency: dto.menu.menuCurrency,
            items: dto.menu.items.map((item) => ({
              id: item.id,
              name: item.name,
              description: item.description,
              priceMinor: item.priceMinor,
              isAvailable: item.isAvailable,
              otherLanguage: fromWire(ContentTier, item.contentTier) !== ContentTier.REQUESTED,
            })),
          },
    phone: dto.phone,
    websiteUrl: dto.websiteUrl,
    contentTier: fromWire(ContentTier, dto.localization.contentTier),
    stale: dto.localization.stale,
    lang: dto.localization.lang,
    audioDurationMs: dto.localization.audio?.durationMs ?? null,
    audio: dto.localization.audio ?? null,
    areaId: dto.areaId,
  };
}

/** The synced fields only: the card photo, description, address, hours and narration length. */
export function viewFromRecord(record: PlaceSyncRecordStored): PlaceView {
  const photo = record.cardPhoto;
  return {
    id: record.id,
    source: 'offline',
    kind: reduce(PLACE_KINDS, record.kind),
    categoryCode: record.categoryCode,
    name: record.localization.name,
    description: record.localization.description,
    address: record.addressVi ?? null,
    location: { lat: record.location.lat, lng: record.location.lng },
    openingHours: record.openingHours,
    priceBand: record.priceBand,
    photos:
      photo === null || photo === undefined
        ? []
        : [{ id: record.id, card: photo.url, full: photo.url, alt: null, sha256: photo.sha256 }],
    menu: null,
    phone: null,
    websiteUrl: null,
    contentTier: reduce(CONTENT_TIERS, record.localization.contentTier),
    stale: record.localization.stale,
    lang: record.localization.lang,
    audioDurationMs: record.localization.audio?.durationMs ?? null,
    audio: record.localization.audio ?? null,
    areaId: record.areaId,
  };
}

/** What the player takes of a Place. */
export function playerPlaceOf(view: PlaceView): PlayerPlace {
  return {
    id: view.id,
    name: view.name,
    text: view.description,
    textLang: view.lang,
    ownLanguage: view.contentTier === ContentTier.REQUESTED,
    categoryCode: view.categoryCode,
    areaId: view.areaId,
    audio: view.audio,
    cardPhotoUrl: view.photos[0]?.card ?? null,
    cardPhotoSha256: view.photos[0]?.sha256 ?? null,
  };
}

/** `3:40` for a narration's length. */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** A menu price in the menu's own currency (ADR 0046): VND has no minor unit, USD has cents. */
export function formatPrice(priceMinor: number, currency: string): string {
  if (currency === 'USD') return `$${(priceMinor / 100).toFixed(2)}`;
  return `${Math.round(priceMinor).toLocaleString('en-US').replaceAll(',', '.')} ₫`;
}
