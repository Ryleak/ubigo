import { ANKARA_BOUNDS, assignNeighborhood, isWithinBounds, type CityBounds } from '../core/geo.js';
import { computePlaceScore } from '../core/score.js';
import { shortHash, slugifyTurkish } from '../core/text-tr.js';
import {
  PlaceSchema,
  type CategoryId,
  type Neighborhood,
  type Place,
  type PlaceKind,
  type PriceLevel,
} from '../schemas/index.js';
import { sanitizeHttpsUrl, sanitizeText } from '../sanitize.js';
import type { Collector, CollectorContext, CollectorResult } from './base.js';

export function buildFoursquareSearchUrl(lat = 39.9208, lng = 32.8541): string {
  return `https://api.foursquare.com/v3/places/search?ll=${lat},${lng}&radius=18000&limit=50&fields=fsq_id,name,geocodes,location,categories,website,price,rating,stats,hours`;
}

export const FOURSQUARE_SEARCH_URL = buildFoursquareSearchUrl(39.9208, 32.8541);

export interface FoursquarePlaceRaw {
  fsq_id: string;
  name: string;
  geocodes?: {
    main?: { latitude: number; longitude: number };
  };
  location?: {
    formatted_address?: string;
    address?: string;
    locality?: string;
  };
  categories?: Array<{ id?: number; name?: string }>;
  website?: string;
  price?: number;
  rating?: number;
  stats?: { total_ratings?: number };
  hours?: { display?: string };
}

export interface FoursquareSearchResponse {
  results: FoursquarePlaceRaw[];
}

function mapFsqCategory(categories: readonly { name?: string }[] | undefined): {
  kind: PlaceKind;
  category: CategoryId;
  subcategories: string[];
} {
  const names = (categories ?? [])
    .map((c) => sanitizeText(c.name ?? '', 40))
    .filter((n) => n.length > 0);
  const joined = names.join(' ').toLowerCase();

  if (joined.includes('coffee') || joined.includes('cafe') || joined.includes('tea')) {
    return { kind: 'place', category: 'kahve', subcategories: names.length ? names : ['Kahve'] };
  }
  if (joined.includes('bar') || joined.includes('pub') || joined.includes('club')) {
    return {
      kind: 'place',
      category: 'gece-hayati',
      subcategories: names.length ? names : ['Bar'],
    };
  }
  if (joined.includes('museum') || joined.includes('park') || joined.includes('art')) {
    return { kind: 'sight', category: 'gezilecek', subcategories: names.length ? names : ['Müze'] };
  }
  if (joined.includes('bowling') || joined.includes('arcade') || joined.includes('escape')) {
    return {
      kind: 'activity',
      category: 'aktivite',
      subcategories: names.length ? names : ['Aktivite'],
    };
  }
  return {
    kind: 'place',
    category: 'yemek',
    subcategories: names.length ? names.slice(0, 4) : ['Restoran'],
  };
}

/**
 * Normalizes a Foursquare Places v3 search item (factual metadata + numeric rating signal only;
 * proprietary tips/review text are NEVER fetched or stored).
 */
