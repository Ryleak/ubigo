import type {
  EventItem,
  MovieItem,
  NeighborhoodItem,
  PlaceFeatures,
  WeatherForecastData,
} from './data';
import {
  EVENT_TYPE_LABELS,
  addIstanbulDays,
  formatPriceRange,
  getIstanbulDateKey,
  getIstanbulTimeLabel,
  getIstanbulWeekday,
} from './events';
import { ANKARA_CENTER, buildDirectionsLinks, formatDistance, haversineKm, type Geo } from './geo';
import type { CalendarEventInput } from './ics';
import { getCinemaHallInfo, type CinemaHallInfo } from './movies';
import { formatOpeningHoursTurkish, isPlaceOpenNow } from './opening-hours';
import { isSafeHttpsUrl } from './site';
import { getWeatherForEventHour, type EventWeatherBadge } from './weather';

export type CompanionMode =
  | 'date-ilk-bulusma'
  | 'romantik'
  | 'arkadas'
  | 'gece-dans'
  | 'aile'
  | 'misafir'
  | 'tek-basina'
  | 'yagmurlu'
  | 'ekonomik'
  | 'gece-yarisi';

export type WhenOption = 'simdi' | 'bu-aksam' | 'yarin' | 'hafta-sonu';
export type BudgetLevel = 1 | 2 | 3 | 4;
export type InterestOption = 'etkinlik' | 'aktivite' | 'sinema' | 'sadece-yemek';
export type PlanBlockKind = 'p' | 'e' | 'm';

/** Plan süresi: kısa (mevcut 3 duraklı akış), tam gün ya da Cumartesi + Pazar. */
export type PlanDuration = 'kisa' | 'tam-gun' | 'hafta-sonu';

/** Kullanıcı tercih filtreleri. Sıra URL bit maskesinde kullanılır; yalnız sona ekleme yapılır. */
export type PlanFilterKey = 'gece' | 'dans' | 'alkolsuz' | 'cocuklu' | 'yakin';
export type PlanFilters = Record<PlanFilterKey, boolean>;

export interface PlanPreferences {
  companion: CompanionMode;
  when: WhenOption;
  budget: BudgetLevel;
  neighborhood: string;
  interest: InterestOption;
  /** Varsayılan `kisa`. */
  duration?: PlanDuration;
  /** Verilmezse kişi moduna göre varsayılanlar kullanılır (`defaultFiltersFor`). */
  filters?: PlanFilters;
  /** Hafta sonu planında Pazar günü semti. Boşsa otomatik seçilir. */
  neighborhood2?: string;
}

/** Planlayıcının ihtiyaç duyduğu yalın mekan kaydı (tembel yüklenen parçalardan gelir). */
export interface PlannerPlace {
  id: string;
  slug: string;
  name: string;
  category: string;
  subcategories: readonly string[];
  district: string;
  neighborhood: string;
  neighborhoodLabel: string;
  address: string;
  geo: Geo;
  priceLevel: 1 | 2 | 3 | 4;
  openingHours?: string;
  score: number;
  tags: readonly string[];
  features?: PlaceFeatures;
  website?: string;
}

export interface PlanCatalog {
  city?: string;
  cityName?: string;
  cityCenter?: Geo;
  cinemaHalls?: readonly CinemaHallInfo[];
  places: readonly PlannerPlace[];
  events: readonly EventItem[];
  movies: readonly MovieItem[];
  neighborhoods: readonly NeighborhoodItem[];
  weather?: WeatherForecastData | null;
}

export interface PlanBlockItem {
  id: string;
  kind: PlanBlockKind;
  slug: string;
  name: string;
  subtitle: string;
  categoryLabel: string;
  neighborhood: string;
  neighborhoodLabel: string;
  district: string;
  address: string;
  geo: Geo;
  priceLabel: string;
  priceLevel: BudgetLevel;
  startsAt: string;
  endsAt: string;
  startMin: number;
  endMin: number;
  openStatusLabel: string;
  hoursText?: string;
  /** Ham OSM saat dizgesi; blok yeniden zamanlanınca açık durumu yeniden hesaplanır. */
  openingHours?: string;
  reasonTag: string;
  detailPath: string;
  googleMapsUrl: string;
  externalUrl?: string;
  externalLabel?: string;
  cinemaId?: string;
  weather: EventWeatherBadge | null;
}

export interface PlanBlock {
  index: number;
  roleLabel: string;
  selected: PlanBlockItem;
  alternatives: PlanBlockItem[];
  distanceFromPrevKm?: number;
  travelEstimate?: string;
  /** Tahmini ulaşım süresi (dk). */
  travelMinutes?: number;
  /** Ulaşım süresi iki blok arasındaki boşluktan uzunsa true. */
  travelTight?: boolean;
  /** Gün sırası (0 = ilk gün). Verilmezse 0. */
  day?: number;
  /** Zaman bloğu türü (`PLAN_SLOT_IDS`). Verilmezse `serbest`. */
  slotId?: PlanSlotId;
}

export interface PlanDayInfo {
  index: number;
  dateKey: string;
  dateLabel: string;
  neighborhood: string;
  neighborhoodLabel: string;
  theme: string;
}

export interface GeneratedPlan {
  preferences: PlanPreferences;
  dateKey: string;
  dateLabel: string;
  title: string;
  summary: string;
  blocks: PlanBlock[];
  totalDistanceKm: number;
  hasRainWarning: boolean;
  generatedMs: number;
  /** Çok günlü planlarda gün bilgileri; kısa planda tek gün. */
  days?: PlanDayInfo[];
}

/**
 * Zaman bloğu türleri. Dizideki sıra paylaşım URL'sinde indeks olarak kullanılır:
 * yalnız sona ekleme yapılır, sıra değiştirilmez.
 */
export const PLAN_SLOT_IDS = [
  'serbest',
  'kahvalti',
  'pazar-kahvalti',
  'sabah',
  'ogle',
  'ogleden-sonra',
  'tatli',
  'aksam',
  'etkinlik',
  'sinema',
  'gece',
  'dans',
  'kahve',
  'aktivite',
] as const;
export type PlanSlotId = (typeof PLAN_SLOT_IDS)[number];

export const DURATION_OPTIONS: ReadonlyArray<{ id: PlanDuration; label: string; hint: string }> = [
  { id: 'kisa', label: 'Birkaç saat', hint: '3 duraklı kısa plan' },
  { id: 'tam-gun', label: 'Tam gün', hint: 'Kahvaltıdan geceye' },
  { id: 'hafta-sonu', label: 'Hafta sonu', hint: 'Cumartesi + Pazar' },
];

export const FILTER_OPTIONS: ReadonlyArray<{ id: PlanFilterKey; label: string }> = [
  { id: 'gece', label: 'Gece dahil' },
  { id: 'dans', label: 'Dans (salsa, bachata)' },
  { id: 'alkolsuz', label: 'Alkolsüz' },
  { id: 'cocuklu', label: 'Çocuklu' },
  { id: 'yakin', label: 'Yürüme mesafesinde' },
];

/** Kişi moduna göre varsayılan tercih filtreleri. */
export function defaultFiltersFor(companion: CompanionMode): PlanFilters {
  const family = companion === 'aile';
  return {
    gece: !family && companion !== 'tek-basina',
    dans: companion === 'gece-dans',
    alkolsuz: family,
    cocuklu: family,
    yakin: false,
  };
}

/** Tercihlerdeki filtreleri, eksikse kişi modu varsayılanlarıyla tamamlar. */
export function resolvePlanFilters(prefs: PlanPreferences): PlanFilters {
  return prefs.filters
    ? { ...defaultFiltersFor(prefs.companion), ...prefs.filters }
    : defaultFiltersFor(prefs.companion);
}

export function filtersToBits(filters: PlanFilters): number {
  return FILTER_OPTIONS.reduce((acc, opt, idx) => (filters[opt.id] ? acc | (1 << idx) : acc), 0);
}

export function filtersFromBits(bits: number): PlanFilters {
  const out = { gece: false, dans: false, alkolsuz: false, cocuklu: false, yakin: false };
  FILTER_OPTIONS.forEach((opt, idx) => {
    out[opt.id] = (bits & (1 << idx)) !== 0;
  });
  return out;
}

export interface ShortlistCandidate {
  kind: PlanBlockKind;
  slug: string;
  note?: string;
}

export interface ResolvedShortlistEntry {
  kind: PlanBlockKind;
  slug: string;
  name: string;
  subtitle: string;
  neighborhoodLabel: string;
  priceLabel: string;
  detailPath: string;
  googleMapsUrl: string;
  externalUrl?: string;
  note?: string;
}

export const COMPANION_OPTIONS: ReadonlyArray<{
  id: CompanionMode;
  label: string;
  hint: string;
}> = [
  { id: 'date-ilk-bulusma', label: 'Date / İlk Buluşma', hint: 'Samimi, sohbete açık mekanlar' },
  { id: 'romantik', label: 'Romantik Akşam', hint: 'Şık atmosfer, sahne veya manzara' },
  { id: 'arkadas', label: 'Arkadaş Grubu', hint: 'Paylaşımlı masa, eğlence & enerji' },
  { id: 'gece-dans', label: 'Gece Dışarı / Dans', hint: 'Canlı müzik, salsa/dans & bar' },
  { id: 'aile', label: 'Aile / Çocuklu', hint: 'Alkolsüz, ferah, her yaşa uygun' },
  { id: 'misafir', label: 'Şehir Dışı Misafir', hint: 'Ankara klasikleri & ikonik duraklar' },
  { id: 'tek-basina', label: 'Tek Başına', hint: 'Sakin kahve, sergi, film & yürüyüş' },
  { id: 'yagmurlu', label: 'Yağmurlu Gün', hint: 'Kapalı kültür, oyun & sıcak kafe' },
  { id: 'ekonomik', label: 'Ekonomik / Öğrenci', hint: 'Ücretsiz etkinlik & uygun fiyat' },
  { id: 'gece-yarisi', label: 'Gece Yarısı Açık', hint: '23:00 sonrası açık mekanlar' },
];

export const WHEN_OPTIONS: ReadonlyArray<{
  id: WhenOption;
  label: string;
}> = [
  { id: 'simdi', label: 'Şimdi' },
  { id: 'bu-aksam', label: 'Bu Akşam' },
  { id: 'yarin', label: 'Yarın' },
  { id: 'hafta-sonu', label: 'Bu Hafta Sonu' },
];

