import {
  ANKARA_PROVINCE_BOUNDS,
  assignNeighborhood,
  isWithinBounds,
  type CityBounds,
} from '../core/geo.js';
import { computeOsmCompleteness, computePlaceScore } from '../core/score.js';
import { normalizeTurkish, shortHash, slugifyTurkish } from '../core/text-tr.js';
import {
  PlaceSchema,
  type Badge,
  type CategoryId,
  type MoodTag,
  type Neighborhood,
  type Place,
  type PlaceKind,
  type PriceLevel,
} from '../schemas/index.js';
import { sanitizeHttpsUrl, sanitizeText } from '../sanitize.js';
import type { Collector, CollectorContext, CollectorResult } from './base.js';

/**
 * Overpass uç noktaları. Birincil uç nokta `OVERPASS_API_URL` ortam değişkeniyle değiştirilebilir;
 * birincisi hata verirse (ör. kota/erişim reddi) sıradaki açık topluluk örneği denenir.
 * Her istek PoliteHttpClient üzerinden gider: robots.txt, hız sınırı, günlük tavan ve geri çekilme.
 */
export const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
export const OVERPASS_FALLBACK_URLS: readonly string[] = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
/** Sunucuların hepsi doluysa turlar arası bekleme; herkese açık Overpass sık sık dakikalarca doludur. */
export const OVERPASS_ROUND_WAITS_MS: readonly number[] = [60_000, 180_000];
/** Bu süreden sonra yeni tur başlamaz: akışın süre sınırına takılıp öteki veriyi de götürmesin. */
const OVERPASS_ROUNDS_DEADLINE_MS = 18 * 60_000;
const OVERPASS_ALLOWED_HOSTS = ['overpass-api.de', 'maps.mail.ru', 'overpass.private.coffee'];

/** İl sınırı (Overpass `area`) tanımları; tanımsız şehirlerde sınır kutusu kullanılır. */
export const OSM_CITY_AREAS: Record<string, { areaFilter: string; bounds: CityBounds }> = {
  ankara: {
    areaFilter: 'area["ISO3166-2"="TR-06"]["admin_level"="4"]',
    bounds: ANKARA_PROVINCE_BOUNDS,
  },
};

export type OsmQueryGroup = 'food' | 'activity' | 'sight';
export const OSM_QUERY_GROUPS: readonly OsmQueryGroup[] = ['food', 'activity', 'sight'];

function groupSelectors(group: OsmQueryGroup): string[] {
  switch (group) {
    case 'food':
      return [
        'nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|ice_cream|bar|pub|nightclub|biergarten|hookah_lounge)$"]["name"]',
        'nwr["shop"~"^(bakery|pastry|confectionery|coffee)$"]["name"]',
      ];
    case 'activity':
      return [
        'nwr["leisure"~"^(bowling_alley|escape_game|amusement_arcade|ice_rink|water_park|trampoline_park|horse_riding|golf_course|miniature_golf|fitness_centre|sports_centre|dance|sauna|swimming_area)$"]["name"]',
        'nwr["leisure"="swimming_pool"]["name"]["access"!~"^(private|no)$"]',
        'nwr["leisure"="track"]["sport"="karting"]',
        'nwr["sport"~"^(karting|paintball|laser_tag|climbing|billiards|archery|shooting|equestrian|skating|ice_skating|bowling|10pin)$"]["name"]',
        'nwr["tourism"~"^(theme_park|zoo|aquarium)$"]["name"]',
        'nwr["amenity"="public_bath"]["name"]',
        'nwr["craft"~"^(pottery|ceramic)$"]["name"]',
      ];
    case 'sight':
      return [
        'nwr["tourism"~"^(museum|gallery|viewpoint|attraction|artwork|picnic_site)$"]["name"]',
        'nwr["historic"~"^(monument|memorial|castle|fort|ruins|archaeological_site|tomb|city_gate|citywalls|bridge|aqueduct|caravanserai|building|mosque|church|manor|mansion|fountain|bath|tower|tumulus)$"]["name"]',
        'nwr["amenity"="place_of_worship"]["name"]["wikidata"]',
        'nwr["amenity"~"^(theatre|arts_centre|library|planetarium|cinema)$"]["name"]',
        'nwr["amenity"="community_centre"]["name"~"Kültür|Sanat",i]',
        'nwr["leisure"~"^(park|nature_reserve|garden)$"]["name"]',
        'nwr["natural"~"^(waterfall|cave_entrance)$"]["name"]',
      ];
  }
}

/**
 * Overpass sorgusu üretir. İl alanı (`areaFilter`) varsa ilin tamamı, yoksa sınır kutusu taranır.
 * Ağır sonuçları bölmek için `group` ile yeme-içme / aktivite / gezilecek ayrı ayrı istenir.
 */
