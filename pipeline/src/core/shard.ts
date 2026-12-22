import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { isCuratedPlace } from './dedupe.js';
import { PlaceListSchema, type CitySlug, type Neighborhood, type Place } from '../schemas/index.js';

export const MAX_SHARD_GZIP_BYTES = 150 * 1024;

export const EXPLORE_CATEGORIES = [
  'yemek',
  'kahve',
  'gece-hayati',
  'aktivite',
  'gezilecek',
  'sinema',
] as const;

export interface PlaceIndexEntry {
  id: string;
  slug: string;
  name: string;
  kind: Place['kind'];
  category: Place['category'];
  subcategories: string[];
  summary: string;
  district: string;
  neighborhood: string;
  neighborhoodLabel: string;
  address: string;
  geo: Place['geo'];
  priceLevel: Place['priceLevel'];
  openingHours?: string;
  score: number;
  badges: Place['badges'];
  tags: Place['tags'];
  firstSeen: string;
  status: Place['status'];
  googleMaps: string;
}

export interface CitySourceMeta {
  name: string;
  status: 'ok' | 'not-modified' | 'skipped' | 'error';
  lastFetchedAt: string;
  itemCount: number;
  /** Alışılmış kayıt sayısı; sessizce boşalan kaynağı yakalar (`source-watch.ts`). */
  typicalItemCount?: number;
  etag?: string;
  lastModified?: string;
  error?: string;
}

export interface CityMeta {
  city: CitySlug;
  displayName: string;
  updatedAt: string;
  counts: {
    places: number;
    activities: number;
    totalVenues: number;
    hiddenGems: number;
    /** Gezilecek yer (kind=sight) sayısı; `places` bunu da içerir. */
    sights?: number;
    /** OSM geniş kataloğundan gelen (editör onaysız) aktif kayıt sayısı. */
    catalog?: number;
    events: number;
    movies: number;
    routes: number;
    daytrips: number;
  };
  sources: CitySourceMeta[];
}

export interface ShardMetric {
  file: string;
  itemCount: number;
  rawBytes: number;
  gzipBytes: number;
  withinBudget: boolean;
}

export interface WriteShardsResult {
  allCount: number;
  /** Kanonik `all.json` ölçümü (istemciye gönderilmez, bütçeye dahil değil). */
  allJson: ShardMetric;
  shards: ShardMetric[];
  oversizedShards: ShardMetric[];
}

export function toPlaceIndexEntry(place: Place): PlaceIndexEntry {
  return {
    id: place.id,
    slug: place.slug,
    name: place.name,
    kind: place.kind,
    category: place.category,
    subcategories: place.subcategories,
    summary: place.summary,
    district: place.district,
    neighborhood: place.neighborhood,
    neighborhoodLabel: place.neighborhoodLabel,
    address: place.address,
    geo: place.geo,
    priceLevel: place.priceLevel,
    ...(place.openingHours ? { openingHours: place.openingHours } : {}),
    score: place.score,
    badges: place.badges,
    tags: place.tags,
    firstSeen: place.firstSeen,
    status: place.status,
    googleMaps: place.links.googleMaps,
  };
}

/** Kaynağı yalnız OSM olan, editör onaysız kayıtlar "geniş katalog" sayılır; gerisi öne çıkan. */
export function isFeaturedPlace(place: Place): boolean {
  return isCuratedPlace(place);
}

/**
 * İstemcide tembel yüklenen sıkıştırılmış keşif kaydı (kısa anahtarlar bilinçli).
 * Özet, semt adı ve ilçe istemcide `neighborhoods.json` ile türetilir.
 */
