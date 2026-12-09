import { z } from './zod-csp';
import { ANKARA_CINEMA_HALLS } from './movies';
import {
  COMPANION_OPTIONS,
  DURATION_OPTIONS,
  FILTER_OPTIONS,
  INTEREST_OPTIONS,
  PLAN_SLOT_IDS,
  WHEN_OPTIONS,
  defaultFiltersFor,
  filtersFromBits,
  filtersToBits,
  isValidCalendarDateKey,
  type BudgetLevel,
  type GeneratedPlan,
  type PlanBlockKind,
  type PlanCatalog,
  type PlanPreferences,
  type SharedBlockRef,
  type ShortlistCandidate,
} from './planner';

const SAFE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_TEXT_RE = /^[A-Za-z0-9ÇĞİÖŞÜçğıöşü .,!?&()\-+·:/]{1,60}$/;
const UNSAFE_SCHEME_RE = /(?:javascript|data|vbscript)\s*:|<|>|__proto__|constructor|prototype/i;
const MAX_TOKEN_LENGTH = 4096;
/** v2 bağlantıda en fazla blok (hafta sonu + elle eklenenler). */
const MAX_V2_BLOCKS = 24;

const SafeSlugSchema = z.string().min(2).max(120).regex(SAFE_SLUG_RE, 'Geçersiz kimlik biçimi');

const SafeNeighborhoodSchema = z
  .string()
  .min(2)
  .max(60)
  .regex(SAFE_SLUG_RE, 'Geçersiz semt biçimi');

const SafeDateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((val) => isValidCalendarDateKey(val), 'Geçersiz takvim tarihi');

const SafeTitleSchema = z
  .string()
  .min(1)
  .max(60)
  .regex(SAFE_TEXT_RE, 'Geçersiz başlık karakteri')
  .refine((val) => !UNSAFE_SCHEME_RE.test(val), 'Güvensiz içerik');

const SharedBlockTupleSchema = z
  .tuple([
    z.enum(['p', 'e', 'm']),
    SafeSlugSchema,
    z.number().int().min(0).max(1439),
    z.number().int().min(1).max(1800),
  ])
  .rest(SafeSlugSchema)
  .refine((arr) => arr.length <= 5, 'Çok fazla blok alanı')
  .refine((arr) => arr[3] > arr[2], 'Bitiş saati başlangıçtan sonra olmalı');

const SharedPlanTupleSchema = z.tuple([
  z.literal(1),
  z
    .number()
    .int()
    .min(0)
    .max(COMPANION_OPTIONS.length - 1),
  z
    .number()
    .int()
    .min(0)
    .max(WHEN_OPTIONS.length - 1),
  z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  SafeNeighborhoodSchema,
  z
    .number()
    .int()
    .min(0)
    .max(INTEREST_OPTIONS.length - 1),
  SafeDateKeySchema,
  z.array(SharedBlockTupleSchema).min(1).max(5),
]);

const SharedBlockV2BaseSchema = [
  z.enum(['p', 'e', 'm']),
  SafeSlugSchema,
  z.number().int().min(0).max(1439),
  z.number().int().min(1).max(1800),
  z.union([z.literal(0), z.literal(1)]),
  z
    .number()
    .int()
    .min(0)
    .max(PLAN_SLOT_IDS.length - 1),
] as const;

const SharedBlockV2Schema = z
  .union([
    z.tuple([...SharedBlockV2BaseSchema]),
    z.tuple([...SharedBlockV2BaseSchema, SafeSlugSchema]),
  ])
  .refine((arr) => arr[3] > arr[2], 'Bitiş saati başlangıçtan sonra olmalı');

/** v2: süre, tercih filtreleri, Pazar semti, gün ve blok türü taşır. */
const SharedPlanV2TupleSchema = z.tuple([
  z.literal(2),
  z
    .number()
    .int()
    .min(0)
    .max(COMPANION_OPTIONS.length - 1),
  z
    .number()
    .int()
    .min(0)
    .max(WHEN_OPTIONS.length - 1),
  z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  SafeNeighborhoodSchema,
  z
    .number()
    .int()
    .min(0)
    .max(INTEREST_OPTIONS.length - 1),
  SafeDateKeySchema,
  z
    .number()
    .int()
    .min(0)
    .max(DURATION_OPTIONS.length - 1),
  z
    .number()
    .int()
    .min(0)
    .max((1 << FILTER_OPTIONS.length) - 1),
  z.union([z.literal(''), SafeNeighborhoodSchema]),
  z.array(SharedBlockV2Schema).min(1).max(MAX_V2_BLOCKS),
]);

