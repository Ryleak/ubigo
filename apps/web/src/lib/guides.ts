import { ankaraEvents, ankaraNeighborhoods, ankaraPlaces, type PlaceItem } from './data';
import { getIstanbulDateKey, getWeekendDateKeys, type EventItem, type EventType } from './events';
import { liveEvents } from './live';
import { lowestFixMenuPrice } from './offers';

/** Arama motorundan gelen aramaya karşılık gelen rehber sayfası (`/ankara/rehber/[slug]/`). */
export interface GuideDef {
  slug: string;
  /** Sayfa başlığı (h1) ve alt bilgideki bağlantı metni. */
  title: string;
  seoTitle: string;
  lede: string;
  group: 'mekan' | 'etkinlik' | 'semt';
  /** Alt bilgide, her sayfada listelenir. */
  popular?: boolean;
  /** İlgili filtreli sayfa; "tümünü gör" bağlantısı. */
  more: { path: string; label: string };
  places?: (p: PlaceItem) => boolean;
  events?: (e: EventItem, now: Date) => boolean;
  /** Varsayılan sıra skordur. */
  sort?: (a: PlaceItem, b: PlaceItem) => number;
}

/** Bundan az mekanı olan semt için sayfa açılmaz (boş sayfa arama sonucuna girmesin). */
export const MIN_NEIGHBORHOOD_PLACES = 8;

const FOOD = new Set(['yemek', 'kahve', 'gece-hayati']);
const tagged =
  (...tags: string[]) =>
  (p: PlaceItem): boolean =>
    tags.some((t) => p.tags.includes(t));
const explore = { path: 'kesfet/', label: 'Keşfet’te filtrele' };
const calendar = { path: 'etkinlik/', label: 'Tüm etkinlik takvimi' };
const ofType =
  (...types: EventType[]) =>
  (e: EventItem): boolean =>
    types.includes(e.eventType);

/** Çok günlü/gün boyu kayıtlar dahil, etkinliğin hafta sonuna denk gelip gelmediği. */
export function isOnWeekend(e: EventItem, now: Date): boolean {
  const days = [...getWeekendDateKeys(now)];
  if (e.allDay) {
    const start = getIstanbulDateKey(e.startsAt);
    const end = getIstanbulDateKey(e.endsAt ?? e.startsAt);
    return days.some((d) => start <= d && d <= end);
  }
  return e.sessions.some((s) => days.includes(getIstanbulDateKey(s.startsAt)));
}