export const BUDGET_OPTIONS: ReadonlyArray<{
  level: BudgetLevel;
  symbol: string;
  label: string;
  maxTicketTry: number;
}> = [
  { level: 1, symbol: '₺', label: 'Ekonomik', maxTicketTry: 160 },
  { level: 2, symbol: '₺₺', label: 'Orta', maxTicketTry: 450 },
  { level: 3, symbol: '₺₺₺', label: 'İyi', maxTicketTry: 1100 },
  { level: 4, symbol: '₺₺₺₺', label: 'Özel', maxTicketTry: 99999 },
];

export const INTEREST_OPTIONS: ReadonlyArray<{
  id: InterestOption;
  label: string;
  hint: string;
}> = [
  { id: 'etkinlik', label: 'Etkinlik', hint: 'Tiyatro, konser, dans, sergi + yemek' },
  { id: 'aktivite', label: 'Aktivite', hint: 'Müze, oyun, atölye, deneyim + yemek' },
  { id: 'sinema', label: 'Sinema', hint: 'Vizyon/Başka Sinema seansı + yemek' },
  { id: 'sadece-yemek', label: 'Sadece Yemek & Gece', hint: 'Yemek, yürüyüş/sahne & tatlı' },
];

export const DEFAULT_PLAN_PREFERENCES: PlanPreferences = {
  companion: 'date-ilk-bulusma',
  when: 'bu-aksam',
  budget: 2,
  neighborhood: 'kizilay',
  interest: 'etkinlik',
  duration: 'kisa',
};

const TR_WEEKDAYS_LONG = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
] as const;

const TR_MONTHS_LONG = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

export function isValidCalendarDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  if (year < 2025 || year > 2035 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
  );
}

export function formatDateKeyTr(dateKey: string): string {
  if (!isValidCalendarDateKey(dateKey)) return dateKey;
  const day = Number(dateKey.slice(8, 10));
  const month = TR_MONTHS_LONG[Number(dateKey.slice(5, 7)) - 1] ?? '';
  const wd = TR_WEEKDAYS_LONG[getIstanbulWeekday(dateKey)] ?? '';
  return `${day} ${month} ${wd}`;
}