export function buildOverpassQuery(
  bounds: CityBounds,
  group?: OsmQueryGroup,
  areaFilter?: string,
): string {
  const groups = group ? [group] : OSM_QUERY_GROUPS;
  const selectors = groups.flatMap(groupSelectors);
  const scope = areaFilter
    ? '(area.a)'
    : `(${bounds.minLat},${bounds.minLng},${bounds.maxLat},${bounds.maxLng})`;
  const header = `[out:json][timeout:180][maxsize:536870912];`;
  const areaLine = areaFilter ? `\n${areaFilter}->.a;` : '';
  const body = selectors.map((s) => `  ${s}${scope};`).join('\n');
  return `${header}${areaLine}\n(\n${body}\n);\nout center tags qt;`;
}

export const ANKARA_OVERPASS_QUERY = buildOverpassQuery(
  ANKARA_PROVINCE_BOUNDS,
  undefined,
  OSM_CITY_AREAS['ankara']?.areaFilter,
);

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  version?: number;
  generator?: string;
  elements: OverpassElement[];
}

const CUISINE_LABELS_TR: Record<string, string> = {
  kebab: 'Kebap',
  pide: 'Pide',
  lahmacun: 'Lahmacun',
  turkish: 'Türk Mutfağı',
  regional: 'Yöresel Mutfak',
  pizza: 'Pizza',
  burger: 'Burger',
  seafood: 'Balık & Deniz Ürünleri',
  fish: 'Balık',
  coffee_shop: 'Kahve',
  coffee: 'Kahve',
  tea: 'Çay',
  dessert: 'Tatlı',
  cake: 'Pastane',
  pastry: 'Pastane',
  ice_cream: 'Dondurma',
  breakfast: 'Kahvaltı',
  vegan: 'Vegan',
  vegetarian: 'Vejetaryen',
  asian: 'Asya Mutfağı',
  chinese: 'Çin Mutfağı',
  japanese: 'Japon Mutfağı',
  korean: 'Kore Mutfağı',
  indian: 'Hint Mutfağı',
  mexican: 'Meksika Mutfağı',
  sushi: 'Suşi',
  italian: 'İtalyan Mutfağı',
  steak_house: 'Et & Steak',
  meat: 'Et Lokantası',
  grill: 'Izgara',
  doner: 'Döner',
  kokorec: 'Kokoreç',
  soup: 'Çorba',
  manti: 'Mantı',
  chicken: 'Tavuk',
  sandwich: 'Sandviç',
  waffle: 'Waffle',
  baklava: 'Baklava',
  bakery: 'Fırın',
  international: 'Dünya Mutfağı',
  arab: 'Arap Mutfağı',
  syrian: 'Suriye Mutfağı',
  french: 'Fransız Mutfağı',
  greek: 'Yunan Mutfağı',
  cig_kofte: 'Çiğ Köfte',
  kofte: 'Köfte',
  meatball: 'Köfte',
};

/** İsimden alt tür çıkarımı (OSM'de mutfak etiketi çoğu kez boş). Anahtarlar normalize edilmiş. */
const NAME_KEYWORDS_FOOD: ReadonlyArray<[string, string]> = [
  ['cig kofte', 'Çiğ Köfte'],
  ['kahvalti', 'Kahvaltı'],
  ['meyhane', 'Meyhane'],
  ['ocakbasi', 'Ocakbaşı'],
  ['kebap', 'Kebap'],
  ['kebab', 'Kebap'],
  ['doner', 'Döner'],
  ['lahmacun', 'Lahmacun'],
  ['pide', 'Pide'],
  ['kofte', 'Köfte'],
  ['manti', 'Mantı'],
  ['corba', 'Çorba'],
  ['iskembe', 'Çorba'],
  ['kokorec', 'Kokoreç'],
  ['balik', 'Balık'],
  ['burger', 'Burger'],
  ['pizza', 'Pizza'],
  ['tavuk', 'Tavuk'],
  ['borek', 'Börek'],
  ['simit', 'Simit'],
  ['lokanta', 'Esnaf Lokantası'],
  ['sushi', 'Suşi'],
  ['waffle', 'Waffle'],
  ['kumpir', 'Kumpir'],
  ['baklava', 'Baklava'],
  ['kunefe', 'Künefe'],
  ['pastane', 'Pastane'],
  ['tatli', 'Tatlıcı'],
  ['dondurma', 'Dondurma'],
  ['steak', 'Et & Steak'],
  ['et lokanta', 'Et Lokantası'],
  ['kasap', 'Et Lokantası'],
];

