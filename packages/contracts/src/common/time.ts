import { z } from 'zod';

/** The single business time zone of the pilot (rdm-spec §2.2). */
export const BUSINESS_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const DAY_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The calendar day an instant falls on in the business zone, as `YYYY-MM-DD` (rdm-spec §2.2).
 * Built from the parts, never from a locale's date pattern, which changes between ICU releases.
 */
export function businessDay(instant: Date): string {
  if (Number.isNaN(instant.getTime())) throw new RangeError('businessDay: invalid Date');
  const parts = Object.fromEntries(
    DAY_PARTS.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** A minute, an hour and a day in milliseconds: one home, so no file types out `24 * 60 * 60 * 1000`. */
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** The instant `days` whole days (of 24 hours) before `now`: a retention or look-back cut-off. */
export function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** A Postgres `DATE` column's value (midnight UTC) as the `YYYY-MM-DD` day it holds. */
export function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A `YYYY-MM-DD` day as the value a Postgres `DATE` column takes (midnight UTC). */
export function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** An instant on the wire: ISO 8601 with its offset (api-endpoints-plan §10), in a payload or a response. */
export const zInstant = z.iso.datetime({ offset: true });

/** An optional instant on the wire: ISO 8601, or null. */
export function instantOrNull(value: Date | null): string | null {
  return value?.toISOString() ?? null;
}
