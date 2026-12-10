import {
  ANKARA_BOUNDS,
  assignNeighborhood,
  haversineMeters,
  isWithinBounds,
  type CityBounds,
} from '../../core/geo.js';
import { normalizedNameSimilarity } from '../../core/dedupe.js';
import { normalizeTurkish, shortHash, slugifyTurkish } from '../../core/text-tr.js';
import { sanitizeHttpsUrl, sanitizeText } from '../../sanitize.js';
import { extractConcertBlockCandidates } from './concert-blocks.js';
import {
  extractAbbScheduleCandidates,
  extractBubiletRscCandidates,
  extractCermodernCandidates,
  extractCsoCalendarCandidates,
  extractDobTemsilCandidates,
} from './layouts.js';
import {
  extractErimtanCandidates,
  extractIfturquieCandidates,
  extractIfPerformanceCandidates,
  extractJollyJokerCandidates,
} from './layouts-venues.js';
import { extractJsonListCandidates } from './json-api.js';
import {
  EventSchema,
  type CitySlug,
  type EventType,
  type Geo,
  type MoodTag,
  type Neighborhood,
  type Place,
  type UbigoEvent,
} from '../../schemas/index.js';

export interface EventParserContext {
  city: CitySlug;
  bounds?: CityBounds;
  sourceName: string;
  sourceUrl: string;
  allowedHosts: readonly string[];
  disallowedPathPrefixes?: readonly string[];
  ticketProviderLabel: string;
  defaultEventType: EventType;
  defaultIsFree?: boolean;
  fetchedAtIso: string;
  neighborhoods: readonly Neighborhood[];
  knownPlaces?: readonly Place[];
  /** JSON liste API'si kullanan kaynaklarda etkinlik sayfası yol öneki (ör. '/tr/event/'). */
  jsonEventPathPrefix?: string;
  /** Kaynağa özgü sunucu HTML düzeni (ör. Bilkent'in `<div class="concert">` blokları). */
  htmlLayout?: EventHtmlLayout;
  /** `followLinks.enrichIndex` ile alınan detay sayfaları (URL → belge). */
  linkDocs?: ReadonlyMap<string, string>;
  /** Bu andan önce bitmiş kayıtlar atlanır (yalnız gelecek etkinlikler). */
  skipEndedBeforeIso?: string;
}

export interface RawEventCandidate {
  externalId?: string;
  name: string;
  summary?: string;
  eventTypeHint?: string;
  startsAtRaw: string;
  endsAtRaw?: string;
  announcedAtRaw?: string;
  sessionsRaw?: Array<{
    startsAtRaw: string;
    endsAtRaw?: string;
    hall?: string;
    soldOut?: boolean;
  }>;
  venueName: string;
  venueAddress?: string;
  venueCity?: string;
  geo?: Geo;
  isFree?: boolean;
  priceMin?: number;
  priceMax?: number;
  soldOut?: boolean;
  lowStock?: boolean;
  cancelled?: boolean;
  url?: string;
  ticketUrl?: string;
  /** Saat bilgisi olmayan (gün boyu / çok günlü) kayıt. */
  allDay?: boolean;
}

export type EventHtmlLayout =
  | 'concert-blocks'
  | 'cermodern-cards'
  | 'csoada-calendar'
  | 'abb-schedule'
  | 'dob-temsil'
  | 'bubilet-rsc'
  | 'jollyjoker-cards'
  | 'ifperformance-json'
  | 'erimtan'
  | 'ifturquie';

function extractLayoutCandidates(
  html: string,
  layout: EventHtmlLayout | undefined,
  linkDocs?: ReadonlyMap<string, string>,
  pageUrl = '',
): RawEventCandidate[] {
  switch (layout) {
    case 'concert-blocks':
      return extractConcertBlockCandidates(html);
    case 'cermodern-cards':
      return extractCermodernCandidates(html, linkDocs);
    case 'csoada-calendar':
      return extractCsoCalendarCandidates(html);
    case 'abb-schedule':
      return extractAbbScheduleCandidates(html);
    case 'dob-temsil':
      return extractDobTemsilCandidates(html);
    case 'bubilet-rsc':
      return extractBubiletRscCandidates(html);
    case 'jollyjoker-cards':
      return extractJollyJokerCandidates(html);
    case 'ifperformance-json':
      return extractIfPerformanceCandidates(html);
    case 'erimtan':
      return extractErimtanCandidates(html, pageUrl);
    case 'ifturquie':
      return extractIfturquieCandidates(html);
    default:
      return [];
  }
}

const TRAILING_DATE_RE =
  /[\s\-–|,(]+\d{1,2}\s+(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)(?:\s+\d{4})?(?:\s+(?:Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Cumartesi|Pazar))?\)?$/iu;

/** Adın sonuna yazılmış tarihi atar; yoksa aynı gecenin başka günkü kartında yanlış tarih yazar. */
export function stripTrailingDate(name: string): string {
  const short = name.replace(TRAILING_DATE_RE, '').trim();
  return short.length >= 3 ? short : name;
}

export interface EventParseOutcome {
  events: UbigoEvent[];
  rawCount: number;
  skippedCount: number;
  warnings: string[];
}

const TURKISH_MONTHS: Record<string, number> = {
  ocak: 1,
  subat: 2,
  mart: 3,
  nisan: 4,
  mayis: 5,
  haziran: 6,
  temmuz: 7,
  agustos: 8,
  eylul: 9,
  ekim: 10,
  kasim: 11,
  aralik: 12,
};

interface KnownStage {
  aliases: string[];
  name: string;
  district: string;
  neighborhood: string;
  geo?: Geo;
  placeId?: string;
}

