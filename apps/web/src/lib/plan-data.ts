import { getCityBundle, type PlaceItem } from './data';
import {
  PLAN_DATA_VERSION,
  PLAN_FEATURED_SHARD,
  shardIdForNeighborhood,
  type PlanDataManifest,
  type PlanShardInfo,
} from './plan-loader';
import type { PlannerPlace } from './planner';

/**
 * Derleme zamanında plan sihirbazı için mekan parçalarını üretir. Mekan verisine yalnız
 * mevcut veri katmanı (`data.ts`) üzerinden erişilir; dosya yollarını bilmez.
 */

/** "Tüm şehir" için kategori başına seçkin liste boyutu. */
const FEATURED_PER_CATEGORY = 30;

export interface PlanDataset {
  manifest: PlanDataManifest;
  shards: Map<string, PlannerPlace[]>;
  index: Record<string, string[]>;
}

/** Tam mekan kaydını planlayıcının ihtiyaç duyduğu yalın kayda çevirir. */
export function toPlannerPlace(place: PlaceItem): PlannerPlace {
  return {
    id: place.id,
    slug: place.slug,
    name: place.name,
    category: place.category,
    subcategories: place.subcategories,
    district: place.district,
    neighborhood: place.neighborhood,
    neighborhoodLabel: place.neighborhoodLabel,
    address: place.address,
    geo: place.geo,
    priceLevel: place.priceLevel,
    ...(place.openingHours ? { openingHours: place.openingHours } : {}),
    score: place.score,
    tags: place.tags,
    ...(place.features ? { features: place.features } : {}),
    ...(place.links.website ? { website: place.links.website } : {}),
  };
}

/** Saf yardımcı: mekan listesinden parçaları, özeti ve slug dizinini kurar. */
export function buildPlanDataset(city: string, places: readonly PlaceItem[]): PlanDataset {
  const shards = new Map<string, PlannerPlace[]>();
  const neighborhoodCounts: Record<string, number> = {};
  const byCategory = new Map<string, PlannerPlace[]>();

  for (const place of places) {
    const lite = toPlannerPlace(place);
    const shardId = shardIdForNeighborhood(place.neighborhood);
    const list = shards.get(shardId) ?? [];
    list.push(lite);
    shards.set(shardId, list);
    neighborhoodCounts[place.neighborhood] = (neighborhoodCounts[place.neighborhood] ?? 0) + 1;
    const cat = byCategory.get(place.category) ?? [];
    cat.push(lite);
    byCategory.set(place.category, cat);
  }

  for (const list of shards.values()) list.sort((a, b) => b.score - a.score);

  const featured: PlannerPlace[] = [];
  for (const list of byCategory.values()) {
    featured.push(...[...list].sort((a, b) => b.score - a.score).slice(0, FEATURED_PER_CATEGORY));
  }
  shards.set(PLAN_FEATURED_SHARD, featured);

  const index: Record<string, string[]> = {};
  const shardInfos: PlanShardInfo[] = [];
  for (const [id, list] of [...shards.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    index[id] = list.map((p) => p.slug);
    const nb = id.startsWith('semt-') ? list[0]?.neighborhood : undefined;
    shardInfos.push({ id, count: list.length, ...(nb ? { neighborhood: nb } : {}) });
  }

  return {
    manifest: { city, version: PLAN_DATA_VERSION, shards: shardInfos, neighborhoodCounts },
    shards,
    index,
  };
}

const datasetCache = new Map<string, PlanDataset>();

/** Şehrin plan veri kümesi (derleme boyunca bir kez hesaplanır). */
export function getPlanDataset(city: string): PlanDataset {
  const cached = datasetCache.get(city);
  if (cached) return cached;
  const bundle = getCityBundle(city);
  const dataset = buildPlanDataset(bundle.config.slug, bundle.places);
  datasetCache.set(city, dataset);
  return dataset;
}