const THEME_GUIDES: GuideDef[] = [
  {
    slug: 'date-mekanlari',
    title: 'Ankara’da date mekanları',
    seoTitle: 'Ankara Date Mekanları: Buluşma Önerileri',
    lede: 'İlk buluşma, akşam yemeği ya da sakin bir kahve için mekanlar ve birlikte yapılacak aktiviteler.',
    group: 'mekan',
    popular: true,
    more: { path: 'plan/', label: 'Date planı hazırla' },
    places: (p) => p.category !== 'sinema' && tagged('date-uygun', 'romantik')(p),
  },
  {
    slug: 'bu-hafta-sonu-ankara-etkinlikleri',
    title: 'Bu hafta sonu Ankara’da ne var?',
    seoTitle: 'Bu Hafta Sonu Ankara Etkinlikleri',
    lede: 'Cumartesi ve pazar günkü konser, tiyatro, sergi ve dans geceleri.',
    group: 'etkinlik',
    popular: true,
    more: calendar,
    events: isOnWeekend,
  },
  {
    slug: 'ankara-konserleri',
    title: 'Ankara konserleri',
    seoTitle: 'Ankara Konser Takvimi: Yaklaşan Konserler',
    lede: 'Yaklaşan konserler, tarih sırasıyla; salon, saat ve bilet bilgisiyle.',
    group: 'etkinlik',
    popular: true,
    more: calendar,
    events: ofType('konser', 'klasik-muzik'),
  },
  {
    slug: 'ankara-tiyatro-oyunlari',
    title: 'Ankara tiyatro, opera ve bale',
    seoTitle: 'Ankara Tiyatro Oyunları, Opera ve Bale Takvimi',
    lede: 'Yaklaşan tiyatro, opera ve bale temsilleri, tarih sırasıyla.',
    group: 'etkinlik',
    popular: true,
    more: calendar,
    events: ofType('tiyatro', 'opera-bale'),
  },
  {
    slug: 'ankara-sergi-ve-atolyeler',
    title: 'Ankara’da sergi, atölye ve söyleşiler',
    seoTitle: 'Ankara Sergileri, Atölyeler ve Söyleşiler',
    lede: 'Süren sergiler ve katılabileceğin atölye ve söyleşiler.',
    group: 'etkinlik',
    more: calendar,
    events: ofType('sergi', 'atolye', 'soylesi'),
  },
  {
    slug: 'kahvalti-mekanlari',
    title: 'Ankara’da kahvaltı mekanları',
    seoTitle: 'Ankara Kahvaltı Mekanları',
    lede: 'Serpme kahvaltıdan fırın ve gözlemeye, kahvaltı edilecek yerler.',
    group: 'mekan',
    popular: true,
    more: explore,
    places: (p) => p.subcategories.some((s) => /kahvaltı/i.test(s)),
  },
  {
    slug: 'uygun-fiyatli-yemek',
    title: 'Ankara’da uygun fiyatlı yemek',
    seoTitle: 'Ankara’da Ucuz ve Güzel Yemek Yerleri',
    lede: 'Esnaf lokantası, dönerci, pideci: bütçeyi yormayan yemek adresleri.',
    group: 'mekan',
    popular: true,
    more: explore,
    places: (p) => p.category === 'yemek' && tagged('ekonomik')(p),
  },
  {
    slug: 'kahveciler',
    title: 'Ankara’da kahveciler ve kafeler',
    seoTitle: 'Ankara Kafe ve Kahveci Önerileri',
    lede: 'Üçüncü dalga kahvecilerden bahçeli ve kitaplı kafelere.',
    group: 'mekan',
    more: explore,
    places: (p) => p.category === 'kahve',
  },
  {
    slug: 'ders-calisma-kafeleri',
    title: 'Ankara’da ders çalışılacak kafeler',
    seoTitle: 'Ankara’da Ders Çalışılacak Sessiz Kafeler',
    lede: 'Bilgisayarla çalışmaya ya da kitap okumaya uygun sakin kafeler.',
    group: 'mekan',
    popular: true,
    more: explore,
    places: tagged('sessiz-calisma'),
  },
  {
    slug: 'bahceli-ve-terasli-mekanlar',
    title: 'Ankara’da bahçeli ve teraslı mekanlar',
    seoTitle: 'Ankara Bahçeli Kafe ve Teraslı Mekanlar',
    lede: 'Açık havada oturulacak bahçeli kafeler, teraslı restoran ve barlar.',
    group: 'mekan',
    more: explore,
    places: (p) => FOOD.has(p.category) && tagged('bahce-teras')(p),
  },
  {
    slug: 'gece-hayati',
    title: 'Ankara gece hayatı',
    seoTitle: 'Ankara Gece Hayatı: Bar, Pub ve Canlı Müzik',
    lede: 'Barlar, publar, meyhaneler, canlı müzik ve dans mekanları.',
    group: 'mekan',
    popular: true,
    more: explore,
    places: (p) => p.category === 'gece-hayati',
  },
  {
    slug: 'fix-menu-fiyatlari',
    title: 'Ankara’da fix menü fiyatları',
    seoTitle: 'Ankara Fix Menü Fiyatları: Meyhane ve Restoranlar',
    lede: 'Kişi başı fiyatı bilinen fix menülü meyhane ve restoranlar, ucuzdan pahalıya.',
    group: 'mekan',
    popular: true,
    more: { path: 'kesfet/?kategori=gece-hayati&etiket=fix-menu', label: 'Keşfet’te filtrele' },
    places: (p) => lowestFixMenuPrice(p.offers) !== undefined,
    sort: (a, b) => (lowestFixMenuPrice(a.offers) ?? 0) - (lowestFixMenuPrice(b.offers) ?? 0),
  },
  {
    slug: 'dans-edilecek-yerler',
    title: 'Ankara’da dans edilecek yerler',
    seoTitle: 'Ankara Gece Kulüpleri ve Dans Edilecek Yerler',
    lede: 'Gece kulüpleri, DJ geceleri, salsa ve bachata yapılan mekanlar.',
    group: 'mekan',
    popular: true,
    more: { path: 'kesfet/?kategori=gece-hayati&etiket=dans', label: 'Keşfet’te filtrele' },
    places: (p) => p.category === 'gece-hayati' && tagged('dans')(p),
  },
  {
    slug: 'canli-muzik-mekanlari',
    title: 'Ankara’da canlı müzik mekanları',
    seoTitle: 'Ankara Canlı Müzik Mekanları: Fasıl, Rock, Caz',
    lede: 'Fasıl, rock, caz ve akustik: canlı müzik dinlenecek meyhane, bar ve sahneler.',
    group: 'mekan',
    popular: true,
    more: { path: 'kesfet/?kategori=gece-hayati&etiket=canli-muzik', label: 'Keşfet’te filtrele' },
    places: (p) => p.category === 'gece-hayati' && tagged('canli-muzik')(p),
  },
  {
    slug: 'arkadasla-gidilecek-mekanlar',
    title: 'Ankara’da arkadaşlarla gidilecek yerler',
    seoTitle: 'Ankara’da Arkadaşlarla Gidilecek Yerler',
    lede: 'Kalabalık gruba uygun kafe, bar ve aktivite mekanları.',
    group: 'mekan',
    more: { path: 'aktivite/', label: 'Tüm aktiviteler' },
    places: (p) =>
      ['kahve', 'gece-hayati', 'aktivite'].includes(p.category) && tagged('grup-uygun')(p),
  },
];

