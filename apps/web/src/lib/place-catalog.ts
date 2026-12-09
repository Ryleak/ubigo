import type { ExplorePlace, NeighborhoodItem } from './data';

/**
 * OSM geniş kataloğu: pipeline `data/<şehir>/places/explore/` altına kısa anahtarlı shard'lar yazar,
 * site bunları `/veri/<şehir>/kesif/<dosya>.json` olarak yayımlar. İstemci yalnız gerekeni çeker.
 */
export interface CatalogShardEntry {
  i: string;
  n: string;
  k: 'p' | 'a' | 's';
  c: string;
  s: string[];
  h: string;
  g: [number, number];
  p: 1 | 2 | 3 | 4;
  r: number;
  o?: string;
  t?: string[];
  b?: string[];
  f: string;
  a?: string;
  w?: string;
  ig?: string;
  x?: string;
}

export interface CatalogShardInfo {
  file: string;
  category: string;
  count: number;
  neighborhoods: string[];
  gzipBytes: number;
}

export interface CatalogManifest {
  version: string;
  generatedAt: string;
  total: number;
  featuredTotal: number;
  shards: CatalogShardInfo[];
  countsByCategory: Record<string, number>;
  countsByNeighborhood: Record<string, number>;
}

export const EMPTY_MANIFEST: CatalogManifest = {
  version: '0',
  generatedAt: '1970-01-01T00:00:00.000Z',
  total: 0,
  featuredTotal: 0,
  shards: [],
  countsByCategory: {},
  countsByNeighborhood: {},
};

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE_RE = /^[a-z0-9-]+\.json$/;
const SAFE_HTTPS_RE = /^https:\/\/[^\s"'<>]+$/i;

/** Manifest'i yalnız ihtiyaç duyulan alanlarla küçültür (ada prop'u olarak gönderilir). */
export function slimManifest(m: CatalogManifest): CatalogManifest {
  return {
    version: m.version,
    generatedAt: m.generatedAt,
    total: m.total,
    featuredTotal: m.featuredTotal,
    shards: m.shards.map((s) => ({
      file: s.file,
      category: s.category,
      count: s.count,
      neighborhoods: s.neighborhoods,
      gzipBytes: s.gzipBytes,
    })),
    countsByCategory: m.countsByCategory,
    countsByNeighborhood: m.countsByNeighborhood,
  };
}

/** Kategori ve/veya semt süzgecine uyan shard'ları seçer. */
export function selectShards(
  manifest: CatalogManifest,
  opts: { categories?: readonly string[]; neighborhood?: string } = {},
): CatalogShardInfo[] {
  const cats = opts.categories && opts.categories.length > 0 ? new Set(opts.categories) : null;
  return manifest.shards.filter((s) => {
    if (!FILE_RE.test(s.file)) return false;
    if (cats && !cats.has(s.category)) return false;
    if (opts.neighborhood && !s.neighborhoods.includes(opts.neighborhood)) return false;
    return true;
  });
}

function catalogSummary(entry: CatalogShardEntry, neighborhoodName: string): string {
  const [main, second] = entry.s;
  const label = (
    second && second !== 'Kahve' ? `${main}, ${second}` : (main ?? 'Mekan')
  ).toLocaleLowerCase('tr-TR');
  if (entry.c === 'gezilecek') return `${neighborhoodName} çevresinde ${label} türünde bir durak.`;
  if (entry.c === 'aktivite') return `${neighborhoodName} çevresinde ${label} için bir adres.`;
  return `${neighborhoodName} çevresinde ${label} seçeneği.`;
}

function str(v: unknown, max: number): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined;
}

function safeUrl(v: unknown): string | undefined {
  const s = str(v, 400);
  return s && SAFE_HTTPS_RE.test(s) ? s : undefined;
}

/**
 * Shard kaydını savunmacı biçimde doğrulayıp `ExplorePlace`e çevirir. Bozuk kayıt `null` döner.
 * Metinler Preact tarafından metin düğümü olarak basılır (HTML yorumlanmaz).
 */
