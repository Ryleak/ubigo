import type { ExplorePlace, NeighborhoodItem } from './data';
import { BADGE_LABELS, CATEGORY_LABELS, MOOD_LABELS, isPlaceNew } from './labels';
import { ANKARA_CENTER, haversineKm, type Geo } from './geo';
import { isPlaceOpenNow, type OpenStatus } from './opening-hours';
import {
  normalizeTurkish,
  parseNaturalQuery,
  scoreSearchMatch,
  type SearchableFields,
} from './search';
import { matchesNeighborhood, neighborhoodSlugs, parseNeighborhoodParam } from './semt';

export type SortMode = 'akilli' | 'mesafe' | 'yeni';
export type PriceLevel = 1 | 2 | 3 | 4;

export interface PlaceFilters {
  query: string;
  category: string;
  subcategory: string;
  neighborhood: string;
  priceLevels: PriceLevel[];
  openNow: boolean;
  tags: string[];
  badge: string;
  maxDistanceKm: number | null;
  sort: SortMode;
}

export const DEFAULT_FILTERS: PlaceFilters = {
  query: '',
  category: 'tumu',
  subcategory: '',
  neighborhood: 'tumu',
  priceLevels: [],
  openNow: false,
  tags: [],
  badge: '',
  maxDistanceKm: null,
  sort: 'akilli',
};

export const DISTANCE_OPTIONS: ReadonlyArray<{ value: number | null; label: string }> = [
  { value: null, label: 'Tümü' },
  { value: 1, label: '1 km' },
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' },
  { value: 10, label: '10 km' },
];

export interface FilteredPlaceResult {
  place: ExplorePlace;
  distanceKm: number;
  openStatus: OpenStatus;
  searchScore: number;
  isNew: boolean;
}

export interface ReferenceLocation {
  geo: Geo;
  label: string;
  isGps: boolean;
  isNeighborhood: boolean;
}

/** Resolves the active geographic reference point: GPS > selected neighborhood > Kızılay center. */
export function resolveReferenceLocation(
  neighborhoodSlug: string,
  gpsGeo: Geo | null,
  neighborhoods: readonly NeighborhoodItem[],
): ReferenceLocation {
  if (gpsGeo) {
    return {
      geo: gpsGeo,
      label: 'Konumun (GPS)',
      isGps: true,
      isNeighborhood: false,
    };
  }

  const picked = neighborhoodSlugs(neighborhoodSlug)
    .map((slug) => neighborhoods.find((n) => n.slug === slug))
    .filter((n): n is NeighborhoodItem => n !== undefined);
  if (picked.length > 1) {
    // Birden çok semt: mesafe seçili semt merkezlerinin ortalamasından ölçülür.
    const lat = picked.reduce((sum, n) => sum + n.geo.lat, 0) / picked.length;
    const lng = picked.reduce((sum, n) => sum + n.geo.lng, 0) / picked.length;
    return {
      geo: { lat, lng },
      label: `${picked.length} semtin ortası`,
      isGps: false,
      isNeighborhood: true,
    };
  }
  if (picked.length === 1) {
    const found = picked[0];
    if (found) {
      return {
        geo: found.geo,
        label: `${found.name} merkezi`,
        isGps: false,
        isNeighborhood: true,
      };
    }
  }

  return {
    geo: ANKARA_CENTER,
    label: 'Kızılay merkezi',
    isGps: false,
    isNeighborhood: false,
  };
}

/** Filters and sorts places using Turkish-normalized search, opening hours, and distance. */
// Arama alanları yer başına bir kez kurulur; `scoreSearchMatch` normalize indeksi aynı nesne
// üzerinden önbellekler (her tuş vuruşunda binlerce kayıt yeniden normalize edilmez).
const searchableCache = new WeakMap<ExplorePlace, SearchableFields>();
export function searchableForPlace(place: ExplorePlace): SearchableFields {
  let item = searchableCache.get(place);
  if (!item) {
    const extraParts = [
      place.why ?? '',
      place.dishes ? place.dishes.join(' ') : '',
      place.workFriendly ? 'calisma ders laptop wifi sessiz' : '',
    ].filter(Boolean);
    item = {
      name: place.name,
      subcategories: place.subcategories,
      categoryLabel: CATEGORY_LABELS[place.category] ?? place.category,
      neighborhoodLabel: place.neighborhoodLabel,
      neighborhood: place.neighborhood,
      district: place.district,
      summary: place.summary,
      tags: place.tags,
      tagLabels: place.tags.map((t) => MOOD_LABELS[t] ?? t),
      address: place.address,
      ...(extraParts.length > 0 ? { extra: extraParts.join(' ') } : {}),
    };
    searchableCache.set(place, item);
  }
  return item;
}