export function formatMinutesClock(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function buildIstanbulIso(dateKey: string, totalMinutes: number): string {
  const dayShift = Math.floor(totalMinutes / 1440);
  const effectiveDate = dayShift === 0 ? dateKey : addIstanbulDays(dateKey, dayShift);
  const hhmm = formatMinutesClock(totalMinutes);
  return `${effectiveDate}T${hhmm}:00+03:00`;
}

/** @internal */
export function getIstanbulMinutesNow(now: Date): number {
  const shifted = new Date(now.getTime() + ISTANBUL_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/** @internal */
export function getIsoMinutesRelativeToDate(iso: string, baseDateKey: string): number | null {
  const itemDateKey = getIstanbulDateKey(iso);
  const timeLabel = getIstanbulTimeLabel(iso);
  if (!itemDateKey || !timeLabel) return null;
  const hh = Number(timeLabel.slice(0, 2));
  const mm = Number(timeLabel.slice(3, 5));
  const baseMin = hh * 60 + mm;
  if (itemDateKey === baseDateKey) return baseMin;
  if (itemDateKey === addIstanbulDays(baseDateKey, 1) && hh < 6) {
    return 1440 + baseMin;
  }
  return null;
}

/** @internal */
export function roundUp15(minutes: number): number {
  return Math.ceil(minutes / 15) * 15;
}

export function resolveTargetDateKey(when: WhenOption, now = new Date()): string {
  const todayKey = getIstanbulDateKey(now);
  if (when === 'simdi' || when === 'bu-aksam') return todayKey;
  if (when === 'yarin') return addIstanbulDays(todayKey, 1);
  // 'hafta-sonu': nearest upcoming Saturday (or today if Sat/Sun)
  const wd = getIstanbulWeekday(todayKey);
  if (wd === 6 || wd === 0) return todayKey;
  return addIstanbulDays(todayKey, 6 - wd);
}

function resolveAnchorStartMin(prefs: PlanPreferences, now: Date): number {
  const nowMin = getIstanbulMinutesNow(now);

  if (prefs.when === 'simdi') {
    const rounded = roundUp15(nowMin);
    if (prefs.companion === 'gece-yarisi' && rounded < 21 * 60) {
      return 22 * 60 + 30;
    }
    return Math.max(9 * 60 + 30, rounded);
  }

  if (prefs.when === 'bu-aksam') {
    if (prefs.companion === 'gece-yarisi') {
      return Math.max(22 * 60 + 30, roundUp15(nowMin));
    }
    if (prefs.companion === 'gece-dans') {
      return Math.max(19 * 60 + 30, roundUp15(nowMin));
    }
    return Math.max(18 * 60 + 45, Math.min(22 * 60 + 15, roundUp15(nowMin)));
  }

  // 'yarin' | 'hafta-sonu'
  if (prefs.companion === 'gece-yarisi') return 22 * 60 + 30;
  if (prefs.companion === 'gece-dans') return 19 * 60 + 30;
  if (prefs.companion === 'aile' || prefs.companion === 'misafir') return 14 * 60;
  if (prefs.companion === 'yagmurlu' && prefs.interest === 'aktivite') return 15 * 60;
  return 18 * 60 + 45;
}

export interface CompanionProfile {
  boostTags: readonly string[];
  avoidTags: readonly string[];
  reasonText: string;
}

/** @internal */
export const COMPANION_PROFILES: Record<CompanionMode, CompanionProfile> = {
  'date-ilk-bulusma': {
    boostTags: ['date-uygun', 'romantik', 'gizli-cevher', 'canli-muzik'],
    avoidTags: [],
    reasonText: 'Date & ilk buluşma uyumlu',
  },
  romantik: {
    boostTags: ['romantik', 'date-uygun', 'manzarali', 'canli-muzik'],
    avoidTags: [],
    reasonText: 'Romantik atmosfer',
  },
  arkadas: {
    boostTags: ['grup-uygun', 'canli-muzik', 'bahce-teras'],
    avoidTags: [],
    reasonText: 'Arkadaş grubuna ideal',
  },
  'gece-dans': {
    boostTags: ['dans', 'canli-muzik', 'gece-acik', 'grup-uygun'],
    avoidTags: [],
    reasonText: 'Dans & gece enerjisi',
  },
  aile: {
    boostTags: ['aile-dostu', 'alkolsuz', 'otopark'],
    avoidTags: ['alkollu', 'gece-acik'],
    reasonText: 'Aile & çocuk dostu',
  },
  misafir: {
    boostTags: ['misafir-icin', 'manzarali', 'gizli-cevher'],
    avoidTags: [],
    reasonText: 'Misafirler için Ankara klasiği',
  },
  'tek-basina': {
    boostTags: ['tek-basina', 'sessiz-calisma', 'gizli-cevher'],
    avoidTags: [],
    reasonText: 'Tek başına keyifli',
  },
  yagmurlu: {
    boostTags: ['yagmurlu-gun', 'sessiz-calisma'],
    avoidTags: [],
    reasonText: 'Kapalı alan · yağmurlu güne uygun',
  },
  ekonomik: {
    boostTags: ['ekonomik', 'ucretsiz'],
    avoidTags: [],
    reasonText: 'Bütçe & öğrenci dostu',
  },
  'gece-yarisi': {
    boostTags: ['gece-acik', 'canli-muzik', 'dans'],
    avoidTags: [],
    reasonText: 'Gece yarısı açık',
  },
};

const OUTDOOR_KEYWORDS = [
  'park',
  'piknik',
  'bahçe',
  'açık hava',
  'kano',
  'bisiklet',
  'yürüyüş',
  'doğa',
];
const NIGHTLIFE_WORDS = ['bar', 'pub', 'club', 'kulüp', 'meyhane', 'kokteyl', 'lounge', 'şarap'];

/** Blok türüne özgü anahtar kelime grupları (küçük harf, Türkçe). */
export const PLAN_KEYWORDS = {
  breakfast: ['kahvaltı', 'brunch', 'fırın', 'pastane', 'simit', 'börek', 'gözleme', 'katmer'],
  sunday: ['serpme', 'kahvaltı', 'brunch', 'bahçe'],
  culture: [
    'müze',
    'tarihi',
    'sergi',
    'galeri',
    'anıt',
    'arkeoloji',
    'kültür',
    'unesco',
    'antika',
    'manzara',
    'park',
  ],
  activity: [
    'atölye',
    'oyun',
    'bowling',
    'kaçış',
    'tırmanış',
    'paten',
    'park',
    'arcade',
    'vr',
    'spor',
    'karting',
  ],
  sweet: ['tatlı', 'pastane', 'baklava', 'dondurma', 'katmer', 'kahve', 'çay', 'kitap kafe'],
  dance: ['dans', 'salsa', 'bachata', 'club', 'kulüp', 'elektronik'],
  romanticNight: ['caz', 'kokteyl', 'şarap', 'manzara', 'canlı müzik', 'lounge'],
  groupNight: ['pub', 'bira', 'canlı müzik', 'meyhane', 'bar', 'konser'],
  lateFood: ['çorba', 'kokoreç', 'gece açık', 'döner'],
} as const;

interface PlaceDerived {
  tags: ReadonlySet<string>;
  hay: string;
  alcohol: boolean;
  outdoor: boolean;
  kids: boolean;
}

const derivedCache = new WeakMap<object, PlaceDerived>();

/** Mekan başına bir kez hesaplanan türev bilgiler (binlerce mekanda tekrar hesaplamayı önler). */
function getDerived(place: PlannerPlace): PlaceDerived {
  const cached = derivedCache.get(place);
  if (cached) return cached;
  const tags = new Set(place.tags);
  if (place.features?.kids) tags.add('aile-dostu');
  if (place.features?.lateNight) tags.add('gece-acik');
  const hay = `${place.name} ${place.subcategories.join(' ')}`.toLocaleLowerCase('tr');
  const derived: PlaceDerived = {
    tags,
    hay,
    alcohol: (tags.has('alkollu') || place.features?.alcohol === true) && !tags.has('alkolsuz'),
    outdoor: place.features?.outdoor === true || OUTDOOR_KEYWORDS.some((kw) => hay.includes(kw)),
    kids: tags.has('aile-dostu'),
  };
  derivedCache.set(place, derived);
  return derived;
}

function hayHasAny(hay: string, words: readonly string[] | undefined): boolean {
  if (!words) return false;
  for (const w of words) if (hay.includes(w)) return true;
  return false;
}

const openCheckCache = new Map<string, { status: 'open' | 'closed' | 'unknown'; label: string }>();
const OPEN_CHECK_CACHE_MAX = 20000;

export function checkPlaceOpenForWindow(
  openingHours: string | undefined,
  dateKey: string,
  startMin: number,
  endMin: number,
): { status: 'open' | 'closed' | 'unknown'; label: string } {
  if (!openingHours) {
    return { status: 'unknown', label: 'Saat bilgisi yok' };
  }
  const cacheKey = `${openingHours}|${dateKey}|${startMin}|${endMin}`;
  const hit = openCheckCache.get(cacheKey);
  if (hit) return hit;

  const startIso = buildIstanbulIso(dateKey, startMin);
  const checkEndMin = Math.max(startMin + 10, endMin - 10);
  const endIso = buildIstanbulIso(dateKey, checkEndMin);

  const s1 = isPlaceOpenNow(openingHours, new Date(startIso));
  const s2 = isPlaceOpenNow(openingHours, new Date(endIso));
  let result: { status: 'open' | 'closed' | 'unknown'; label: string };
  if (s1.status === 'open' && s2.status === 'open') {
    result = {
      status: 'open',
      label: `${formatMinutesClock(startMin)}–${formatMinutesClock(endMin)} açık`,
    };
  } else if (s1.status === 'closed' || s2.status === 'closed') {
    result = { status: 'closed', label: 'Bu saatte kapalı' };
  } else {
    result = { status: 'unknown', label: 'Saat teyit et' };
  }
  if (openCheckCache.size >= OPEN_CHECK_CACHE_MAX) openCheckCache.clear();
  openCheckCache.set(cacheKey, result);
  return result;
}

/** @internal */
export function getNeighborhoodContext(
  neighborhoodSlug: string,
  neighborhoods: readonly NeighborhoodItem[],
  cityCenter: Geo = ANKARA_CENTER,
  cityName = 'Ankara',
): { anchorGeo: Geo; anchorLabel: string; neighbors: ReadonlySet<string> } {
  if (neighborhoodSlug !== 'tumu') {
    const found = neighborhoods.find((n) => n.slug === neighborhoodSlug);
    if (found) {
      return {
        anchorGeo: found.geo,
        anchorLabel: found.name,
        neighbors: new Set(found.neighbors),
      };
    }
  }
  return {
    anchorGeo: cityCenter,
    anchorLabel: cityName,
    neighbors: new Set<string>(),
  };
}

export interface SlotScoreOptions {
  preferSweetOrLate?: boolean;
  avoidNightlife?: boolean;
  /** Mekan adı/alt türünde geçerse puan eklenen kelimeler. */
  boostWords?: readonly string[];
  boostAmount?: number;
  /** Mekan adı/alt türünde geçerse puan düşülen kelimeler. */
  penalizeWords?: readonly string[];
  limit?: number;
}

/** Açık saat denetimi hariç ucuz puan: binlerce mekan için önce bu hesaplanır. */
function scorePlaceStatic(
  place: PlannerPlace,
  prefs: PlanPreferences,
  filters: PlanFilters,
  roleCats: readonly string[],
  refGeo: Geo,
  nbContext: { anchorGeo: Geo; neighbors: ReadonlySet<string> },
  options: SlotScoreOptions,
): { score: number; distKm: number } {
  const d = getDerived(place);
  let score = place.score;

  // Category match
  const catIdx = roleCats.indexOf(place.category);
  if (catIdx === 0) score += 32;
  else if (catIdx > 0) score += 20;
  else score -= 40;

  // Neighborhood & Haversine clustering
  const distFromRef = haversineKm(refGeo, place.geo);
  if (prefs.neighborhood !== 'tumu') {
    if (place.neighborhood === prefs.neighborhood) score += 38;
    else if (nbContext.neighbors.has(place.neighborhood)) score += 20;
    else if (distFromRef > 6) score -= 28;
  }

  if (distFromRef <= 0.8) score += 24;
  else if (distFromRef <= 1.8) score += 15;
  else if (distFromRef <= 3.5) score += 4;
  else if (distFromRef > 6) score -= Math.min(35, Math.round(distFromRef * 3));
  if (filters.yakin && distFromRef > 1.2) score -= Math.round((distFromRef - 1.2) * 14);

  // Budget fit
  if (place.priceLevel <= prefs.budget) {
    score += 18;
    if (prefs.budget >= 3 && place.priceLevel >= prefs.budget - 1) score += 8;
    if (prefs.budget === 1 && place.priceLevel === 1) score += 8;
  } else if (place.priceLevel === prefs.budget + 1) {
    score -= 24;
  } else {
    score -= 65;
  }

  // Companion tags & features
  const profile = COMPANION_PROFILES[prefs.companion];
  for (const tag of profile.boostTags) {
    if (d.tags.has(tag)) score += 16;
  }
  for (const tag of profile.avoidTags) {
    if (d.tags.has(tag)) score -= 45;
  }

  // Specific rules
  if (prefs.companion === 'aile' || options.avoidNightlife) {
    if (place.category === 'gece-hayati' || (d.tags.has('alkollu') && !d.kids)) {
      score -= 120;
    }
  }
  if (prefs.companion === 'yagmurlu') {
    if (d.outdoor) score -= 80;
    if (
      place.category === 'aktivite' ||
      place.category === 'sinema' ||
      place.category === 'etkinlik'
    ) {
      score += 12;
    }
  }
  if (prefs.companion === 'gece-yarisi' && !d.tags.has('gece-acik')) {
    score -= 20;
  }

  // User filters
  if (filters.alkolsuz) {
    if (d.alcohol) score -= 220;
    if (place.category === 'gece-hayati' && !d.tags.has('alkolsuz')) score -= 60;
  }
  if (filters.cocuklu) {
    if (d.kids) score += 28;
    if (place.category === 'gece-hayati') score -= 250;
    else if (d.alcohol) score -= 60;
  }
  if (filters.dans && hayHasAny(d.hay, PLAN_KEYWORDS.dance)) score += 8;

  if (options.preferSweetOrLate) {
    if (
      place.category === 'kahve' ||
      hayHasAny(d.hay, ['tatlı', 'pastane', 'çorba', 'kokoreç', 'dondurma']) ||
      (place.category === 'gece-hayati' &&
        prefs.companion !== 'aile' &&
        prefs.companion !== 'ekonomik' &&
        !filters.cocuklu)
    ) {
      score += 18;
    } else if (place.category === 'yemek') {
      score -= 10;
    }
  }
  if (hayHasAny(d.hay, options.boostWords)) score += options.boostAmount ?? 30;
  if (hayHasAny(d.hay, options.penalizeWords)) score -= 40;
  if (hayHasAny(d.hay, NIGHTLIFE_WORDS) && filters.cocuklu) score -= 80;

  return { score, distKm: distFromRef };
}

function scorePlaceCandidate(
  place: PlannerPlace,
  prefs: PlanPreferences,
  filters: PlanFilters,
  roleCats: readonly string[],
  dateKey: string,
  startMin: number,
  endMin: number,
  refGeo: Geo,
  nbContext: { anchorGeo: Geo; neighbors: ReadonlySet<string> },
  options: SlotScoreOptions,
  staticScore?: { score: number; distKm: number },
): { score: number; openStatus: 'open' | 'closed' | 'unknown'; openLabel: string; distKm: number } {
  const base =
    staticScore ?? scorePlaceStatic(place, prefs, filters, roleCats, refGeo, nbContext, options);
  const openCheck = checkPlaceOpenForWindow(place.openingHours, dateKey, startMin, endMin);
  let score = base.score;
  if (openCheck.status === 'open') score += 45;
  else if (openCheck.status === 'unknown') score += 5;
  else score -= 350;
  return {
    score,
    openStatus: openCheck.status,
    openLabel: openCheck.label,
    distKm: base.distKm,
  };
}

/** @internal */
export function buildPlaceBlockItem(
  place: PlannerPlace,
  prefs: PlanPreferences,
  dateKey: string,
  startMin: number,
  endMin: number,
  openLabel: string,
  weather: WeatherForecastData | null | undefined,
  base: string,
  city = 'ankara',
): PlanBlockItem {
  const startsAt = buildIstanbulIso(dateKey, startMin);
  const endsAt = buildIstanbulIso(dateKey, endMin);
  const dirs = buildDirectionsLinks(place.geo, place.name, place.address);
  const profile = COMPANION_PROFILES[prefs.companion];
  const matchedBoost = profile.boostTags.find((t) => place.tags.includes(t));

  return {
    id: `p:${place.slug}`,
    kind: 'p',
    slug: place.slug,
    name: place.name,
    subtitle: `${place.subcategories.slice(0, 2).join(' · ')} · ${place.neighborhoodLabel}`,
    categoryLabel:
      place.category === 'yemek'
        ? 'Yemek'
        : place.category === 'kahve'
          ? 'Kahve & Tatlı'
          : place.category === 'gece-hayati'
            ? 'Gece & Müzik'
            : place.category === 'aktivite'
              ? 'Aktivite'
              : 'Mekan',
    neighborhood: place.neighborhood,
    neighborhoodLabel: place.neighborhoodLabel,
    district: place.district,
    address: place.address,
    geo: place.geo,
    priceLabel: '₺'.repeat(place.priceLevel),
    priceLevel: place.priceLevel,
    startsAt,
    endsAt,
    startMin,
    endMin,
    openStatusLabel: openLabel,
    ...(place.openingHours
      ? {
          hoursText: formatOpeningHoursTurkish(place.openingHours),
          openingHours: place.openingHours,
        }
      : {}),
    reasonTag: matchedBoost ? profile.reasonText : `${place.neighborhoodLabel} öne çıkan`,
    detailPath: `${base}/${city}/mekan/${place.slug}/`,
    googleMapsUrl: dirs.google,
    ...(isSafeHttpsUrl(place.website)
      ? { externalUrl: place.website, externalLabel: 'Web Sitesi ↗' }
      : {}),
    weather: getWeatherForEventHour(weather, startsAt),
  };
}

export interface ScoredEventCandidate {
  event: EventItem;
  startMin: number;
  endMin: number;
  score: number;
  geo: Geo;
  neighborhoodLabel: string;
}

/** Bundan uzun etkinlik girip çıkılan türdendir; planda yalnız ziyaret süresi ayrılır. */
const LONG_EVENT_MIN = 240;
const LONG_EVENT_VISIT_MIN = 120;

/** @internal */
export function findEventCandidates(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  dateKey: string,
  minStartMin: number,
  maxStartMin: number,
  nbContext: { anchorGeo: Geo; neighbors: ReadonlySet<string> },
): ScoredEventCandidate[] {
  const maxTicketTry = BUDGET_OPTIONS.find((b) => b.level === prefs.budget)?.maxTicketTry ?? 450;
  const profile = COMPANION_PROFILES[prefs.companion];
  const out: ScoredEventCandidate[] = [];

  for (const ev of catalog.events) {
    if (ev.status !== 'active') continue;
    for (const session of ev.sessions) {
      if (session.soldOut) continue;
      const startMin = getIsoMinutesRelativeToDate(session.startsAt, dateKey);
      if (startMin === null || startMin < minStartMin || startMin > maxStartMin) continue;

      const endMinRaw = session.endsAt
        ? getIsoMinutesRelativeToDate(session.endsAt, dateKey)
        : null;
      const fullEndMin = endMinRaw !== null && endMinRaw > startMin ? endMinRaw : startMin + 105;
      // Pazar, sergi, festival gibi gün boyu açık etkinlik bütün günü kaplamasın.
      const endMin =
        fullEndMin - startMin > LONG_EVENT_MIN ? startMin + LONG_EVENT_VISIT_MIN : fullEndMin;

      const geo = ev.venue.geo ?? nbContext.anchorGeo;
      const distKm = haversineKm(nbContext.anchorGeo, geo);
      let score = 70;

      if (prefs.neighborhood !== 'tumu') {
        if (ev.venue.neighborhood === prefs.neighborhood) score += 38;
        else if (ev.venue.neighborhood && nbContext.neighbors.has(ev.venue.neighborhood))
          score += 20;
        else if (distKm > 6) score -= 22;
      }

      if (distKm <= 1.8) score += 16;
      else if (distKm <= 4.0) score += 6;

      // Budget fit
      const minPrice = ev.isFree ? 0 : (ev.priceMin ?? 200);
      if (minPrice <= maxTicketTry) {
        score += ev.isFree && prefs.budget === 1 ? 22 : 14;
      } else {
        score -= 45;
      }

      // Companion fit
      for (const t of profile.boostTags) {
        if (ev.tags.includes(t)) score += 18;
      }
      if (prefs.companion === 'gece-dans' && ['dans-gecesi', 'parti'].includes(ev.eventType))
        score += 45;
      if (
        prefs.companion === 'romantik' &&
        ['tiyatro', 'opera-bale', 'klasik-muzik'].includes(ev.eventType)
      ) {
        score += 22;
      }
      if (
        prefs.companion === 'arkadas' &&
        ['stand-up', 'konser', 'parti', 'dans-gecesi'].includes(ev.eventType)
      ) {
        score += 22;
      }
      if (prefs.companion === 'aile') {
        if (ev.eventType === 'cocuk' || ev.eventType === 'sergi' || ev.eventType === 'klasik-muzik')
          score += 24;
        if (['stand-up', 'parti', 'dans-gecesi'].includes(ev.eventType)) score -= 45;
      }
      if (prefs.companion === 'ekonomik' && ev.isFree) score += 25;

      // Prefer realistic prime slot in evening if evening plan
      if (prefs.when === 'bu-aksam' && startMin >= 19 * 60 && startMin <= 21 * 60 + 30) {
        score += 12;
      }

      const nbLabel =
        catalog.neighborhoods.find((n) => n.slug === ev.venue.neighborhood)?.name ??
        ev.venue.district;

      out.push({
        event: ev,
        startMin,
        endMin,
        score,
        geo,
        neighborhoodLabel: nbLabel,
      });
    }
  }

  out.sort((a, b) => b.score - a.score || a.startMin - b.startMin);
  return out;
}

/** @internal */
export function buildEventBlockItem(
  cand: ScoredEventCandidate,
  prefs: PlanPreferences,
  dateKey: string,
  weather: WeatherForecastData | null | undefined,
  base: string,
  city = 'ankara',
): PlanBlockItem {
  const ev = cand.event;
  const startsAt = buildIstanbulIso(dateKey, cand.startMin);
  const endsAt = buildIstanbulIso(dateKey, cand.endMin);
  const dirs = buildDirectionsLinks(cand.geo, ev.venue.name);
  const safeTicket = ev.tickets.find((t) => isSafeHttpsUrl(t.url))?.url;
  const priceNum = ev.isFree ? 0 : (ev.priceMin ?? 200);
  const priceLevel: BudgetLevel =
    priceNum <= 150 ? 1 : priceNum <= 450 ? 2 : priceNum <= 1000 ? 3 : 4;

  return {
    id: `e:${ev.slug}`,
    kind: 'e',
    slug: ev.slug,
    name: ev.name,
    subtitle: `${ev.venue.name} · ${cand.neighborhoodLabel}`,
    categoryLabel: EVENT_TYPE_LABELS[ev.eventType] ?? 'Etkinlik',
    neighborhood: ev.venue.neighborhood ?? '',
    neighborhoodLabel: cand.neighborhoodLabel,
    district: ev.venue.district,
    address: ev.venue.name,
    geo: cand.geo,
    priceLabel: formatPriceRange(ev),
    priceLevel,
    startsAt,
    endsAt,
    startMin: cand.startMin,
    endMin: cand.endMin,
    openStatusLabel: `Seans: ${formatMinutesClock(cand.startMin)}`,
    reasonTag: COMPANION_PROFILES[prefs.companion].reasonText,
    detailPath: `${base}/${city}/etkinlik/${ev.slug}/`,
    googleMapsUrl: dirs.google,
    ...(safeTicket ? { externalUrl: safeTicket, externalLabel: 'Bilet / Kaynak ↗' } : {}),
    weather: getWeatherForEventHour(weather, startsAt),
  };
}

export interface ScoredMovieCandidate {
  movie: MovieItem;
  cinemaId: string;
  cinemaName: string;
  neighborhood: string;
  neighborhoodLabel: string;
  district: string;
  geo: Geo;
  startMin: number;
  endMin: number;
  ticketUrl?: string;
  score: number;
}

/** @internal */
export function resolveCinemaLocation(
  cinemaId: string,
  catalog: PlanCatalog,
): { neighborhood: string; neighborhoodLabel: string; district: string; geo: Geo } {
  const hall = getCinemaHallInfo(cinemaId, catalog.cinemaHalls);
  const matchedPlace = catalog.places.find((p) => p.id === cinemaId || p.slug === cinemaId);
  const fallbackNb = catalog.neighborhoods[0];
  const nbSlug = matchedPlace?.neighborhood ?? hall?.neighborhood ?? fallbackNb?.slug ?? 'merkez';
  const nb = catalog.neighborhoods.find((n) => n.slug === nbSlug);
  return {
    neighborhood: nbSlug,
    neighborhoodLabel:
      matchedPlace?.neighborhoodLabel ??
      hall?.neighborhoodLabel ??
      nb?.name ??
      catalog.cityName ??
      'Ankara',
    district: matchedPlace?.district ?? hall?.district ?? nb?.district ?? 'Merkez',
    geo: matchedPlace?.geo ?? nb?.geo ?? catalog.cityCenter ?? ANKARA_CENTER,
  };
}

/** @internal */
export function findMovieCandidates(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  dateKey: string,
  minStartMin: number,
  maxStartMin: number,
  nbContext: { anchorGeo: Geo; neighbors: ReadonlySet<string> },
): ScoredMovieCandidate[] {
  const out: ScoredMovieCandidate[] = [];

  for (const movie of catalog.movies) {
    if (movie.status !== 'active') continue;
    for (const st of movie.showtimes) {
      const startMin = getIsoMinutesRelativeToDate(st.startsAt, dateKey);
      if (startMin === null || startMin < minStartMin || startMin > maxStartMin) continue;
      const runtime = movie.runtimeMin ?? 110;
      const endMin = startMin + runtime;
      const loc = resolveCinemaLocation(st.cinemaId, catalog);
      const distKm = haversineKm(nbContext.anchorGeo, loc.geo);

      let score = 65 + (movie.tmdbRating ?? 7) * 4;
      if (movie.isNewThisWeek) score += 8;

      if (prefs.neighborhood !== 'tumu') {
        if (loc.neighborhood === prefs.neighborhood) score += 40;
        else if (nbContext.neighbors.has(loc.neighborhood)) score += 22;
        else if (distKm > 6) score -= 24;
      }

      if (distKm <= 2.0) score += 14;
      if (prefs.companion === 'aile') {
        if (movie.genres.some((g) => /animasyon|aile/i.test(g))) score += 35;
        if (movie.genres.some((g) => /korku|gerilim/i.test(g))) score -= 45;
      }
      if (
        (prefs.companion === 'romantik' || prefs.companion === 'date-ilk-bulusma') &&
        movie.isIndependent
      ) {
        score += 18;
      }
      if (prefs.companion === 'yagmurlu') score += 14;
      if (prefs.budget === 1 && !getCinemaHallInfo(st.cinemaId)?.isIndependent) score -= 8;

      out.push({
        movie,
        cinemaId: st.cinemaId,
        cinemaName: st.cinemaName,
        neighborhood: loc.neighborhood,
        neighborhoodLabel: loc.neighborhoodLabel,
        district: loc.district,
        geo: loc.geo,
        startMin,
        endMin,
        ...(isSafeHttpsUrl(st.ticketUrl) ? { ticketUrl: st.ticketUrl } : {}),
        score,
      });
    }
  }

  out.sort((a, b) => b.score - a.score || a.startMin - b.startMin);
  return out;
}

/** @internal */
export function buildMovieBlockItem(
  cand: ScoredMovieCandidate,
  prefs: PlanPreferences,
  dateKey: string,
  weather: WeatherForecastData | null | undefined,
  base: string,
  city = 'ankara',
): PlanBlockItem {
  const startsAt = buildIstanbulIso(dateKey, cand.startMin);
  const endsAt = buildIstanbulIso(dateKey, cand.endMin);
  const dirs = buildDirectionsLinks(cand.geo, cand.cinemaName);
  const runtimeText = cand.movie.runtimeMin ? ` · ${cand.movie.runtimeMin} dk` : '';

  return {
    id: `m:${cand.movie.slug}:${cand.cinemaId}`,
    kind: 'm',
    slug: cand.movie.slug,
    name: cand.movie.name,
    subtitle: `${cand.cinemaName}${runtimeText}`,
    categoryLabel: cand.movie.isIndependent ? 'Başka Sinema' : 'Sinema',
    neighborhood: cand.neighborhood,
    neighborhoodLabel: cand.neighborhoodLabel,
    district: cand.district,
    address: cand.cinemaName,
    geo: cand.geo,
    priceLabel: '₺₺ (Sinema)',
    priceLevel: 2,
    startsAt,
    endsAt,
    startMin: cand.startMin,
    endMin: cand.endMin,
    openStatusLabel: `Seans: ${formatMinutesClock(cand.startMin)}`,
    reasonTag: COMPANION_PROFILES[prefs.companion].reasonText,
    detailPath: `${base}/${city}/sinema/${cand.movie.slug}/`,
    googleMapsUrl: dirs.google,
    ...(cand.ticketUrl ? { externalUrl: cand.ticketUrl, externalLabel: 'Seans & Bilet ↗' } : {}),
    cinemaId: cand.cinemaId,
    weather: getWeatherForEventHour(weather, startsAt),
  };
}

/** Tek blok için ayrıntılı açık saat denetimine giren aday sayısı (binlerce mekanda hız için). */
const OPEN_CHECK_POOL = 90;
/** "Değiştir" listesinde gösterilen en fazla alternatif sayısı. */
export const MAX_ALTERNATIVES = 12;

/**
 * Bir zaman penceresi için en iyi mekan adaylarını döndürür (ilk öğe seçim, kalanı alternatif).
 * Önce tüm mekanlar ucuz puanla sıralanır, yalnız en iyi `OPEN_CHECK_POOL` aday açık saat
 * denetimine girer; böylece binlerce mekanda da plan 1 sn altında kalır.
 */
export function pickPlaceCandidatesForSlot(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  roleCats: readonly string[],
  dateKey: string,
  startMin: number,
  endMin: number,
  refGeo: Geo,
  nbContext: { anchorGeo: Geo; neighbors: ReadonlySet<string> },
  excludedIds: ReadonlySet<string>,
  base: string,
  options: SlotScoreOptions = {},
): PlanBlockItem[] {
  const filters = resolvePlanFilters(prefs);
  const limit = options.limit ?? MAX_ALTERNATIVES + 1;

  const prelim: Array<{ place: PlannerPlace; score: number; distKm: number }> = [];
  for (const p of catalog.places) {
    if (excludedIds.has(`p:${p.slug}`)) continue;
    const st = scorePlaceStatic(p, prefs, filters, roleCats, refGeo, nbContext, options);
    prelim.push({ place: p, score: st.score, distKm: st.distKm });
  }
  prelim.sort((a, b) => b.score - a.score || a.distKm - b.distKm);

  const scored = prelim.slice(0, Math.max(OPEN_CHECK_POOL, limit * 3)).map((item) => ({
    place: item.place,
    ...scorePlaceCandidate(
      item.place,
      prefs,
      filters,
      roleCats,
      dateKey,
      startMin,
      endMin,
      refGeo,
      nbContext,
      options,
      { score: item.score, distKm: item.distKm },
    ),
  }));
  scored.sort((a, b) => b.score - a.score || a.distKm - b.distKm);

  const openOnly = scored.filter((item) => item.openStatus !== 'closed');
  const pool = openOnly.length > 0 ? openOnly : scored;

  const citySlug = catalog.city ?? 'ankara';
  return pool
    .slice(0, limit)
    .map((item) =>
      buildPlaceBlockItem(
        item.place,
        prefs,
        dateKey,
        startMin,
        endMin,
        item.openLabel,
        catalog.weather,
        base,
        citySlug,
      ),
    );
}

/** Aynı kimlikli öğeleri (aynı etkinliğin farklı seansları gibi) ilk görüleni bırakarak ayıklar. */
export function uniqueItems(
  items: readonly PlanBlockItem[],
  exclude?: ReadonlySet<string>,
): PlanBlockItem[] {
  const seen = new Set<string>(exclude ?? []);
  const out: PlanBlockItem[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** Mesafeye göre yürüyüş ya da araç/metro süresi tahmini. */
export function estimateTravel(
  prevGeo: Geo | undefined,
  currGeo: Geo,
): {
  distanceFromPrevKm?: number;
  travelEstimate?: string;
  travelMinutes?: number;
} {
  if (!prevGeo) return {};
  const distKm = haversineKm(prevGeo, currGeo);
  const distLabel = formatDistance(distKm);
  if (distKm <= 1.25) {
    const walkMin = Math.max(3, Math.round(distKm * 13));
    return {
      distanceFromPrevKm: distKm,
      travelEstimate: `${distLabel} (~${walkMin} dk yürüyüş)`,
      travelMinutes: walkMin,
    };
  }
  const rideMin = Math.max(7, Math.round(distKm * 3.5 + 4));
  return {
    distanceFromPrevKm: distKm,
    travelEstimate: `${distLabel} (~${rideMin} dk araç/metro)`,
    travelMinutes: rideMin,
  };
}

/** Blokları yeniden numaralar; mesafe/ulaşım süresini gün içinde hesaplar (günler arası sıfırlanır). */
export function attachBlockDistances(blocks: readonly PlanBlock[]): {
  blocks: PlanBlock[];
  totalDistanceKm: number;
} {
  let total = 0;
  const out = blocks.map((block, idx) => {
    const prevBlock = idx > 0 ? blocks[idx - 1] : undefined;
    const sameDay = prevBlock !== undefined && (prevBlock.day ?? 0) === (block.day ?? 0);
    const distInfo = estimateTravel(
      sameDay ? prevBlock.selected.geo : undefined,
      block.selected.geo,
    );
    const rest: PlanBlock = { ...block };
    delete rest.distanceFromPrevKm;
    delete rest.travelEstimate;
    delete rest.travelMinutes;
    delete rest.travelTight;
    if (distInfo.distanceFromPrevKm !== undefined) {
      total += distInfo.distanceFromPrevKm;
    }
    const gap =
      sameDay && prevBlock ? block.selected.startMin - prevBlock.selected.endMin : undefined;
    const tight =
      gap !== undefined && distInfo.travelMinutes !== undefined && distInfo.travelMinutes > gap;
    return {
      ...rest,
      index: idx,
      ...(distInfo.distanceFromPrevKm !== undefined
        ? { distanceFromPrevKm: distInfo.distanceFromPrevKm }
        : {}),
      ...(distInfo.travelEstimate ? { travelEstimate: distInfo.travelEstimate } : {}),
      ...(distInfo.travelMinutes !== undefined ? { travelMinutes: distInfo.travelMinutes } : {}),
      ...(tight ? { travelTight: true } : {}),
    };
  });
  return { blocks: out, totalDistanceKm: total };
}

/** @internal */
export function getPreferredPlanTitle(prefs: PlanPreferences, nbLabel: string): string {
  const whenLabel = WHEN_OPTIONS.find((w) => w.id === prefs.when)?.label ?? '';
  const compLabel = COMPANION_OPTIONS.find((c) => c.id === prefs.companion)?.label ?? '';
  const budgetSym = BUDGET_OPTIONS.find((b) => b.level === prefs.budget)?.symbol ?? '₺₺';
  return `${whenLabel} · ${compLabel} · ${nbLabel} (${budgetSym})`;
}

/**
 * Generates a 3-step, time-windowed, distance-clustered, open-hours-compatible Ankara itinerary in < 1s.
 */
export function generatePlan(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  now = new Date(),
  base = '',
  explicitDateKey?: string,
): GeneratedPlan {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const dateKey =
    explicitDateKey && isValidCalendarDateKey(explicitDateKey)
      ? explicitDateKey
      : resolveTargetDateKey(prefs.when, now);
  const citySlug = catalog.city ?? 'ankara';
  const cityName = catalog.cityName ?? 'Ankara';
  const cityCenter = catalog.cityCenter ?? ANKARA_CENTER;
  const nbContext = getNeighborhoodContext(
    prefs.neighborhood,
    catalog.neighborhoods,
    cityCenter,
    cityName,
  );
  const avoidNightlife = prefs.companion === 'aile' || prefs.companion === 'ekonomik';
  const anchorMin = resolveAnchorStartMin(prefs, now);

  const rawBlocks: PlanBlock[] = [];
  const usedIds = new Set<string>();

  if (prefs.interest === 'etkinlik') {
    const minEvStart = prefs.when === 'bu-aksam' ? Math.max(18 * 60, anchorMin) : anchorMin;
    const eventsPool = findEventCandidates(
      catalog,
      prefs,
      dateKey,
      minEvStart,
      23 * 60 + 30,
      nbContext,
    );

    const primaryEv = eventsPool[0];
    if (primaryEv) {
      const evBlockItem = buildEventBlockItem(
        primaryEv,
        prefs,
        dateKey,
        catalog.weather,
        base,
        citySlug,
      );
      const evAlts = uniqueItems(
        eventsPool
          .slice(1, 60)
          .filter((e) => e.event.slug !== primaryEv.event.slug)
          .map((e) => buildEventBlockItem(e, prefs, dateKey, catalog.weather, base, citySlug)),
      ).slice(0, MAX_ALTERNATIVES);

      usedIds.add(evBlockItem.id);
      if (primaryEv.event.venue.placeId) usedIds.add(`p:${primaryEv.event.venue.placeId}`);

      if (primaryEv.startMin >= 18 * 60 && primaryEv.startMin - anchorMin >= 30) {
        // Pre-event meal -> Event -> Post-event dessert/coffee/bar
        const mealEnd = primaryEv.startMin - 15;
        const mealStart = Math.max(prefs.when === 'simdi' ? anchorMin : 18 * 60 + 15, mealEnd - 70);
        const mealCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['yemek', 'kahve'],
          dateKey,
          mealStart,
          mealEnd,
          primaryEv.geo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const mealSelected = mealCands[0];
        if (mealSelected) usedIds.add(mealSelected.id);

        const postStart = primaryEv.endMin + 15;
        const postEnd = postStart + 65;
        const postCats =
          prefs.companion === 'gece-dans' ||
          prefs.companion === 'arkadas' ||
          prefs.companion === 'romantik'
            ? ['kahve', 'gece-hayati', 'yemek']
            : ['kahve', 'yemek'];
        const postCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          postCats,
          dateKey,
          postStart,
          postEnd,
          primaryEv.geo,
          nbContext,
          usedIds,
          base,
          { preferSweetOrLate: true, avoidNightlife },
        );
        const postSelected = postCands[0];
        if (postSelected) usedIds.add(postSelected.id);

        if (mealSelected) {
          rawBlocks.push({
            index: 0,
            roleLabel: 'Etkinlik Öncesi Yemek',
            selected: mealSelected,
            alternatives: mealCands.slice(1),
          });
        }
        rawBlocks.push({
          index: rawBlocks.length,
          roleLabel: 'Ana Etkinlik',
          selected: evBlockItem,
          alternatives: evAlts,
        });
        if (postSelected) {
          rawBlocks.push({
            index: rawBlocks.length,
            roleLabel: 'Tatlı, Kahve & Kapanış',
            selected: postSelected,
            alternatives: postCands.slice(1),
          });
        }
      } else {
        // Daytime or immediate event -> Meal -> Coffee
        const evEnd = Math.min(primaryEv.endMin, primaryEv.startMin + 110);
        const mealStart = evEnd + 15;
        const mealEnd = mealStart + 75;
        const mealCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['yemek', 'kahve'],
          dateKey,
          mealStart,
          mealEnd,
          primaryEv.geo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const mealSelected = mealCands[0];
        if (mealSelected) usedIds.add(mealSelected.id);

        const postStart = mealEnd + 15;
        const postEnd = postStart + 60;
        const postCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['kahve', 'gezilecek', 'yemek'],
          dateKey,
          postStart,
          postEnd,
          mealSelected?.geo ?? primaryEv.geo,
          nbContext,
          usedIds,
          base,
          { preferSweetOrLate: true, avoidNightlife },
        );
        const postSelected = postCands[0];

        rawBlocks.push({
          index: 0,
          roleLabel: 'Etkinlik / Sergi',
          selected: evBlockItem,
          alternatives: evAlts,
        });
        if (mealSelected) {
          rawBlocks.push({
            index: 1,
            roleLabel: 'Yemek Molası',
            selected: mealSelected,
            alternatives: mealCands.slice(1),
          });
        }
        if (postSelected) {
          rawBlocks.push({
            index: 2,
            roleLabel: 'Kahve & Keyif',
            selected: postSelected,
            alternatives: postCands.slice(1),
          });
        }
      }
    }
  } else if (prefs.interest === 'sinema') {
    const minMvStart = prefs.when === 'bu-aksam' ? Math.max(18 * 60, anchorMin) : anchorMin;
    const moviesPool = findMovieCandidates(catalog, prefs, dateKey, minMvStart, 23 * 60, nbContext);
    const primaryMv = moviesPool[0];
    if (primaryMv) {
      const mvBlockItem = buildMovieBlockItem(
        primaryMv,
        prefs,
        dateKey,
        catalog.weather,
        base,
        citySlug,
      );
      const mvAlts = uniqueItems(
        moviesPool
          .slice(1, 80)
          .filter(
            (m) =>
              `${m.movie.slug}:${m.cinemaId}` !== `${primaryMv.movie.slug}:${primaryMv.cinemaId}`,
          )
          .map((m) => buildMovieBlockItem(m, prefs, dateKey, catalog.weather, base, citySlug)),
      ).slice(0, MAX_ALTERNATIVES);

      usedIds.add(mvBlockItem.id);

      if (primaryMv.startMin >= 19 * 60 + 30) {
        const mealEnd = primaryMv.startMin - 15;
        const mealStart = Math.max(18 * 60, mealEnd - 70);
        const mealCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['yemek', 'kahve'],
          dateKey,
          mealStart,
          mealEnd,
          primaryMv.geo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const mealSelected = mealCands[0];
        if (mealSelected) usedIds.add(mealSelected.id);

        const postStart = primaryMv.endMin + 15;
        const postEnd = postStart + 60;
        const postCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['kahve', 'yemek', 'gece-hayati'],
          dateKey,
          postStart,
          postEnd,
          primaryMv.geo,
          nbContext,
          usedIds,
          base,
          { preferSweetOrLate: true, avoidNightlife },
        );
        const postSelected = postCands[0];

        if (mealSelected) {
          rawBlocks.push({
            index: 0,
            roleLabel: 'Film Öncesi Yemek',
            selected: mealSelected,
            alternatives: mealCands.slice(1),
          });
        }
        rawBlocks.push({
          index: rawBlocks.length,
          roleLabel: 'Sinema Seansı',
          selected: mvBlockItem,
          alternatives: mvAlts,
        });
        if (postSelected) {
          rawBlocks.push({
            index: rawBlocks.length,
            roleLabel: 'Film Üstüne Kahve & Sohbet',
            selected: postSelected,
            alternatives: postCands.slice(1),
          });
        }
      } else {
        const mealStart = primaryMv.endMin + 15;
        const mealEnd = mealStart + 75;
        const mealCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['yemek'],
          dateKey,
          mealStart,
          mealEnd,
          primaryMv.geo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const mealSelected = mealCands[0];
        if (mealSelected) usedIds.add(mealSelected.id);

        const postStart = mealEnd + 15;
        const postEnd = postStart + 60;
        const postCands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['kahve', 'yemek'],
          dateKey,
          postStart,
          postEnd,
          mealSelected?.geo ?? primaryMv.geo,
          nbContext,
          usedIds,
          base,
          { preferSweetOrLate: true, avoidNightlife },
        );
        const postSelected = postCands[0];

        rawBlocks.push({
          index: 0,
          roleLabel: 'Sinema Seansı',
          selected: mvBlockItem,
          alternatives: mvAlts,
        });
        if (mealSelected) {
          rawBlocks.push({
            index: 1,
            roleLabel: 'Film Sonrası Yemek',
            selected: mealSelected,
            alternatives: mealCands.slice(1),
          });
        }
        if (postSelected) {
          rawBlocks.push({
            index: 2,
            roleLabel: 'Tatlı & Kahve',
            selected: postSelected,
            alternatives: postCands.slice(1),
          });
        }
      }
    }
  }

  // Fill Activity, Food-only, or fallback if no timed event/movie matched on dateKey
  if (rawBlocks.length === 0) {
    if (prefs.interest === 'aktivite') {
      if (anchorMin >= 17 * 60 && prefs.companion !== 'gece-yarisi') {
        const b1Start = anchorMin;
        const b1End = b1Start + 70;
        const b1Cands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['yemek'],
          dateKey,
          b1Start,
          b1End,
          nbContext.anchorGeo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const b1 = b1Cands[0];
        if (b1) usedIds.add(b1.id);

        const b2Start = b1End + 15;
        const b2End = b2Start + 80;
        const b2Cands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['aktivite', 'etkinlik', 'gezilecek'],
          dateKey,
          b2Start,
          b2End,
          b1?.geo ?? nbContext.anchorGeo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const b2 = b2Cands[0];
        if (b2) usedIds.add(b2.id);

        const b3Start = b2End + 15;
        const b3End = b3Start + 60;
        const b3Cands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['kahve', 'gece-hayati', 'yemek'],
          dateKey,
          b3Start,
          b3End,
          b2?.geo ?? b1?.geo ?? nbContext.anchorGeo,
          nbContext,
          usedIds,
          base,
          { preferSweetOrLate: true, avoidNightlife },
        );
        const b3 = b3Cands[0];

        if (b1)
          rawBlocks.push({
            index: 0,
            roleLabel: 'Başlangıç & Yemek',
            selected: b1,
            alternatives: b1Cands.slice(1),
          });
        if (b2)
          rawBlocks.push({
            index: 1,
            roleLabel: 'Aktivite & Deneyim',
            selected: b2,
            alternatives: b2Cands.slice(1),
          });
        if (b3)
          rawBlocks.push({
            index: 2,
            roleLabel: 'Kahve & Kapanış',
            selected: b3,
            alternatives: b3Cands.slice(1),
          });
      } else {
        const b1Start = anchorMin;
        const b1End = b1Start + 85;
        const b1Cands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['aktivite', 'gezilecek', 'etkinlik'],
          dateKey,
          b1Start,
          b1End,
          nbContext.anchorGeo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const b1 = b1Cands[0];
        if (b1) usedIds.add(b1.id);

        const b2Start = b1End + 15;
        const b2End = b2Start + 75;
        const b2Cands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['yemek', 'gece-hayati'],
          dateKey,
          b2Start,
          b2End,
          b1?.geo ?? nbContext.anchorGeo,
          nbContext,
          usedIds,
          base,
          { avoidNightlife },
        );
        const b2 = b2Cands[0];
        if (b2) usedIds.add(b2.id);

        const b3Start = b2End + 15;
        const b3End = b3Start + 60;
        const b3Cands = pickPlaceCandidatesForSlot(
          catalog,
          prefs,
          ['kahve', 'yemek'],
          dateKey,
          b3Start,
          b3End,
          b2?.geo ?? b1?.geo ?? nbContext.anchorGeo,
          nbContext,
          usedIds,
          base,
          { preferSweetOrLate: true, avoidNightlife },
        );
        const b3 = b3Cands[0];

        if (b1)
          rawBlocks.push({
            index: 0,
            roleLabel: 'Aktivite & Keşif',
            selected: b1,
            alternatives: b1Cands.slice(1),
          });
        if (b2)
          rawBlocks.push({
            index: 1,
            roleLabel: 'Yemek Molası',
            selected: b2,
            alternatives: b2Cands.slice(1),
          });
        if (b3)
          rawBlocks.push({
            index: 2,
            roleLabel: 'Tatlı & Kahve',
            selected: b3,
            alternatives: b3Cands.slice(1),
          });
      }
    } else if (prefs.companion === 'gece-yarisi') {
      const b1Start = Math.max(22 * 60 + 15, anchorMin);
      const b1End = b1Start + 65;
      const b1Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['gece-hayati', 'yemek', 'kahve'],
        dateKey,
        b1Start,
        b1End,
        nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
      );
      const b1 = b1Cands[0];
      if (b1) usedIds.add(b1.id);

      const b2Start = b1End + 15;
      const b2End = b2Start + 70;
      const b2Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['gece-hayati', 'kahve', 'yemek'],
        dateKey,
        b2Start,
        b2End,
        b1?.geo ?? nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
      );
      const b2 = b2Cands[0];
      if (b2) usedIds.add(b2.id);

      const b3Start = b2End + 15;
      const b3End = b3Start + 50;
      const b3Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['yemek', 'kahve'],
        dateKey,
        b3Start,
        b3End,
        b2?.geo ?? b1?.geo ?? nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { preferSweetOrLate: true },
      );
      const b3 = b3Cands[0];

      if (b1)
        rawBlocks.push({
          index: 0,
          roleLabel: 'Gece Buluşması',
          selected: b1,
          alternatives: b1Cands.slice(1),
        });
      if (b2)
        rawBlocks.push({
          index: 1,
          roleLabel: 'Sahne / Gece Kahvesi',
          selected: b2,
          alternatives: b2Cands.slice(1),
        });
      if (b3)
        rawBlocks.push({
          index: 2,
          roleLabel: 'Gece Çorbası & Kapanış',
          selected: b3,
          alternatives: b3Cands.slice(1),
        });
    } else if (anchorMin >= 17 * 60) {
      const b1Start = anchorMin;
      const b1End = b1Start + 75;
      const b1Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['yemek'],
        dateKey,
        b1Start,
        b1End,
        nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { avoidNightlife },
      );
      const b1 = b1Cands[0];
      if (b1) usedIds.add(b1.id);

      const b2Start = b1End + 15;
      const b2End = b2Start + 75;
      const b2Cats =
        prefs.companion === 'gece-dans' ||
        prefs.companion === 'romantik' ||
        prefs.companion === 'arkadas'
          ? ['gece-hayati', 'etkinlik', 'gezilecek']
          : ['gezilecek', 'etkinlik', 'aktivite', 'kahve'];
      const b2Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        b2Cats,
        dateKey,
        b2Start,
        b2End,
        b1?.geo ?? nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { avoidNightlife },
      );
      const b2 = b2Cands[0];
      if (b2) usedIds.add(b2.id);

      const b3Start = b2End + 15;
      const b3End = b3Start + 60;
      const b3Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['kahve', 'yemek', 'gece-hayati'],
        dateKey,
        b3Start,
        b3End,
        b2?.geo ?? b1?.geo ?? nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { preferSweetOrLate: true, avoidNightlife },
      );
      const b3 = b3Cands[0];

      if (b1)
        rawBlocks.push({
          index: 0,
          roleLabel: 'Akşam Yemeği',
          selected: b1,
          alternatives: b1Cands.slice(1),
        });
      if (b2) {
        rawBlocks.push({
          index: 1,
          roleLabel:
            prefs.companion === 'gece-dans' ? 'Canlı Müzik & Dans' : 'Akşam Keyfi & Yürüyüş',
          selected: b2,
          alternatives: b2Cands.slice(1),
        });
      }
      if (b3)
        rawBlocks.push({
          index: 2,
          roleLabel: 'Tatlı & Kahve Kapanış',
          selected: b3,
          alternatives: b3Cands.slice(1),
        });
    } else {
      // Daytime food & exploration arc
      const b1Start = anchorMin;
      const b1End = b1Start + 65;
      const b1Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['kahve', 'gezilecek'],
        dateKey,
        b1Start,
        b1End,
        nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { avoidNightlife },
      );
      const b1 = b1Cands[0];
      if (b1) usedIds.add(b1.id);

      const b2Start = b1End + 15;
      const b2End = b2Start + 75;
      const b2Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['yemek'],
        dateKey,
        b2Start,
        b2End,
        b1?.geo ?? nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { avoidNightlife },
      );
      const b2 = b2Cands[0];
      if (b2) usedIds.add(b2.id);

      const b3Start = b2End + 15;
      const b3End = b3Start + 65;
      const b3Cands = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        ['kahve', 'gezilecek', 'yemek'],
        dateKey,
        b3Start,
        b3End,
        b2?.geo ?? b1?.geo ?? nbContext.anchorGeo,
        nbContext,
        usedIds,
        base,
        { preferSweetOrLate: true, avoidNightlife },
      );
      const b3 = b3Cands[0];

      if (b1)
        rawBlocks.push({
          index: 0,
          roleLabel: 'Kahve & Başlangıç',
          selected: b1,
          alternatives: b1Cands.slice(1),
        });
      if (b2)
        rawBlocks.push({
          index: 1,
          roleLabel: 'Öğle Yemeği',
          selected: b2,
          alternatives: b2Cands.slice(1),
        });
      if (b3)
        rawBlocks.push({
          index: 2,
          roleLabel: 'Tatlı & Mahalle Turu',
          selected: b3,
          alternatives: b3Cands.slice(1),
        });
    }
  }

  const { blocks, totalDistanceKm } = attachBlockDistances(rawBlocks);
  const hasRainWarning = blocks.some((b) => b.selected.weather?.isRainWarning);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const nbLabel =
    prefs.neighborhood === 'tumu'
      ? `Tüm ${cityName}`
      : (catalog.neighborhoods.find((n) => n.slug === prefs.neighborhood)?.name ??
        prefs.neighborhood);

  const summaryParts = [
    `${blocks.length} durak`,
    totalDistanceKm > 0 ? `toplam ${formatDistance(totalDistanceKm)}` : undefined,
    hasRainWarning ? 'yağış uyarılı' : undefined,
  ].filter(Boolean);

  return {
    preferences: prefs,
    dateKey,
    dateLabel: formatDateKeyTr(dateKey),
    title: getPreferredPlanTitle(prefs, nbLabel),
    summary: summaryParts.join(' · '),
    blocks,
    totalDistanceKm,
    hasRainWarning,
    generatedMs: Math.max(1, Math.round(t1 - t0)),
    days: [buildDayInfo(0, dateKey, prefs.neighborhood, catalog)],
  };
}