const KNOWN_ANKARA_STAGES: KnownStage[] = [
  {
    aliases: ['erimtan'],
    name: 'Erimtan Arkeoloji ve Sanat Müzesi',
    district: 'Altındağ',
    neighborhood: 'ulus',
  },
  {
    aliases: ['oda tiyatrosu'],
    name: 'Oda Tiyatrosu (Devlet Tiyatroları)',
    district: 'Altındağ',
    neighborhood: 'ulus',
  },
  {
    aliases: ['kocatepe kultur'],
    name: 'Kocatepe Kültür Merkezi',
    district: 'Çankaya',
    neighborhood: 'kizilay',
  },
  {
    aliases: ['cumhuriyet muzesi'],
    name: 'Cumhuriyet Müzesi',
    district: 'Altındağ',
    neighborhood: 'ulus',
  },
  {
    aliases: ['cso ada', 'cumhurbaskanligi senfoni', 'cso ada ankara', 'tarihi salon'],
    name: 'CSO Ada Ankara',
    district: 'Altındağ',
    neighborhood: 'ulus',
    geo: { lat: 39.9355, lng: 32.8498 },
    placeId: 'cso-ada-ankara',
  },
  {
    aliases: ['cermodern', 'cer modern'],
    name: 'CerModern',
    district: 'Altındağ',
    neighborhood: 'ulus',
    geo: { lat: 39.9329, lng: 32.8492 },
    placeId: 'cermodern-ankara',
  },
  {
    aliases: ['sinasi sahnesi', 'dt sinasi'],
    name: 'Şinasi Sahnesi (Devlet Tiyatroları)',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    geo: { lat: 39.9038, lng: 32.8602 },
  },
  {
    aliases: ['kucuk tiyatro', 'dt kucuk tiyatro'],
    name: 'Küçük Tiyatro (Devlet Tiyatroları)',
    district: 'Altındağ',
    neighborhood: 'ulus',
    geo: { lat: 39.9399, lng: 32.8548 },
  },
  {
    aliases: ['akun sahnesi', 'dt akun'],
    name: 'Akün Sahnesi (Devlet Tiyatroları)',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    geo: { lat: 39.9056, lng: 32.8605 },
  },
  {
    aliases: ['buyuk tiyatro', 'opera sahnesi', 'ankara opera sahnesi', 'ankara devlet opera'],
    name: 'Ankara Opera Sahnesi (Büyük Tiyatro)',
    district: 'Altındağ',
    neighborhood: 'ulus',
    geo: { lat: 39.9369, lng: 32.8535 },
  },
  {
    aliases: ['cuneyt gokcer', 'cayyolu sahnesi'],
    name: 'Cüneyt Gökçer Sahnesi (Çayyolu)',
    district: 'Çankaya',
    neighborhood: 'cayyolu-umitkoy',
    geo: { lat: 39.8891, lng: 32.6914 },
  },
  {
    aliases: ['irfan sahinbas'],
    name: 'İrfan Şahinbaş Atölye Sahnesi',
    district: 'Yenimahalle',
    neighborhood: 'batikent',
    geo: { lat: 39.9612, lng: 32.7852 },
  },
  {
    aliases: ['cagdas sanatlar merkezi', 'dogan tasdelen', 'csm'],
    name: 'Doğan Taşdelen Çağdaş Sanatlar Merkezi',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    geo: { lat: 39.9041, lng: 32.8617 },
  },
  {
    aliases: ['institut francais', 'fransiz kultur'],
    name: 'Institut français Ankara',
    district: 'Çankaya',
    // Konrad Adenauer Cd. No 30, Yıldız (kurumun kendi etkinlik sayfası)
    neighborhood: 'cankaya-yildiz',
  },
  {
    aliases: ['genclik parki', 'abb genclik parki', 'genclik parki buyuk sahne'],
    name: 'Gençlik Parkı Kültür Merkezi',
    district: 'Altındağ',
    neighborhood: 'ulus',
    geo: { lat: 39.9368, lng: 32.8495 },
  },
  {
    aliases: ['nazim hikmet kultur', 'yenimahalle nazim hikmet'],
    name: 'Nazım Hikmet Kongre ve Sanat Merkezi',
    district: 'Yenimahalle',
    neighborhood: 'batikent',
    geo: { lat: 39.9634, lng: 32.7931 },
  },
  {
    aliases: ['congresium'],
    name: 'Congresium Ankara (ATO)',
    district: 'Çankaya',
    neighborhood: 'balgat',
    geo: { lat: 39.9102, lng: 32.8091 },
  },
  {
    aliases: ['meb sura', 'sura salonu'],
    name: 'MEB Şura Salonu',
    district: 'Çankaya',
    neighborhood: 'bahcelievler',
    geo: { lat: 39.9311, lng: 32.8258 },
  },
  {
    aliases: ['bilkent konser', 'bilkent mssf'],
    name: 'Bilkent Konser Salonu',
    district: 'Çankaya',
    neighborhood: 'bilkent',
    geo: { lat: 39.8698, lng: 32.7484 },
  },
  {
    aliases: ['odtu kkm', 'odtu kultur ve kongre'],
    name: 'ODTÜ Kültür ve Kongre Merkezi',
    district: 'Çankaya',
    neighborhood: 'bilkent',
    geo: { lat: 39.8936, lng: 32.7852 },
  },
  {
    aliases: ['if performance tepe prime', 'if performance hall tepe prime'],
    name: 'IF Performance Hall Tepe Prime',
    district: 'Çankaya',
    neighborhood: 'sogutozu',
    geo: { lat: 39.9086, lng: 32.7552 },
    placeId: 'if-performance-hall-tepe-prime',
  },
  {
    aliases: ['soldout performance'],
    name: 'SoldOut Performance Hall Ankara',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.9066, lng: 32.8591 },
    placeId: 'soldout-performance-hall-ankara',
  },
  {
    aliases: ['holly stone'],
    name: 'Holly Stone Performance Hall',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    geo: { lat: 39.9076, lng: 32.8626 },
    placeId: 'holly-stone-performance-hall',
  },
  {
    aliases: ['milyon event hall', 'milyon performance'],
    name: 'Milyon Performance Hall Ankara',
    district: 'Çankaya',
    neighborhood: 'anittepe',
    geo: { lat: 39.927746, lng: 32.826675 },
    placeId: 'milyon-performance-hall-ankara',
  },
  {
    aliases: ['kulup mujgan'],
    name: 'Müjgan Bestekar',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.90964, lng: 32.8586 },
    placeId: 'mujgan-bestekar',
  },
  {
    aliases: ['if performance hall', 'if tunus'],
    name: 'IF Performance Hall',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.9102, lng: 32.8584 },
    placeId: 'if-performance-hall-tunus',
  },
  {
    aliases: ['jolly joker ankara', 'jolly joker'],
    name: 'Jolly Joker Ankara',
    district: 'Çankaya',
    neighborhood: 'kizilay',
    geo: { lat: 39.9146, lng: 32.8562 },
    placeId: 'jolly-joker-ankara',
  },
  {
    aliases: ['6 45', '6:45 kaybedenler'],
    name: '6:45 Kaybedenler Kulübü',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.9096, lng: 32.8591 },
    placeId: '6-45-kk-ankara',
  },
  {
    aliases: ['alamut cocktail', 'alamut'],
    name: 'Alamut Cocktail Bar',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.9104, lng: 32.8587 },
    placeId: 'alamut-cocktail-bar-latin-sali',
  },
  {
    aliases: ['salsa ankara'],
    name: 'Salsa Ankara Dans Stüdyosu',
    district: 'Çankaya',
    neighborhood: 'bahcelievler',
    geo: { lat: 39.9182, lng: 32.8248 },
    placeId: 'salsa-ankara-cuma-dans-gecesi',
  },
  {
    aliases: ['the rasa', 'rasa brasserie'],
    name: 'The Rasa Brasserie',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    geo: { lat: 39.9049, lng: 32.8622 },
    placeId: 'rasa-brasserie-cumartesi-dans',
  },
  {
    aliases: ['kite ankara', 'kite'],
    name: 'Kite Ankara',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.9082, lng: 32.8576 },
    placeId: 'kite-ankara-club',
  },
  {
    aliases: ['pixel ankara', 'pixel'],
    name: 'Pixel Ankara & Teras',
    district: 'Çankaya',
    neighborhood: 'tunus-bestekar',
    geo: { lat: 39.9091, lng: 32.8595 },
    placeId: 'pixel-ankara-teras-club',
  },
  {
    aliases: ['samm', 'samms bistro'],
    name: 'SAMM’s Bistro',
    district: 'Çankaya',
    neighborhood: 'gop-filistin',
    geo: { lat: 39.8919, lng: 32.8732 },
    placeId: 'samm-bistro-caz-gop',
  },
  {
    aliases: ['ayranci seramik', 'seramik comlek'],
    name: 'Ayrancı Seramik & Çömlek Atölyesi',
    district: 'Çankaya',
    neighborhood: 'ayranci',
    geo: { lat: 39.8992, lng: 32.8572 },
    placeId: 'ayranci-seramik-camur-atolyesi',
  },
  {
    aliases: ['da vinci kutu', 'da vinci board'],
    name: 'Da Vinci Kutu Oyunu Kafesi',
    district: 'Çankaya',
    neighborhood: 'bahcelievler',
    geo: { lat: 39.9189, lng: 32.8261 },
    placeId: 'da-vinci-board-game-cafe-bahcelievler',
  },
];