// Açık/kapalı durumu dakika başına bir kez hesaplanır.
const openStatusCache = new WeakMap<ExplorePlace, { minute: number; value: OpenStatus }>();
function openStatusFor(place: ExplorePlace, now: Date): OpenStatus {
  const minute = Math.floor(now.getTime() / 60000);
  const hit = openStatusCache.get(place);
  if (hit && hit.minute === minute) return hit.value;
  const value = isPlaceOpenNow(place.openingHours, now);
  openStatusCache.set(place, { minute, value });
  return value;
}

export function filterAndSortPlaces(
  places: readonly ExplorePlace[],
  filters: PlaceFilters,
  refLocation: ReferenceLocation,
  now: Date = new Date(),
): FilteredPlaceResult[] {
  const { tokens } = parseNaturalQuery(filters.query);
  const results: FilteredPlaceResult[] = [];

  for (const place of places) {
    if (filters.category !== 'tumu' && place.category !== filters.category) continue;
    if (!matchesNeighborhood(filters.neighborhood, place.neighborhood)) continue;

    if (
      filters.subcategory &&
      !place.subcategories.some(
        (sub) => normalizeTurkish(sub) === normalizeTurkish(filters.subcategory),
      )
    ) {
      continue;
    }

    if (filters.priceLevels.length > 0 && !filters.priceLevels.includes(place.priceLevel)) {
      continue;
    }

    const isNew = place.badges.includes('yeni') || isPlaceNew(place.firstSeen, now);

    if (filters.badge) {
      if (filters.badge === 'yeni') {
        if (!isNew) continue;
      } else if (!place.badges.includes(filters.badge)) {
        continue;
      }
    }

    if (filters.tags.length > 0 && !filters.tags.every((tag) => place.tags.includes(tag))) {
      continue;
    }

    // Ucuz eleme önce: arama eşleşmesi mesafe ve açık-saat hesabından önce yapılır.
    const searchScore = tokens.length > 0 ? scoreSearchMatch(searchableForPlace(place), tokens) : 1;
    if (tokens.length > 0 && searchScore === 0) continue;

    const distanceKm = haversineKm(refLocation.geo, place.geo);
    if (filters.maxDistanceKm !== null && distanceKm > filters.maxDistanceKm) {
      continue;
    }

    const openStatus = openStatusFor(place, now);
    if (filters.openNow && openStatus.status !== 'open') {
      continue;
    }

    results.push({
      place,
      distanceKm,
      openStatus,
      searchScore,
      isNew,
    });
  }

  results.sort((a, b) => {
    if (filters.sort === 'mesafe') {
      const diff = a.distanceKm - b.distanceKm;
      if (Math.abs(diff) > 0.01) return diff;
      return b.place.score - a.place.score;
    }

    if (filters.sort === 'yeni') {
      const aTime = Date.parse(a.place.firstSeen) || 0;
      const bTime = Date.parse(b.place.firstSeen) || 0;
      if (bTime !== aTime) return bTime - aTime;
      return b.place.score - a.place.score;
    }

    // 'akilli': combine search relevance (when searching) with curation score + fresh boost
    if (tokens.length > 0 && b.searchScore !== a.searchScore) {
      return b.searchScore - a.searchScore;
    }
    const aSmart = a.place.score + (a.isNew ? 3 : 0) + (a.openStatus.status === 'open' ? 1 : 0);
    const bSmart = b.place.score + (b.isNew ? 3 : 0) + (b.openStatus.status === 'open' ? 1 : 0);
    if (bSmart !== aSmart) return bSmart - aSmart;
    return a.distanceKm - b.distanceKm;
  });

  return results;
}

/** Picks a random item from filtered results while avoiding immediate repeat when possible. */
export function pickRandomResult<T extends { place: { slug: string } }>(
  items: readonly T[],
  excludeSlug?: string,
  rng: () => number = Math.random,
): T | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0] ?? null;

  const pool = excludeSlug ? items.filter((item) => item.place.slug !== excludeSlug) : items;
  const activePool = pool.length > 0 ? pool : items;
  const index = Math.min(activePool.length - 1, Math.floor(rng() * activePool.length));
  return activePool[index] ?? null;
}

/** Counts non-default active filter controls (for the Filter button badge). */
export function countAdvancedFilters(filters: PlaceFilters): number {
  let count = 0;
  if (filters.subcategory) count += 1;
  count += filters.priceLevels.length;
  count += filters.tags.length;
  if (filters.badge) count += 1;
  if (filters.maxDistanceKm !== null) count += 1;
  return count;
}

