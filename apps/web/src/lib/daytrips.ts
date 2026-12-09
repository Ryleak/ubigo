import type {
  DaytripAmenityStatus,
  DaytripCampFee,
  DaytripCampInfo,
  DaytripCampType,
  DaytripItem,
  DaytripSeason,
} from './data';

export const CAMP_TYPE_LABELS: Record<DaytripCampType, string> = {
  'resmi-kamp': 'Kamp alanı',
  karavan: 'Karavan',
  'dogal-kamp': 'Doğal kamp',
  glamping: 'Glamping',
  bungalov: 'Bungalov',
};

export const CAMP_FEE_LABELS: Record<DaytripCampFee, string> = {
  ucretsiz: 'Ücretsiz',
  dusuk: 'Düşük ücret',
  orta: 'Orta ücret',
  yuksek: 'Yüksek ücret',
  bilinmiyor: 'Ücret bilgisi yok',
};

export const CAMP_RESERVATION_LABELS: Record<DaytripCampInfo['reservation'], string> = {
  gerekmez: 'Rezervasyon gerekmez',
  onerilir: 'Önceden aramak önerilir',
  zorunlu: 'Rezervasyon zorunlu',
  'izin-gerekli': 'İzin gerekli',
  bilinmiyor: 'Rezervasyon bilgisi yok',
};

export const CAMP_DOG_LABELS: Record<DaytripCampInfo['dogs'], string> = {
  uygun: 'Köpek kabul ediliyor',
  tasmali: 'Köpek tasmalı kabul',
  'uygun-degil': 'Köpek kabul edilmiyor',
  bilinmiyor: 'Köpek bilgisi yok',
};

export const AMENITY_LABELS: Record<keyof DaytripCampInfo['amenities'], string> = {
  water: 'Su',
  electricity: 'Elektrik',
  shower: 'Duş',
  wc: 'WC',
};

const AMENITY_STATUS_TEXT: Record<DaytripAmenityStatus, string> = {
  var: 'var',
  yok: 'yok',
  bilinmiyor: '?',
};

export type DaytripDistanceBucket = 'tumu' | '60' | '100' | '101';
export type DaytripMode = 'tumu' | 'kamp';

export interface DaytripFilterState {
  season: 'tumu' | DaytripSeason;
  distance: DaytripDistanceBucket;
  mode: DaytripMode;
  campType: 'tumu' | DaytripCampType;
  freeOnly: boolean;
}

export const DEFAULT_DAYTRIP_FILTER: DaytripFilterState = {
  season: 'tumu',
  distance: 'tumu',
  mode: 'tumu',
  campType: 'tumu',
  freeOnly: false,
};

export function isCampType(value: string): value is DaytripCampType {
  return Object.prototype.hasOwnProperty.call(CAMP_TYPE_LABELS, value);
}

/** Kamp kipindeki kısıtlar (tür, ücretsiz) yalnız kamp bilgisi olan kayıtlara uygulanır. */
export function matchesDaytripFilter(trip: DaytripItem, f: DaytripFilterState): boolean {
  if (f.season !== 'tumu' && !trip.bestSeasons.includes(f.season)) return false;
  if (f.distance === '60' && trip.distanceKm > 60) return false;
  if (f.distance === '100' && trip.distanceKm > 100) return false;
  if (f.distance === '101' && trip.distanceKm <= 100) return false;
  if (f.mode === 'kamp') {
    if (!trip.camp) return false;
    if (f.campType !== 'tumu' && !trip.camp.types.includes(f.campType)) return false;
    if (f.freeOnly && trip.camp.fee !== 'ucretsiz') return false;
  }
  return true;
}

export function filterDaytrips(
  trips: readonly DaytripItem[],
  f: DaytripFilterState,
  sortBy: 'distance' | 'drive' = 'distance',
): DaytripItem[] {
  return trips
    .filter((t) => matchesDaytripFilter(t, f))
    .sort((a, b) => (sortBy === 'drive' ? a.driveMin - b.driveMin : a.distanceKm - b.distanceKm));
}

/** Kamp türü başına kayıt sayısı (yalnız en az bir kaydı olan türler). */
export function countCampTypes(trips: readonly DaytripItem[]): [DaytripCampType, number][] {
  const counts = new Map<DaytripCampType, number>();
  for (const t of trips)
    for (const type of t.camp?.types ?? []) counts.set(type, (counts.get(type) ?? 0) + 1);
  return (Object.keys(CAMP_TYPE_LABELS) as DaytripCampType[])
    .filter((k) => (counts.get(k) ?? 0) > 0)
    .map((k) => [k, counts.get(k) ?? 0]);
}

/** "Su: var · Elektrik: yok · Duş: ? · WC: var" biçiminde kısa olanak özeti. */
export function formatAmenities(amenities: DaytripCampInfo['amenities']): string {
  return (Object.keys(AMENITY_LABELS) as (keyof DaytripCampInfo['amenities'])[])
    .map((k) => `${AMENITY_LABELS[k]}: ${AMENITY_STATUS_TEXT[amenities[k]]}`)
    .join(' · ');
}

/** URL sorgusundan filtre durumunu güvenli biçimde okur; tanınmayan değerler yok sayılır. */
export function parseDaytripQuery(params: URLSearchParams, validSeasons: ReadonlySet<string>) {
  const state: DaytripFilterState = { ...DEFAULT_DAYTRIP_FILTER };
  const s = params.get('mevsim') ?? '';
  if (validSeasons.has(s)) state.season = s as DaytripSeason;
  const d = params.get('mesafe') ?? '';
  if (d === '60' || d === '100' || d === '101') state.distance = d;
  if (params.get('tur') === 'kamp') {
    state.mode = 'kamp';
    const k = params.get('kamp') ?? '';
    if (isCampType(k)) state.campType = k;
    state.freeOnly = params.get('ucretsiz') === '1';
  }
  return {
    state,
    sortBy: params.get('sirala') === 'sure' ? ('drive' as const) : ('distance' as const),
  };
}

export function buildDaytripQuery(f: DaytripFilterState, sortBy: 'distance' | 'drive'): string {
  const params = new URLSearchParams();
  if (f.season !== 'tumu') params.set('mevsim', f.season);
  if (f.distance !== 'tumu') params.set('mesafe', f.distance);
  if (f.mode === 'kamp') {
    params.set('tur', 'kamp');
    if (f.campType !== 'tumu') params.set('kamp', f.campType);
    if (f.freeOnly) params.set('ucretsiz', '1');
  }
  if (sortBy === 'drive') params.set('sirala', 'sure');
  return params.toString();
}
