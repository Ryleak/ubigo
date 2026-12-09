import type { RawEventCandidate } from './parser.js';

/**
 * Herkese açık, robots.txt'de açıkça `Allow` verilmiş JSON liste uç noktaları için
 * (ör. BUGECE `/api/list?city=ankara`) güvenli aday çıkarıcı.
 *
 * Yanıt güvenilmez kabul edilir: yalnız beklenen alanlar okunur, tip denetlenir,
 * metinler sonradan `parseEventDocument` içinde sanitize + Zod'dan geçer.
 * Görsel, sanatçı biyografisi ya da önizleme parçası gibi alanlar kopyalanmaz.
 */

const MAX_JSON_BYTES = 2_000_000;
const MAX_HITS = 500;

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function str(rec: Record<string, unknown> | null, key: string): string | undefined {
  const v = rec?.[key];
  return typeof v === 'string' && v.trim() ? v : undefined;
}

function num(rec: Record<string, unknown> | null, key: string): number | undefined {
  const v = rec?.[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1_000_000 ? v : undefined;
}

/** Belgenin JSON olup olmadığını ucuzca kontrol eder. */
export function looksLikeJsonDocument(doc: string): boolean {
  const head = doc.trimStart().slice(0, 1);
  return head === '{' || head === '[';
}

function findHits(root: unknown): unknown[] {
  const rec = asRecord(root);
  if (!rec) return Array.isArray(root) ? root : [];
  const data = asRecord(rec['data']);
  const hits = data?.['hits'] ?? rec['hits'] ?? data?.['items'] ?? rec['items'];
  return Array.isArray(hits) ? hits : [];
}

/**
 * `data.hits[]` biçimindeki liste yanıtını `RawEventCandidate` dizisine çevirir.
 * Etkinlik bağlantısı yalnız `slug` + sabit yol önekiyle kurulur (yanıttaki URL'lere güvenilmez).
 */
export function extractJsonListCandidates(
  doc: string,
  eventPathPrefix: string,
): RawEventCandidate[] {
  if (doc.length > MAX_JSON_BYTES || !looksLikeJsonDocument(doc)) return [];

  let root: unknown;
  try {
    root = JSON.parse(doc) as unknown;
  } catch {
    return [];
  }

  const out: RawEventCandidate[] = [];
  for (const item of findHits(root).slice(0, MAX_HITS)) {
    const rec = asRecord(item);
    if (!rec) continue;

    const name = str(rec, 'name') ?? str(rec, 'title');
    const start = str(rec, 'start_time') ?? str(rec, 'startDate') ?? str(rec, 'date');
    const venueRec = asRecord(rec['venue']);
    const venueName = str(venueRec, 'name') ?? str(rec, 'venue');
    const slug = str(rec, 'slug');
    const safeSlug = slug && /^[a-z0-9][a-z0-9-]{1,160}$/i.test(slug) ? slug : undefined;
    // Bilet bağlantısı kurulamayan kayıt yayınlanmaz.
    if (!name || !start || !venueName || !safeSlug) continue;
    const end = str(rec, 'end_time') ?? str(rec, 'endDate');
    const city = str(asRecord(rec['city']), 'name') ?? str(rec, 'city');

    const geoRec = asRecord(rec['_geo']) ?? asRecord(rec['geo']);
    const lat = typeof geoRec?.['lat'] === 'number' ? geoRec['lat'] : undefined;
    const lng = typeof geoRec?.['lng'] === 'number' ? geoRec['lng'] : undefined;

    const showPrice = rec['show_price'] !== false;
    const priceMin = showPrice ? num(rec, 'starting_from') : undefined;

    const genres = Array.isArray(rec['music_categories'])
      ? rec['music_categories']
          .map((g) => str(asRecord(g), 'name'))
          .filter((g): g is string => Boolean(g))
          .slice(0, 6)
          .join(' ')
      : '';

    out.push({
      externalId: safeSlug,
      name,
      eventTypeHint: `${genres} parti dj ${name}`,
      startsAtRaw: start,
      ...(end ? { endsAtRaw: end } : {}),
      venueName,
      ...(city ? { venueCity: city } : {}),
      ...(lat !== undefined && lng !== undefined ? { geo: { lat, lng } } : {}),
      ...(priceMin !== undefined ? { priceMin } : {}),
      ...(rec['sold_out'] === true ? { soldOut: true } : {}),
      url: `${eventPathPrefix}${safeSlug}`,
    });
  }
  return out;
}