const SPORT_LABELS_TR: Record<string, string> = {
  climbing: 'Tırmanış',
  bouldering: 'Tırmanış',
  karting: 'Karting',
  paintball: 'Paintball',
  laser_tag: 'Laser Tag',
  billiards: 'Bilardo',
  archery: 'Okçuluk',
  shooting: 'Atıcılık',
  equestrian: 'Binicilik',
  skating: 'Paten',
  ice_skating: 'Buz Pateni',
  bowling: 'Bowling',
  '10pin': 'Bowling',
  swimming: 'Havuz',
  yoga: 'Yoga',
  pilates: 'Pilates',
  boxing: 'Boks',
  martial_arts: 'Dövüş Sanatları',
  karate: 'Dövüş Sanatları',
  taekwondo: 'Dövüş Sanatları',
  judo: 'Dövüş Sanatları',
  crossfit: 'CrossFit',
  fitness: 'Spor Salonu',
  tennis: 'Tenis',
  table_tennis: 'Masa Tenisi',
  basketball: 'Basketbol',
  volleyball: 'Voleybol',
  soccer: 'Futbol',
  multi: 'Spor Merkezi',
  dance: 'Dans',
  golf: 'Golf',
  chess: 'Satranç',
};

const INSTAGRAM_HANDLE_RE = /^[A-Za-z0-9._]{1,30}$/;

function parseInstagramUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = sanitizeText(raw, 180).replace(/^@/, '');
  if (!cleaned) return undefined;
  if (INSTAGRAM_HANDLE_RE.test(cleaned)) {
    return sanitizeHttpsUrl(`https://www.instagram.com/${cleaned}`, ['instagram.com']) ?? undefined;
  }
  return sanitizeHttpsUrl(cleaned, ['instagram.com']) ?? undefined;
}

interface Classified {
  kind: PlaceKind;
  category: CategoryId;
  subcategories: string[];
  priceLevel: PriceLevel;
}

function uniq(list: readonly string[], max = 5): string[] {
  return [...new Set(list.filter((s) => s.length > 0))].slice(0, max);
}

function nameKeywordLabels(normName: string, table: ReadonlyArray<[string, string]>): string[] {
  const out: string[] = [];
  for (const [kw, label] of table) {
    if (normName.includes(kw)) out.push(label);
  }
  return out;
}

function sportLabels(sport: string): string[] {
  return sport
    .split(/[;,]/)
    .map((s) => s.trim().toLowerCase())
    .map((s) => SPORT_LABELS_TR[s] ?? '')
    .filter(Boolean);
}

function looksLikeVr(normName: string): boolean {
  return /\bvr\b/.test(normName) || normName.includes('sanal gerceklik');
}

/**
 * OSM etiketlerini Ubigo kategorisine eşler. Sıra önemlidir: yeme-içme > aktivite > gezilecek.
 * Tanınmayan öğeler `null` döner ve atlanır.
 */
