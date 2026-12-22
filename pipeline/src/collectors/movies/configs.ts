import { normalizeTurkish } from '../../core/text-tr.js';

export interface AnkaraCinemaHall {
  readonly cinemaId: string;
  readonly name: string;
  readonly district: string;
  readonly neighborhood: string;
  readonly placeId?: string;
  readonly isIndependent: boolean;
  readonly aliases: readonly string[];
  readonly website: string;
}

export type MovieSourceFormat = 'jsonld' | 'next-seances' | 'kult-takvim';

export interface MovieSourceConfig {
  readonly name: string;
  readonly tier: 1 | 2;
  readonly sourceUrl: string;
  readonly cityUrls?: Readonly<Record<string, string>>;
  readonly cities?: readonly string[];
  readonly allowedHosts: readonly string[];
  readonly disallowedPathPrefixes?: readonly string[];
  readonly license: string;
  readonly rateLimitPerDay: number;
  readonly minDelayMs: number;
  readonly isIndependentDefault: boolean;
  readonly expectedPeriodHours: number;
  /** Sayfa biçimi; varsayılan JSON-LD + `data-movie` HTML kartları. */
  readonly format?: MovieSourceFormat;
  /** Aynı biçimde okunacak ek sayfalar (ör. ikinci salon). */
  readonly extraUrls?: readonly string[];
  /** Liste sayfasından izlenecek detay bağlantılarının yol deseni (RegExp kaynağı). */
  readonly detailLinkPattern?: string;
  readonly maxDetailPages?: number;
  /** Şehirde en az bir seansı olmayan filmleri atar (ulusal dağıtımcı sayfaları için). */
  readonly requireCityShowtimes?: boolean;
  /** Bu kaynak okunamadığında aynı salonların seansını veren kaynak. */
  readonly backup?: { readonly source: string; readonly cinemaIds: readonly string[] };
  /** Kaynağın özet metni saklansın mı? Telif nedeniyle varsayılan: hayır. */
  readonly keepOverview?: boolean;
}

export const DISALLOWED_CINEMA_HOSTS = ['biletix.com', 'passo.com.tr'] as const;
export const DISALLOWED_CINEMA_PATH_PREFIXES = ['/kino/', '/tr-tr/kino/', '/en-tr/kino/'] as const;

export const TMDB_EXPECTED_PERIOD_HOURS = 24;

const PARIBU_WEBSITE = 'https://www.paribucineverse.com/';

function paribuHall(
  slug: string,
  name: string,
  district: string,
  neighborhood: string,
  aliases: readonly string[],
): AnkaraCinemaHall {
  return {
    cinemaId: `paribu-cineverse-${slug}`,
    name,
    district,
    neighborhood,
    isIndependent: false,
    aliases,
    website: PARIBU_WEBSITE,
  };
}

/**
 * Seans eşleştirmesi için Ankara salon takma adları. Tam salon rehberi veri olarak
 * `data/ankara/movies/halls.json` içinde tutulur; burada yalnızca ad eşleştirmesi vardır.
 * Sıra önemlidir: daha özel takma adlar önce gelir.
 */
