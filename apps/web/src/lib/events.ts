import { haversineKm, type Geo } from './geo';
import { expandTokenSynonyms, normalizeTurkish, parseNaturalQuery } from './search';
import { matchesNeighborhood } from './semt';

export type EventType =
  | 'tiyatro'
  | 'opera-bale'
  | 'klasik-muzik'
  | 'konser'
  | 'parti'
  | 'stand-up'
  | 'festival'
  | 'sergi'
  | 'atolye'
  | 'dans-gecesi'
  | 'soylesi'
  | 'spor'
  | 'cocuk';

export interface EventTicketLink {
  provider: string;
  url: string;
  priceMin?: number;
  priceMax?: number;
  soldOut?: boolean;
  lowStock?: boolean;
}

export interface EventSession {
  startsAt: string;
  endsAt?: string;
  hall?: string;
  soldOut?: boolean;
  /** Yalnız bu tarihin bilet sayfaları. */
  ticketUrls?: string[];
}

export interface EventItem {
  id: string;
  city: string;
  kind: 'event';
  name: string;
  slug: string;
  eventType: EventType;
  summary?: string;
  startsAt: string;
  endsAt?: string;
  /** Kaynak saat vermiyorsa (sergi, çok günlü atölye/pazar) true. */
  allDay?: boolean;
  announcedAt?: string;
  sessions: EventSession[];
  venue: {
    name: string;
    placeId?: string;
    district: string;
    neighborhood?: string;
    geo?: Geo;
  };
  isFree: boolean;
  priceMin?: number;
  priceMax?: number;
  currency: 'TRY';
  lowStock?: boolean;
  tickets: EventTicketLink[];
  sources: Array<{
    source: string;
    externalId: string;
    url: string;
    fetchedAt: string;
  }>;
  firstSeen: string;
  lastSeen: string;
  updatedAt: string;
  status: 'active' | 'closed' | 'past' | 'cancelled' | 'stale';
  tags: string[];
  verified: boolean;
}

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  tiyatro: 'Tiyatro',
  'opera-bale': 'Opera & Bale',
  'klasik-muzik': 'Klasik Müzik',
  konser: 'Konser',
  parti: 'Parti & DJ',
  'stand-up': 'Stand-Up',
  festival: 'Festival & Fuar',
  sergi: 'Sergi',
  atolye: 'Atölye',
  'dans-gecesi': 'Dans Gecesi',
  soylesi: 'Söyleşi',
  spor: 'Spor',
  cocuk: 'Çocuk',
};

const TR_WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const;
const TR_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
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

function toIstanbulShiftedDate(input: Date | string): Date | null {
  const ms = typeof input === 'string' ? Date.parse(input) : input.getTime();
  if (Number.isNaN(ms)) return null;
  return new Date(ms + ISTANBUL_OFFSET_MS);
}

/** Returns `YYYY-MM-DD` in `Europe/Istanbul` (UTC+3). */
export function getIstanbulDateKey(input: Date | string): string {
  const shifted = toIstanbulShiftedDate(input);
  if (!shifted) return '';
  return shifted.toISOString().slice(0, 10);
}

/** Returns local hour (0..23) in `Europe/Istanbul` (UTC+3). */
export function getIstanbulHour(input: Date | string): number {
  const shifted = toIstanbulShiftedDate(input);
  if (!shifted) return 0;
  return shifted.getUTCHours();
}

