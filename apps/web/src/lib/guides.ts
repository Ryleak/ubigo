import rankings from '../../../../data/ankara/listeler.json';
import { ankaraEvents, ankaraNeighborhoods, ankaraPlaces, type PlaceItem } from './data';
import {
  getIstanbulDateKey,
  getWeekendDateKeys,
  isNightEvent,
  type EventItem,
  type EventType,
} from './events';
import type { GuideCard } from './guide-search';
import { liveEvents } from './live';
import { lowestFixMenuPrice } from './offers';

export const GUIDE_TOPICS = [
  { key: 'en-iyi', label: 'En iyiler' },
  { key: 'gece', label: 'Gece hayatı' },
  { key: 'etkinlik', label: 'Etkinlik' },
  { key: 'yemek', label: 'Yeme içme' },
  { key: 'kahve', label: 'Kahve' },
  { key: 'bulusma', label: 'Buluşma' },
  { key: 'semt', label: 'Semtler' },
] as const;
export type GuideTopic = (typeof GUIDE_TOPICS)[number]['key'];

/** `data/ankara/listeler.json` kaydı; şeması `pipeline/src/schemas/list.ts`. */
interface PlaceRanking {
  slug: string;
  label: string;
  title: string;
  seoTitle: string;
  lede: string;
  category?: string;
  cuisine?: string;
  places: string[];
}

/** Arama motorundan gelen aramaya karşılık gelen rehber sayfası (`/ankara/rehber/[slug]/`). */
export interface GuideDef {
  slug: string;
  /** Sayfa başlığı (h1) ve alt bilgideki bağlantı metni. */
  title: string;
  seoTitle: string;
  lede: string;
  group: 'mekan' | 'etkinlik' | 'semt';
  /** Rehber sayfasındaki konu çipleri. */
  topics: GuideTopic[];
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
    topics: ['bulusma'],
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
    topics: ['etkinlik'],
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
    topics: ['etkinlik', 'gece'],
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
    topics: ['etkinlik'],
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
    topics: ['etkinlik'],
    more: calendar,
    events: ofType('sergi', 'atolye', 'soylesi'),
  },
  {
    slug: 'kahvalti-mekanlari',
    title: 'Ankara’da kahvaltı mekanları',
    seoTitle: 'Ankara Kahvaltı Mekanları',
    lede: 'Serpme kahvaltıdan fırın ve gözlemeye, kahvaltı edilecek yerler.',
    group: 'mekan',
    topics: ['yemek', 'kahve'],
    popular: true,
    more: { path: 'yemek/?mutfak=kahvalti', label: 'Yemek sayfasında filtrele' },
    places: (p) => p.subcategories.some((s) => /kahvaltı/i.test(s)),
  },
  {
    slug: 'uygun-fiyatli-yemek',
    title: 'Ankara’da uygun fiyatlı yemek',
    seoTitle: 'Ankara’da Ucuz ve Güzel Yemek Yerleri',
    lede: 'Esnaf lokantası, dönerci, pideci: bütçeyi yormayan yemek adresleri.',
    group: 'mekan',
    topics: ['yemek'],
    popular: true,
    more: { path: 'yemek/?ekonomik=1', label: 'Yemek sayfasında filtrele' },
    places: (p) => p.category === 'yemek' && tagged('ekonomik')(p),
  },
  {
    slug: 'kahveciler',
    title: 'Ankara’da kahveciler ve kafeler',
    seoTitle: 'Ankara Kafe ve Kahveci Önerileri',
    lede: 'Üçüncü dalga kahvecilerden bahçeli ve kitaplı kafelere.',
    group: 'mekan',
    topics: ['kahve'],
    more: { path: 'yemek/?tur=kahve', label: 'Kahve sayfasında filtrele' },
    places: (p) => p.category === 'kahve',
  },
  {
    slug: 'ders-calisma-kafeleri',
    title: 'Ankara’da ders çalışılacak kafeler',
    seoTitle: 'Ankara’da Ders Çalışılacak Sessiz Kafeler',
    lede: 'Bilgisayarla çalışmaya ya da kitap okumaya uygun sakin kafeler.',
    group: 'mekan',
    topics: ['kahve'],
    popular: true,
    more: { path: 'yemek/?tur=kahve&mutfak=calisma', label: 'Kahve sayfasında filtrele' },
    places: tagged('sessiz-calisma'),
  },
  {
    slug: 'bahceli-ve-terasli-mekanlar',
    title: 'Ankara’da bahçeli ve teraslı mekanlar',
    seoTitle: 'Ankara Bahçeli Kafe ve Teraslı Mekanlar',
    lede: 'Açık havada oturulacak bahçeli kafeler, teraslı restoran ve barlar.',
    group: 'mekan',
    topics: ['yemek', 'kahve'],
    more: explore,
    places: (p) => FOOD.has(p.category) && tagged('bahce-teras')(p),
  },
  {
    slug: 'gece-hayati',
    title: 'Ankara gece hayatı',
    seoTitle: 'Ankara Gece Hayatı: Bar, Pub ve Canlı Müzik',
    lede: 'Barlar, publar, meyhaneler, canlı müzik ve dans mekanları.',
    group: 'mekan',
    topics: ['gece'],
    popular: true,
    more: explore,
    places: (p) => p.category === 'gece-hayati',
  },
  {
    slug: 'meyhaneler',
    title: 'Ankara’da meyhaneler',
    seoTitle: 'Ankara Meyhaneleri: Fasıl, Meze ve Fix Menü',
    lede: 'Mezesi, fasılı ve canlı müziğiyle bilinen meyhaneler.',
    group: 'mekan',
    topics: ['gece', 'yemek'],
    more: { path: 'kesfet/?kategori=gece-hayati&alttur=Meyhane', label: 'Keşfet’te filtrele' },
    places: (p) => p.subcategories.includes('Meyhane'),
  },
  {
    slug: 'ankara-gece-etkinlikleri',
    title: 'Ankara’da gece etkinlikleri',
    seoTitle: 'Ankara Gece Etkinlikleri: Konser, DJ ve Dans Geceleri',
    lede: 'Kulüp ve bar konserleri, DJ geceleri, salsa ve bachata; tarih sırasıyla.',
    group: 'etkinlik',
    topics: ['gece', 'etkinlik'],
    popular: true,
    more: { path: 'etkinlik/?tur=gece', label: 'Tüm etkinlik takvimi' },
    events: isNightEvent,
  },
  {
    slug: 'fix-menu-fiyatlari',
    title: 'Ankara’da fix menü fiyatları',
    seoTitle: 'Ankara Fix Menü Fiyatları: Meyhane ve Restoranlar',
    lede: 'Kişi başı fiyatı bilinen fix menülü meyhane ve restoranlar, ucuzdan pahalıya.',
    group: 'mekan',
    topics: ['gece', 'yemek'],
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
    topics: ['gece'],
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
    topics: ['gece'],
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
    topics: ['bulusma'],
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
        topics: ['semt'],
        more: { path: `kesfet/?semt=${n.slug}`, label: 'Keşfet’te filtrele' },
        places: (p: PlaceItem) => p.neighborhood === n.slug,
      };
    });
}