export const ANKARA_CINEMA_HALLS: readonly AnkaraCinemaHall[] = [
  {
    cinemaId: 'buyulu-fener-sinemasi-kizilay',
    name: 'Büyülü Fener Kızılay Sineması',
    district: 'Çankaya',
    neighborhood: 'kizilay',
    placeId: 'buyulu-fener-sinemasi-kizilay',
    isIndependent: true,
    aliases: ['buyulu fener kizilay', 'buyulu fener sinemasi kizilay', 'buyulu fener hatay'],
    website: 'https://www.buyulufener.com.tr/',
  },
  {
    cinemaId: 'buyulu-fener-bahcelievler',
    name: 'Büyülü Fener Bahçelievler Sineması',
    district: 'Çankaya',
    neighborhood: 'bahcelievler',
    isIndependent: true,
    aliases: ['buyulu fener bahcelievler', 'buyulu fener sinemasi bahcelievler'],
    website: 'https://www.buyulufener.com.tr/',
  },
  {
    cinemaId: 'kult-teras',
    name: 'Kült Teras',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    isIndependent: true,
    aliases: ['kult teras'],
    website: 'https://www.kultkavaklidere.org/',
  },
  {
    cinemaId: 'kizilirmak-sinemasi',
    name: 'Kült Kavaklıdere Sineması',
    district: 'Çankaya',
    neighborhood: 'tunali-kavaklidere',
    placeId: 'kizilirmak-sinemasi',
    isIndependent: true,
    aliases: ['kult kavaklidere', 'kavaklidere sinemasi', 'kizilirmak sinemasi', 'kizilirmak'],
    website: 'https://www.kultkavaklidere.org/',
  },
  paribuHall('ankamall', 'Paribu Cineverse ANKAmall', 'Yenimahalle', 'ulus', [
    'cineverse ankamall',
    'ankamall',
  ]),
  paribuHall('panora', 'Paribu Cineverse Panora', 'Çankaya', 'oran', [
    'cineverse panora',
    'panora',
  ]),
  paribuHall('armada', 'Paribu Cineverse Armada', 'Yenimahalle', 'balgat', [
    'cineverse armada',
    'armada',
  ]),
  paribuHall('cepa', 'Paribu Cineverse Cepa', 'Çankaya', 'balgat', ['cineverse cepa']),
  paribuHall('atakule', 'Paribu Cineverse Atakule', 'Çankaya', 'tunus-bestekar', [
    'cineverse atakule',
    'atakule',
  ]),
  paribuHall('antares', 'Paribu Cineverse Antares AVM', 'Keçiören', 'ulus', [
    'cineverse antares',
    'antares',
  ]),
  paribuHall('atlantis', 'Paribu Cineverse Atlantis Batıkent', 'Yenimahalle', 'batikent', [
    'cineverse atlantis',
  ]),
  paribuHall('metromall', 'Paribu Cineverse Metromall', 'Etimesgut', 'etimesgut', [
    'cineverse metromall',
    'metromall',
  ]),
  paribuHall('podium-ankara', 'Paribu Cineverse Podium Ankara', 'Yenimahalle', 'batikent', [
    'cineverse podium',
    'podium ankara',
  ]),
  {
    cinemaId: 'cinemapink-365',
    name: 'Cinemapink 365 AVM',
    district: 'Çankaya',
    neighborhood: 'ayranci',
    isIndependent: false,
    aliases: ['cinemapink 365', 'cinema pink 365', '365 avm'],
    website: 'https://www.cinemapinkbymaximum.com.tr/',
  },
  {
    cinemaId: 'cinemapink-forum-ankara',
    name: 'Cinemapink Forum Ankara',
    district: 'Altındağ',
    neighborhood: 'ulus',
    isIndependent: false,
    aliases: ['forum cinemapink', 'cinemapink forum', 'forum cinema pink'],
    website: 'https://www.cinemapinkbymaximum.com.tr/',
  },
  {
    cinemaId: 'arcadium-umitkoy',
    name: 'Arcadium Sineması',
    district: 'Çankaya',
    neighborhood: 'cayyolu-umitkoy',
    isIndependent: false,
    aliases: ['arcadium'],
    website: 'https://www.beyazperde.com/sinemalar/sinema-T0026/',
  },
  {
    cinemaId: 'world-cinezone-gordion',
    name: 'WorldCineZone Gordion AVM',
    district: 'Çankaya',
    neighborhood: 'cayyolu-umitkoy',
    isIndependent: false,
    aliases: ['gordion', 'world cinezone'],
    website: 'https://www.worldcinezone.com.tr/',
  },
  {
    cinemaId: 'acity-cinevizyon',
    name: 'A City Cinevizyon',
    district: 'Yenimahalle',
    neighborhood: 'demetevler',
    isIndependent: false,
    aliases: ['acity cinevizyon', 'a city cinevizyon'],
    website: 'https://www.cinevizyonsinemalari.com/',
  },
  {
    cinemaId: 'bilkent-cinederin',
    name: 'Bilkent Center Cinevizyon',
    district: 'Çankaya',
    neighborhood: 'bilkent',
    isIndependent: false,
    aliases: ['bilkent cinevizyon', 'bilkent center cinevizyon'],
    website: 'https://www.cinevizyonsinemalari.com/',
  },
  {
    cinemaId: 'optimum-avsar',
    name: 'Avşar Optimum',
    district: 'Etimesgut',
    neighborhood: 'eryaman',
    isIndependent: false,
    aliases: ['optimum avsar', 'avsar optimum'],
    website: 'https://www.avsarsinema.com.tr/sinemalar/ankara-optimum-avsar',
  },
  {
    cinemaId: 'polatli-d-vizyon',
    name: 'D Vizyon Kartaltepe AVM',
    district: 'Polatlı',
    neighborhood: 'polatli',
    isIndependent: false,
    aliases: ['d vizyon', 'kartaltepe'],
    website: 'https://biletinial.com/tr-tr/mekan/d-vizyon-sinemasi',
  },
  {
    cinemaId: 'kalecik-belediye-sinemasi',
    name: 'Kalecik Belediye Sineması',
    district: 'Kalecik',
    neighborhood: 'kalecik',
    isIndependent: false,
    aliases: ['kalecik'],
    website: 'https://biletinial.com/tr-tr/mekan/kalecik-belediye-sinemasi',
  },
  {
    cinemaId: 'prestige-kentpark',
    name: 'Prestige Kentpark',
    district: 'Çankaya',
    neighborhood: 'sogutozu',
    isIndependent: false,
    aliases: ['kentpark prestige', 'prestige kentpark'],
    website: 'https://biletinial.com/tr-tr/mekan/ankara-kentpark-prestige',
  },
  {
    cinemaId: 'prestige-subayevleri-vega',
    name: 'Prestige Subayevleri Vega AVM',
    district: 'Keçiören',
    neighborhood: 'kecioren',
    isIndependent: false,
    aliases: ['subayevleri prestige', 'prestige subayevleri'],
    website: 'https://biletinial.com/tr-tr/mekan/subayevleri-prestige',
  },
  {
    cinemaId: 'prestige-nata-vega',
    name: 'Prestige Nata Vega (Anatolium AVM)',
    district: 'Mamak',
    neighborhood: 'mamak',
    isIndependent: false,
    aliases: ['nata vega prestige', 'natavega prestige', 'prestige nata vega'],
    website: 'https://biletinial.com/tr-tr/mekan/ankara-natavega-prestige',
  },
  {
    cinemaId: 'cinemarine-taurus',
    name: 'Cinemarine Taurus',
    district: 'Çankaya',
    neighborhood: 'balgat',
    isIndependent: false,
    aliases: ['cinemarine taurus', 'taurus cinemarine'],
    website: 'https://www.biletiva.com/place/TAURUS_CINEMARINE',
  },
  {
    cinemaId: 'beypazari-cankara-sinemasi',
    name: 'Beypazarı Cankara Sineması',
    district: 'Beypazarı',
    neighborhood: 'beypazari',
    isIndependent: false,
    aliases: ['cankara sinemasi'],
    website: 'https://www.biletiva.com/place/BEYPAZARI_BELEDIYESI_CANKARA_SINEMASI',
  },
  {
    cinemaId: 'cinefora-kecioren',
    name: 'Cinefora Keçiören',
    district: 'Keçiören',
    neighborhood: 'kecioren',
    isIndependent: false,
    aliases: ['cinefora', 'kecioren cinefora'],
    website: 'https://cinefora.com.tr/',
  },
];