const ShortlistItemTupleSchema = z
  .tuple([z.enum(['p', 'e', 'm']), SafeSlugSchema])
  .rest(SafeTitleSchema)
  .refine((arr) => arr.length <= 3, 'Çok fazla kısa liste alanı');

const ShortlistTupleSchema = z.tuple([
  z.literal(1),
  SafeTitleSchema,
  z.array(ShortlistItemTupleSchema).min(2).max(8),
]);

export interface ShareCatalogIndex {
  placeSlugs: ReadonlySet<string>;
  eventSlugs: ReadonlySet<string>;
  movieSlugs: ReadonlySet<string>;
  neighborhoodSlugs: ReadonlySet<string>;
  cinemaSlugs: ReadonlySet<string>;
}

/** Builds a fast O(1) lookup index from an active city catalog for strict URL decoding. */
export function buildShareCatalogIndex(catalog: PlanCatalog): ShareCatalogIndex {
  const halls = catalog.cinemaHalls ?? ANKARA_CINEMA_HALLS;
  const movieHallIds = new Set<string>(halls.map((h) => h.cinemaId));
  for (const m of catalog.movies) {
    for (const s of m.showtimes) {
      movieHallIds.add(s.cinemaId);
    }
  }
  return {
    placeSlugs: new Set(catalog.places.map((p) => p.slug)),
    eventSlugs: new Set(catalog.events.map((e) => e.slug)),
    movieSlugs: new Set(catalog.movies.map((m) => m.slug)),
    neighborhoodSlugs: new Set(catalog.neighborhoods.map((n) => n.slug)),
    cinemaSlugs: movieHallIds,
  };
}

function encodeUtf8Base64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeUtf8Base64Url(token: string): string | null {
  if (token.length < 8 || token.length > MAX_TOKEN_LENGTH) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const mod = token.length % 4;
  if (mod === 1) return null;
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - mod) % 4);
  try {
    const binary = atob(padded);
    if (binary.length > MAX_TOKEN_LENGTH) return null;
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (UNSAFE_SCHEME_RE.test(text)) return null;
    return text;
  } catch {
    return null;
  }
}

function isEntityInCatalog(
  kind: PlanBlockKind,
  slug: string,
  catalogs: ShareCatalogIndex,
): boolean {
  if (kind === 'p') return catalogs.placeSlugs.has(slug);
  if (kind === 'e') return catalogs.eventSlugs.has(slug);
  return catalogs.movieSlugs.has(slug);
}

function filtersAreDefault(plan: GeneratedPlan): boolean {
  const f = plan.preferences.filters;
  if (!f) return true;
  const d = defaultFiltersFor(plan.preferences.companion);
  return FILTER_OPTIONS.every((opt) => f[opt.id] === d[opt.id]);
}

/** Eski (v1) biçimle ifade edilebilen plan mı? Öyleyse eski bağlantı biçimi korunur. */
function isLegacyCompatible(plan: GeneratedPlan): boolean {
  return (
    (plan.preferences.duration ?? 'kisa') === 'kisa' &&
    filtersAreDefault(plan) &&
    plan.blocks.length <= 5 &&
    plan.blocks.every((b) => (b.day ?? 0) === 0 && (b.slotId ?? 'serbest') === 'serbest')
  );
}

function clampTimes(startMin: number, endMin: number): [number, number] {
  return [
    Math.max(0, Math.min(1439, Math.round(startMin))),
    Math.max(1, Math.min(1800, Math.round(endMin))),
  ];
}

