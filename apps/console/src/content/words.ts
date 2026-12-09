import { formatPublicCode, PUBLIC_CODE_LENGTH, SOURCE_LANGUAGE } from '@wayfare/contracts';
import { formatPrice } from '@wayfare/core';
import type {
  AudioStatus,
  MenuCurrency,
  PlaceInactiveReason,
  PlaceKind,
  PlaceStatus,
  TourStatus,
} from '@wayfare/contracts';
import type { StatusTone } from '@wayfare/ui/surfaces';
import type { ConsoleLocale } from '../i18n/messages';

/** A Place's or a tour's lifecycle (the two share their values), as the API names it. */
type Lifecycle = `${PlaceStatus | TourStatus}`;

const STATUS_TONES = {
  DRAFT: 'draft',
  PROCESSING: 'processing',
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const satisfies Record<Lifecycle, StatusTone>;

/** The badge's tone for a status. */
export const statusTone = (status: Lifecycle): StatusTone => STATUS_TONES[status];

/**
 * Why a row waits (K1): the line under its status — the same words round 36's owner pages use.
 * An active Place waits for nothing.
 */
export function waitKey(
  status: `${PlaceStatus}`,
  reason: `${PlaceInactiveReason}` | null,
): `wait.${string}` | null {
  if (status === 'PROCESSING') return 'wait.PROCESSING';
  if (status === 'DRAFT') return 'wait.DRAFT';
  if (status === 'INACTIVE') return `wait.${reason ?? 'ADMIN'}`;
  return null;
}

/** One language of a Place's narration, as the detail reports it. */
export interface LocalizationState {
  readonly lang: string;
  readonly textReady: boolean;
  readonly stale: boolean;
  /** `NONE`: no localization in that language yet (a blank row). */
  readonly audioStatus: `${AudioStatus}` | 'NONE';
  readonly audioStale: boolean;
  /** The ready audio's length and voice; absent where the read doesn't carry them. */
  readonly audioDurationMs?: number | null;
  readonly voiceId?: string | null;
}

/** What a tourist in `lang` hears meanwhile (rdm-spec §1.5's content tiers). */
export type TouristsGet = 'self' | 'english' | 'source';

/**
 * "Tourists get" (K3): the language itself when its text is ready, else English when English is,
 * else the Vietnamese source. Out-of-date text is still served until it is redone.
 */
export function touristsGet(
  lang: string,
  localizations: readonly LocalizationState[],
): TouristsGet {
  if (lang === SOURCE_LANGUAGE) return 'self';
  const ready = (code: string) => localizations.some((row) => row.lang === code && row.textReady);
  if (ready(lang)) return 'self';
  return ready('en') ? 'english' : 'source';
}

/** An action whose success toast may carry *Undo*. */
export type UndoableAction = 'deactivate' | 'delete' | 'approve' | 'reject';

/**
 * Undo's rule (K7, K9; the product owner's, from round 33): only where the inverse is one ordinary
 * call and nobody else has seen the action — an Editorial Place's deactivation. A Venue's owner is
 * told at once; a delete stops the stickers at once; a decision is mailed.
 */
export function hasUndo(action: UndoableAction, kind: `${PlaceKind}`): boolean {
  return action === 'deactivate' && kind === 'EDITORIAL';
}

/** A public code as stickers print it: 4 + 4. */
export const printedCode = (code: string): string =>
  code.length === PUBLIC_CODE_LENGTH ? formatPublicCode(code) : code;

/** The radius's street comparison (L6): small, about half a block, or about a block. */
export function radiusComparison(
  metres: number,
): 'editorial.fiveShopfronts' | 'editorial.halfBlock' | 'editorial.aBlock' {
  if (metres <= 25) return 'editorial.fiveShopfronts';
  if (metres <= 60) return 'editorial.halfBlock';
  return 'editorial.aBlock';
}

/** A dish's price in its menu's own currency (ADR 0046): đồng in Vietnam's form, dollars in theirs. */
export const dishPrice = (
  priceMinor: number,
  currency: MenuCurrency,
  locale: ConsoleLocale,
): string => formatPrice({ amountMinor: priceMinor, currency }, locale);