export const MOVIE_SOURCE_CONFIGS: readonly MovieSourceConfig[] = [
  {
    // Dağıtımcı: film sayfalarında Movie + ScreeningEvent JSON-LD (robots: /admin, /api hariç izinli).
    name: 'baskasinema',
    tier: 1,
    sourceUrl: 'https://www.baskasinema.com/filmler?tab=vizyonda',
    allowedHosts: ['baskasinema.com', 'biletinial.com', 'biletiva.com', 'paribucineverse.com'],
    disallowedPathPrefixes: [...DISALLOWED_CINEMA_PATH_PREFIXES, '/api', '/admin'],
    license: 'Başka Sinema kamuya açık film & seans JSON-LD (yalnızca olgusal alanlar)',
    rateLimitPerDay: 40,
    minDelayMs: 2000,
    isIndependentDefault: true,
    expectedPeriodHours: 24,
    format: 'jsonld',
    detailLinkPattern: '^/filmler/[a-z0-9-]+$',
    maxDetailPages: 25,
    requireCityShowtimes: true,
  },
  {
    // Salon sayfasındaki Next.js sunucu yükünde `seances` dizisi (robots: Allow /).
    name: 'buyulu-fener',
    tier: 2,
    cities: ['ankara'],
    sourceUrl: 'https://www.buyulufener.com.tr/sinema/buyulu-fener-kizilay-sinemasi',
    extraUrls: ['https://www.buyulufener.com.tr/sinema/buyulu-fener-bahcelievler'],
    allowedHosts: ['buyulufener.com.tr'],
    disallowedPathPrefixes: DISALLOWED_CINEMA_PATH_PREFIXES,
    license: 'Büyülü Fener kamuya açık salon seans listesi (olgusal alanlar)',
    rateLimitPerDay: 12,
    minDelayMs: 2000,
    isIndependentDefault: true,
    expectedPeriodHours: 24,
    format: 'next-seances',
    requireCityShowtimes: true,
    backup: {
      source: 'biletinial-salonlar',
      cinemaIds: ['buyulu-fener-sinemasi-kizilay', 'buyulu-fener-bahcelievler'],
    },
  },
  {
    // Kült'ün kendi takvimi (robots: Allow /); biletinial /kino/ yolu kullanılmaz.
    name: 'kult-kizilirmak',
    tier: 2,
    cities: ['ankara'],
    sourceUrl: 'https://etkinlik.kultkavaklidere.org/takvim',
    allowedHosts: ['etkinlik.kultkavaklidere.org', 'kultkavaklidere.org'],
    disallowedPathPrefixes: DISALLOWED_CINEMA_PATH_PREFIXES,
    license: 'Kült Kavaklıdere kamuya açık etkinlik takvimi (yalnızca Sinema kategorisi)',
    rateLimitPerDay: 12,
    minDelayMs: 2000,
    isIndependentDefault: true,
    expectedPeriodHours: 24,
    format: 'kult-takvim',
    requireCityShowtimes: true,
  },
  {
    // Ulusal vizyon listesi: ItemList > Movie JSON-LD (robots: /biletleme/ hariç izinli).
    name: 'paribu-cineverse',
    tier: 2,
    sourceUrl: 'https://www.paribucineverse.com/vizyondakiler',
    allowedHosts: ['paribucineverse.com'],
    disallowedPathPrefixes: [...DISALLOWED_CINEMA_PATH_PREFIXES, '/biletleme/', '/en/ticketing/'],
    license: 'Paribu Cineverse vizyondaki filmler JSON-LD (ulusal liste, olgusal alanlar)',
    rateLimitPerDay: 12,
    minDelayMs: 2000,
    isIndependentDefault: false,
    expectedPeriodHours: 24,
    format: 'jsonld',
  },
];