export function classifyOsmTags(tags: Record<string, string | undefined>): Classified | null {
  const pick = (key: string): string =>
    (tags[key] ?? tags[`disused:${key}`] ?? tags[`was:${key}`] ?? '').toLowerCase();
  const amenity = pick('amenity');
  const leisure = pick('leisure');
  const tourism = (tags['tourism'] ?? '').toLowerCase();
  const historic = (tags['historic'] ?? '').toLowerCase();
  const shop = pick('shop');
  const craft = (tags['craft'] ?? '').toLowerCase();
  const sport = (tags['sport'] ?? '').toLowerCase();
  const natural = (tags['natural'] ?? '').toLowerCase();
  const normName = normalizeTurkish(tags['name:tr'] ?? tags['name'] ?? '');
  const isFree = tags['fee']?.toLowerCase() === 'no';

  const cuisineParts = (tags['cuisine'] ?? '')
    .split(/[;,]/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)
    .map((c) => CUISINE_LABELS_TR[c] ?? '')
    .filter((c) => c.length > 0);

  // --- Yeme-içme ---
  if (amenity === 'hookah_lounge' || (amenity === 'cafe' && normName.includes('nargile'))) {
    return {
      kind: 'place',
      category: 'gece-hayati',
      subcategories: ['Nargile Kafe'],
      priceLevel: 2,
    };
  }

  if (amenity === 'cafe' || shop === 'coffee') {
    const subs: string[] = [];
    if (normName.includes('cay bahce')) subs.push('Çay Bahçesi');
    if (normName.includes('kitap')) subs.push('Kitap Kafe');
    if (normName.includes('oyun') || normName.includes('board')) subs.push('Kutu Oyunu Kafe');
    subs.push(...nameKeywordLabels(normName, NAME_KEYWORDS_FOOD).filter((l) => l === 'Kahvaltı'));
    subs.push(...cuisineParts);
    if (subs.length === 0) subs.push('Kafe');
    if (!subs.includes('Kahve')) subs.push('Kahve');
    return { kind: 'place', category: 'kahve', subcategories: uniq(subs), priceLevel: 2 };
  }

  if (
    amenity === 'bar' ||
    amenity === 'pub' ||
    amenity === 'nightclub' ||
    amenity === 'biergarten'
  ) {
    const sub =
      amenity === 'pub'
        ? 'Pub'
        : amenity === 'nightclub'
          ? 'Gece Kulübü'
          : amenity === 'biergarten'
            ? 'Bira Bahçesi'
            : 'Bar';
    return {
      kind: 'place',
      category: 'gece-hayati',
      subcategories: uniq([sub, ...cuisineParts]),
      priceLevel: 3,
    };
  }

  if (
    amenity === 'restaurant' ||
    amenity === 'fast_food' ||
    amenity === 'food_court' ||
    amenity === 'ice_cream' ||
    shop === 'bakery' ||
    shop === 'pastry' ||
    shop === 'confectionery'
  ) {
    const fromName = nameKeywordLabels(normName, NAME_KEYWORDS_FOOD);
    let defaultSub = 'Restoran';
    let price: PriceLevel = 2;
    if (amenity === 'fast_food') {
      defaultSub = 'Hızlı Lezzet';
      price = 1;
    } else if (amenity === 'food_court') {
      defaultSub = 'Yemek Alanı';
      price = 1;
    } else if (amenity === 'ice_cream') {
      defaultSub = 'Dondurma';
      price = 1;
    } else if (shop === 'bakery') {
      defaultSub = normName.includes('pasta') ? 'Pastane' : 'Fırın';
      price = 1;
    } else if (shop === 'pastry') {
      defaultSub = 'Pastane';
      price = 1;
    } else if (shop === 'confectionery') {
      defaultSub = 'Tatlıcı';
      price = 1;
    }
    const subs = uniq([...cuisineParts, ...fromName, defaultSub]);
    return { kind: 'place', category: 'yemek', subcategories: subs, priceLevel: price };
  }

  if (amenity === 'cinema') {
    return { kind: 'place', category: 'sinema', subcategories: ['Sinema Salonu'], priceLevel: 2 };
  }

  // --- Aktivite ---
  const sportSubs = sportLabels(sport);
  const activitySub = ((): string | null => {
    if (looksLikeVr(normName) && (leisure === 'amusement_arcade' || leisure === 'sports_centre')) {
      return 'Sanal Gerçeklik (VR)';
    }
    switch (leisure) {
      case 'bowling_alley':
        return 'Bowling';
      case 'escape_game':
        return 'Kaçış Odası';
      case 'amusement_arcade':
        return 'Oyun Salonu';
      case 'ice_rink':
        return 'Buz Pateni';
      case 'water_park':
        return 'Su Parkı';
      case 'trampoline_park':
        return 'Trambolin Park';
      case 'horse_riding':
        return 'Binicilik';
      case 'golf_course':
        return 'Golf';
      case 'miniature_golf':
        return 'Mini Golf';
      case 'dance':
        return 'Dans Okulu';
      case 'sauna':
        return 'Sauna & Spa';
      case 'swimming_pool':
      case 'swimming_area':
        return 'Havuz';
      case 'fitness_centre':
        return sportSubs.find((s) => s !== 'Spor Salonu') ?? 'Spor Salonu';
      case 'sports_centre':
        return sportSubs[0] ?? 'Spor Merkezi';
      case 'track':
        return sport.includes('karting') ? 'Karting' : null;
      default:
        break;
    }
    if (tourism === 'theme_park') return 'Lunapark & Tema Park';
    if (tourism === 'zoo') return 'Hayvanat Bahçesi';
    if (tourism === 'aquarium') return 'Akvaryum';
    if (amenity === 'public_bath') return 'Hamam';
    if (craft === 'pottery' || craft === 'ceramic') return 'Seramik Atölyesi';
    const sportOnly = sportSubs.find((s) =>
      [
        'Tırmanış',
        'Karting',
        'Paintball',
        'Laser Tag',
        'Bilardo',
        'Okçuluk',
        'Atıcılık',
        'Binicilik',
        'Paten',
        'Buz Pateni',
        'Bowling',
      ].includes(s),
    );
    return sportOnly ?? null;
  })();

  if (activitySub) {
    const extra = sportSubs.filter((s) => s !== activitySub).slice(0, 2);
    const price: PriceLevel =
      isFree || activitySub === 'Spor Merkezi' ? 1 : activitySub === 'Golf' ? 3 : 2;
    return {
      kind: 'activity',
      category: 'aktivite',
      subcategories: uniq([activitySub, ...extra]),
      priceLevel: price,
    };
  }

  // --- Gezilecek ---
  const sightSub = ((): string | null => {
    if (tourism === 'museum') return 'Müze';
    if (amenity === 'planetarium') return 'Planetaryum';
    switch (historic) {
      case 'castle':
      case 'fort':
      case 'citywalls':
      case 'city_gate':
        return 'Tarihi Kale & Sur';
      case 'archaeological_site':
        return 'Antik Kent & Arkeoloji';
      case 'ruins':
        return 'Tarihi Kalıntı';
      case 'tumulus':
        return 'Antik Tümülüs';
      case 'tomb':
        return 'Tarihi Türbe';
      case 'bridge':
        return 'Tarihi Köprü';
      case 'aqueduct':
        return 'Tarihi Su Kemeri';
      case 'caravanserai':
        return 'Tarihi Han & Kervansaray';
      case 'mosque':
        return 'Tarihi Cami';
      case 'church':
        return 'Tarihi Kilise';
      case 'fountain':
        return 'Tarihi Çeşme';
      case 'bath':
        return 'Tarihi Hamam';
      case 'tower':
        return 'Tarihi Kule';
      case 'building':
      case 'manor':
      case 'mansion':
        return 'Tarihi Yapı';
      case 'monument':
        return 'Anıt';
      case 'memorial':
        return 'Anıt & Hatıra';
      default:
        break;
    }
    if (amenity === 'place_of_worship') {
      const religion = (tags['religion'] ?? '').toLowerCase();
      if (religion === 'christian') return 'Tarihi Kilise';
      if (religion === 'jewish') return 'Tarihi Sinagog';
      return 'Tarihi Cami';
    }
    if (tourism === 'gallery') return 'Sanat Galerisi';
    if (amenity === 'theatre') return 'Tiyatro Sahnesi';
    if (amenity === 'arts_centre') return 'Sanat Merkezi';
    if (amenity === 'community_centre') return 'Kültür Merkezi';
    if (amenity === 'library') return 'Kütüphane';
    if (tourism === 'viewpoint') return 'Seyir Noktası';
    if (tourism === 'artwork') return 'Heykel & Sanat Eseri';
    if (leisure === 'nature_reserve') return 'Tabiat Parkı';
    if (leisure === 'garden') {
      return (tags['garden:type'] ?? '').toLowerCase() === 'botanical'
        ? 'Botanik Bahçesi'
        : 'Bahçe';
    }
    if (leisure === 'park') return 'Park';
    if (tourism === 'picnic_site') return 'Mesire Alanı';
    if (natural === 'waterfall') return 'Şelale';
    if (natural === 'cave_entrance') return 'Mağara';
    if (tourism === 'attraction') return 'Gezilecek Yer';
    return null;
  })();

  if (sightSub) {
    const subs = [sightSub];
    if (tourism === 'viewpoint' || sightSub === 'Seyir Noktası') subs.push('Manzara');
    if (tags['heritage'] || tags['wikidata']) {
      if (!sightSub.startsWith('Tarihi') && historic) subs.push('Tarihi Yapı');
    }
    const freeLike =
      isFree ||
      [
        'Park',
        'Seyir Noktası',
        'Anıt',
        'Anıt & Hatıra',
        'Heykel & Sanat Eseri',
        'Tarihi Cami',
        'Mesire Alanı',
        'Tarihi Çeşme',
        'Bahçe',
        'Kütüphane',
      ].includes(sightSub);
    return {
      kind: 'sight',
      category: 'gezilecek',
      subcategories: uniq(subs),
      priceLevel: freeLike ? 1 : 2,
    };
  }

  return null;
}