/** Encodes a generated plan into a compact, URL-safe base64url token (`?p=...`). */
export function encodeSharedPlanToken(plan: GeneratedPlan): string {
  const compIdx = Math.max(
    0,
    COMPANION_OPTIONS.findIndex((c) => c.id === plan.preferences.companion),
  );
  const whenIdx = Math.max(
    0,
    WHEN_OPTIONS.findIndex((w) => w.id === plan.preferences.when),
  );
  const interestIdx = Math.max(
    0,
    INTEREST_OPTIONS.findIndex((i) => i.id === plan.preferences.interest),
  );

  if (isLegacyCompatible(plan)) {
    const blocks = plan.blocks.slice(0, 5).map((b) => {
      const baseTuple: [PlanBlockKind, string, number, number] = [
        b.selected.kind,
        b.selected.slug,
        ...clampTimes(b.selected.startMin, b.selected.endMin),
      ];
      return b.selected.kind === 'm' && b.selected.cinemaId
        ? [...baseTuple, b.selected.cinemaId]
        : baseTuple;
    });
    const tuple = [
      1,
      compIdx,
      whenIdx,
      plan.preferences.budget,
      plan.preferences.neighborhood,
      interestIdx,
      plan.dateKey,
      blocks,
    ];
    return encodeUtf8Base64Url(JSON.stringify(tuple));
  }

  const durationIdx = Math.max(
    0,
    DURATION_OPTIONS.findIndex((d) => d.id === (plan.preferences.duration ?? 'kisa')),
  );
  const filters = plan.preferences.filters ?? defaultFiltersFor(plan.preferences.companion);
  const blocks = plan.blocks.slice(0, MAX_V2_BLOCKS).map((b) => {
    const slotIdx = Math.max(0, PLAN_SLOT_IDS.indexOf(b.slotId ?? 'serbest'));
    const row: Array<string | number> = [
      b.selected.kind,
      b.selected.slug,
      ...clampTimes(b.selected.startMin, b.selected.endMin),
      Math.min(1, Math.max(0, b.day ?? 0)),
      slotIdx,
    ];
    if (b.selected.kind === 'm' && b.selected.cinemaId) row.push(b.selected.cinemaId);
    return row;
  });
  const tuple = [
    2,
    compIdx,
    whenIdx,
    plan.preferences.budget,
    plan.preferences.neighborhood,
    interestIdx,
    plan.dateKey,
    durationIdx,
    filtersToBits(filters),
    plan.preferences.duration === 'hafta-sonu' ? (plan.preferences.neighborhood2 ?? '') : '',
    blocks,
  ];
  return encodeUtf8Base64Url(JSON.stringify(tuple));
}

export type DecodedSharedPlanResult =
  | {
      ok: true;
      preferences: PlanPreferences;
      dateKey: string;
      blocks: SharedBlockRef[];
    }
  | {
      ok: false;
      error: string;
    };

/** Katalogdan bağımsız, yalnız yapısal olarak doğrulanmış plan bağlantısı. */
export type ParsedSharedPlanResult = DecodedSharedPlanResult;

/**
 * Güvenilmeyen `?p=...` belirtecini çözer ve Zod ile yapısal olarak doğrular (v1 ve v2).
 * Katalog denetimi (`validateSharedPlan`) ayrı yapılır; böylece istemci yalnız gereken
 * mekan parçalarını yükleyip ardından doğrulayabilir.
 */
export function parseSharedPlanToken(token: string): ParsedSharedPlanResult {
  const decodedJson = decodeUtf8Base64Url(token);
  if (!decodedJson) {
    return { ok: false, error: 'Paylaşılan plan bağlantısı geçersiz veya bozulmuş.' };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(decodedJson);
  } catch {
    return { ok: false, error: 'Plan bağlantısı okunamadı.' };
  }

  const v1 = SharedPlanTupleSchema.safeParse(parsedRaw);
  if (v1.success) {
    const [, compIdx, whenIdx, budget, neighborhood, interestIdx, dateKey, rawBlocks] = v1.data;
    const blocks: SharedBlockRef[] = [];
    for (const row of rawBlocks) {
      const [kind, slug, startMin, endMin, cinemaIdRaw] = row;
      if (typeof cinemaIdRaw === 'string' && kind !== 'm') {
        return { ok: false, error: 'Plandaki sinema salonu geçersiz.' };
      }
      blocks.push({
        kind,
        slug,
        startMin,
        endMin,
        ...(typeof cinemaIdRaw === 'string' ? { cinemaId: cinemaIdRaw } : {}),
      });
    }
    return {
      ok: true,
      preferences: {
        companion: COMPANION_OPTIONS[compIdx]?.id ?? 'date-ilk-bulusma',
        when: WHEN_OPTIONS[whenIdx]?.id ?? 'bu-aksam',
        budget: budget as BudgetLevel,
        neighborhood,
        interest: INTEREST_OPTIONS[interestIdx]?.id ?? 'etkinlik',
      },
      dateKey,
      blocks,
    };
  }

  const v2 = SharedPlanV2TupleSchema.safeParse(parsedRaw);
  if (!v2.success) {
    return { ok: false, error: 'Plan parametreleri güvenlik doğrulamasından geçemedi.' };
  }
  const [
    ,
    compIdx,
    whenIdx,
    budget,
    neighborhood,
    interestIdx,
    dateKey,
    durationIdx,
    filterBits,
    neighborhood2,
    rawBlocks,
  ] = v2.data;
  const duration = DURATION_OPTIONS[durationIdx]?.id ?? 'kisa';
  if (neighborhood2 && (duration !== 'hafta-sonu' || neighborhood2 === 'tumu')) {
    return { ok: false, error: 'Plan parametreleri güvenlik doğrulamasından geçemedi.' };
  }
  const blocks: SharedBlockRef[] = [];
  for (const row of rawBlocks) {
    const [kind, slug, startMin, endMin, day, slotIdx] = row;
    const cinemaIdRaw = row.length === 7 ? row[6] : undefined;
    if (day === 1 && duration !== 'hafta-sonu') {
      return { ok: false, error: 'Plan parametreleri güvenlik doğrulamasından geçemedi.' };
    }
    if (typeof cinemaIdRaw === 'string' && kind !== 'm') {
      return { ok: false, error: 'Plandaki sinema salonu geçersiz.' };
    }
    blocks.push({
      kind,
      slug,
      startMin,
      endMin,
      day,
      slot: PLAN_SLOT_IDS[slotIdx] ?? 'serbest',
      ...(typeof cinemaIdRaw === 'string' ? { cinemaId: cinemaIdRaw } : {}),
    });
  }
  return {
    ok: true,
    preferences: {
      companion: COMPANION_OPTIONS[compIdx]?.id ?? 'date-ilk-bulusma',
      when: WHEN_OPTIONS[whenIdx]?.id ?? 'bu-aksam',
      budget: budget as BudgetLevel,
      neighborhood,
      interest: INTEREST_OPTIONS[interestIdx]?.id ?? 'etkinlik',
      duration,
      filters: filtersFromBits(filterBits),
      ...(neighborhood2 ? { neighborhood2 } : {}),
    },
    dateKey,
    blocks,
  };
}

