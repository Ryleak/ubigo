import type { Geo, Neighborhood } from '../schemas/index.js';
import { normalizeTurkish } from './text-tr.js';

const EARTH_RADIUS_KM = 6371;

export interface CityBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const ANKARA_BOUNDS: CityBounds = {
  minLat: 39.55,
  maxLat: 40.25,
  minLng: 32.35,
  maxLng: 33.25,
};

/**
 * Ankara ilinin (25 ilçe) tamamını kapsayan kaba sınır kutusu. Merkez ilçeler `ANKARA_BOUNDS`
 * içinde kalır; Nallıhan, Polatlı, Şereflikoçhisar, Evren ve Kızılcahamam gibi çevre ilçeler
 * yalnız bu geniş kutuyla kabul edilir.
 */
export const ANKARA_PROVINCE_BOUNDS: CityBounds = {
  minLat: 38.6,
  maxLat: 40.8,
  minLng: 30.8,
  maxLng: 34.0,
};

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Calculates great-circle distance in kilometers between two coordinates. */
export function haversineKm(a: Geo, b: Geo): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, h));

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
}

/** Calculates great-circle distance in meters between two coordinates. */
export function haversineMeters(a: Geo, b: Geo): number {
  return haversineKm(a, b) * 1000;
}

/** Checks whether a coordinate falls inside Ankara metropolitan bounding box. */
export function isWithinBounds(geo: Geo, bounds: CityBounds = ANKARA_BOUNDS): boolean {
  return (
    Number.isFinite(geo.lat) &&
    Number.isFinite(geo.lng) &&
    geo.lat >= bounds.minLat &&
    geo.lat <= bounds.maxLat &&
    geo.lng >= bounds.minLng &&
    geo.lng <= bounds.maxLng
  );
}

/**
 * Assigns the best matching neighborhood from `neighborhoods.json`, preferring an address hint
 * when geographically consistent (<= 10 km) and falling back to nearest centroid.
 */
export function assignNeighborhood(
  geo: Geo,
  neighborhoods: readonly Neighborhood[],
  hintParts: readonly (string | undefined)[] = [],
): Neighborhood {
  const first = neighborhoods[0];
  if (!first) {
    throw new Error('En az bir semt tanımı gereklidir.');
  }

  const normalizedHints = hintParts
    .filter((h): h is string => Boolean(h && h.trim()))
    .map((h) => normalizeTurkish(h));

  if (normalizedHints.length > 0) {
    for (const n of neighborhoods) {
      const nameParts = normalizeTurkish(n.name).split(' ').filter(Boolean);
      const slugNorm = n.slug.replace(/-/g, ' ');
      const matched = normalizedHints.some(
        (hint) =>
          nameParts.some((part) => part.length >= 4 && hint.includes(part)) ||
          hint.includes(slugNorm),
      );
      if (matched && haversineKm(geo, n.geo) <= 10) {
        return n;
      }
    }
  }

  let best = first;
  let bestDist = haversineKm(geo, first.geo);

  for (let i = 1; i < neighborhoods.length; i += 1) {
    const candidate = neighborhoods[i];
    if (!candidate) continue;
    const dist = haversineKm(geo, candidate.geo);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }

  return best;
}
