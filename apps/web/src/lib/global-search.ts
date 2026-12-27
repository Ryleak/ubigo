import { timeWindowDateKeys } from './events';
import {
  expandTokenSynonyms,
  normalizeTurkish,
  parseNaturalQuery,
  type NaturalTimeIntent,
} from './search';

/**
 * Tek arama dizini kaydı (sıkıştırılmış dizi biçimi: /veri/<şehir>/arama.json).
 * Türler:
 * - g: Rehber      ['g', slug, title, meta, keywords]
 * - e: Etkinlik    ['e', slug, title, meta, keywords, neighborhood, days?]
 * - p: Mekan/Kafe  ['p', slug, title, meta, keywords, neighborhood]
 * - m: Sinema      ['m', slug, title, meta, keywords]
 * - r: Rota        ['r', slug, title, meta, keywords]
 */
export type GlobalSearchKind = 'g' | 'e' | 'p' | 'm' | 'r';

export type RawSearchTuple = [
  kind: GlobalSearchKind,
  slug: string,
  title: string,
  meta: string,
  keywords: string,
  neighborhood?: string,
  days?: string[],
];

export interface GlobalSearchEntry {
  kind: GlobalSearchKind;
  slug: string;
  title: string;
  meta: string;
  href: string;
  neighborhood?: string;
  days?: string[];
  /** Önceden normalize edilmiş arama alanları. */
  normTitle: string;
  normAll: string;
}

export interface GlobalSearchGroup {
  kind: GlobalSearchKind;
  label: string;
  items: GlobalSearchEntry[];
  total: number;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DAY_RE = /^(?:\*|\d{4}-\d{2}-\d{2})$/;
const VALID_KINDS = new Set<GlobalSearchKind>(['g', 'e', 'p', 'm', 'r']);

export const GLOBAL_GROUP_LABELS: Record<GlobalSearchKind, string> = {
  g: 'Rehberler',
  e: 'Etkinlik & Atölyeler',
  p: 'Mekanlar & Kafeler',
  m: 'Sinema',
  r: 'Hazır Rotalar',
};

const GROUP_ORDER: readonly GlobalSearchKind[] = ['g', 'e', 'p', 'm', 'r'];

function entryHref(base: string, city: string, kind: GlobalSearchKind, slug: string): string {
  switch (kind) {
    case 'g':
      return `${base}/${city}/rehber/${slug}/`;
    case 'e':
      return `${base}/${city}/etkinlik/${slug}/`;
    case 'p':
      return `${base}/${city}/mekan/${slug}/`;
    case 'm':
      return `${base}/${city}/sinema/${slug}/`;
    case 'r':
      return `${base}/${city}/rota/${slug}/`;
  }
}

/** Sunucudan gelen JSON satırlarını savunmacı biçimde doğrular ve indekse dönüştürür. */
export function decodeGlobalSearchIndex(
  raw: unknown,
  base: string,
  city: string,
): GlobalSearchEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: GlobalSearchEntry[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const kind = row[0] as GlobalSearchKind;
    const slug = typeof row[1] === 'string' ? row[1].slice(0, 140) : '';
    const title = typeof row[2] === 'string' ? row[2].slice(0, 140) : '';
    const meta = typeof row[3] === 'string' ? row[3].slice(0, 140) : '';
    const keywords = typeof row[4] === 'string' ? row[4].slice(0, 260) : '';
    const neighborhood = typeof row[5] === 'string' ? row[5].slice(0, 80) : undefined;
    const days = Array.isArray(row[6])
      ? row[6].filter((d): d is string => typeof d === 'string' && DAY_RE.test(d)).slice(0, 14)
      : undefined;
    if (!VALID_KINDS.has(kind) || !SLUG_RE.test(slug) || !title) continue;
    const normTitle = normalizeTurkish(title);
    const normAll = normalizeTurkish(`${title} ${meta} ${keywords}`);
    entries.push({
      kind,
      slug,
      title,
      meta,
      href: entryHref(base, city, kind, slug),
      ...(neighborhood ? { neighborhood } : {}),
      ...(days && days.length > 0 ? { days } : {}),
      normTitle,
      normAll,
    });
  }
  return entries;
}