export function getMovieSourceConfig(name: string): MovieSourceConfig | undefined {
  return MOVIE_SOURCE_CONFIGS.find((c) => c.name === name);
}

/**
 * Resolves a raw cinema name into one of Ankara's known cinema halls if aliases match.
 */
export function resolveAnkaraCinemaHall(rawCinemaName: string): AnkaraCinemaHall | null {
  const norm = normalizeTurkish(rawCinemaName);
  if (!norm) return null;
  for (const hall of ANKARA_CINEMA_HALLS) {
    if (norm === normalizeTurkish(hall.name) || norm === normalizeTurkish(hall.cinemaId)) {
      return hall;
    }
    if (hall.aliases.some((alias) => norm.includes(alias))) {
      return hall;
    }
  }
  return null;
}

const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * Determines whether a film belongs to the current Turkish Friday cinema week
 * (released on or since the most recent Friday in `Europe/Istanbul`, up to `now`).
 */
export function computeIsNewThisWeek(releaseDateTR: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDateTR)) return false;

  const istanbulNow = new Date(now.getTime() + ISTANBUL_OFFSET_MS);
  const todayKey = istanbulNow.toISOString().slice(0, 10);
  if (releaseDateTR > todayKey) return false;

  const weekday = istanbulNow.getUTCDay(); // 0=Sun .. 5=Fri .. 6=Sat
  const daysSinceFriday = (weekday - 5 + 7) % 7;
  const fridayMs = Date.parse(`${todayKey}T00:00:00Z`) - daysSinceFriday * 24 * 60 * 60 * 1000;
  const fridayKey = new Date(fridayMs).toISOString().slice(0, 10);

  return releaseDateTR >= fridayKey && releaseDateTR <= todayKey;
}
