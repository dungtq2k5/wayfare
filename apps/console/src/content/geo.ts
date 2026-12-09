import { metresBetween } from '@wayfare/ui/geo';
import type { MapPoint } from '@wayfare/ui/map';

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** The eight directions a pin's move is said in. */
export const DIRECTIONS = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
] as const;
export type Direction = (typeof DIRECTIONS)[number];

/**
 * How far and which way a pin moves (S2): metres by the haversine, rounded to 5 m, and the
 * bearing's nearest of eight directions.
 */
export function pinMove(from: MapPoint, to: MapPoint): { metres: number; direction: Direction } {
  const metres = metresBetween(from, to);
  const dLng = rad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(rad(to.lat));
  const x =
    Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) -
    Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(dLng);
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return {
    metres: Math.round(metres / 5) * 5,
    direction: DIRECTIONS[Math.round(bearing / 45) % 8]!,
  };
}