const VALID_SORTS = new Set<SortMode>(['akilli', 'mesafe', 'yeni']);
const VALID_DISTANCES = new Set<number>([1, 3, 5, 10]);

/** Sanitizes and allowlist-validates URL query parameters into PlaceFilters. */
export function parseFiltersFromSearch(
  search: string,
  validNeighborhoods: ReadonlySet<string>,
  allSubcategories: readonly string[],
): PlaceFilters {
  const params = new URLSearchParams(search);
  const next: PlaceFilters = {
    ...DEFAULT_FILTERS,
    priceLevels: [],
    tags: [],
  };

  const qRaw = params.get('q') ?? '';
  const cleanedQ = qRaw.replace(/[<>]/g, '').trim().slice(0, 80);
  if (cleanedQ) next.query = cleanedQ;

  const catRaw = params.get('kategori') ?? '';
  if (catRaw && catRaw in CATEGORY_LABELS) {
    next.category = catRaw;
  }

  next.neighborhood = parseNeighborhoodParam(params.get('semt') ?? '', validNeighborhoods);

  const subRaw = params.get('alttur') ?? '';
  if (subRaw) {
    const matchedSub = allSubcategories.find(
      (s) => normalizeTurkish(s) === normalizeTurkish(subRaw),
    );
    if (matchedSub) next.subcategory = matchedSub;
  }

  const priceRaw = params.get('fiyat') ?? '';
  if (priceRaw) {
    const levels = new Set<PriceLevel>();
    for (const part of priceRaw.split(',')) {
      const n = Number(part.trim());
      if (n === 1 || n === 2 || n === 3 || n === 4) levels.add(n);
    }
    next.priceLevels = [...levels].sort((a, b) => a - b);
  }

  if (params.get('acik') === '1') {
    next.openNow = true;
  }

  const tagsRaw = params.get('etiket') ?? '';
  if (tagsRaw) {
    const validTags = new Set<string>();
    for (const part of tagsRaw.split(',')) {
      const t = part.trim();
      if (t in MOOD_LABELS) validTags.add(t);
    }
    next.tags = [...validTags];
  }

  const badgeRaw = params.get('rozet') ?? '';
  if (badgeRaw && badgeRaw in BADGE_LABELS) {
    next.badge = badgeRaw;
  }

  const distRaw = params.get('mesafe') ?? '';
  if (distRaw) {
    const d = Number(distRaw);
    if (VALID_DISTANCES.has(d)) next.maxDistanceKm = d;
  }

  const sortRaw = params.get('sirala') as SortMode | null;
  if (sortRaw && VALID_SORTS.has(sortRaw)) {
    next.sort = sortRaw;
  }

  return next;
}

/** Serializes active filters into clean URLSearchParams. */
export function filtersToSearchParams(filters: PlaceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set('q', filters.query.trim().slice(0, 80));
  if (filters.category !== 'tumu') params.set('kategori', filters.category);
  if (filters.neighborhood !== 'tumu') params.set('semt', filters.neighborhood);
  if (filters.subcategory) params.set('alttur', filters.subcategory);
  if (filters.priceLevels.length > 0) params.set('fiyat', filters.priceLevels.join(','));
  if (filters.openNow) params.set('acik', '1');
  if (filters.tags.length > 0) params.set('etiket', filters.tags.join(','));
  if (filters.badge) params.set('rozet', filters.badge);
  if (filters.maxDistanceKm !== null) params.set('mesafe', String(filters.maxDistanceKm));
  if (filters.sort !== 'akilli') params.set('sirala', filters.sort);
  return params;
}

/**
 * Arama indeksini boşta önceden kurar: ilk tuş vuruşunda binlerce kaydın normalize edilmesini
 * önler. Küçük parçalar hâlinde çalışır, ana iş parçacığını uzun süre bloklamaz.
 */
export function warmPlaceSearchIndex(places: readonly ExplorePlace[], chunk = 400): () => void {
  let cancelled = false;
  let i = 0;
  const w = globalThis as typeof globalThis & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  const schedule = (fn: () => void): void => {
    if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(fn, { timeout: 500 });
    else setTimeout(fn, 16);
  };
  const step = (): void => {
    if (cancelled) return;
    const end = Math.min(places.length, i + chunk);
    for (; i < end; i += 1) {
      const place = places[i];
      if (place) scoreSearchMatch(searchableForPlace(place), ['\u0000']);
    }
    if (i < places.length) schedule(step);
  };
  schedule(step);
  return () => {
    cancelled = true;
  };
}