export function decodeCatalogEntry(
  raw: unknown,
  neighborhoods: ReadonlyMap<string, NeighborhoodItem>,
  shardFile: string,
): ExplorePlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<CatalogShardEntry>;
  const id = str(e.i, 120);
  const name = str(e.n, 140);
  const category = str(e.c, 30);
  const nbSlug = str(e.h, 120);
  if (!id || !SLUG_RE.test(id) || !name || !category || !nbSlug) return null;
  if (!Array.isArray(e.g) || e.g.length !== 2) return null;
  const [lat, lng] = e.g;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const price = e.p === 1 || e.p === 2 || e.p === 3 || e.p === 4 ? e.p : 2;
  const subcategories = Array.isArray(e.s)
    ? e.s.filter((x): x is string => typeof x === 'string').slice(0, 3)
    : [];
  const nb = neighborhoods.get(nbSlug);
  const nbName = nb?.name ?? nbSlug;
  const entry = { ...e, s: subcategories, c: category } as CatalogShardEntry;
  const website = safeUrl(e.w);
  const instagram = safeUrl(e.ig);
  const hours = str(e.o, 180);
  return {
    id,
    slug: id,
    name,
    category,
    subcategories: subcategories.length > 0 ? subcategories : ['Mekan'],
    summary: catalogSummary(entry, nbName),
    district: nb?.district ?? '',
    neighborhood: nbSlug,
    neighborhoodLabel: nbName,
    address: str(e.a, 220) ?? `${nbName}${nb?.district ? `, ${nb.district}` : ''}`,
    geo: { lat, lng },
    priceLevel: price,
    ...(hours ? { openingHours: hours } : {}),
    score: typeof e.r === 'number' && Number.isFinite(e.r) ? e.r : 0,
    badges: Array.isArray(e.b) ? e.b.filter((x): x is string => typeof x === 'string') : [],
    tags: Array.isArray(e.t) ? e.t.filter((x): x is string => typeof x === 'string') : [],
    firstSeen: str(e.f, 30) ?? '2026-12-08',
    googleMaps: `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`,
    catalog: true,
    shard: shardFile,
    kind: e.k === 'a' ? 'activity' : e.k === 's' ? 'sight' : 'place',
    ...(website ? { website } : {}),
    ...(instagram ? { instagram } : {}),
    ...(typeof e.x === 'string' && /^(node|way|relation)\/\d{1,15}$/.test(e.x)
      ? { osmId: e.x }
      : {}),
  };
}

export function shardUrl(base: string, city: string, file: string, version: string): string {
  const name = file.replace(/\.json$/, '');
  return `${base}/veri/${city}/kesif/${name}.json?v=${encodeURIComponent(version)}`;
}

const shardCache = new Map<string, Promise<ExplorePlace[]>>();

/** Shard'ı indirir (aynı oturumda tekrar indirmez) ve çözümler. */
export function loadCatalogShard(
  base: string,
  city: string,
  shard: CatalogShardInfo,
  version: string,
  neighborhoods: ReadonlyMap<string, NeighborhoodItem>,
): Promise<ExplorePlace[]> {
  const url = shardUrl(base, city, shard.file, version);
  const cached = shardCache.get(url);
  if (cached) return cached;
  const promise = fetch(url, { credentials: 'same-origin' })
    .then((res) => {
      if (!res.ok) throw new Error(`Katalog yüklenemedi (${res.status})`);
      return res.json() as Promise<unknown>;
    })
    .then((data) => {
      if (!Array.isArray(data)) return [];
      const out: ExplorePlace[] = [];
      for (const raw of data) {
        const p = decodeCatalogEntry(raw, neighborhoods, shard.file);
        if (p) out.push(p);
      }
      return out;
    })
    .catch((err: unknown) => {
      shardCache.delete(url);
      throw err;
    });
  shardCache.set(url, promise);
  return promise;
}

/** Kart ve harita bağlantısı: kürasyon kayıtları statik sayfaya, katalog kayıtları tek sayfaya. */
export function placeDetailHref(
  base: string,
  city: string,
  place: Pick<ExplorePlace, 'slug' | 'catalog' | 'shard'>,
): string {
  if (place.catalog) {
    const params = new URLSearchParams({ id: place.slug });
    if (place.shard) params.set('k', place.shard.replace(/\.json$/, ''));
    return `${base}/${city}/yer/?${params.toString()}`;
  }
  return `${base}/${city}/mekan/${place.slug}/`;
}