/** Bir gün için başlık bilgisi (tarih, semt, semtin havası). */
export function buildDayInfo(
  index: number,
  dateKey: string,
  neighborhoodSlug: string,
  catalog: Pick<PlanCatalog, 'neighborhoods' | 'cityName'>,
): PlanDayInfo {
  const nb = catalog.neighborhoods.find((n) => n.slug === neighborhoodSlug);
  const cityName = catalog.cityName ?? 'Ankara';
  return {
    index,
    dateKey,
    dateLabel: formatDateKeyTr(dateKey),
    neighborhood: nb ? nb.slug : 'tumu',
    neighborhoodLabel: nb ? nb.name : `Tüm ${cityName}`,
    theme: nb?.vibe ?? 'Şehrin öne çıkanları',
  };
}

/**
 * Swaps a block in an existing plan with one of its alternatives while keeping distances and non-duplication accurate.
 */
export function swapPlanBlock(
  plan: GeneratedPlan,
  blockIndex: number,
  alternativeId: string,
): GeneratedPlan {
  const target = plan.blocks[blockIndex];
  if (!target) return plan;
  const chosen = target.alternatives.find((a) => a.id === alternativeId);
  if (!chosen) return plan;

  const updatedBlocks = plan.blocks.map((block, idx) => {
    if (idx !== blockIndex) return block;
    const nextAlts = [block.selected, ...block.alternatives.filter((a) => a.id !== alternativeId)];
    return {
      ...block,
      selected: chosen,
      alternatives: nextAlts,
    };
  });

  const { blocks, totalDistanceKm } = attachBlockDistances(updatedBlocks);
  return {
    ...plan,
    blocks,
    totalDistanceKm,
    hasRainWarning: blocks.some((b) => b.selected.weather?.isRainWarning),
  };
}