/** Returns `HH:MM` in `Europe/Istanbul` (UTC+3). */
export function getIstanbulTimeLabel(input: Date | string): string {
  const shifted = toIstanbulShiftedDate(input);
  if (!shifted) return '';
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function addIstanbulDays(dateKey: string, days: number): string {
  const ms = Date.parse(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(ms)) return dateKey;
  return new Date(ms + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function getIstanbulWeekday(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(ms)) return 0;
  return new Date(ms).getUTCDay();
}

export interface DayStripItem {
  dateKey: string;
  weekdayShort: string;
  dayNum: string;
  monthShort: string;
  isToday: boolean;
  isWeekend: boolean;
  count: number;
}

/** Takvimin bir kayıttan okuduğu alanlar; sinema seansları da bu biçimle sayılır. */
export type CalendarEntry = Pick<EventItem, 'allDay' | 'startsAt' | 'endsAt'> & {
  sessions: ReadonlyArray<{ startsAt: string }>;
};

/** Takvimde en fazla bu kadar gün gösterilir (hatalı bir tarih şeridi şişirmesin). */
const MAX_CALENDAR_DAYS = 365;

/**
 * Takvimin gün sayısı: bugünden son seansın gününe kadar, en az 7. Gün boyu kayıtta başlangıç
 * sayılır; aylarca açık tek bir sergi takvimi uzatmasın.
 */
export function calendarDayCount(events: readonly CalendarEntry[], now = new Date()): number {
  const todayKey = getIstanbulDateKey(now);
  let last = todayKey;
  for (const ev of events) {
    for (const s of ev.sessions) {
      const key = getIstanbulDateKey(s.startsAt);
      if (key > last) last = key;
    }
  }
  const diff = (Date.parse(last) - Date.parse(todayKey)) / (24 * 60 * 60 * 1000);
  return Math.min(Math.max(Math.round(diff) + 1, 7), MAX_CALENDAR_DAYS);
}

/** Bugünden başlayarak gün gün etkinlik sayısı (İstanbul saatiyle). */
export function buildDayStrip(
  events: readonly CalendarEntry[],
  now: Date,
  dayCount: number,
): DayStripItem[] {
  const todayKey = getIstanbulDateKey(now);
  const sessionCounts = new Map<string, number>();
  for (const ev of events) {
    if (ev.allDay) continue;
    for (const key of new Set(ev.sessions.map((s) => getIstanbulDateKey(s.startsAt)))) {
      sessionCounts.set(key, (sessionCounts.get(key) ?? 0) + 1);
    }
  }
  const allDayEvents = events.filter((ev) => ev.allDay);

  return Array.from({ length: dayCount }, (_, i) => {
    const dateKey = addIstanbulDays(todayKey, i);
    const weekdayIdx = getIstanbulWeekday(dateKey);
    const allDay = allDayEvents.filter(
      (ev) =>
        allDayCovers(ev, dateKey) ||
        ev.sessions.some((s) => getIstanbulDateKey(s.startsAt) === dateKey),
    ).length;
    return {
      dateKey,
      weekdayShort: TR_WEEKDAYS_SHORT[weekdayIdx] ?? '',
      dayNum: String(Number(dateKey.slice(8, 10))),
      monthShort: TR_MONTHS_SHORT[Number(dateKey.slice(5, 7)) - 1] ?? '',
      isToday: i === 0,
      isWeekend: weekdayIdx === 0 || weekdayIdx === 6,
      count: (sessionCounts.get(dateKey) ?? 0) + allDay,
    };
  });
}

export interface CalendarMonth {
  /** `YYYY-MM` */
  key: string;
  /** "Ocak" */
  name: string;
  /** "Oca" */
  short: string;
  /** "Ocak 2027" */
  label: string;
  days: DayStripItem[];
}

export function groupDaysByMonth(days: readonly DayStripItem[]): CalendarMonth[] {
  const months: CalendarMonth[] = [];
  for (const day of days) {
    const key = day.dateKey.slice(0, 7);
    let month = months.at(-1);
    if (month?.key !== key) {
      const name = TR_MONTHS_LONG[Number(key.slice(5)) - 1] ?? '';
      const label = `${name} ${key.slice(0, 4)}`;
      month = { key, name, short: day.monthShort, label, days: [] };
      months.push(month);
    }
    month.days.push(day);
  }
  return months;
}

export function getWeekendDateKeys(now = new Date()): Set<string> {
  const todayKey = getIstanbulDateKey(now);
  const wd = getIstanbulWeekday(todayKey);
  if (wd === 6) {
    return new Set([todayKey, addIstanbulDays(todayKey, 1)]);
  }
  if (wd === 0) {
    return new Set([todayKey]);
  }
  const daysToSat = 6 - wd;
  return new Set([addIstanbulDays(todayKey, daysToSat), addIstanbulDays(todayKey, daysToSat + 1)]);
}

export type TimeWindowFilter =
  'all' | 'today' | 'tonight' | 'tomorrow' | 'weekend' | `day:${string}`;

export interface EventFilterState {
  timeWindow: TimeWindowFilter;
  eventType: string;
  freeOnly: boolean;
  newlyAnnouncedOnly: boolean;
  neighborhood: string;
  query: string;
  sort: 'date' | 'distance' | 'price';
}

/** Tür seçimindeki "Gece hayatı": kulüp, bar ve dans geceleri (türü konser olanlar dahil). */
export const NIGHT_EVENT_FILTER = 'gece';

export function isNightEvent(ev: EventItem): boolean {
  return (
    ev.eventType === 'dans-gecesi' || ev.eventType === 'parti' || ev.tags.includes('gece-acik')
  );
}

/** Seçili türler; 'tumu' ya da boş için boş dizi. Değer semt gibi virgüllü tutulur. */
export function eventTypeIds(value: string): string[] {
  return value === 'tumu' ? [] : value.split(',').filter((t) => t.length > 0);
}

/** URL'deki `tur` değerini bilinen türlerle süzer ("parti,konser"; tek değer de geçerli). */
export function parseEventTypeParam(raw: string): string {
  const valid = raw
    .slice(0, 300)
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t === NIGHT_EVENT_FILTER || Object.hasOwn(EVENT_TYPE_LABELS, t));
  return [...new Set(valid)].join(',') || 'tumu';
}

/** Türü seçime ekler ya da çıkarır. */
export function toggleEventType(value: string, id: string): string {
  const current = eventTypeIds(value);
  const next = current.includes(id) ? current.filter((t) => t !== id) : [...current, id];
  return next.join(',') || 'tumu';
}

/** Etkinlik seçili türlerden en az birine uyuyor mu? Seçim yoksa hepsi geçer. */
export function matchesEventType(value: string, ev: EventItem): boolean {
  const picked = eventTypeIds(value);
  if (picked.length === 0) return true;
  return picked.some((t) => (t === NIGHT_EVENT_FILTER ? isNightEvent(ev) : t === ev.eventType));
}

export function isEventNewlyAnnounced(ev: EventItem, now = new Date()): boolean {
  if (!ev.announcedAt) return false;
  const ms = Date.parse(ev.announcedAt);
  if (Number.isNaN(ms)) return false;
  const diff = now.getTime() - ms;
  return diff >= 0 && diff <= 48 * 60 * 60 * 1000;
}

export function isEventNew(ev: EventItem, now = new Date()): boolean {
  const ms = Date.parse(ev.firstSeen);
  if (Number.isNaN(ms)) return false;
  const diff = now.getTime() - ms;
  return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
}

export function formatPriceRange(ev: Pick<EventItem, 'isFree' | 'priceMin' | 'priceMax'>): string {
  if (ev.isFree) return 'Ücretsiz';
  if (ev.priceMin !== undefined && ev.priceMax !== undefined && ev.priceMax > ev.priceMin) {
    return `${ev.priceMin} – ${ev.priceMax} ₺`;
  }
  if (ev.priceMin !== undefined && ev.priceMin > 0) return `${ev.priceMin} ₺`;
  if (ev.priceMax !== undefined && ev.priceMax > 0) return `${ev.priceMax} ₺`;
  return 'Bilet Bilgisi';
}

const TR_MONTHS_SHORT_PARTS = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];
const TR_WEEKDAYS_SHORT_PARTS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/** Kartlardaki tarih bloğu için: gün, ay, haftanın günü ve saat (İstanbul saatiyle). */
export function formatEventDateParts(
  iso: string,
  allDay = false,
): {
  day: number;
  month: string;
  weekday: string;
  time: string;
} {
  const key = getIstanbulDateKey(iso);
  return {
    day: Number(key.slice(8, 10)),
    month: TR_MONTHS_SHORT_PARTS[Number(key.slice(5, 7)) - 1] ?? '',
    weekday: TR_WEEKDAYS_SHORT_PARTS[getIstanbulWeekday(key)] ?? '',
    time: allDay ? '' : getIstanbulTimeLabel(iso),
  };
}