const KNOWN_TURKISH_CITIES = [
  'ankara',
  'istanbul',
  'izmir',
  'bursa',
  'antalya',
  'adana',
  'eskisehir',
  'konya',
  'mersin',
  'trabzon',
] as const;

/**
 * Parses ISO-8601, DD.MM.YYYY, or Turkish month-name date/time strings into an ISO string with offset (`+03:00`).
 */
export function parseEventDateIso(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = sanitizeText(raw, 80);
  if (!cleaned) return null;

  // 1. ISO-8601 with explicit offset or Z
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?([zZ]|[+-]\d{2}:\d{2})$/.test(cleaned)) {
    const ms = Date.parse(cleaned);
    if (!Number.isNaN(ms)) return cleaned;
  }

  // 2. ISO-8601 without timezone offset -> assume Europe/Istanbul (+03:00)
  const isoLocal = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(cleaned);
  if (isoLocal) {
    const [, y, m, d, hh = '20', mm = '00', ss = '00'] = isoLocal;
    const candidate = `${y}-${m}-${d}T${hh}:${mm}:${ss}+03:00`;
    return Number.isNaN(Date.parse(candidate)) ? null : candidate;
  }

  // 3. DD.MM.YYYY or DD/MM/YYYY with optional HH:mm
  const dmy = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[\s,-]+(\d{1,2}):(\d{2}))?/.exec(cleaned);
  if (dmy) {
    const [, dayStr, monthStr, year, hh = '20', mm = '00'] = dmy;
    const d = dayStr?.padStart(2, '0');
    const m = monthStr?.padStart(2, '0');
    const candidate = `${year}-${m}-${d}T${hh.padStart(2, '0')}:${mm}:00+03:00`;
    return Number.isNaN(Date.parse(candidate)) ? null : candidate;
  }

  // 4. Turkish month names: "8 Aralık 2026 20:00" or "12 Aralık 2026 - 20:30"
  const norm = normalizeTurkish(cleaned);
  const trMatch = /^(\d{1,2})\s+([a-z]+)\s+(\d{4})(?:\s+(\d{1,2})\s+(\d{2}))?/.exec(norm);
  if (trMatch) {
    const [, dayStr, monthWord = '', year, hh = '20', mm = '00'] = trMatch;
    const monthNum = TURKISH_MONTHS[monthWord];
    if (monthNum) {
      const candidate = `${year}-${String(monthNum).padStart(2, '0')}-${dayStr?.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm}:00+03:00`;
      return Number.isNaN(Date.parse(candidate)) ? null : candidate;
    }
  }

  return null;
}

/**
 * Classifies an event into one of Ubigo's 12 `EventType` categories using Schema.org `@type` and Turkish hints.
 */
