import { z } from './zod-csp';
import type { NeighborhoodItem, PlaceFeatures } from './data';
import type { PlanPreferences, PlannerPlace } from './planner';

/**
 * Plan sihirbazının mekan verisine erişimi tek yerden geçer: parça adları, adresleri ve
 * doğrulaması burada tanımlıdır. Parça biçimi değişirse yalnız bu dosya ve `plan-data.ts` değişir.
 */
export const PLAN_DATA_VERSION = 1;
export const PLAN_FEATURED_SHARD = 'seckin';
export const PLAN_OTHER_SHARD = 'semt-diger';

const SHARD_ID_RE = /^(?:seckin|semt-[a-z0-9]+(?:-[a-z0-9]+)*)$/;
const NB_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface PlanShardInfo {
  id: string;
  neighborhood?: string;
  count: number;
}

/** Sayfaya gömülen küçük özet: hangi parçalar var, semt başına mekan sayısı. */
export interface PlanDataManifest {
  city: string;
  version: number;
  shards: PlanShardInfo[];
  neighborhoodCounts: Record<string, number>;
}

export function shardIdForNeighborhood(neighborhood: string): string {
  return NB_SLUG_RE.test(neighborhood) && neighborhood.length <= 60
    ? `semt-${neighborhood}`
    : PLAN_OTHER_SHARD;
}

export function planShardUrl(base: string, city: string, shardId: string): string {
  return `${base}/${city}/plan/veri/${shardId}.json`;
}

export function planIndexUrl(base: string, city: string): string {
  return `${base}/${city}/plan/veri/dizin.json`;
}

/**
 * Tercihlere göre yüklenecek parçalar: seçkin liste + seçilen semt(ler) ve komşuları.
 * "Tüm Ankara" yalnız seçkin parçayı kullanır; hafta sonunda Pazar semti de eklenir.
 */
export function shardIdsForPreferences(
  prefs: PlanPreferences,
  neighborhoods: readonly NeighborhoodItem[],
  manifest: Pick<PlanDataManifest, 'shards'>,
): string[] {
  const available = new Set(manifest.shards.map((s) => s.id));
  const ids = new Set<string>([PLAN_FEATURED_SHARD]);
  const addNeighborhood = (slug: string | undefined) => {
    if (!slug || slug === 'tumu') return;
    ids.add(shardIdForNeighborhood(slug));
    const nb = neighborhoods.find((n) => n.slug === slug);
    for (const n of nb?.neighbors ?? []) ids.add(shardIdForNeighborhood(n));
  };
  addNeighborhood(prefs.neighborhood);
  if (prefs.duration === 'hafta-sonu') addNeighborhood(prefs.neighborhood2);
  return [...ids].filter((id) => available.has(id));
}

const SafeText = (max: number) => z.string().max(max);

const FeaturesSchema = z
  .object({
    outdoor: z.boolean().optional(),
    parking: z.boolean().optional(),
    kids: z.boolean().optional(),
    pets: z.boolean().optional(),
    alcohol: z.boolean().optional(),
    lateNight: z.boolean().optional(),
    wifi: z.boolean().optional(),
    workFriendly: z.boolean().optional(),
  })
  .strip();

const ShardPlaceSchema = z.object({
  id: SafeText(160).min(1),
  slug: z.string().min(2).max(120).regex(NB_SLUG_RE),
  name: SafeText(160).min(1),
  category: z.string().regex(/^[a-z-]{2,40}$/),
  subcategories: z.array(SafeText(60)).max(16),
  district: SafeText(80),
  neighborhood: SafeText(80),
  neighborhoodLabel: SafeText(80),
  address: SafeText(240),
  geo: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  priceLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  openingHours: SafeText(400).optional(),
  score: z.number().finite().min(-10000).max(10000),
  tags: z.array(SafeText(40)).max(40),
  features: FeaturesSchema.optional(),
  website: SafeText(500).optional(),
});

const ShardEnvelopeSchema = z.object({
  v: z.literal(PLAN_DATA_VERSION),
  places: z.array(z.unknown()).max(50000),
});

const IndexEnvelopeSchema = z.object({
  v: z.literal(PLAN_DATA_VERSION),
  shards: z.record(z.string().regex(SHARD_ID_RE), z.array(z.string().max(120)).max(50000)),
});

function toFeatures(raw: z.infer<typeof FeaturesSchema>): PlaceFeatures {
  const out: PlaceFeatures = {};
  for (const [key, value] of Object.entries(raw) as Array<[keyof PlaceFeatures, unknown]>) {
    if (typeof value === 'boolean') out[key] = value;
  }
  return out;
}