/** Gün boyu / çok günlü kayıtlar için "5 Ara – 29 Ara" biçiminde tarih aralığı; saat yazılmaz. */
export function formatEventDateRangeTr(startIso: string, endIso?: string): string {
  const a = getIstanbulDateKey(startIso);
  const b = endIso ? getIstanbulDateKey(endIso) : a;
  const label = (k: string): string =>
    `${Number(k.slice(8, 10))} ${TR_MONTHS_SHORT[Number(k.slice(5, 7)) - 1] ?? ''}`;
  return !b || a === b ? `${label(a)} · gün boyu` : `${label(a)} – ${label(b)}`;
}

/** Gün boyu kayıt kartında aralık yerine "Son gün 20 Ara" / "Gün boyu". */
export function formatEventUntilTr(endIso?: string): string {
  if (!endIso) return 'Gün boyu';
  const k = getIstanbulDateKey(endIso);
  return `Son gün ${Number(k.slice(8, 10))} ${TR_MONTHS_SHORT[Number(k.slice(5, 7)) - 1] ?? ''}`;
}

/** Gün boyu kaydın (sergi vb.) verilen gün anahtarını kapsayıp kapsamadığı. */
function allDayCovers(ev: CalendarEntry, dayKey: string): boolean {
  if (!ev.allDay) return false;
  const a = getIstanbulDateKey(ev.startsAt);
  const b = ev.endsAt ? getIstanbulDateKey(ev.endsAt) : a;
  return a <= dayKey && dayKey <= b;
}