export function inferEventType(hint: string | undefined, fallback: EventType): EventType {
  const norm = normalizeTurkish(hint ?? '');
  if (!norm) return fallback;
  if (norm.includes('opera') || norm.includes('bale') || norm.includes('ballet'))
    return 'opera-bale';
  if (
    norm.includes('klasik') ||
    norm.includes('senfoni') ||
    norm.includes('oda muzigi') ||
    norm.includes('filarmoni') ||
    norm.includes('resital')
  ) {
    return 'klasik-muzik';
  }
  if (
    norm.includes('salsa') ||
    norm.includes('bachata') ||
    norm.includes('tango') ||
    norm.includes('kizomba') ||
    norm.includes('swing') ||
    norm.includes('dans gecesi') ||
    norm.includes('danceevent')
  ) {
    return 'dans-gecesi';
  }
  if (norm.includes('stand up') || norm.includes('standup') || norm.includes('komedi')) {
    return 'stand-up';
  }
  if (norm.includes('cocuk') || norm.includes('children')) return 'cocuk';
  if (norm.includes('tiyatro') || norm.includes('theatreevent') || norm.includes('oyun')) {
    return 'tiyatro';
  }
  if (
    /\bsergi(?:si|ler|leri|sinde)?\b/.test(norm) ||
    norm.includes('exhibition') ||
    norm.includes('galeri')
  ) {
    return 'sergi';
  }
  if (
    norm.includes('atolye') ||
    norm.includes('workshop') ||
    norm.includes('egitim') ||
    norm.includes('educationevent')
  ) {
    return 'atolye';
  }
  if (norm.includes('soylesi') || norm.includes('panel') || norm.includes('konferans')) {
    return 'soylesi';
  }
  if (norm.includes('festival')) return 'festival';
  if (norm.includes('spor') || norm.includes('sportsevent') || norm.includes('kosu')) return 'spor';
  if (norm.includes('konser') || norm.includes('musicevent') || norm.includes('dj'))
    return 'konser';
  return fallback;
}

function parsePricePair(raw: unknown): { min?: number; max?: number; isFree?: boolean } {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw === 0 ? { min: 0, max: 0, isFree: true } : { min: raw, max: raw };
  }
  if (typeof raw !== 'string') return {};
  const cleaned = sanitizeText(raw, 80);
  const norm = normalizeTurkish(cleaned);
  if (norm.includes('ucretsiz') || norm.includes('bedava') || norm.includes('free')) {
    return { min: 0, max: 0, isFree: true };
  }
  const nums = [...cleaned.matchAll(/(\d+(?:[.,]\d+)?)/g)]
    .map((m) => Number((m[1] ?? '').replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100_000);
  if (nums.length === 0) return {};
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return min === 0 && max === 0 ? { min: 0, max: 0, isFree: true } : { min, max };
}

function resolveUrlForSource(
  rawUrl: string | undefined,
  ctx: EventParserContext,
): { url: string; disallowed: boolean } | null {
  if (!rawUrl) return { url: ctx.sourceUrl, disallowed: false };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { url: ctx.sourceUrl, disallowed: false };
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return null;

  let resolved = trimmed;
  if (trimmed.startsWith('/')) {
    try {
      const origin = new URL(ctx.sourceUrl).origin;
      resolved = `${origin}${trimmed}`;
    } catch {
      return null;
    }
  }

  const safe = sanitizeHttpsUrl(resolved, ctx.allowedHosts);
  if (!safe) return null;

  if (ctx.disallowedPathPrefixes && ctx.disallowedPathPrefixes.length > 0) {
    const pathname = new URL(safe).pathname.toLowerCase();
    if (ctx.disallowedPathPrefixes.some((prefix) => pathname.startsWith(prefix.toLowerCase()))) {
      return { url: safe, disallowed: true };
    }
  }
  return { url: safe, disallowed: false };
}

function isOtherCityLocation(text: string, targetCity: CitySlug): boolean {
  const norm = normalizeTurkish(text);
  if (!norm) return false;
  const targetNorm = normalizeTurkish(targetCity);
  if (norm.includes(targetNorm)) return false;
  return KNOWN_TURKISH_CITIES.some(
    (other) => other !== targetNorm && new RegExp(`\\b${other}\\b`).test(norm),
  );
}

const GENERIC_VENUE_TOKENS = new Set([
  'ankara',
  'sahnesi',
  'salon',
  'salonu',
  'merkezi',
  'kultur',
  'sanat',
  'cafe',
  'kafe',
  'bar',
]);

function distinctiveTokens(name: string): string[] {
  return normalizeTurkish(name)
    .split(' ')
    .filter((t) => t.length >= 3 && !GENERIC_VENUE_TOKENS.has(t));
}

function hasDistinctiveTokenOverlap(a: string, b: string): boolean {
  const tokensA = distinctiveTokens(a);
  const tokensB = new Set(distinctiveTokens(b));
  if (tokensA.length === 0 || tokensB.size === 0) return false;
  return tokensA.some((t) => tokensB.has(t));
}