function isClosedOsmElement(tags: Record<string, string | undefined>): boolean {
  if (tags['closed']?.toLowerCase() === 'yes') return true;
  return Object.keys(tags).some(
    (k) => k.startsWith('disused:') || k.startsWith('abandoned:') || k.startsWith('was:'),
  );
}

function buildAddress(
  tags: Record<string, string | undefined>,
  neighborhoodLabel: string,
  district: string,
  cityName = 'Ankara',
): string {
  const full = tags['addr:full'] ? sanitizeText(tags['addr:full'], 180) : '';
  if (full.length >= 6) return full;

  const street = tags['addr:street'] ? sanitizeText(tags['addr:street'], 100) : '';
  const house = tags['addr:housenumber'] ? sanitizeText(tags['addr:housenumber'], 20) : '';
  const suburb =
    tags['addr:suburb'] || tags['addr:quarter']
      ? sanitizeText(tags['addr:suburb'] ?? tags['addr:quarter'] ?? '', 60)
      : neighborhoodLabel;

  if (street) {
    const numPart = house ? ` No:${house}` : '';
    return sanitizeText(`${street}${numPart}, ${suburb}, ${district}/${cityName}`, 220);
  }

  return sanitizeText(`${suburb}, ${district}/${cityName}`, 220);
}