/** Yapısal olarak çözülmüş planı katalog izin listesine göre doğrular (semt, slug, salon, yineleme). */
export function validateSharedPlan(
  parsed: ParsedSharedPlanResult,
  catalogs: ShareCatalogIndex,
): DecodedSharedPlanResult {
  if (!parsed.ok) return parsed;
  const { neighborhood, neighborhood2 } = parsed.preferences;
  if (neighborhood !== 'tumu' && !catalogs.neighborhoodSlugs.has(neighborhood)) {
    return { ok: false, error: 'Plan bağlantısındaki semt bilgisi geçersiz.' };
  }
  if (neighborhood2 !== undefined && !catalogs.neighborhoodSlugs.has(neighborhood2)) {
    return { ok: false, error: 'Plan bağlantısındaki semt bilgisi geçersiz.' };
  }
  const seenKeys = new Set<string>();
  for (const block of parsed.blocks) {
    if (!isEntityInCatalog(block.kind, block.slug, catalogs)) {
      return { ok: false, error: 'Plandaki mekan veya etkinlik artık mevcut değil.' };
    }
    const key = `${block.kind}:${block.slug}`;
    if (seenKeys.has(key)) {
      return { ok: false, error: 'Planda yinelenen durak saptandı.' };
    }
    seenKeys.add(key);
    if (block.cinemaId !== undefined && !catalogs.cinemaSlugs.has(block.cinemaId)) {
      return { ok: false, error: 'Plandaki sinema salonu geçersiz.' };
    }
  }
  return parsed;
}

/**
 * Strictly decodes and Zod-validates an untrusted `?p=...` plan share token.
 * Rejects malformed tokens, XSS/script patterns, prototype pollution, invalid dates/times, and unknown slugs.
 */
export function decodeSharedPlanToken(
  token: string,
  catalogs: ShareCatalogIndex,
): DecodedSharedPlanResult {
  return validateSharedPlan(parseSharedPlanToken(token), catalogs);
}

/** Encodes a 2–8 item shortlist into a compact, URL-safe token (`?k=...`). */
export function encodeShortlistToken(
  title: string,
  items: readonly ShortlistCandidate[],
  cityName = 'Ankara',
): string {
  const safeTitle =
    SAFE_TEXT_RE.test(title.trim()) && !UNSAFE_SCHEME_RE.test(title)
      ? title.trim().slice(0, 60)
      : `${cityName} Kısa Liste`;
  const cleanItems = items
    .filter((item) => SAFE_SLUG_RE.test(item.slug))
    .slice(0, 8)
    .map((item) =>
      item.note && SAFE_TEXT_RE.test(item.note)
        ? [item.kind, item.slug, item.note]
        : [item.kind, item.slug],
    );
  return encodeUtf8Base64Url(JSON.stringify([1, safeTitle, cleanItems]));
}

