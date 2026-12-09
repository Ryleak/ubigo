import type { Geo } from './geo';

export type RouteTravelMode = 'walking' | 'driving' | 'transit';
export type RouteTheme =
  'cumhuriyet' | 'muze' | 'tarih' | 'inanc' | 'lezzet' | 'doga' | 'aksam' | 'gunubirlik';

export const MAX_STOPS_PER_MAPS_LEG = 10;

export const ROUTE_THEME_LABELS: Record<RouteTheme, string> = {
  cumhuriyet: 'Cumhuriyet',
  muze: 'Müze',
  tarih: 'Tarih',
  inanc: 'İnanç',
  lezzet: 'Lezzet',
  doga: 'Doğa',
  aksam: 'Akşam',
  gunubirlik: 'Günübirlik',
};

export interface RouteStopLike {
  order: number;
  name: string;
  geo: Geo;
  stayMin: number;
  costNote?: string;
}

export interface RouteMapsLeg {
  partNumber: number;
  totalParts: number;
  startOrder: number;
  endOrder: number;
  stopCount: number;
  label: string;
  googleMapsUrl: string;
  appleMapsUrl: string;
}

export function buildApplePlaceUrl(geo: Geo, name: string): string {
  const params = new URLSearchParams({
    ll: `${geo.lat},${geo.lng}`,
    q: name,
  });
  return `https://maps.apple.com/?${params.toString()}`;
}

/**
 * Generates Google Maps multi-stop direction URL(s).
 * Routes longer than 10 stops (>8–9 intermediate waypoints) split cleanly into overlapping legs
 * so each leg's destination becomes the next leg's origin.
 */
export function buildRouteMapsLegs(
  stops: readonly Pick<RouteStopLike, 'order' | 'name' | 'geo'>[],
  mode: RouteTravelMode,
  maxStopsPerLeg: number = MAX_STOPS_PER_MAPS_LEG,
): RouteMapsLeg[] {
  if (stops.length < 2) return [];
  const legLimit = Math.max(3, Math.min(MAX_STOPS_PER_MAPS_LEG, Math.floor(maxStopsPerLeg)));
  const rawLegs: Array<readonly Pick<RouteStopLike, 'order' | 'name' | 'geo'>[]> = [];

  let startIdx = 0;
  while (startIdx < stops.length - 1) {
    const endIdx = Math.min(startIdx + legLimit - 1, stops.length - 1);
    const segment = stops.slice(startIdx, endIdx + 1);
    if (segment.length < 2) break;
    rawLegs.push(segment);
    startIdx = endIdx;
  }

  const totalParts = rawLegs.length;
  return rawLegs.map((segment, index) => {
    const first = segment[0];
    const last = segment[segment.length - 1];
    if (!first || !last) {
      throw new Error('Route segment cannot be empty.');
    }

    const waypoints = segment
      .slice(1, -1)
      .map((s) => `${s.geo.lat},${s.geo.lng}`)
      .join('|');

    const params = new URLSearchParams({
      api: '1',
      origin: `${first.geo.lat},${first.geo.lng}`,
      destination: `${last.geo.lat},${last.geo.lng}`,
      travelmode: mode,
    });
    if (waypoints) params.set('waypoints', waypoints);

    const partNumber = index + 1;
    const startOrder = first.order;
    const endOrder = last.order;
    const label =
      totalParts === 1
        ? 'Google Maps’te Rotayı Aç'
        : `Bölüm ${partNumber} (Durak ${startOrder}–${endOrder})`;

    return {
      partNumber,
      totalParts,
      startOrder,
      endOrder,
      stopCount: segment.length,
      label,
      googleMapsUrl: `https://www.google.com/maps/dir/?${params.toString()}`,
      appleMapsUrl: buildApplePlaceUrl(first.geo, first.name),
    };
  });
}

/** Sums planned stay minutes across all stops. */
export function estimateRouteStayMin(stops: readonly Pick<RouteStopLike, 'stayMin'>[]): number {
  return stops.reduce((sum, s) => sum + s.stayMin, 0);
}

/** Derives a compact human-readable budget note from stop cost annotations. */
export function summarizeRouteBudget(stops: readonly Pick<RouteStopLike, 'costNote'>[]): string {
  const notes = stops.map((s) => s.costNote?.trim()).filter((n): n is string => Boolean(n));
  if (notes.length === 0) return 'Duraklara göre değişir';

  const hasFree = notes.some((n) => /ücretsiz/i.test(n));
  const hasMuzeKart = notes.some((n) => /müzekart/i.test(n));
  const hasPaid = notes.some((n) => /ücretli/i.test(n));
  const tiers = new Set<string>();
  for (const n of notes) {
    const matches = n.match(/₺+/g);
    if (matches) {
      for (const m of matches) tiers.add(m);
    }
  }

  const parts: string[] = [];
  if (hasFree) parts.push('Ücretsiz duraklar');
  if (hasMuzeKart) parts.push('MüzeKart geçerli');
  if (hasPaid && !hasMuzeKart) parts.push('Giriş ücretli durak var');
  if (tiers.size > 0) {
    const sorted = [...tiers].sort((a, b) => a.length - b.length);
    const firstTier = sorted[0];
    const lastTier = sorted[sorted.length - 1];
    parts.push(
      sorted.length === 1 || !firstTier || !lastTier
        ? (firstTier ?? '')
        : `${firstTier}–${lastTier}`,
    );
  }

  return parts.length > 0 ? parts.join(' · ') : (notes[0] ?? 'Duraklara göre değişir');
}