/**
 * Gün boyu kayıtlarda (kaynak saat vermez) saat uydurulmaz: "9 Ara Sal – 15 Mar · Gün boyu".
 */
export function formatEventDateTimeTr(iso: string, allDay = false, endsAtIso?: string): string {
  const dateKey = getIstanbulDateKey(iso);
  if (!dateKey) return '';
  const wd = TR_WEEKDAYS_SHORT[getIstanbulWeekday(dateKey)] ?? '';
  const day = Number(dateKey.slice(8, 10));
  const month = TR_MONTHS_SHORT[Number(dateKey.slice(5, 7)) - 1] ?? '';
  if (allDay) {
    const endKey = endsAtIso ? getIstanbulDateKey(endsAtIso) : '';
    const range =
      endKey && endKey !== dateKey
        ? ` – ${Number(endKey.slice(8, 10))} ${TR_MONTHS_SHORT[Number(endKey.slice(5, 7)) - 1] ?? ''}`
        : '';
    return `${day} ${month} ${wd}${range} · Gün boyu`;
  }
  const time = getIstanbulTimeLabel(iso);
  return `${day} ${month} ${wd} · ${time}`;
}

export function formatEventCountdownTr(startsAtIso: string, now = new Date()): string | null {
  const startMs = Date.parse(startsAtIso);
  if (Number.isNaN(startMs)) return null;
  const diffMs = startMs - now.getTime();
  if (diffMs <= 0 || diffMs > 24 * 60 * 60 * 1000) return null;
  const mins = Math.round(diffMs / 60_000);
  if (mins < 60) return `${mins} dk kaldı`;
  const hours = Math.floor(mins / 60);
  return `${hours} saat kaldı`;
}

/**
 * Etkinliği günlerine ayırır: her oynandığı gün ayrı bir kayıttır; tarihi, saati ve bileti o günündür.
 * Yalnız zaman penceresine düşen günler döner. Gün boyu kayıt (sergi) günlere bölünmez.
 */
export function eventDays(ev: EventItem, timeWindow: TimeWindowFilter, now: Date): EventItem[] {
  const all = timeWindow === 'all';
  const days = timeWindowDateKeys(timeWindow, now);
  const tonight = timeWindow === 'tonight';

  if (ev.allDay) {
    const inWindow =
      all ||
      (!tonight &&
        [...days].some(
          (k) =>
            allDayCovers(ev, k) || ev.sessions.some((s) => getIstanbulDateKey(s.startsAt) === k),
        ));
    return inWindow ? [ev] : [];
  }

  const byDay = new Map<string, EventSession[]>();
  for (const s of ev.sessions) {
    const key = getIstanbulDateKey(s.startsAt);
    if (!all && !days.has(key)) continue;
    if (tonight && getIstanbulHour(s.startsAt) < 18) continue;
    byDay.set(key, [...(byDay.get(key) ?? []), s]);
  }

  const claimed = new Set(ev.sessions.flatMap((s) => s.ticketUrls ?? []));
  return [...byDay.values()].map((list) => {
    const sessions = [...list].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const first = sessions[0] as EventSession;
    // Başka günün bileti bu günün kartına düşmesin; güne bağlanmamış bilet her gün görünür.
    const own = new Set(sessions.flatMap((s) => s.ticketUrls ?? []));
    const tickets = ev.tickets.filter((t) => own.has(t.url) || !claimed.has(t.url));
    const shown: EventItem = {
      ...ev,
      startsAt: first.startsAt,
      sessions,
      tickets: tickets.length > 0 ? tickets : ev.tickets,
    };
    if (first.endsAt) shown.endsAt = first.endsAt;
    else delete shown.endsAt;
    return shown;
  });
}