function deriveOsmTagsAndFeatures(
  rawTags: Record<string, string | undefined>,
  openingHours: string | undefined,
  classified: Classified,
): {
  tags: MoodTag[];
  badges: Badge[];
  features: Place['features'];
} {
  const { category, subcategories } = classified;
  const moodTags = new Set<MoodTag>();
  const badges = new Set<Badge>();
  const features: Place['features'] = {};

  if (rawTags['outdoor_seating']?.toLowerCase() === 'yes') {
    features.outdoor = true;
    moodTags.add('bahce-teras');
  }
  const internet = rawTags['internet_access']?.toLowerCase();
  if (internet === 'wlan' || internet === 'yes') {
    features.wifi = true;
    if (category === 'kahve') features.workFriendly = true;
  }
  if (rawTags['dog']?.toLowerCase() === 'yes' || rawTags['pets']?.toLowerCase() === 'yes') {
    features.pets = true;
    moodTags.add('evcil-hayvan');
  }
  if (rawTags['parking'] && rawTags['parking'].toLowerCase() !== 'no') {
    features.parking = true;
    moodTags.add('otopark');
  }
  if (rawTags['live_music']?.toLowerCase() === 'yes') {
    moodTags.add('canli-muzik');
  }
  if (rawTags['fee']?.toLowerCase() === 'no') {
    badges.add('ucretsiz');
  }
  if (rawTags['alcohol']?.toLowerCase() === 'no') {
    moodTags.add('alkolsuz');
  }
  if (category === 'gece-hayati' && !subcategories.includes('Nargile Kafe')) {
    features.alcohol = true;
    moodTags.add('alkollu');
  }
  if (openingHours && /(24\/7|00:|01:|02:|03:|04:)/.test(openingHours)) {
    features.lateNight = true;
    moodTags.add('gece-acik');
  }
  if (category === 'yemek' || category === 'kahve') {
    moodTags.add('grup-uygun');
  }
  if (classified.priceLevel === 1 && (category === 'yemek' || category === 'kahve')) {
    moodTags.add('ekonomik');
  }
  if (subcategories.includes('Manzara')) {
    moodTags.add('manzarali');
  }
  const indoorActivity = [
    'Bowling',
    'Kaçış Odası',
    'Oyun Salonu',
    'Sanal Gerçeklik (VR)',
    'Buz Pateni',
    'Tırmanış',
    'Bilardo',
    'Seramik Atölyesi',
    'Müze',
    'Sanat Galerisi',
    'Kütüphane',
    'Planetaryum',
    'Akvaryum',
    'Sanat Merkezi',
    'Kültür Merkezi',
    'Tiyatro Sahnesi',
  ];
  if (subcategories.some((s) => indoorActivity.includes(s))) {
    moodTags.add('yagmurlu-gun');
  }
  if (
    subcategories.some((s) =>
      [
        'Hayvanat Bahçesi',
        'Lunapark & Tema Park',
        'Su Parkı',
        'Trambolin Park',
        'Akvaryum',
        'Park',
        'Mesire Alanı',
      ].includes(s),
    )
  ) {
    features.kids = true;
    moodTags.add('aile-dostu');
  }
  if (category === 'aktivite') moodTags.add('grup-uygun');

  return {
    tags: [...moodTags].slice(0, 16),
    badges: [...badges].slice(0, 5),
    features,
  };
}

/** Alt türe göre kısa, kendi cümlemizle özet üretir (OSM'de serbest metin kullanılmaz). */
function buildSummary(classified: Classified, neighborhoodName: string, outdoor: boolean): string {
  const [main, second] = classified.subcategories;
  const label = second && second !== 'Kahve' ? `${main}, ${second}` : (main ?? 'Mekan');
  const lead =
    classified.category === 'gezilecek'
      ? `${neighborhoodName} çevresinde ${label.toLocaleLowerCase('tr-TR')} türünde bir durak.`
      : classified.category === 'aktivite'
        ? `${neighborhoodName} çevresinde ${label.toLocaleLowerCase('tr-TR')} için bir adres.`
        : `${neighborhoodName} çevresinde ${label.toLocaleLowerCase('tr-TR')} seçeneği.`;
  return sanitizeText(`${lead}${outdoor ? ' Açık oturma alanı var.' : ''}`, 240);
}