/** Elle sıralanmış "en iyi" listeleri; sıra `listeler.json` içindeki sıradır. */
const RANKING_GUIDES: GuideDef[] = rankings.map((r: PlaceRanking) => {
  const rank = new Map(r.places.map((id, i) => [id, i]));
  const coffee = r.category === 'kahve';
  const params = [coffee ? 'tur=kahve' : '', r.cuisine ? `mutfak=${r.cuisine}` : ''].filter(
    Boolean,
  );
  return {
    slug: r.slug,
    title: r.title,
    seoTitle: r.seoTitle,
    lede: r.lede,
    group: 'mekan',
    topics: ['en-iyi', coffee ? 'kahve' : 'yemek'],
    more: {
      path: params.length > 0 ? `yemek/?${params.join('&')}` : 'yemek/',
      label: r.cuisine ? 'Bu türdeki bütün yerler' : 'Bütün yemek yerleri',
    },
    places: (p) => rank.has(p.id),
    sort: (a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0),
  };
});

/** Yemek sayfasındaki "en iyi" kısayolları. */
export const RANKING_LINKS = rankings.map((r: PlaceRanking) => ({
  slug: r.slug,
  label: r.label,
  kind: r.category === 'kahve' ? ('kahve' as const) : ('yemek' as const),
}));

export const GUIDES: GuideDef[] = [
  ...THEME_GUIDES,
  ...RANKING_GUIDES,
  ...buildNeighborhoodGuides(),
];
export const POPULAR_GUIDES = GUIDES.filter((g) => g.popular);
/** Ana sayfada öne çıkanlar; sıra görünüm sırasıdır. */
const FEATURED_SLUGS = [
  'bu-hafta-sonu-ankara-etkinlikleri',
  'ders-calisma-kafeleri',
  'date-mekanlari',
  'ankara-sergi-ve-atolyeler',
  'gece-hayati',
  'kahvalti-mekanlari',
];
export const FEATURED_GUIDES = FEATURED_SLUGS.flatMap((s) => GUIDES.filter((g) => g.slug === s));

/** Rehber sayfasındaki aranabilir kart. */
export function toGuideCard(guide: GuideDef, now: Date): GuideCard {
  const places = getGuidePlaces(guide);
  const count = guide.events ? getGuideEvents(guide, now).length : places.length;
  const label = GUIDE_TOPICS.find((t) => t.key === guide.topics[0])?.label ?? '';
  return {
    slug: guide.slug,
    title: guide.title,
    lede: guide.lede,
    meta: count > 0 ? `${label} · ${count} ${guide.events ? 'etkinlik' : 'mekan'}` : label,
    topics: guide.topics,
    keywords: [
      ...guide.topics.map((k) => GUIDE_TOPICS.find((t) => t.key === k)?.label ?? ''),
      ...new Set(places.flatMap((p) => p.subcategories)),
    ].join(' '),
  };
}

/** Konusu ortak rehberler; en çok ortak konu önde. */
export function relatedGuides(guide: GuideDef, limit = 6): GuideDef[] {
  const shared = (g: GuideDef): number => g.topics.filter((t) => guide.topics.includes(t)).length;
  return GUIDES.filter((g) => g.slug !== guide.slug && shared(g) > 0)
    .sort((a, b) => shared(b) - shared(a))
    .slice(0, limit);
}

/** Tek kategorili rehberde çip olacak mekan türleri; hepsinde ortak olan tür ayırt etmez. */
export function commonSubcategories(places: readonly PlaceItem[], limit = 7): string[] {
  const counts = new Map<string, number>();
  for (const p of places) {
    for (const s of p.subcategories) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, n]) => n >= 3 && n < places.length * 0.9)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([s]) => s);
}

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