export interface SharedBlockRef {
  kind: PlanBlockKind;
  slug: string;
  startMin: number;
  endMin: number;
  cinemaId?: string;
  /** Gün sırası (v2 bağlantılar). */
  day?: number;
  /** Blok türü (v2 bağlantılar). */
  slot?: PlanSlotId;
}

/**
 * Reconstructs the exact same GeneratedPlan from decoded shared URL block references.
 */
export function rehydrateSharedPlan(
  catalog: PlanCatalog,
  prefs: PlanPreferences,
  dateKey: string,
  refs: readonly SharedBlockRef[],
  base = '',
): GeneratedPlan | null {
  const citySlug = catalog.city ?? 'ankara';
  const cityName = catalog.cityName ?? 'Ankara';
  const cityCenter = catalog.cityCenter ?? ANKARA_CENTER;
  const nbContext = getNeighborhoodContext(
    prefs.neighborhood,
    catalog.neighborhoods,
    cityCenter,
    cityName,
  );
  const rawBlocks: PlanBlock[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < refs.length; i += 1) {
    const ref = refs[i];
    if (!ref) continue;

    let item: PlanBlockItem | null = null;
    let roleLabel = `${i + 1}. Durak`;
    let alts: PlanBlockItem[] = [];

    if (ref.kind === 'p') {
      const place = catalog.places.find((p) => p.slug === ref.slug);
      if (!place) return null;
      const openCheck = checkPlaceOpenForWindow(
        place.openingHours,
        dateKey,
        ref.startMin,
        ref.endMin,
      );
      item = buildPlaceBlockItem(
        place,
        prefs,
        dateKey,
        ref.startMin,
        ref.endMin,
        openCheck.label,
        catalog.weather,
        base,
        citySlug,
      );
      usedIds.add(item.id);
      const roleCats =
        place.category === 'kahve'
          ? ['kahve', 'yemek']
          : place.category === 'aktivite'
            ? ['aktivite', 'gezilecek']
            : place.category === 'gece-hayati'
              ? ['gece-hayati', 'kahve']
              : ['yemek', 'kahve'];
      alts = pickPlaceCandidatesForSlot(
        catalog,
        prefs,
        roleCats,
        dateKey,
        ref.startMin,
        ref.endMin,
        item.geo,
        nbContext,
        usedIds,
        base,
        { limit: MAX_ALTERNATIVES },
      );
      roleLabel =
        place.category === 'yemek'
          ? 'Yemek Durağı'
          : place.category === 'kahve'
            ? 'Kahve & Tatlı'
            : place.category === 'aktivite'
              ? 'Aktivite'
              : 'Mekan Durağı';
    } else if (ref.kind === 'e') {
      const ev = catalog.events.find((e) => e.slug === ref.slug);
      if (!ev) return null;
      const geo = ev.venue.geo ?? nbContext.anchorGeo;
      const nbLabel =
        catalog.neighborhoods.find((n) => n.slug === ev.venue.neighborhood)?.name ??
        ev.venue.district;
      item = buildEventBlockItem(
        {
          event: ev,
          startMin: ref.startMin,
          endMin: ref.endMin,
          score: 100,
          geo,
          neighborhoodLabel: nbLabel,
        },
        prefs,
        dateKey,
        catalog.weather,
        base,
        citySlug,
      );
      usedIds.add(item.id);
      roleLabel = 'Etkinlik';
    } else if (ref.kind === 'm') {
      const movie = catalog.movies.find((m) => m.slug === ref.slug);
      if (!movie) return null;
      const matchedShowtime =
        movie.showtimes.find((s) => !ref.cinemaId || s.cinemaId === ref.cinemaId) ??
        movie.showtimes[0];
      const cinemaId =
        ref.cinemaId ??
        matchedShowtime?.cinemaId ??
        catalog.cinemaHalls?.[0]?.cinemaId ??
        'buyulu-fener-sinemasi-kizilay';
      const hall = getCinemaHallInfo(cinemaId, catalog.cinemaHalls);
      const loc = resolveCinemaLocation(cinemaId, catalog);
      item = buildMovieBlockItem(
        {
          movie,
          cinemaId,
          cinemaName: matchedShowtime?.cinemaName ?? hall?.name ?? cinemaId,
          neighborhood: loc.neighborhood,
          neighborhoodLabel: loc.neighborhoodLabel,
          district: loc.district,
          geo: loc.geo,
          startMin: ref.startMin,
          endMin: ref.endMin,
          ...(isSafeHttpsUrl(matchedShowtime?.ticketUrl)
            ? { ticketUrl: matchedShowtime.ticketUrl }
            : {}),
          score: 100,
        },
        prefs,
        dateKey,
        catalog.weather,
        base,
        citySlug,
      );
      usedIds.add(item.id);
      roleLabel = 'Sinema Seansı';
    }

    if (!item) return null;
    rawBlocks.push({
      index: i,
      roleLabel,
      selected: item,
      alternatives: alts,
    });
  }

  if (rawBlocks.length === 0) return null;
  const { blocks, totalDistanceKm } = attachBlockDistances(rawBlocks);
  const nbLabel =
    prefs.neighborhood === 'tumu'
      ? `Tüm ${cityName}`
      : (catalog.neighborhoods.find((n) => n.slug === prefs.neighborhood)?.name ??
        prefs.neighborhood);

  return {
    preferences: prefs,
    dateKey,
    dateLabel: formatDateKeyTr(dateKey),
    title: getPreferredPlanTitle(prefs, nbLabel),
    summary: `${blocks.length} durak · toplam ${formatDistance(totalDistanceKm)}`,
    blocks,
    totalDistanceKm,
    hasRainWarning: blocks.some((b) => b.selected.weather?.isRainWarning),
    generatedMs: 1,
    days: [buildDayInfo(0, dateKey, prefs.neighborhood, catalog)],
  };
}