export type DecodedShortlistResult =
  | {
      ok: true;
      title: string;
      items: ShortlistCandidate[];
    }
  | {
      ok: false;
      error: string;
    };

/** Güvenilmeyen `?k=...` belirtecini katalogdan bağımsız, yapısal olarak çözer. */
export function parseShortlistToken(token: string): DecodedShortlistResult {
  const decodedJson = decodeUtf8Base64Url(token);
  if (!decodedJson) {
    return { ok: false, error: 'Kısa liste bağlantısı geçersiz veya bozulmuş.' };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(decodedJson);
  } catch {
    return { ok: false, error: 'Kısa liste bağlantısı okunamadı.' };
  }

  const result = ShortlistTupleSchema.safeParse(parsedRaw);
  if (!result.success) {
    return { ok: false, error: 'Kısa liste bağlantısı güvenlik doğrulamasından geçemedi.' };
  }

  const [, title, rawItems] = result.data;
  const seen = new Set<string>();
  const items: ShortlistCandidate[] = [];
  for (const row of rawItems) {
    const [kind, slug, note] = row;
    const key = `${kind}:${slug}`;
    if (seen.has(key)) {
      return { ok: false, error: 'Kısa listede yinelenen seçenek var.' };
    }
    seen.add(key);
    items.push({
      kind,
      slug,
      ...(typeof note === 'string' ? { note } : {}),
    });
  }
  return { ok: true, title, items };
}

/** Yapısal olarak çözülmüş kısa listeyi katalog izin listesine göre doğrular. */
export function validateShortlist(
  parsed: DecodedShortlistResult,
  catalogs: ShareCatalogIndex,
): DecodedShortlistResult {
  if (!parsed.ok) return parsed;
  for (const item of parsed.items) {
    if (!isEntityInCatalog(item.kind, item.slug, catalogs)) {
      return { ok: false, error: 'Kısa listedeki bir mekan veya etkinlik bulunamadı.' };
    }
  }
  return parsed;
}

/**
 * Strictly decodes and Zod-validates an untrusted `?k=...` shortlist voting token.
 */
export function decodeShortlistToken(
  token: string,
  catalogs: ShareCatalogIndex,
): DecodedShortlistResult {
  return validateShortlist(parseShortlistToken(token), catalogs);
}

/** Builds a safe full or relative URL for sharing a plan (`?p=...`). */
export function buildSharedPlanUrl(originAndPath: string, plan: GeneratedPlan): string {
  const token = encodeSharedPlanToken(plan);
  return `${originAndPath}?p=${token}`;
}

/** Builds a safe full or relative URL for sharing a shortlist (`?k=...`). */
export function buildShortlistUrl(
  originAndPath: string,
  title: string,
  items: readonly ShortlistCandidate[],
): string {
  const token = encodeShortlistToken(title, items);
  return `${originAndPath}?k=${token}`;
}

/** Inspects `window.location.search` for `?p=` or `?k=` and safely decodes whichever is present. */
export function parsePlanSearchParams(
  search: string,
  catalogs: ShareCatalogIndex,
):
  | { mode: 'none' }
  | { mode: 'plan'; result: DecodedSharedPlanResult }
  | { mode: 'shortlist'; result: DecodedShortlistResult } {
  const params = new URLSearchParams(search);
  const pToken = params.get('p');
  if (pToken !== null) {
    return { mode: 'plan', result: decodeSharedPlanToken(pToken, catalogs) };
  }
  const kToken = params.get('k');
  if (kToken !== null) {
    return { mode: 'shortlist', result: decodeShortlistToken(kToken, catalogs) };
  }
  return { mode: 'none' };
}

/** Adres satırındaki `?p=` / `?k=` belirteçlerini ham olarak okur (çözme ve doğrulama ayrı yapılır). */
export function readPlanShareTokens(
  search: string,
): { mode: 'none' } | { mode: 'plan'; token: string } | { mode: 'shortlist'; token: string } {
  const params = new URLSearchParams(search);
  const pToken = params.get('p');
  if (pToken !== null) return { mode: 'plan', token: pToken };
  const kToken = params.get('k');
  if (kToken !== null) return { mode: 'shortlist', token: kToken };
  return { mode: 'none' };
}
