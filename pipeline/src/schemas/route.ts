import { z } from 'zod';
import { SafeTextSchema } from '../sanitize.js';
import { BaseEntitySchema, GeoSchema, SlugSchema } from './common.js';

export const TravelModeSchema = z.enum(['walking', 'driving', 'transit']);
export type TravelMode = z.infer<typeof TravelModeSchema>;

export const RouteStopSchema = z.object({
  order: z.number().int().min(1).max(20),
  name: SafeTextSchema(120),
  placeId: SlugSchema.optional(),
  geo: GeoSchema,
  stayMin: z.number().int().min(10).max(360),
  tip: SafeTextSchema(220),
  costNote: SafeTextSchema(80).optional(),
});

export const RouteSchema = BaseEntitySchema.extend({
  kind: z.literal('route'),
  subtitle: SafeTextSchema(200),
  theme: z.enum(['cumhuriyet', 'muze', 'tarih', 'inanc', 'lezzet', 'doga', 'aksam', 'gunubirlik']),
  durationMin: z.number().int().min(60).max(960),
  mode: TravelModeSchema,
  bestTime: SafeTextSchema(80),
  guestFriendly: z.boolean().default(true),
  stops: z.array(RouteStopSchema).min(2).max(16),
});

export type Route = z.infer<typeof RouteSchema>;
export const RouteListSchema = z.array(RouteSchema);

/**
 * Generates Google Maps multi-stop direction URL(s).
 * Google Maps supports up to ~9 intermediate waypoints per URL; longer routes split cleanly into legs.
 */
export function buildGoogleMapsRouteUrls(
  stops: readonly { geo: { lat: number; lng: number } }[],
  mode: TravelMode,
): string[] {
  if (stops.length < 2) return [];
  const maxStopsPerLeg = 10; // origin + 8 waypoints + destination
  const urls: string[] = [];

  let startIdx = 0;
  while (startIdx < stops.length - 1) {
    const endIdx = Math.min(startIdx + maxStopsPerLeg - 1, stops.length - 1);
    const segment = stops.slice(startIdx, endIdx + 1);
    const origin = segment[0];
    const dest = segment[segment.length - 1];
    if (!origin || !dest) break;

    const waypoints = segment
      .slice(1, -1)
      .map((s) => `${s.geo.lat},${s.geo.lng}`)
      .join('|');

    const params = new URLSearchParams({
      api: '1',
      origin: `${origin.geo.lat},${origin.geo.lng}`,
      destination: `${dest.geo.lat},${dest.geo.lng}`,
      travelmode: mode,
    });
    if (waypoints) params.set('waypoints', waypoints);
    urls.push(`https://www.google.com/maps/dir/?${params.toString()}`);

    startIdx = endIdx;
  }

  return urls;
}