function scoreEntry(entry: GlobalSearchEntry, tokens: readonly string[]): number {
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    const variants = expandTokenSynonyms(token);
    for (let i = 0; i < variants.length; i += 1) {
      const v = variants[i] ?? '';
      if (!v) continue;
      const mult = i === 0 ? 1 : 0.85;
      let s = 0;
      if (entry.normTitle === v) s = 20;
      else if (entry.normTitle.startsWith(v) || entry.normTitle.includes(` ${v}`)) s = 14;
      else if (entry.normTitle.includes(v)) s = 10;
      else if (entry.normAll.includes(` ${v}`) || entry.normAll.startsWith(v)) s = 6;
      else if (entry.normAll.includes(v)) s = 4;
      const weighted = s * mult;
      if (weighted > best) best = weighted;
    }
    if (best === 0) return 0;
    total += best;
  }
  return total;
}

function matchesTimeDays(
  entry: GlobalSearchEntry,
  timeIntent: NaturalTimeIntent | null,
  wantedDays: ReadonlySet<string>,
): boolean {
  if (!timeIntent || entry.kind !== 'e' || !entry.days || entry.days.length === 0) return true;
  if (entry.days.includes('*')) return timeIntent !== 'tonight';
  return entry.days.some((d) => wantedDays.has(d));
}

/**
 * Tek sorguyu tüm türler (rehber, etkinlik/atölye, mekan/kafe, sinema, rota) içinde arar.
 * "yarın brunc", "bu akşam konser" gibi doğal zamanlı sorguları da anlar.
 */
export function searchGlobalIndex(
  entries: readonly GlobalSearchEntry[],
  query: string,
  options: { neighborhood?: string; limitPerGroup?: number; now?: Date } = {},
): GlobalSearchGroup[] {
  const { tokens, timeIntent } = parseNaturalQuery(query);
  if (tokens.length === 0 && !timeIntent) return [];
  const limitPerGroup = options.limitPerGroup ?? 4;
  const nb = options.neighborhood && options.neighborhood !== 'tumu' ? options.neighborhood : '';
  const wantedDays = timeIntent
    ? timeWindowDateKeys(timeIntent, options.now ?? new Date())
    : new Set<string>();

  const buckets = new Map<GlobalSearchKind, Array<{ entry: GlobalSearchEntry; score: number }>>();
  for (const entry of entries) {
    if (nb && (entry.kind === 'p' || entry.kind === 'e') && entry.neighborhood !== nb) {
      continue;
    }
    if (!matchesTimeDays(entry, timeIntent, wantedDays)) continue;

    // Yalnız zaman sözcüğü yazıldıysa ("yarın", "bugün") o günün etkinliklerini göster
    if (tokens.length === 0) {
      if (entry.kind !== 'e') continue;
      const list = buckets.get('e') ?? [];
      list.push({ entry, score: 1 });
      buckets.set('e', list);
      continue;
    }

    const score = scoreEntry(entry, tokens);
    if (score === 0) continue;
    const list = buckets.get(entry.kind) ?? [];
    list.push({ entry, score });
    buckets.set(entry.kind, list);
  }

  const groups: GlobalSearchGroup[] = [];
  for (const kind of GROUP_ORDER) {
    const list = buckets.get(kind);
    if (!list || list.length === 0) continue;
    list.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title, 'tr'));
    groups.push({
      kind,
      label: GLOBAL_GROUP_LABELS[kind],
      items: list.slice(0, limitPerGroup).map((x) => x.entry),
      total: list.length,
    });
  }
  return groups;
}

const indexFetchCache = new Map<string, Promise<GlobalSearchEntry[]>>();

/** Arama dizinini istemcide tembel (ilk odak/yazımda) yükler ve oturum boyunca önbellekler. */
export function loadGlobalSearchIndex(base: string, city: string): Promise<GlobalSearchEntry[]> {
  const url = `${base}/veri/${city}/arama.json`;
  const hit = indexFetchCache.get(url);
  if (hit) return hit;
  const promise = fetch(url, { credentials: 'same-origin' })
    .then((res) => {
      if (!res.ok) throw new Error(`Arama dizini yüklenemedi (${res.status})`);
      return res.json() as Promise<unknown>;
    })
    .then((raw) => decodeGlobalSearchIndex(raw, base, city))
    .catch(() => {
      indexFetchCache.delete(url);
      return [];
    });
  indexFetchCache.set(url, promise);
  return promise;
}