/** "Çayyolu / Ümitköy" -> "Çayyolu ve Ümitköy" */
const neighborhoodName = (name: string): string => name.replace(/\s*\/\s*/g, ' ve ');

function buildNeighborhoodGuides(): GuideDef[] {
  return ankaraNeighborhoods
    .filter(
      (n) =>
        ankaraPlaces.filter((p) => p.neighborhood === n.slug).length >= MIN_NEIGHBORHOOD_PLACES,
    )
    .map((n) => {
      const name = neighborhoodName(n.name);
      return {
        slug: `${n.slug}-mekanlari`,
        title: `${name} mekanları`,
        seoTitle: `${name} Mekanları: Yemek, Kafe ve Bar`,
        lede: n.vibe,
        group: 'semt' as const,
        more: { path: `kesfet/?semt=${n.slug}`, label: 'Keşfet’te filtrele' },
        places: (p: PlaceItem) => p.neighborhood === n.slug,
      };
    });
}

export const GUIDES: GuideDef[] = [...THEME_GUIDES, ...buildNeighborhoodGuides()];
export const POPULAR_GUIDES = GUIDES.filter((g) => g.popular);
export const GUIDE_GROUP_LABELS: Record<GuideDef['group'], string> = {
  etkinlik: 'Etkinlikler',
  mekan: 'Mekan önerileri',
  semt: 'Semt semt Ankara',
};

export function getGuidePlaces(guide: GuideDef): PlaceItem[] {
  if (!guide.places) return [];
  return ankaraPlaces.filter(guide.places).sort(guide.sort ?? ((a, b) => b.score - a.score));
}

/** Tarihe göre; günlere yayılan kayıtlar (sergi) sonda. */
export function compareEvents(
  a: { allDay?: boolean | undefined; startsAt: string },
  b: { allDay?: boolean | undefined; startsAt: string },
): number {
  return (
    Number(a.allDay ?? false) - Number(b.allDay ?? false) ||
    Date.parse(a.startsAt) - Date.parse(b.startsAt)
  );
}

export function getGuideEvents(guide: GuideDef, now: Date): EventItem[] {
  const match = guide.events;
  if (!match) return [];
  return liveEvents(ankaraEvents, now)
    .filter((e) => match(e, now))
    .sort(compareEvents);
}

/** Arama sonucunda görünen açıklama: sayı ve örnek adlarla, en fazla ~155 karakter. */
export function buildGuideDescription(guide: GuideDef, count: number, names: string[]): string {
  if (count === 0) return guide.lede;
  const unit = guide.events ? 'etkinlik' : 'mekan';
  let out = `${guide.lede} ${count} ${unit}`;
  const picked: string[] = [];
  for (const name of new Set(names)) {
    if (`${out}: ${[...picked, name].join(', ')}.`.length > 155) break;
    picked.push(name);
  }
  out += picked.length > 0 ? `: ${picked.join(', ')}.` : '.';
  return out;
}