export function normalizeFsqPlace(
  raw: FoursquarePlaceRaw,
  neighborhoods: readonly Neighborhood[],
  nowIso: string,
  cityContext: { city?: string; cityName?: string; bounds?: CityBounds } = {},
): Place | null {
  const citySlug = cityContext.city ?? 'ankara';
  const cityName = cityContext.cityName ?? 'Ankara';
  const bounds = cityContext.bounds ?? ANKARA_BOUNDS;
  const name = sanitizeText(raw.name ?? '', 140);
  if (name.length < 2) return null;

  const lat = raw.geocodes?.main?.latitude;
  const lng = raw.geocodes?.main?.longitude;
  if (lat === undefined || lng === undefined || !isWithinBounds({ lat, lng }, bounds)) return null;

  const mapped = mapFsqCategory(raw.categories);
  const neighborhood = assignNeighborhood({ lat, lng }, neighborhoods, [raw.location?.locality]);
  const address = sanitizeText(
    raw.location?.formatted_address ??
      raw.location?.address ??
      `${neighborhood.name}, ${neighborhood.district}/${cityName}`,
    220,
  );

  const rawPrice = raw.price ?? 2;
  const priceLevel: PriceLevel = rawPrice <= 1 ? 1 : rawPrice === 2 ? 2 : rawPrice === 3 ? 3 : 4;
  const website = raw.website ? (sanitizeHttpsUrl(raw.website) ?? undefined) : undefined;
  const openingHours = raw.hours?.display ? sanitizeText(raw.hours.display, 180) : undefined;

  const ratings =
    raw.rating !== undefined && raw.rating > 0
      ? [
          {
            source: 'foursquare',
            value: raw.rating,
            scaleMax: 10,
            count: Math.max(1, raw.stats?.total_ratings ?? 10),
          },
        ]
      : undefined;

  const score = computePlaceScore({
    ...(ratings ? { ratings } : {}),
    verified: false,
    status: 'active',
    sourceCount: 1,
    firstSeen: nowIso,
    lastSeen: nowIso,
    now: new Date(nowIso),
  });

  const slugBase = slugifyTurkish(name, 88);
  const id = `${slugBase}-${shortHash(`fsq:${raw.fsq_id}`, 6)}`;

  const parsed = PlaceSchema.safeParse({
    id,
    city: citySlug,
    kind: mapped.kind,
    name,
    slug: id,
    category: mapped.category,
    subcategories: mapped.subcategories,
    summary: sanitizeText(
      `${neighborhood.name} çevresinde ${mapped.subcategories[0]} noktası.`,
      240,
    ),
    district: neighborhood.district,
    neighborhood: neighborhood.slug,
    neighborhoodLabel: neighborhood.name,
    address,
    geo: { lat, lng },
    priceLevel,
    ...(openingHours ? { openingHours } : {}),
    score,
    badges: [],
    tags: [],
    features: {},
    verified: false,
    firstSeen: nowIso,
    lastSeen: nowIso,
    updatedAt: nowIso,
    status: 'active',
    sources: [
      {
        source: 'foursquare',
        externalId: sanitizeText(raw.fsq_id, 120),
        url: `https://foursquare.com/v/${encodeURIComponent(raw.fsq_id)}`,
        fetchedAt: nowIso,
      },
    ],
    links: {
      googleMaps: `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`,
      ...(website ? { website } : {}),
    },
  });

  return parsed.success ? parsed.data : null;
}

export interface FoursquareCollectorOptions {
  enabled?: boolean;
  apiKey?: string;
  endpointUrl?: string;
  center?: { lat: number; lng: number };
  bounds?: CityBounds;
  cityName?: string;
  fixtureData?: FoursquareSearchResponse;
}

/**
 * Optional Foursquare Places v3 collector.
 * Disabled unless BOTH `UBIGO_ENABLE_FOURSQUARE=1` (verified ToS/TTL compliance for public repo)
 * and `FSQ_API_KEY` are explicitly configured.
 */
export function createFoursquareCollector(
  options: FoursquareCollectorOptions = {},
): Collector<Place> {
  const endpointUrl =
    options.endpointUrl ??
    (options.center
      ? buildFoursquareSearchUrl(options.center.lat, options.center.lng)
      : FOURSQUARE_SEARCH_URL);

  return {
    name: 'foursquare',
    kind: 'places',
    sourceUrl: endpointUrl,
    license: 'Foursquare Places API Terms (opt-in)',
    rateLimitPerDay: 50,
    minDelayMs: 1100,
    isFullSnapshot: false,

    async collect(ctx: CollectorContext): Promise<CollectorResult<Place>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];

      const enabled = options.enabled ?? process.env['UBIGO_ENABLE_FOURSQUARE'] === '1';
      const apiKey = options.apiKey ?? process.env['FSQ_API_KEY'];

      if (!options.fixtureData && (!enabled || !apiKey)) {
        return {
          source: 'foursquare',
          status: 'skipped',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings: [
            'Foursquare collector devre dışı: UBIGO_ENABLE_FOURSQUARE=1 ve FSQ_API_KEY gerekir (kamusal repo ToS uyumu).',
          ],
        };
      }

      let payload: FoursquareSearchResponse | null = options.fixtureData ?? null;
      if (!payload && apiKey) {
        try {
          const res = await ctx.http.requestJson<FoursquareSearchResponse>(endpointUrl, {
            method: 'GET',
            headers: { Authorization: apiKey, Accept: 'application/json' },
            allowedHosts: ['api.foursquare.com'],
          });
          payload = res.data;
        } catch (err: unknown) {
          return {
            source: 'foursquare',
            status: 'error',
            fetchedAt,
            items: [],
            rawCount: 0,
            skippedCount: 0,
            warnings,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }

      const rawList = Array.isArray(payload?.results) ? payload.results : [];
      const items: Place[] = [];
      let skippedCount = 0;

      for (const raw of rawList) {
        const normalized = normalizeFsqPlace(raw, ctx.neighborhoods, fetchedAt, {
          city: ctx.city,
          ...(options.cityName ? { cityName: options.cityName } : {}),
          ...(options.bounds ? { bounds: options.bounds } : {}),
        });
        if (normalized) {
          items.push(normalized);
        } else {
          skippedCount += 1;
        }
      }

      return {
        source: 'foursquare',
        status: 'ok',
        fetchedAt,
        items,
        rawCount: rawList.length,
        skippedCount,
        warnings,
      };
    },
  };
}