/** Resolves validated shortlist candidates into renderable card entries. */
export function resolveShortlistEntries(
  catalog: PlanCatalog,
  items: readonly ShortlistCandidate[],
  base = '',
): ResolvedShortlistEntry[] {
  const citySlug = catalog.city ?? 'ankara';
  const cityCenter = catalog.cityCenter ?? ANKARA_CENTER;
  const out: ResolvedShortlistEntry[] = [];
  for (const item of items) {
    if (item.kind === 'p') {
      const place = catalog.places.find((p) => p.slug === item.slug);
      if (!place) continue;
      const dirs = buildDirectionsLinks(place.geo, place.name, place.address);
      out.push({
        kind: 'p',
        slug: place.slug,
        name: place.name,
        subtitle: place.subcategories.slice(0, 2).join(' · '),
        neighborhoodLabel: place.neighborhoodLabel,
        priceLabel: '₺'.repeat(place.priceLevel),
        detailPath: `${base}/${citySlug}/mekan/${place.slug}/`,
        googleMapsUrl: dirs.google,
        ...(isSafeHttpsUrl(place.website) ? { externalUrl: place.website } : {}),
        ...(item.note ? { note: item.note } : {}),
      });
    } else if (item.kind === 'e') {
      const ev = catalog.events.find((e) => e.slug === item.slug);
      if (!ev) continue;
      const nbLabel =
        catalog.neighborhoods.find((n) => n.slug === ev.venue.neighborhood)?.name ??
        ev.venue.district;
      const geo = ev.venue.geo ?? cityCenter;
      const dirs = buildDirectionsLinks(geo, ev.venue.name);
      const safeTicket = ev.tickets.find((t) => isSafeHttpsUrl(t.url))?.url;
      out.push({
        kind: 'e',
        slug: ev.slug,
        name: ev.name,
        subtitle: `${EVENT_TYPE_LABELS[ev.eventType] ?? 'Etkinlik'} · ${ev.venue.name}`,
        neighborhoodLabel: nbLabel,
        priceLabel: formatPriceRange(ev),
        detailPath: `${base}/${citySlug}/etkinlik/${ev.slug}/`,
        googleMapsUrl: dirs.google,
        ...(safeTicket ? { externalUrl: safeTicket } : {}),
        ...(item.note ? { note: item.note } : {}),
      });
    } else if (item.kind === 'm') {
      const movie = catalog.movies.find((m) => m.slug === item.slug);
      if (!movie) continue;
      const st = movie.showtimes[0];
      const fallbackHall = catalog.cinemaHalls?.[0]?.cinemaId ?? 'buyulu-fener-sinemasi-kizilay';
      const loc = resolveCinemaLocation(st?.cinemaId ?? fallbackHall, catalog);
      const dirs = buildDirectionsLinks(
        loc.geo,
        st?.cinemaName ?? `${catalog.cityName ?? 'Ankara'} Sinema`,
      );
      out.push({
        kind: 'm',
        slug: movie.slug,
        name: movie.name,
        subtitle: `${movie.genres.slice(0, 2).join(', ')}${movie.runtimeMin ? ` · ${movie.runtimeMin} dk` : ''}`,
        neighborhoodLabel: loc.neighborhoodLabel,
        priceLabel: movie.isIndependent ? 'Başka Sinema' : 'Sinema',
        detailPath: `${base}/${citySlug}/sinema/${movie.slug}/`,
        googleMapsUrl: dirs.google,
        ...(item.note ? { note: item.note } : {}),
      });
    }
  }
  return out;
}

