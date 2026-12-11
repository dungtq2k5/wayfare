import type { MapPoint } from './map';

const EARTH_M = 6_371_000;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Metres between two points, by the haversine. The root is clamped to 1, so two points almost
 * opposite on the globe give half its circumference, never NaN from rounding.
 */
export function metresBetween(from: MapPoint, to: MapPoint): number {
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Whether a point lies inside a GeoJSON polygon's outer ring (ray casting; holes ignored). */
export function insidePolygon(
  point: MapPoint,
  polygon: { readonly coordinates: readonly (readonly (readonly number[])[])[] },
): boolean {
  const ring = polygon.coordinates[0] ?? [];
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi = 0, yi = 0] = ring[i]!;
    const [xj = 0, yj = 0] = ring[j]!;
    if (
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}