export interface NormalizeOsmContext {
  city?: string;
  cityName?: string;
  bounds?: CityBounds;
}

/**
 * Tek bir Overpass öğesini katı temizlikten geçirip şemaya uygun Ubigo `Place` kaydına çevirir.
 * Güvenli ad, il sınırı, tanınan kategori veya şema koşulu sağlanmazsa `null` döner.
 */
export function normalizeOsmElement(
  el: OverpassElement,
  neighborhoods: readonly Neighborhood[],
  nowIso: string,
  cityContext: NormalizeOsmContext = {},
): Place | null {
  const citySlug = cityContext.city ?? 'ankara';
  const cityName = cityContext.cityName ?? 'Ankara';
  const bounds = cityContext.bounds ?? OSM_CITY_AREAS[citySlug]?.bounds ?? ANKARA_PROVINCE_BOUNDS;
  const rawTags = el.tags ?? {};
  const rawName = rawTags['name:tr'] ?? rawTags['name'] ?? '';
  const name = sanitizeText(rawName, 140);
  if (name.length < 2) return null;

  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat === undefined || lng === undefined) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!isWithinBounds({ lat, lng }, bounds)) return null;
  if (!['node', 'way', 'relation'].includes(el.type) || !Number.isInteger(el.id)) return null;

  const classified = classifyOsmTags(rawTags);
  if (!classified) return null;

  // Yalnız mahalle düzeyindeki ipuçları kullanılır; ilçe adı (addr:district) geniş bir alanı
  // kapsadığı için en yakın semt merkezine göre atama daha doğrudur.
  const neighborhood = assignNeighborhood({ lat, lng }, neighborhoods, [
    rawTags['addr:suburb'],
    rawTags['addr:quarter'],
  ]);

  const rawHours = rawTags['opening_hours'] ? sanitizeText(rawTags['opening_hours'], 180) : '';
  const openingHours = rawHours.length >= 4 ? rawHours : undefined;

  const rawWebsite = rawTags['contact:website'] ?? rawTags['website'] ?? '';
  const website = rawWebsite ? (sanitizeHttpsUrl(rawWebsite) ?? undefined) : undefined;
  const instagram = parseInstagramUrl(rawTags['contact:instagram'] ?? rawTags['instagram']);

  const { tags, badges, features } = deriveOsmTagsAndFeatures(rawTags, openingHours, classified);

  const externalId = `${el.type}/${el.id}`;
  const baseSlug = slugifyTurkish(name, 88) || 'mekan';
  const id = `${baseSlug}-${shortHash(`osm:${externalId}`, 6)}`;
  const status = isClosedOsmElement(rawTags) ? 'closed' : 'active';

  const osmCompleteness = computeOsmCompleteness(rawTags);
  const nowDate = new Date(nowIso);
  const score = computePlaceScore({
    osmCompleteness,
    verified: false,
    status,
    sourceCount: 1,
    firstSeen: nowIso,
    lastSeen: nowIso,
    now: Number.isNaN(nowDate.getTime()) ? new Date() : nowDate,
  });

  const address = buildAddress(rawTags, neighborhood.name, neighborhood.district, cityName);
  const summary = buildSummary(classified, neighborhood.name, features.outdoor === true);

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  const osmUrl = `https://www.openstreetmap.org/${el.type}/${el.id}`;

  const parsed = PlaceSchema.safeParse({
    id,
    city: citySlug,
    kind: classified.kind,
    name,
    slug: id,
    category: classified.category,
    subcategories: classified.subcategories,
    summary,
    district: neighborhood.district,
    neighborhood: neighborhood.slug,
    neighborhoodLabel: neighborhood.name,
    address,
    geo: { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
    priceLevel: classified.priceLevel,
    ...(openingHours ? { openingHours } : {}),
    score,
    badges,
    tags,
    features,
    verified: false,
    firstSeen: nowIso,
    lastSeen: nowIso,
    updatedAt: nowIso,
    status,
    sources: [
      {
        source: 'osm-overpass',
        externalId,
        url: osmUrl,
        fetchedAt: nowIso,
      },
    ],
    links: {
      googleMaps: googleMapsUrl,
      ...(website ? { website } : {}),
      ...(instagram ? { instagram } : {}),
    },
  });

  return parsed.success ? parsed.data : null;
}