const TR_WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const;

/** Bloğun ait olduğu günün tarih anahtarı. */
export function getBlockDateKey(plan: GeneratedPlan, block: PlanBlock): string {
  const day = block.day ?? 0;
  return (
    plan.days?.[day]?.dateKey ?? (day === 0 ? plan.dateKey : addIstanbulDays(plan.dateKey, day))
  );
}

function isMultiDay(plan: GeneratedPlan): boolean {
  return (plan.days?.length ?? 1) > 1;
}

/** Plan bloklarını RFC 5545 `.ics` girdilerine çevirir; çok günlü planda her blok kendi gününde yer alır. */
export function buildPlanCalendarInputs(
  plan: GeneratedPlan,
  cityName = 'Ankara',
): CalendarEventInput[] {
  const multi = isMultiDay(plan);
  return plan.blocks.map((block, idx) => {
    const dayKey = getBlockDateKey(plan, block);
    const dayPrefix = multi ? `${TR_WEEKDAYS_SHORT[getIstanbulWeekday(dayKey)] ?? ''} · ` : '';
    return {
      id: `plan-${dayKey}-${idx + 1}-${block.selected.slug}`,
      name: `${dayPrefix}${idx + 1}. Durak: ${block.selected.name}`,
      summary: `${block.roleLabel} — ${block.selected.subtitle} (${block.selected.priceLabel})`,
      startsAt: block.selected.startsAt,
      endsAt: block.selected.endsAt,
      venueName: block.selected.address || block.selected.name,
      district: block.selected.district,
      cityName,
      ticketUrl: block.selected.externalUrl ?? block.selected.googleMapsUrl,
    };
  });
}