function resolveAnkaraVenue(
  candidate: RawEventCandidate,
  ctx: EventParserContext,
): UbigoEvent['venue'] | null {
  const rawName = sanitizeText(candidate.venueName, 120);
  if (!rawName || rawName.length < 2) return null;

  const combinedLocation = `${rawName} ${candidate.venueAddress ?? ''} ${candidate.venueCity ?? ''}`;
  if (isOtherCityLocation(combinedLocation, ctx.city)) return null;
  // Kaynak şehri açıkça başka bir il olarak veriyorsa (ör. addressLocality "Erzurum") ad benzerliğiyle
  // yerel bir mekâna eşlenmez.
  if (
    candidate.venueCity &&
    !normalizeTurkish(candidate.venueCity).includes(normalizeTurkish(ctx.city))
  ) {
    return null;
  }

  if (candidate.geo && !isWithinBounds(candidate.geo, ctx.bounds ?? ANKARA_BOUNDS)) return null;

  const normVenue = normalizeTurkish(rawName);

  // 1. Check well-known Ankara cultural stages & mapped venues first (exact alias priority)
  if (ctx.city === 'ankara') {
    for (const stage of KNOWN_ANKARA_STAGES) {
      if (stage.aliases.some((alias) => normVenue.includes(alias))) {
        return {
          name: rawName.length > 3 ? rawName : stage.name,
          ...(stage.placeId ? { placeId: stage.placeId } : {}),
          district: stage.district,
          neighborhood: stage.neighborhood,
          ...((candidate.geo ?? stage.geo) ? { geo: candidate.geo ?? stage.geo } : {}),
        };
      }
    }
  }

  // 2. Check known places from data/ankara/places (strict token overlap + high similarity)
  if (ctx.knownPlaces && ctx.knownPlaces.length > 0) {
    let bestPlace: Place | undefined;
    let bestScore = 0;
    for (const p of ctx.knownPlaces) {
      if (!hasDistinctiveTokenOverlap(rawName, p.name)) continue;
      const sim = normalizedNameSimilarity(rawName, p.name);
      const normPlace = normalizeTurkish(p.name);
      const containsMatch =
        normVenue.length >= 5 && (normPlace.includes(normVenue) || normVenue.includes(normPlace));
      const score = containsMatch ? Math.max(sim, 0.93) : sim;
      if (score >= 0.89 && score > bestScore) {
        if (!candidate.geo || haversineMeters(candidate.geo, p.geo) <= 1500) {
          bestPlace = p;
          bestScore = score;
        }
      }
    }
    if (bestPlace) {
      return {
        name: bestPlace.name,
        placeId: bestPlace.id,
        district: bestPlace.district,
        neighborhood: bestPlace.neighborhood,
        geo: bestPlace.geo,
      };
    }
  }

  // 3. Fallback via coordinates or neighborhood mention
  if (candidate.geo && ctx.neighborhoods.length > 0) {
    const nb = assignNeighborhood(candidate.geo, ctx.neighborhoods);
    return {
      name: rawName,
      district: nb.district,
      neighborhood: nb.slug,
      geo: candidate.geo,
    };
  }

  const normAddr = normalizeTurkish(`${rawName} ${candidate.venueAddress ?? ''}`);
  for (const nb of ctx.neighborhoods) {
    if (normAddr.includes(normalizeTurkish(nb.name)) || normAddr.includes(nb.slug)) {
      return {
        name: rawName,
        district: nb.district,
        neighborhood: nb.slug,
        geo: nb.geo,
      };
    }
  }

  // Konum çözülemedi: semt/koordinat uydurulmaz.
  // Şehir açıkça yazmıyorsa (çok şehirli kaynaklar) kayıt bu şehre atfedilmez.
  const cityNorm = normalizeTurkish(ctx.city);
  const locNorm = normalizeTurkish(`${candidate.venueCity ?? ''} ${candidate.venueAddress ?? ''}`);
  if (!locNorm.includes(cityNorm)) return null;
  return { name: rawName, district: cityNorm === 'ankara' ? 'Ankara' : rawName };
}