export interface ExploreShardEntry {
  /** id/slug */
  i: string;
  /** ad */
  n: string;
  /** tür: p=place, a=activity, s=sight */
  k: 'p' | 'a' | 's';
  /** kategori */
  c: Place['category'];
  /** alt türler (en çok 3) */
  s: string[];
  /** semt slug */
  h: string;
  /** [lat, lng] 5 ondalık */
  g: [number, number];
  /** fiyat seviyesi */
  p: Place['priceLevel'];
  /** skor */
  r: number;
  /** çalışma saatleri */
  o?: string;
  /** ruh hali etiketleri */
  t?: Place['tags'];
  /** rozetler */
  b?: Place['badges'];
  /** ilk görülme (YYYY-MM-DD) */
  f: string;
  /** adres */
  a?: string;
  /** web sitesi */
  w?: string;
  /** instagram */
  ig?: string;
  /** OSM öğe kimliği (node/123) */
  x?: string;
}

export interface ExploreShardInfo {
  file: string;
  category: Place['category'];
  count: number;
  neighborhoods: string[];
  gzipBytes: number;
}

export interface ExploreManifest {
  version: string;
  generatedAt: string;
  total: number;
  featuredTotal: number;
  shards: ExploreShardInfo[];
  countsByCategory: Record<string, number>;
  countsByNeighborhood: Record<string, number>;
}

/** Keşif shard'ı başına en fazla kayıt; ~35–60 KB gz'e denk gelir (bütçe 150 KB gz). */
export const EXPLORE_SHARD_MAX_ITEMS = 1500;

const KIND_CODE: Record<Place['kind'], ExploreShardEntry['k']> = {
  place: 'p',
  activity: 'a',
  sight: 's',
};

function round5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

export function toExploreShardEntry(place: Place): ExploreShardEntry {
  const osmRef = place.sources.find((s) => s.source === 'osm-overpass');
  return {
    i: place.id,
    n: place.name,
    k: KIND_CODE[place.kind],
    c: place.category,
    s: place.subcategories.slice(0, 3),
    h: place.neighborhood,
    g: [round5(place.geo.lat), round5(place.geo.lng)],
    p: place.priceLevel,
    r: place.score,
    ...(place.openingHours ? { o: place.openingHours } : {}),
    ...(place.tags.length > 0 ? { t: place.tags } : {}),
    ...(place.badges.length > 0 ? { b: place.badges } : {}),
    f: place.firstSeen.slice(0, 10),
    ...(place.address ? { a: place.address } : {}),
    ...(place.links.website ? { w: place.links.website } : {}),
    ...(place.links.instagram ? { ig: place.links.instagram } : {}),
    ...(osmRef ? { x: osmRef.externalId } : {}),
  };
}

function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Kayıt başına bir satır: git farkları okunur kalır, boyut girintili JSON'un yarısı kadar. */
function serializeLines(items: readonly unknown[]): string {
  if (items.length === 0) return '[]\n';
  return `[\n${items.map((i) => JSON.stringify(i)).join(',\n')}\n]\n`;
}

async function writeMeasuredJson(
  filePath: string,
  payload: unknown,
  relativeLabel: string,
  compact = false,
): Promise<ShardMetric> {
  const serialized =
    compact && Array.isArray(payload)
      ? serializeLines(payload)
      : `${JSON.stringify(payload, null, 2)}\n`;
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, serialized, 'utf8');

  const buf = Buffer.from(serialized, 'utf8');
  const gz = gzipSync(buf);
  const itemCount = Array.isArray(payload) ? payload.length : 1;

  return {
    file: relativeLabel,
    itemCount,
    rawBytes: buf.byteLength,
    gzipBytes: gz.byteLength,
    withinBudget: gz.byteLength <= MAX_SHARD_GZIP_BYTES,
  };
}

/**
 * Shard üretimi:
 * - `places/all.json`: tüm kayıtlar (kanonik, yalnız derleme/pipeline; istemciye gönderilmez).
 * - `places/<semt>.json`, `places/categories/<kategori>.json`, `places/index.json`: öne çıkan
 *   (editör/topluluk/forum kaynaklı) kayıtlar, tam şema.
 * - `places/explore/<kategori>-<n>.json` + `manifest.json`: OSM geniş kataloğu, sıkıştırılmış,
 *   semt sınırlarında bölünmüş; istemci yalnız gereken kategori/semt shard'larını tembel yükler.
 */