/** Builds a clean WhatsApp share URL (`https://wa.me/?text=...`) for a compressed plan URL. */
export function buildPlanWhatsAppUrl(plan: GeneratedPlan, shareUrl: string): string {
  const multi = isMultiDay(plan);
  const lines = [`📍 *${plan.title}* (${plan.dateLabel})`, ''];
  let lastDay = -1;
  for (const block of plan.blocks) {
    const day = block.day ?? 0;
    if (multi && day !== lastDay) {
      const info = plan.days?.[day];
      if (lastDay !== -1) lines.push('');
      lines.push(`*${info?.dateLabel ?? `${day + 1}. gün`}* · ${info?.neighborhoodLabel ?? ''}`);
      lastDay = day;
    }
    const startClock = formatMinutesClock(block.selected.startMin);
    const endClock = formatMinutesClock(block.selected.endMin);
    lines.push(
      `${block.index + 1}) ${startClock}–${endClock} · *${block.selected.name}* (${block.selected.neighborhoodLabel}, ${block.selected.priceLabel})`,
    );
  }
  lines.push('', `Aynı planı aç ve haritada gör:`, shareUrl);
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

/** Builds a WhatsApp group voting message URL for a shortlist link. */
export function buildShortlistWhatsAppUrl(
  title: string,
  entries: readonly ResolvedShortlistEntry[],
  shareUrl: string,
): string {
  const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];
  const lines = [`🗳️ *${title}* — Hangisine gidelim?`, ''];
  entries.slice(0, 6).forEach((entry, idx) => {
    lines.push(
      `${emojis[idx] ?? `${idx + 1}.`} *${entry.name}* (${entry.neighborhoodLabel} · ${entry.priceLabel})`,
    );
  });
  lines.push('', 'Seçimini bu mesaja yaz veya tüm listeyi aç:', shareUrl);
  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}