/** Günün seans saatleri: "15:00 ve 20:00". */
export function formatSessionTimesTr(sessions: readonly EventSession[]): string {
  const times = [...new Set(sessions.map((s) => getIstanbulTimeLabel(s.startsAt)).filter(Boolean))];
  const last = times.pop() ?? '';
  return times.length > 0 ? `${times.join(', ')} ve ${last}` : last;
}

export interface CardSessionTimes {
  /** Kartta her zaman görünür kalan kısa saat dizisi (en fazla 2 saat; kalanı extraCount). */
  short: string;
  /** İpucu/ekran okuyucu için o günkü tüm saatler. */
  full: string;
  /** Kısa gösterime sığmayan ek seans sayısı (3+ seanslı günlerde > 0). */
  extraCount: number;
}

/**
 * Kartta çoklu seans saatlerinin kesilmesini önler:
 * 1 seans -> "20:00", 2 seans -> "14:00 · 16:00", 6 seans -> "12:00 · 14:00" + extraCount: 4.
 */
export function formatCardSessionTimesTr(sessions: readonly EventSession[]): CardSessionTimes {
  const times = [...new Set(sessions.map((s) => getIstanbulTimeLabel(s.startsAt)).filter(Boolean))];
  if (times.length === 0) return { short: '', full: '', extraCount: 0 };
  if (times.length === 1) return { short: times[0] ?? '', full: times[0] ?? '', extraCount: 0 };
  if (times.length === 2) {
    return {
      short: `${times[0]} · ${times[1]}`,
      full: `${times[0]}, ${times[1]}`,
      extraCount: 0,
    };
  }
  return {
    short: `${times[0]} · ${times[1]}`,
    full: times.join(', '),
    extraCount: times.length - 2,
  };
}

/** Seçili zaman penceresinin takvimde işaretlenecek günleri. */
export function timeWindowDateKeys(timeWindow: TimeWindowFilter, now = new Date()): Set<string> {
  const todayKey = getIstanbulDateKey(now);
  if (timeWindow === 'today' || timeWindow === 'tonight') return new Set([todayKey]);
  if (timeWindow === 'tomorrow') return new Set([addIstanbulDays(todayKey, 1)]);
  if (timeWindow === 'weekend') return getWeekendDateKeys(now);
  if (timeWindow.startsWith('day:')) return new Set([timeWindow.slice(4)]);
  return new Set();
}

/** Etkinliğin bir günü. `event`in tarihi, seansları ve biletleri o güne aittir. */
export interface EventWithDistance {
  event: EventItem;
  distanceKm?: number;
  /** Gün boyu aralıklı kayıtlar için kartta gösterilecek gün (YYYY-MM-DD, İstanbul). */
  displayDayKey?: string;
}

/**
 * Gün boyu aralıklı kayıt (sergi vb.) her güne ayrı düşer: bakılan pencerenin ilk kapsanan günü,
 * "tüm tarihler"de bugün (henüz başlamadıysa başlangıç günü).
 */
function allDayDisplayKey(
  ev: EventItem,
  timeWindow: TimeWindowFilter,
  now: Date,
): string | undefined {
  if (!ev.allDay) return undefined;
  const todayKey = getIstanbulDateKey(now);
  const tomorrowKey = addIstanbulDays(todayKey, 1);
  let candidates: string[];
  if (timeWindow === 'today') candidates = [todayKey];
  else if (timeWindow === 'tomorrow') candidates = [tomorrowKey];
  else if (timeWindow === 'weekend') candidates = [...getWeekendDateKeys(now)].sort();
  else if (timeWindow.startsWith('day:')) candidates = [timeWindow.slice(4)];
  else candidates = [];
  const hit = candidates.find((k) => allDayCovers(ev, k));
  if (hit) return hit;
  const start = getIstanbulDateKey(ev.startsAt);
  return start > todayKey ? start : todayKey;
}