export interface OsmCollectorOptions {
  endpointUrl?: string;
  fallbackUrls?: readonly string[];
  /** Tek bir özel sorgu (testler için). Verilirse grup bölmesi yapılmaz. */
  query?: string;
  bounds?: CityBounds;
  /** Overpass `area` süzgeci; verilmezse şehir için `OSM_CITY_AREAS` kullanılır. */
  areaFilter?: string;
  cityName?: string;
  fixtureData?: OverpassResponse;
  timeoutMs?: number;
  roundWaitsMs?: readonly number[];
  sleepFn?: (ms: number) => Promise<void>;
}

function resolveEndpoints(options: OsmCollectorOptions): string[] {
  const envUrl = typeof process !== 'undefined' ? process.env['OVERPASS_API_URL'] : undefined;
  const primary = options.endpointUrl ?? envUrl ?? OVERPASS_API_URL;
  const list = [primary, ...(options.fallbackUrls ?? OVERPASS_FALLBACK_URLS)];
  return [...new Set(list)].filter((u) => sanitizeHttpsUrl(u) !== null);
}

export function createOsmOverpassCollector(options: OsmCollectorOptions = {}): Collector<Place> {
  const endpoints = resolveEndpoints(options);
  const allowedHosts = [
    ...new Set([
      ...OVERPASS_ALLOWED_HOSTS,
      ...endpoints.map((u) => new URL(u).hostname.toLowerCase()),
    ]),
  ];

  return {
    name: 'osm-overpass',
    kind: 'places',
    sourceUrl: endpoints[0] ?? OVERPASS_API_URL,
    license: 'ODbL (OpenStreetMap contributors)',
    rateLimitPerDay: 24,
    minDelayMs: 2000,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<Place>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];
      const cityArea = OSM_CITY_AREAS[ctx.city];
      const bounds = options.bounds ?? cityArea?.bounds ?? ANKARA_PROVINCE_BOUNDS;
      const areaFilter = options.areaFilter ?? cityArea?.areaFilter;

      const elements: OverpassElement[] = [];
      if (options.fixtureData) {
        elements.push(
          ...(Array.isArray(options.fixtureData.elements) ? options.fixtureData.elements : []),
        );
      } else {
        const queries = options.query
          ? [options.query]
          : OSM_QUERY_GROUPS.map((g) => buildOverpassQuery(bounds, g, areaFilter));

        const roundWaits = options.roundWaitsMs ?? OVERPASS_ROUND_WAITS_MS;
        const sleep =
          options.sleepFn ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
        const startedAt = Date.now();

        for (const query of queries) {
          let lastError = '';
          let ok = false;
          for (let round = 0; round <= roundWaits.length && !ok; round += 1) {
            if (round > 0) {
              if (Date.now() - startedAt > OVERPASS_ROUNDS_DEADLINE_MS) break;
              await sleep(roundWaits[round - 1] ?? 0);
            }
            for (const endpointUrl of endpoints) {
              try {
                const body = new URLSearchParams({ data: query }).toString();
                const res = await ctx.http.requestJson<OverpassResponse>(endpointUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                  body,
                  allowedHosts,
                  timeoutMs: options.timeoutMs ?? 240_000,
                });
                const list = res.data?.elements;
                if (!Array.isArray(list)) {
                  throw new Error('Overpass yanıtında "elements" dizisi yok.');
                }
                elements.push(...list);
                ok = true;
                break;
              } catch (err: unknown) {
                lastError = err instanceof Error ? err.message : String(err);
                warnings.push(`Overpass uç noktası başarısız (${new URL(endpointUrl).hostname}).`);
              }
            }
          }
          if (!ok) {
            // Kısmi veriyle tam anlık görüntü sayılmaz: yaşam döngüsü yanlış "kayıp" üretmesin.
            return {
              source: 'osm-overpass',
              status: 'error',
              fetchedAt,
              items: [],
              rawCount: elements.length,
              skippedCount: 0,
              warnings,
              error: lastError || 'Overpass sorgusu başarısız.',
            };
          }
        }
      }

      const items: Place[] = [];
      const seen = new Set<string>();
      let skippedCount = 0;

      for (const el of elements) {
        const key = `${el.type}/${el.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const normalized = normalizeOsmElement(el, ctx.neighborhoods, fetchedAt, {
          city: ctx.city,
          bounds,
          ...(options.cityName ? { cityName: options.cityName } : {}),
        });
        if (normalized) {
          items.push(normalized);
        } else {
          skippedCount += 1;
          if (warnings.length < 25) {
            warnings.push(`Atlanan OSM öğesi: ${key}`);
          }
        }
      }

      return {
        source: 'osm-overpass',
        status: 'ok',
        fetchedAt,
        items,
        rawCount: seen.size,
        skippedCount,
        warnings,
      };
    },
  };
}