/** Parça içeriğini doğrular; bozuk kayıtları tek tek atar, geri kalanını döndürür. */
export function parsePlanShardPayload(json: unknown): PlannerPlace[] {
  const env = ShardEnvelopeSchema.safeParse(json);
  if (!env.success) return [];
  const out: PlannerPlace[] = [];
  for (const raw of env.data.places) {
    const r = ShardPlaceSchema.safeParse(raw);
    if (!r.success) continue;
    const p = r.data;
    out.push({
      id: p.id,
      slug: p.slug,
      name: p.name,
      category: p.category,
      subcategories: p.subcategories,
      district: p.district,
      neighborhood: p.neighborhood,
      neighborhoodLabel: p.neighborhoodLabel,
      address: p.address,
      geo: { lat: p.geo.lat, lng: p.geo.lng },
      priceLevel: p.priceLevel,
      score: p.score,
      tags: p.tags,
      ...(p.openingHours ? { openingHours: p.openingHours } : {}),
      ...(p.features ? { features: toFeatures(p.features) } : {}),
      ...(p.website ? { website: p.website } : {}),
    });
  }
  return out;
}

/** Slug dizinini doğrular: `slug → parça kimliği` eşlemesi döndürür. */
export function parsePlanIndexPayload(json: unknown): Map<string, string> {
  const env = IndexEnvelopeSchema.safeParse(json);
  const out = new Map<string, string>();
  if (!env.success) return out;
  for (const [shardId, slugs] of Object.entries(env.data.shards)) {
    if (shardId === PLAN_FEATURED_SHARD) continue;
    for (const slug of slugs) out.set(slug, shardId);
  }
  return out;
}

type FetchLike = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/**
 * Mekan parçalarını tembel yükleyen bellek içi depo. Her parça bir kez indirilir,
 * eşzamanlı istekler birleştirilir; seçkin parça ile semt parçaları slug'a göre tekilleştirilir.
 */
export class PlanPlaceStore {
  private readonly loaded = new Map<string, PlannerPlace[]>();
  private readonly inflight = new Map<string, Promise<void>>();
  private index: Map<string, string> | null = null;
  private cache: PlannerPlace[] | null = null;
  private readonly knownShards: ReadonlySet<string>;

  constructor(
    private readonly base: string,
    private readonly city: string,
    manifest: Pick<PlanDataManifest, 'shards'>,
    private readonly fetchImpl: FetchLike = (url) => fetch(url),
  ) {
    this.knownShards = new Set(manifest.shards.map((s) => s.id));
  }

  /** Yüklü tüm mekanlar (tekil). */
  get places(): readonly PlannerPlace[] {
    if (this.cache) return this.cache;
    const seen = new Set<string>();
    const out: PlannerPlace[] = [];
    for (const list of this.loaded.values()) {
      for (const p of list) {
        if (seen.has(p.slug)) continue;
        seen.add(p.slug);
        out.push(p);
      }
    }
    this.cache = out;
    return out;
  }

  has(shardId: string): boolean {
    return this.loaded.has(shardId);
  }

  /** Verilen parçaları (yüklenmemişse) indirir. Ağ hatasında parça boş sayılmaz, tekrar denenebilir. */
  async ensure(shardIds: readonly string[]): Promise<void> {
    const jobs = shardIds
      .filter((id) => SHARD_ID_RE.test(id) && this.knownShards.has(id) && !this.loaded.has(id))
      .map((id) => this.loadShard(id));
    await Promise.all(jobs);
  }

  private loadShard(id: string): Promise<void> {
    const existing = this.inflight.get(id);
    if (existing) return existing;
    const job = (async () => {
      try {
        const res = await this.fetchImpl(planShardUrl(this.base, this.city, id));
        if (!res.ok) return;
        const places = parsePlanShardPayload(await res.json());
        this.loaded.set(id, places);
        this.cache = null;
      } catch {
        // Ağ hatası: parça yüklenmedi; çağıran eksik veriyle devam eder.
      } finally {
        this.inflight.delete(id);
      }
    })();
    this.inflight.set(id, job);
    return job;
  }

  /** Paylaşılan bağlantıdaki mekanlar için gereken parçaları slug dizininden bulup yükler. */
  async ensureSlugs(slugs: readonly string[]): Promise<void> {
    const missing = slugs.filter((s) => !this.places.some((p) => p.slug === s));
    if (missing.length === 0) return;
    if (!this.index) {
      try {
        const res = await this.fetchImpl(planIndexUrl(this.base, this.city));
        this.index = res.ok ? parsePlanIndexPayload(await res.json()) : new Map();
      } catch {
        this.index = new Map();
      }
    }
    const ids = new Set<string>();
    for (const slug of missing) {
      const shard = this.index.get(slug);
      if (shard) ids.add(shard);
    }
    await this.ensure([...ids]);
  }
}