function sortMs(r: EventWithDistance): number {
  // Gün boyu süren sergi/pazarlar aynı günün saatli etkinliklerinden sonra gelir;
  // böylece "Bugün" görünümünde saatli etkinlikler her zaman en üstte listelenir.
  return r.displayDayKey
    ? Date.parse(`${r.displayDayKey}T23:59:59+03:00`)
    : Date.parse(r.event.startsAt);
}

export function filterAndSortEvents(
  events: readonly EventItem[],
  filters: EventFilterState,
  userGeo: Geo | null,
  now = new Date(),
): EventWithDistance[] {
  const parsed = parseNaturalQuery(filters.query);
  const tokens = parsed.tokens;
  const effectiveWindow: TimeWindowFilter =
    filters.timeWindow === 'all' && parsed.timeIntent ? parsed.timeIntent : filters.timeWindow;

  const matched: EventWithDistance[] = [];
  for (const ev of events.flatMap((item) => eventDays(item, effectiveWindow, now))) {
    if (!matchesEventType(filters.eventType, ev)) continue;
    if (filters.freeOnly && !ev.isFree) continue;
    if (filters.newlyAnnouncedOnly && !isEventNewlyAnnounced(ev, now)) continue;
    if (!matchesNeighborhood(filters.neighborhood, ev.venue.neighborhood)) continue;

    if (tokens.length > 0) {
      const hay = normalizeTurkish(
        `${ev.name} ${ev.summary ?? ''} ${ev.venue.name} ${ev.venue.district} ${EVENT_TYPE_LABELS[ev.eventType]} ${ev.tags.join(' ')}`,
      );
      if (!tokens.every((t) => expandTokenSynonyms(t).some((variant) => hay.includes(variant)))) {
        continue;
      }
    }

    const distanceKm = userGeo && ev.venue.geo ? haversineKm(userGeo, ev.venue.geo) : undefined;
    const displayDayKey = allDayDisplayKey(ev, effectiveWindow, now);
    matched.push({
      event: ev,
      ...(distanceKm !== undefined ? { distanceKm } : {}),
      ...(displayDayKey ? { displayDayKey } : {}),
    });
  }

  matched.sort((a, b) => {
    if (filters.sort === 'distance') {
      const da = a.distanceKm ?? 9999;
      const db = b.distanceKm ?? 9999;
      if (da !== db) return da - db;
    } else if (filters.sort === 'price') {
      const pa = a.event.isFree ? 0 : (a.event.priceMin ?? 99999);
      const pb = b.event.isFree ? 0 : (b.event.priceMin ?? 99999);
      if (pa !== pb) return pa - pb;
    }
    return sortMs(a) - sortMs(b);
  });

  return matched;
}

/** Tier 3 login-free search deep links (never scraped). */
export function buildBiletixCityUrl(region = 'ANKARA', query?: string): string {
  const safeRegion = /^[A-Z0-9_]+$/.test(region) ? region : 'ANKARA';
  const trimmed = query?.trim() ?? '';
  return trimmed
    ? `https://www.biletix.com/search/${safeRegion}/tr?q=${encodeURIComponent(trimmed.slice(0, 80))}`
    : `https://www.biletix.com/search/${safeRegion}/tr`;
}

export function buildBiletixAnkaraUrl(query?: string): string {
  return buildBiletixCityUrl('ANKARA', query);
}

export function buildPassoAnkaraUrl(query?: string): string {
  const trimmed = query?.trim() ?? '';
  return trimmed
    ? `https://www.passo.com.tr/tr/etkinlikler?arama=${encodeURIComponent(trimmed.slice(0, 80))}`
    : 'https://www.passo.com.tr/tr/etkinlikler';
}

export function buildWhatsAppPosterText(
  title: string,
  events: readonly EventItem[],
  pageUrl: string,
  cityName = 'Ankara',
): string {
  const lines = [`🎭 *${title}* — Ubigo ${cityName}`, ''];
  for (const ev of events.slice(0, 8)) {
    lines.push(
      `• ${formatEventDateTimeTr(ev.startsAt)} — ${ev.name} (${ev.venue.name}, ${formatPriceRange(ev)})`,
    );
  }
  lines.push('', `Detaylar ve bilet linkleri: ${pageUrl}`);
  return lines.join('\n');
}