function deriveEventTags(
  eventType: EventType,
  startsAtIso: string,
  isFree: boolean,
  name: string,
): MoodTag[] {
  const tags = new Set<MoodTag>();
  if (isFree) tags.add('ekonomik');
  if (eventType === 'dans-gecesi') {
    tags.add('dans');
    tags.add('date-uygun');
    tags.add('gece-acik');
  } else if (eventType === 'konser' || eventType === 'klasik-muzik' || eventType === 'opera-bale') {
    tags.add('canli-muzik');
    tags.add('date-uygun');
    if (eventType !== 'konser') tags.add('misafir-icin');
  } else if (eventType === 'tiyatro' || eventType === 'stand-up') {
    tags.add('date-uygun');
    tags.add('grup-uygun');
    tags.add('yagmurlu-gun');
  } else if (eventType === 'sergi' || eventType === 'soylesi' || eventType === 'atolye') {
    tags.add('tek-basina');
    tags.add('yagmurlu-gun');
  } else if (eventType === 'cocuk') {
    tags.add('aile-dostu');
  }

  const hourMatch = /T(\d{2}):/.exec(startsAtIso);
  const hour = hourMatch ? Number(hourMatch[1]) : 20;
  if (hour >= 21) tags.add('gece-acik');

  const norm = normalizeTurkish(name);
  if (norm.includes('cocuk') || norm.includes('aile')) tags.add('aile-dostu');
  if (norm.includes('romantik') || norm.includes('caz') || norm.includes('tango')) {
    tags.add('romantik');
  }

  return [...tags].slice(0, 12);
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function getString(rec: Record<string, unknown> | null, key: string): string | undefined {
  if (!rec) return undefined;
  const val = rec[key];
  return typeof val === 'string' ? val : undefined;
}

function extractOfferData(offersRaw: unknown): {
  priceMin?: number;
  priceMax?: number;
  isFree?: boolean;
  soldOut?: boolean;
  lowStock?: boolean;
  url?: string;
} {
  const list = Array.isArray(offersRaw) ? offersRaw : offersRaw ? [offersRaw] : [];
  let min: number | undefined;
  let max: number | undefined;
  let allFree = true;
  let sawPrice = false;
  let anyAvailable = false;
  let sawSoldOut = false;
  let lowStock = false;
  let url: string | undefined;

  for (const item of list) {
    const rec = asRecord(item);
    if (!rec) continue;
    const avail = (getString(rec, 'availability') ?? '').toLowerCase();
    if (avail.includes('soldout') || avail.includes('outofstock')) {
      sawSoldOut = true;
    } else {
      anyAvailable = true;
    }
    if (avail.includes('limitedavailability')) {
      lowStock = true;
    }
    const offerUrl = getString(rec, 'url');
    if (!url && offerUrl) url = offerUrl;

    const pLow = rec['lowPrice'] ?? rec['price'];
    const pHigh = rec['highPrice'] ?? rec['price'];
    const parsedLow = parsePricePair(pLow);
    const parsedHigh = parsePricePair(pHigh);

    const lowVal = parsedLow.min;
    const highVal = parsedHigh.max ?? lowVal;

    if (lowVal !== undefined) {
      sawPrice = true;
      if (lowVal > 0) allFree = false;
      min = min === undefined ? lowVal : Math.min(min, lowVal);
    }
    if (highVal !== undefined) {
      sawPrice = true;
      if (highVal > 0) allFree = false;
      max = max === undefined ? highVal : Math.max(max, highVal);
    }
  }

  return {
    ...(min !== undefined ? { priceMin: min } : {}),
    ...(max !== undefined ? { priceMax: max } : {}),
    ...(sawPrice && allFree ? { isFree: true } : {}),
    ...(sawSoldOut && !anyAvailable ? { soldOut: true } : {}),
    ...(lowStock ? { lowStock: true } : {}),
    ...(url ? { url } : {}),
  };
}

function parseJsonLdNode(node: unknown, out: RawEventCandidate[]): void {
  if (Array.isArray(node)) {
    for (const item of node) parseJsonLdNode(item, out);
    return;
  }
  const rec = asRecord(node);
  if (!rec) return;

  if (Array.isArray(rec['@graph'])) {
    parseJsonLdNode(rec['@graph'], out);
  }

  const rawType = rec['@type'];
  const types = Array.isArray(rawType)
    ? rawType.map((t) => String(t))
    : typeof rawType === 'string'
      ? [rawType]
      : [];

  if (types.some((t) => t.toLowerCase() === 'itemlist') && Array.isArray(rec['itemListElement'])) {
    for (const el of rec['itemListElement']) {
      const elRec = asRecord(el);
      parseJsonLdNode(elRec?.['item'] ?? el, out);
    }
    return;
  }

  const isEvent = types.some((t) => t.toLowerCase().includes('event'));
  if (!isEvent) return;

  const name = getString(rec, 'name');
  const startDate = getString(rec, 'startDate');
  if (!name || !startDate) return;

  const locRec = asRecord(rec['location']);
  const addrRec = asRecord(locRec?.['address']);
  const geoRec = asRecord(locRec?.['geo']);
  const lat = geoRec ? Number(geoRec['latitude']) : Number.NaN;
  const lng = geoRec ? Number(geoRec['longitude']) : Number.NaN;

  const venueName =
    getString(locRec, 'name') ??
    getString(addrRec, 'name') ??
    getString(addrRec, 'streetAddress') ??
    'Ankara Etkinlik Alanı';
  const venueAddress =
    typeof locRec?.['address'] === 'string'
      ? locRec['address']
      : [getString(addrRec, 'streetAddress'), getString(addrRec, 'addressLocality')]
          .filter(Boolean)
          .join(', ');
  // Türkiye'de addressLocality çoğu kez ilçedir ("Çankaya"); il addressRegion'da olur.
  const venueCity =
    [getString(addrRec, 'addressLocality'), getString(addrRec, 'addressRegion')]
      .filter(Boolean)
      .join(' ') || undefined;

  const offer = extractOfferData(rec['offers']);
  const explicitFree = rec['isAccessibleForFree'] === true || offer.isFree === true;
  const eventStatus = (getString(rec, 'eventStatus') ?? '').toLowerCase();

  const subEvents = Array.isArray(rec['subEvent']) ? rec['subEvent'] : [];
  const sessionsRaw: RawEventCandidate['sessionsRaw'] = [];
  for (const sub of subEvents) {
    const subRec = asRecord(sub);
    const subStart = getString(subRec, 'startDate');
    if (subStart) {
      const subEnd = getString(subRec, 'endDate');
      const subLoc = asRecord(subRec?.['location']);
      const hall = getString(subLoc, 'name');
      sessionsRaw.push({
        startsAtRaw: subStart,
        ...(subEnd ? { endsAtRaw: subEnd } : {}),
        ...(hall ? { hall } : {}),
      });
    }
  }

  const url = getString(rec, 'url') ?? offer.url;
  const summary = getString(rec, 'description');
  const endDate = getString(rec, 'endDate');
  const announcedAt = getString(rec, 'datePublished');
  const externalId = getString(rec, '@id') ?? getString(rec, 'identifier');

  out.push({
    ...(externalId ? { externalId } : {}),
    name,
    ...(summary ? { summary } : {}),
    eventTypeHint: `${types.join(' ')} ${getString(rec, 'category') ?? ''} ${name}`,
    startsAtRaw: startDate,
    ...(endDate ? { endsAtRaw: endDate } : {}),
    ...(announcedAt ? { announcedAtRaw: announcedAt } : {}),
    ...(sessionsRaw.length > 0 ? { sessionsRaw } : {}),
    venueName,
    ...(venueAddress ? { venueAddress } : {}),
    ...(venueCity ? { venueCity } : {}),
    ...(Number.isFinite(lat) && Number.isFinite(lng) ? { geo: { lat, lng } } : {}),
    isFree: explicitFree,
    ...(offer.priceMin !== undefined ? { priceMin: offer.priceMin } : {}),
    ...(offer.priceMax !== undefined ? { priceMax: offer.priceMax } : {}),
    ...(offer.soldOut ? { soldOut: true } : {}),
    ...(offer.lowStock ? { lowStock: true } : {}),
    ...(eventStatus.includes('cancelled') ? { cancelled: true } : {}),
    ...(url ? { url } : {}),
  });
}

function decodeScriptContent(raw: string): string {
  return raw.trim().replace(/^<!--/, '').replace(/-->$/, '').trim();
}

function extractScriptJsonPayloads(html: string, openTagRe: RegExp): unknown[] {
  const results: unknown[] = [];

  for (const match of html.matchAll(openTagRe)) {
    const startIdx = (match.index ?? 0) + match[0].length;
    const closeRe = /<\/script>/gi;
    closeRe.lastIndex = startIdx;

    let closeMatch = closeRe.exec(html);
    while (closeMatch !== null) {
      const body = decodeScriptContent(html.slice(startIdx, closeMatch.index));
      if (!body) break;
      try {
        results.push(JSON.parse(body) as unknown);
        break;
      } catch {
        // Advance past embedded </script> inside an untrusted XSS string payload
        closeMatch = closeRe.exec(html);
      }
    }
  }
  return results;
}

export function extractJsonLdCandidates(html: string): RawEventCandidate[] {
  const candidates: RawEventCandidate[] = [];
  const openRe = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>/gi;
  for (const parsed of extractScriptJsonPayloads(html, openRe)) {
    parseJsonLdNode(parsed, candidates);
  }
  return candidates;
}

function walkNextData(node: unknown, out: RawEventCandidate[], depth = 0): void {
  if (depth > 8 || !node) return;
  if (Array.isArray(node)) {
    for (const item of node) walkNextData(item, out, depth + 1);
    return;
  }
  const rec = asRecord(node);
  if (!rec) return;

  const title = getString(rec, 'title') ?? getString(rec, 'name');
  const start = getString(rec, 'startsAt') ?? getString(rec, 'startDate') ?? getString(rec, 'date');
  const venue = getString(rec, 'venueName') ?? getString(rec, 'venue') ?? getString(rec, 'hall');

  if (title && start && venue) {
    const price = parsePricePair(rec['price'] ?? rec['priceMin'] ?? rec['priceText']);
    const url = getString(rec, 'url') ?? getString(rec, 'ticketUrl');
    const summary = getString(rec, 'summary') ?? getString(rec, 'description');
    const city = getString(rec, 'city');
    const id = getString(rec, 'id') ?? getString(rec, 'slug');
    const category = getString(rec, 'category') ?? getString(rec, 'type');
    out.push({
      ...(id ? { externalId: id } : {}),
      name: title,
      ...(summary ? { summary } : {}),
      eventTypeHint: `${category ?? ''} ${title}`,
      startsAtRaw: start,
      venueName: venue,
      ...(city ? { venueCity: city } : {}),
      ...(price.isFree !== undefined || rec['isFree'] === true
        ? { isFree: Boolean(price.isFree || rec['isFree']) }
        : {}),
      ...(price.min !== undefined ? { priceMin: price.min } : {}),
      ...(price.max !== undefined ? { priceMax: price.max } : {}),
      ...(rec['soldOut'] === true ? { soldOut: true } : {}),
      ...(rec['lowStock'] === true ? { lowStock: true } : {}),
      ...(url ? { url } : {}),
    });
    return;
  }

  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') {
      walkNextData(val, out, depth + 1);
    }
  }
}

