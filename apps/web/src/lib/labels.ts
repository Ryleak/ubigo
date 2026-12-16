import type { DaytripSeason, PlaceFeatures, RouteTravelMode } from './data';

export function isPlaceNew(firstSeenIso: string, now = new Date(), days = 7): boolean {
  const first = Date.parse(firstSeenIso);
  if (Number.isNaN(first)) return false;
  const diffMs = now.getTime() - first;
  return diffMs >= 0 && diffMs <= days * 24 * 60 * 60 * 1000;
}

export function formatPriceLevel(level: 1 | 2 | 3 | 4): string {
  return '₺'.repeat(level);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} dk`;
  if (m === 0) return `${h} saat`;
  return `${h} sa ${m} dk`;
}

export const SEASON_LABELS: Record<DaytripSeason, string> = {
  ilkbahar: 'İlkbahar',
  yaz: 'Yaz',
  sonbahar: 'Sonbahar',
  kis: 'Kış',
};

export const CATEGORY_LABELS: Record<string, string> = {
  yemek: 'Yeme & İçme',
  kahve: 'Kahve & Çalışma',
  'gece-hayati': 'Gece & Dans',
  etkinlik: 'Kültür & Etkinlik',
  aktivite: 'Aktivite',
  sinema: 'Sinema',
  gezilecek: 'Gezilecek Yer',
};

export const BADGE_LABELS: Record<
  string,
  { label: string; variant: 'accent' | 'gem' | 'new' | 'free' | 'neutral' }
> = {
  michelin: { label: 'Michelin Rehberi', variant: 'accent' },
  'editor-secimi': { label: 'Editör Seçimi', variant: 'accent' },
  'gizli-cevher': { label: 'Gizli Cevher', variant: 'gem' },
  'mahalle-favorisi': { label: 'Mahalle Favorisi', variant: 'neutral' },
  'topluluk-onerisi': { label: 'Topluluk Önerisi', variant: 'neutral' },
  yeni: { label: 'YENİ', variant: 'new' },
  ucretsiz: { label: 'Ücretsiz', variant: 'free' },
};

export const MOOD_LABELS: Record<string, string> = {
  'date-uygun': 'Date uygun',
  romantik: 'Romantik',
  'grup-uygun': 'Gruba uygun',
  'aile-dostu': 'Aile dostu',
  'misafir-icin': 'Misafir için',
  'tek-basina': 'Tek başına',
  'yagmurlu-gun': 'Yağmurlu gün',
  ekonomik: 'Ekonomik',
  'gece-acik': 'Gece açık',
  'sessiz-calisma': 'Sessiz çalışma',
  'bahce-teras': 'Bahçe & Teras',
  manzarali: 'Manzaralı',
  'gizli-cevher': 'Gizli cevher',
  dans: 'Dans',
  'canli-muzik': 'Canlı müzik',
  'fix-menu': 'Fix menü',
  alkolsuz: 'Alkolsüz',
  alkollu: 'Alkollü',
  otopark: 'Otopark',
  'evcil-hayvan': 'Evcil hayvan',
};

export const FEATURE_LABELS: Record<keyof PlaceFeatures, string> = {
  outdoor: 'Açık alan / Bahçe',
  parking: 'Otopark var',
  kids: 'Çocuk dostu',
  pets: 'Evcil hayvan dostu',
  alcohol: 'Alkollü içecek',
  lateNight: 'Gece geç saatlere kadar açık',
  wifi: 'Ücretsiz Wi-Fi',
  workFriendly: 'Çalışmaya uygun',
};

export const TRAVEL_MODE_LABELS: Record<RouteTravelMode, string> = {
  walking: 'Yürüyüş',
  driving: 'Araçla',
  transit: 'Toplu Taşıma / Kısa Taksi',
};