export async function writePlaceShards(
  cityDir: string,
  places: readonly Place[],
  neighborhoods: readonly Neighborhood[],
  generatedAtIso: string = new Date().toISOString(),
): Promise<WriteShardsResult> {
  const validated = PlaceListSchema.parse(places);
  const sorted = [...validated].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name, 'tr') || a.id.localeCompare(b.id),
  );

  const placesDir = path.join(cityDir, 'places');
  const categoriesDir = path.join(placesDir, 'categories');
  const exploreDir = path.join(placesDir, 'explore');
  await mkdir(categoriesDir, { recursive: true });
  await mkdir(exploreDir, { recursive: true });

  const shards: ShardMetric[] = [];

  // Kanonik tam liste — bütçe dışı (istemciye gitmez).
  const allMetric = await writeMeasuredJson(
    path.join(placesDir, 'all.json'),
    sorted,
    'places/all.json',
    true,
  );

  const active = sorted.filter((p) => p.status !== 'closed');
  const featured = sorted.filter(isFeaturedPlace);
  const featuredActive = featured.filter((p) => p.status !== 'closed');
  const catalog = active.filter((p) => !isFeaturedPlace(p));

  shards.push(
    await writeMeasuredJson(
      path.join(placesDir, 'index.json'),
      featuredActive.map(toPlaceIndexEntry),
      'places/index.json',
    ),
  );

  // Semt shard'ları (öne çıkan kayıtlar)
  const byNeighborhood = new Map<string, Place[]>();
  for (const n of neighborhoods) {
    byNeighborhood.set(n.slug, []);
  }
  for (const p of featured) {
    const bucket = byNeighborhood.get(p.neighborhood);
    if (bucket) {
      bucket.push(p);
    } else {
      byNeighborhood.set(p.neighborhood, [p]);
    }
  }
  for (const [slug, items] of byNeighborhood.entries()) {
    shards.push(
      await writeMeasuredJson(path.join(placesDir, `${slug}.json`), items, `places/${slug}.json`),
    );
  }

  // Kategori shard'ları (öne çıkan kayıtlar)
  const byCategory = new Map<string, Place[]>();
  for (const cat of EXPLORE_CATEGORIES) {
    byCategory.set(cat, []);
  }
  for (const p of featured) {
    const bucket = byCategory.get(p.category) ?? [];
    bucket.push(p);
    byCategory.set(p.category, bucket);
  }
  for (const [cat, items] of byCategory.entries()) {
    shards.push(
      await writeMeasuredJson(
        path.join(categoriesDir, `${cat}.json`),
        items,
        `places/categories/${cat}.json`,
      ),
    );
  }

  // Keşif kataloğu shard'ları (semt × kategori, boyut tavanlı)
  const neighborhoodOrder = new Map(neighborhoods.map((n, idx) => [n.slug, idx]));
  const exploreInfos: ExploreShardInfo[] = [];
  const writtenExplore = new Set<string>();
  const versionParts: string[] = [];
  const catalogByCategory = new Map<string, Place[]>();
  for (const p of catalog) {
    const bucket = catalogByCategory.get(p.category) ?? [];
    bucket.push(p);
    catalogByCategory.set(p.category, bucket);
  }

  for (const [cat, items] of [...catalogByCategory.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const groups = new Map<string, Place[]>();
    for (const p of items) {
      const g = groups.get(p.neighborhood) ?? [];
      g.push(p);
      groups.set(p.neighborhood, g);
    }
    const orderedGroups = [...groups.entries()].sort(
      (a, b) =>
        (neighborhoodOrder.get(a[0]) ?? 9999) - (neighborhoodOrder.get(b[0]) ?? 9999) ||
        a[0].localeCompare(b[0]),
    );

    const chunks: Place[][] = [];
    let current: Place[] = [];
    for (const [, groupItems] of orderedGroups) {
      if (current.length > 0 && current.length + groupItems.length > EXPLORE_SHARD_MAX_ITEMS) {
        chunks.push(current);
        current = [];
      }
      for (const item of groupItems) {
        if (current.length >= EXPLORE_SHARD_MAX_ITEMS) {
          chunks.push(current);
          current = [];
        }
        current.push(item);
      }
    }
    if (current.length > 0) chunks.push(current);

    for (let idx = 0; idx < chunks.length; idx += 1) {
      const chunk = chunks[idx] ?? [];
      const file = `${cat}-${idx + 1}.json`;
      const entries = chunk.map(toExploreShardEntry);
      const metric = await writeMeasuredJson(
        path.join(exploreDir, file),
        entries,
        `places/explore/${file}`,
        true,
      );
      shards.push(metric);
      writtenExplore.add(file);
      versionParts.push(`${file}:${metric.rawBytes}:${hashString(JSON.stringify(entries))}`);
      exploreInfos.push({
        file,
        category: cat as Place['category'],
        count: chunk.length,
        neighborhoods: [...new Set(chunk.map((p) => p.neighborhood))],
        gzipBytes: metric.gzipBytes,
      });
    }
  }

  // Eski/artık keşif shard'larını temizle (kayıt silinmez; yalnız türetilmiş dosya yenilenir).
  for (const name of await readdir(exploreDir)) {
    if (name.endsWith('.json') && name !== 'manifest.json' && !writtenExplore.has(name)) {
      await rm(path.join(exploreDir, name), { force: true });
    }
  }

  const countsByCategory: Record<string, number> = {};
  const countsByNeighborhood: Record<string, number> = {};
  for (const p of active) {
    countsByCategory[p.category] = (countsByCategory[p.category] ?? 0) + 1;
    countsByNeighborhood[p.neighborhood] = (countsByNeighborhood[p.neighborhood] ?? 0) + 1;
  }

  const manifest: ExploreManifest = {
    version: hashString(versionParts.join('|')),
    generatedAt: generatedAtIso,
    total: active.length,
    featuredTotal: featuredActive.length,
    shards: exploreInfos,
    countsByCategory,
    countsByNeighborhood,
  };
  shards.push(
    await writeMeasuredJson(
      path.join(exploreDir, 'manifest.json'),
      manifest,
      'places/explore/manifest.json',
    ),
  );

  const oversizedShards = shards.filter((s) => !s.withinBudget);
  return {
    allCount: sorted.length,
    allJson: allMetric,
    shards,
    oversizedShards,
  };
}

/**
 * Recomputes `meta.json` counts from live city data and merges updated source run statuses.
 */
export function buildUpdatedMeta(
  prevMeta: CityMeta,
  places: readonly Place[],
  sourceUpdates: readonly CitySourceMeta[],
  updatedAtIso: string,
): CityMeta {
  const active = places.filter((p) => p.status !== 'closed');
  const activities = active.filter((p) => p.kind === 'activity').length;
  const nonActivities = active.length - activities;
  const hiddenGems = active.filter((p) => p.badges.includes('gizli-cevher')).length;
  const sights = active.filter((p) => p.kind === 'sight').length;
  const catalog = active.filter((p) => !isFeaturedPlace(p)).length;

  const sourceMap = new Map<string, CitySourceMeta>();
  for (const s of prevMeta.sources) {
    sourceMap.set(s.name, s);
  }
  for (const u of sourceUpdates) {
    sourceMap.set(u.name, u);
  }

  return {
    ...prevMeta,
    updatedAt: updatedAtIso,
    counts: {
      ...prevMeta.counts,
      places: nonActivities,
      activities,
      totalVenues: active.length,
      hiddenGems,
      sights,
      catalog,
    },
    sources: [...sourceMap.values()],
  };
}