export function extractNextDataCandidates(html: string): RawEventCandidate[] {
  const candidates: RawEventCandidate[] = [];
  const openRe = /<script\b[^>]*id=["'](?:__NEXT_DATA__|__NUXT_DATA__)["'][^>]*>/gi;
  for (const parsed of extractScriptJsonPayloads(html, openRe)) {
    walkNextData(parsed, candidates);
  }
  return candidates;
}

function readAttr(tagAttrs: string, attrName: string): string | undefined {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(tagAttrs);
  return (m?.[1] ?? m?.[2])?.trim();
}

function extractClassText(block: string, classHints: string[]): string | undefined {
  for (const cls of classHints) {
    const re = new RegExp(
      `<([a-z0-9]+)\\b[^>]*class\\s*=\\s*["'][^"']*\\b${cls}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
      'i',
    );
    const m = re.exec(block);
    if (m?.[2]) {
      const cleaned = sanitizeText(m[2], 240);
      if (cleaned) return cleaned;
    }
  }
  return undefined;
}

export function extractHtmlCardCandidates(html: string): RawEventCandidate[] {
  const candidates: RawEventCandidate[] = [];
  const blockRe =
    /<(article|li|div)\b([^>]*data-event[^>]*|[^>]*class=["'][^"']*event-card[^"']*["'][^>]*)>([\s\S]*?)<\/\1>/gi;

  for (const match of html.matchAll(blockRe)) {
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';

    const name =
      readAttr(attrs, 'data-title') ??
      extractClassText(inner, ['event-title', 'title']) ??
      sanitizeText(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/i.exec(inner)?.[1] ?? '', 140);

    const timeAttr = /<time\b[^>]*datetime\s*=\s*["']([^"']+)["'][^>]*>/i.exec(inner)?.[1];
    const startsAtRaw =
      readAttr(attrs, 'data-start') ??
      timeAttr ??
      extractClassText(inner, ['event-date', 'date', 'tarih']) ??
      '';
    const endsAtRaw = readAttr(attrs, 'data-end');

    const venueName =
      readAttr(attrs, 'data-venue') ??
      extractClassText(inner, ['event-venue', 'venue', 'hall', 'mekan', 'location']) ??
      'Ankara Kültür Sahnesi';

    if (!name || !startsAtRaw) continue;

    const priceText =
      readAttr(attrs, 'data-price') ?? extractClassText(inner, ['event-price', 'price', 'fiyat']);
    const price = parsePricePair(priceText);
    const href = /<a\b[^>]*href\s*=\s*["']([^"']+)["']/i.exec(inner)?.[1];
    const summary = extractClassText(inner, ['event-summary', 'summary', 'desc']);
    const city = readAttr(attrs, 'data-city');
    const typeHint = readAttr(attrs, 'data-type') ?? extractClassText(inner, ['category', 'badge']);
    const externalId = readAttr(attrs, 'data-event-id') ?? readAttr(attrs, 'data-id');
    const lowStock =
      readAttr(attrs, 'data-low-stock') === 'true' ||
      normalizeTurkish(inner).includes('tukenmek uzere');
    const soldOut =
      readAttr(attrs, 'data-sold-out') === 'true' || normalizeTurkish(inner).includes('tukendi');

    candidates.push({
      ...(externalId ? { externalId } : {}),
      name,
      ...(summary ? { summary } : {}),
      eventTypeHint: `${typeHint ?? ''} ${name}`,
      startsAtRaw,
      ...(endsAtRaw ? { endsAtRaw } : {}),
      venueName,
      ...(city ? { venueCity: city } : {}),
      ...(price.isFree ? { isFree: true } : {}),
      ...(price.min !== undefined ? { priceMin: price.min } : {}),
      ...(price.max !== undefined ? { priceMax: price.max } : {}),
      ...(lowStock ? { lowStock: true } : {}),
      ...(soldOut ? { soldOut: true } : {}),
      ...(href ? { url: href } : {}),
    });
  }

  return candidates;
}

/**
 * Parses HTML/JSON-LD/SSR documents from Tier 1 & Tier 2 event websites into validated `UbigoEvent[]`.
 * Enforces XSS stripping, HTTPS allowlists, robots path guards, and Ankara bounds.
 */
export function parseEventDocument(html: string, ctx: EventParserContext): EventParseOutcome {
  const warnings: string[] = [];

  const jsonLd = extractJsonLdCandidates(html);
  const nextData = extractNextDataCandidates(html);
  const htmlCards = extractHtmlCardCandidates(html);

  // Prefer structured JSON-LD / SSR JSON if found, plus HTML cards not already covered
  const jsonList = ctx.jsonEventPathPrefix
    ? extractJsonListCandidates(html, ctx.jsonEventPathPrefix)
    : [];
  const layoutCards = extractLayoutCandidates(html, ctx.htmlLayout, ctx.linkDocs, ctx.sourceUrl);
  const rawCandidates =
    layoutCards.length > 0
      ? layoutCards
      : jsonList.length > 0
        ? jsonList
        : jsonLd.length > 0
          ? jsonLd
          : nextData.length > 0
            ? nextData
            : htmlCards;

  const events: UbigoEvent[] = [];
  let outOfScopeCount = 0;
  let skippedCount = 0;

  for (const raw of rawCandidates) {
    const cleanName = stripTrailingDate(sanitizeText(raw.name, 140) ?? '');
    if (!cleanName || cleanName.length < 2) {
      skippedCount += 1;
      continue;
    }

    const startsAt = parseEventDateIso(raw.startsAtRaw);
    if (!startsAt) {
      skippedCount += 1;
      warnings.push(`[${ctx.sourceName}] Geçersiz tarih atlandı: ${cleanName}`);
      continue;
    }

    const endsAt = parseEventDateIso(raw.endsAtRaw);
    const announcedAt = parseEventDateIso(raw.announcedAtRaw);

    const urlRes = resolveUrlForSource(raw.ticketUrl ?? raw.url, ctx);
    if (!urlRes || urlRes.disallowed) {
      skippedCount += 1;
      if (urlRes?.disallowed) {
        warnings.push(`[${ctx.sourceName}] robots.txt yasaklı yol atlandı: ${urlRes.url}`);
      }
      continue;
    }

    if (ctx.skipEndedBeforeIso) {
      const lastRaw = [
        raw.endsAtRaw,
        ...(raw.sessionsRaw ?? []).map((x) => x.endsAtRaw ?? x.startsAtRaw),
      ]
        .map((x) => parseEventDateIso(x))
        .filter((x): x is string => Boolean(x));
      const lastMs = Math.max(Date.parse(startsAt), ...lastRaw.map((x) => Date.parse(x)));
      if (lastMs < Date.parse(ctx.skipEndedBeforeIso)) {
        // Kapsam dışı (bitmiş): doğrulama hatası sayılmaz.
        outOfScopeCount += 1;
        continue;
      }
    }

    const venue = resolveAnkaraVenue(raw, ctx);
    if (!venue) {
      // Başka şehir / şehri belirsiz: kapsam dışı, doğrulama hatası sayılmaz.
      outOfScopeCount += 1;
      continue;
    }

    const sessions: UbigoEvent['sessions'] = (raw.sessionsRaw ?? [])
      .map((s): UbigoEvent['sessions'][number] | null => {
        const sIso = parseEventDateIso(s.startsAtRaw);
        if (!sIso) return null;
        const eIso = parseEventDateIso(s.endsAtRaw);
        const hall = s.hall ? sanitizeText(s.hall, 80) : undefined;
        return {
          startsAt: sIso,
          ...(eIso ? { endsAt: eIso } : {}),
          ...(hall ? { hall } : {}),
          soldOut: Boolean(s.soldOut),
          lastSeen: ctx.fetchedAtIso,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    if (sessions.length === 0) {
      sessions.push({
        startsAt,
        ...(endsAt ? { endsAt } : {}),
        soldOut: Boolean(raw.soldOut),
        ticketUrls: [urlRes.url],
        lastSeen: ctx.fetchedAtIso,
      });
    }

    sessions.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const firstSession = sessions[0];
    const lastSession = sessions[sessions.length - 1];
    const effectiveStart = firstSession?.startsAt ?? startsAt;
    const effectiveEnd = lastSession?.endsAt ?? endsAt ?? undefined;

    const isFree =
      raw.isFree === true ||
      (ctx.defaultIsFree === true && raw.priceMin === undefined) ||
      (raw.priceMin === 0 && (raw.priceMax === undefined || raw.priceMax === 0));

    const eventType = inferEventType(raw.eventTypeHint ?? cleanName, ctx.defaultEventType);
    const cleanSummary = raw.summary ? sanitizeText(raw.summary, 260) : undefined;
    const tags = deriveEventTags(eventType, effectiveStart, isFree, cleanName);

    const idBase = slugifyTurkish(`${cleanName}-${venue.name}`, 80);
    const dayKey = effectiveStart.slice(0, 10);
    const id = `${idBase}-${shortHash(`${ctx.city}:${cleanName}:${venue.name}:${dayKey}`, 6)}`;

    const extId = raw.externalId
      ? sanitizeText(raw.externalId, 120)
      : `${ctx.sourceName}-${shortHash(`${cleanName}:${effectiveStart}`, 8)}`;

    const candidateObj = {
      id,
      city: ctx.city,
      kind: 'event' as const,
      name: cleanName,
      slug: id,
      eventType,
      ...(cleanSummary ? { summary: cleanSummary } : {}),
      startsAt: effectiveStart,
      ...(effectiveEnd ? { endsAt: effectiveEnd } : {}),
      ...(raw.allDay ? { allDay: true } : {}),
      ...(announcedAt ? { announcedAt } : {}),
      sessions,
      venue,
      isFree,
      ...(raw.priceMin !== undefined ? { priceMin: raw.priceMin } : {}),
      ...(raw.priceMax !== undefined ? { priceMax: raw.priceMax } : {}),
      currency: 'TRY' as const,
      ...(raw.lowStock ? { lowStock: true } : {}),
      tickets: [
        {
          provider: ctx.ticketProviderLabel,
          url: urlRes.url,
          ...(raw.priceMin !== undefined ? { priceMin: raw.priceMin } : {}),
          ...(raw.priceMax !== undefined ? { priceMax: raw.priceMax } : {}),
          soldOut: Boolean(raw.soldOut),
          ...(raw.lowStock ? { lowStock: true } : {}),
        },
      ],
      sources: [
        {
          source: ctx.sourceName,
          externalId: extId,
          url: urlRes.url,
          fetchedAt: ctx.fetchedAtIso,
        },
      ],
      firstSeen: ctx.fetchedAtIso,
      lastSeen: ctx.fetchedAtIso,
      updatedAt: ctx.fetchedAtIso,
      status: raw.cancelled ? ('cancelled' as const) : ('active' as const),
      tags,
      verified: false,
    };

    const parsed = EventSchema.safeParse(candidateObj);
    if (!parsed.success) {
      skippedCount += 1;
      warnings.push(`[${ctx.sourceName}] Şema doğrulaması başarısız: ${cleanName}`);
      continue;
    }

    events.push(parsed.data);
  }

  return {
    events,
    rawCount: rawCandidates.length - outOfScopeCount,
    skippedCount,
    warnings,
  };
}
