import type { SourceNetwork } from '../../core/source-select.js';
import type { EventHtmlLayout } from './parser.js';
import type { EventType } from '../../schemas/index.js';

export interface EventSourceConfig {
  readonly name: string;
  readonly tier: 1 | 2;
  readonly sourceUrl: string;
  readonly cityUrls?: Readonly<Record<string, string>>;
  readonly cities?: readonly string[];
  /** Kapalı kaynak: site artık erişilemiyor ya da kazımaya kapalı (neden `docs/SOURCES.md`). */
  readonly disabled?: boolean;
  /** `home`: bulut sunucularını geri çeviren kaynak, ev ağından okunur (ADR 0009). */
  readonly network?: SourceNetwork;
  /** Liste tüm etkinlikleri vermiyor: listede görünmemek etkinliğin kaldırıldığını göstermez. */
  readonly partialListing?: boolean;
  readonly allowedHosts: readonly string[];
  readonly disallowedPathPrefixes?: readonly string[];
  readonly ticketProviderLabel: string;
  readonly license: string;
  readonly rateLimitPerDay: number;
  readonly minDelayMs: number;
  readonly defaultEventType: EventType;
  readonly defaultIsFree?: boolean;
  readonly expectedPeriodHours: number;
  /** Kaynak HTML yerine herkese açık JSON liste API'si sunuyorsa etkinlik sayfası yol öneki. */
  readonly jsonEventPathPrefix?: string;
  /** Genel ayrıştırıcının tanımadığı, kaynağa özgü sunucu HTML düzeni. */
  readonly htmlLayout?: EventHtmlLayout;
  /**
   * Listenin sonraki sayfaları (ay ya da sayfa numarası); ilk sayfa `sourceUrl`. İstek tavanı
   * dizinin uzunluğudur. `stopWhen` ile eşleşen yanıttan sonrası istenmez.
   */
  readonly morePages?: {
    readonly urls: (now: Date) => string[];
    readonly stopWhen?: RegExp;
  };
  /**
   * İndeks sayfasından (liste / sitemap) eşleşen bağlantıları izleyip her birini ayrı belge olarak
   * ayrıştırır. `pattern` mutlak URL'ye uygulanır; `max` istek tavanıdır.
   */
  readonly followLinks?: {
    readonly pattern: string;
    readonly max: number;
    readonly parseIndex?: boolean;
    /** İzlenen sayfalar ayrı kayıt üretmez; yalnız indeks kayıtlarını (ör. saat) zenginleştirir. */
    readonly enrichIndex?: boolean;
    /** Bağlantıdan hemen önceki ~200 karakterde bulunması gereken işaret (ör. kart sınıfı). */
    readonly requireContext?: string;
  };
}

/** İstanbul saatiyle içinde bulunulan aydan sonraki `count` ay. */
function nextMonths(now: Date, count: number): { year: number; month: number }[] {
  const local = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1 + i, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
  });
}

export const DISALLOWED_SCRAPER_HOSTS = ['biletix.com', 'passo.com.tr'] as const;

export const EVENT_SOURCE_CONFIGS: readonly EventSourceConfig[] = [
  // ================= Tier 1: Resmi & Kamu Kültür =================
  {
    name: 'devtiyatro',
    tier: 1,
    // Bölge sayfaları istemci tarafında /api/ (robots Disallow) üzerinden doluyor; oyun sayfaları
    // seans başına schema.org TheaterEvent JSON-LD veriyor. Sitemap → oyun sayfaları.
    sourceUrl: 'https://devtiyatro.gov.tr/plays-sitemap.xml',
    cities: ['ankara'],
    allowedHosts: ['devtiyatro.gov.tr', 'biletinial.com'],
    disallowedPathPrefixes: ['/api/'],
    followLinks: {
      pattern: String.raw`^https://devtiyatro\.gov\.tr/oyunlar/[a-z0-9-]+$`,
      max: 300,
    },
    ticketProviderLabel: 'Devlet Tiyatroları',
    license: 'Kamu Kültür Verisi (robots Allow /)',
    rateLimitPerDay: 320,
    minDelayMs: 1500,
    defaultEventType: 'tiyatro',
    expectedPeriodHours: 14,
  },
  {
    name: 'operabale',
    tier: 1,
    // Sitenin kendi istemcisinin kullandığı herkese açık temsil listesi (müdürlük 1 = Ankara).
    sourceUrl: 'https://apimain.operabale.gov.tr/v1/web/temsil/mudurluk/listele/1',
    cityUrls: {
      ankara: 'https://apimain.operabale.gov.tr/v1/web/temsil/mudurluk/listele/1',
      istanbul: 'https://apimain.operabale.gov.tr/v1/web/temsil/mudurluk/listele/2',
      izmir: 'https://apimain.operabale.gov.tr/v1/web/temsil/mudurluk/listele/3',
    },
    htmlLayout: 'dob-temsil',
    allowedHosts: ['operabale.gov.tr', 'biletinial.com'],
    ticketProviderLabel: 'Devlet Opera ve Balesi',
    license: 'Kamu Kültür Verisi (SSR)',
    rateLimitPerDay: 24,
    minDelayMs: 1500,
    defaultEventType: 'opera-bale',
    expectedPeriodHours: 14,
  },
  {
    name: 'csoada',
    network: 'home',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://csoadaankara.gov.tr/tr/Event',
    htmlLayout: 'csoada-calendar',
    // Sayfa yalnız içinde bulunulan ayı verir; sonraki aylar takvimin kendi ay adresinden gelir.
    morePages: {
      urls: (now) =>
        nextMonths(now, 6).map(
          ({ year, month }) =>
            `https://csoadaankara.gov.tr/tr/Home/ReloadEvents?year=${year}&month=${month}`,
        ),
    },
    allowedHosts: ['csoadaankara.gov.tr', 'biletinial.com'],
    ticketProviderLabel: 'CSO Ada Ankara',
    license: 'Kamu Kültür Verisi (robots Allow /)',
    rateLimitPerDay: 24,
    minDelayMs: 1500,
    defaultEventType: 'klasik-muzik',
    expectedPeriodHours: 14,
  },
  {
    name: 'abb-kultur',
    network: 'home',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://kultursanat.ankara.bel.tr/event',
    htmlLayout: 'abb-schedule',
    // Liste eskiden yeniye sıralı; gelecek etkinlikler son sayfalarda.
    followLinks: {
      pattern: String.raw`^https://kultursanat\.ankara\.bel\.tr/event\?page=\d{1,2}$`,
      max: 12,
      parseIndex: true,
    },
    allowedHosts: ['kultursanat.ankara.bel.tr', 'ankara.bel.tr'],
    ticketProviderLabel: 'ABB Kültür Sanat',
    license: 'Ankara Büyükşehir Belediyesi Açık Kültür Takvimi',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'tiyatro',
    defaultIsFree: true,
    expectedPeriodHours: 24,
  },
  {
    name: 'cankaya-kultur',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://www.cankaya.bel.tr/kultur-sanat',
    allowedHosts: ['cankaya.bel.tr'],
    ticketProviderLabel: 'Çankaya Kültür',
    license: 'Çankaya Belediyesi Kültür Sanat Takvimi',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'sergi',
    defaultIsFree: true,
    expectedPeriodHours: 24,
  },
  {
    name: 'cermodern',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://www.cermodern.org/etkinlikler',
    htmlLayout: 'cermodern-cards',
    // Listede saat yok; tek günlük kartların saati detay sayfasındaki "Tarihi" satırından okunur.
    followLinks: {
      pattern: String.raw`^https://www\.cermodern\.org/[a-z0-9-]{2,120}$`,
      max: 40,
      enrichIndex: true,
      requireContext: 'class="event-box"',
    },
    allowedHosts: ['cermodern.org'],
    ticketProviderLabel: 'CerModern',
    license: 'CerModern etkinlik listesi (robots Allow /) — olgusal özet + bağlantı',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'atolye',
    expectedPeriodHours: 24,
  },
  {
    name: 'cermodern-sergi',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://www.cermodern.org/sergiler?filter=current',
    htmlLayout: 'cermodern-cards',
    allowedHosts: ['cermodern.org'],
    ticketProviderLabel: 'CerModern',
    license: 'CerModern güncel sergiler (robots Allow /) — olgusal özet + bağlantı',
    rateLimitPerDay: 4,
    minDelayMs: 2000,
    defaultEventType: 'sergi',
    expectedPeriodHours: 24,
  },
  {
    name: 'ifturquie',
    network: 'home',
    tier: 1,
    // Ankara sayfası güncel etkinlikleri listeler; tarih ve mekân etkinlik sayfasından okunur.
    sourceUrl: 'https://www.ifturquie.org/ankara/',
    cities: ['ankara'],
    htmlLayout: 'ifturquie',
    followLinks: {
      pattern: String.raw`^https://www\.ifturquie\.org/etkinlik/[a-z0-9%-]+/$`,
      max: 30,
    },
    allowedHosts: ['ifturquie.org'],
    ticketProviderLabel: 'Institut français',
    license: 'Institut français Kamuya Açık Takvim',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'soylesi',
    expectedPeriodHours: 24,
  },

  // ================= Tier 2: Dans & İzinli Bilet Kaynakları =================
  {
    name: 'dansara',
    network: 'home',
    tier: 2,
    // Şehir sayfası gece bağlantılarını listeler; her gece sayfasında DanceEvent JSON-LD var.
    sourceUrl: 'https://dansara.app/dans-gecesi/ankara',
    cityUrls: {
      ankara: 'https://dansara.app/dans-gecesi/ankara',
      istanbul: 'https://dansara.app/dans-gecesi/istanbul',
      izmir: 'https://dansara.app/dans-gecesi/izmir',
    },
    disallowedPathPrefixes: ['/admin', '/davet/'],
    followLinks: {
      pattern: String.raw`^https://dansara\.app/gece/[a-z0-9-]+$`,
      max: 40,
    },
    allowedHosts: ['dansara.app'],
    ticketProviderLabel: 'Dansara',
    license: 'Schema.org JSON-LD (robots Allow /)',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'dans-gecesi',
    expectedPeriodHours: 24,
  },
  {
    name: 'mambo-dance',
    tier: 2,
    sourceUrl: 'https://mambo.dance/ankara/',
    allowedHosts: ['mambo.dance'],
    ticketProviderLabel: 'MAMBO Dance',
    license: 'Schema.org JSON-LD',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'dans-gecesi',
    expectedPeriodHours: 24,
  },
  {
    name: 'bachatahub',
    tier: 2,
    sourceUrl: 'https://www.bachatahub.com/en/turkey/ankara',
    allowedHosts: ['bachatahub.com'],
    ticketProviderLabel: 'BachataHub',
    license: 'Schema.org JSON-LD (robots Allow /)',
    rateLimitPerDay: 12,
    minDelayMs: 1500,
    defaultEventType: 'dans-gecesi',
    expectedPeriodHours: 24,
  },
  {
    name: 'spotla',
    tier: 2,
    // Collector'a 403 dönüyor (2026-12-09).
    disabled: true,
    sourceUrl: 'https://spotla.com.tr/ankara',
    allowedHosts: ['spotla.com.tr'],
    ticketProviderLabel: 'Spotla',
    license: 'Schema.org JSON-LD (robots Allow /)',
    rateLimitPerDay: 16,
    minDelayMs: 1500,
    defaultEventType: 'atolye',
    expectedPeriodHours: 14,
  },
  {
    name: 'u-concert',
    tier: 2,
    // Şehir yolu 404; ana sayfa tüm şehirlerin JSON-LD Event listesini veriyor, Ankara dışı elenir.
    sourceUrl: 'https://u-concert.com/',
    allowedHosts: ['u-concert.com'],
    ticketProviderLabel: 'u-concert',
    license: 'Schema.org JSON-LD (olgusal özet + link)',
    rateLimitPerDay: 16,
    minDelayMs: 1500,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
  },
  {
    name: 'bubilet',
    network: 'home',
    tier: 2,
    // JSON-LD yok; şehir sayfasının RSC yükündeki etkinlik listesi okunur (robots: /_next/ hariç Allow).
    sourceUrl: 'https://www.bubilet.com.tr/ankara',
    // Her sayfa en çok 24 etkinlik verir (sayfa numarası yok); kategori sayfaları listeyi genişletir.
    morePages: {
      urls: () =>
        [
          'konser',
          'tiyatro',
          'eglence',
          'stand-up',
          'festival',
          'cocuk-aktiviteleri',
          'yilbasi',
        ].map((tag) => `https://www.bubilet.com.tr/ankara/etiket/${tag}`),
    },
    partialListing: true,
    cities: ['ankara'],
    htmlLayout: 'bubilet-rsc',
    allowedHosts: ['bubilet.com.tr'],
    ticketProviderLabel: 'Bubilet',
    license: 'Şehir sayfası olgusal özet (ad/tarih/salon/fiyat) + doğrudan bilet linki',
    rateLimitPerDay: 40,
    minDelayMs: 1500,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
  },
  {
    name: 'biletinial',
    tier: 2,
    // Şehir sayfası kaldırıldı, 404'e yönleniyor (2026-12-09). Sinema seansları ayrı collector'da.
    disabled: true,
    sourceUrl: 'https://biletinial.com/tr-tr/sehir/ankara',
    cityUrls: {
      ankara: 'https://biletinial.com/tr-tr/sehir/ankara',
      istanbul: 'https://biletinial.com/tr-tr/sehir/istanbul',
      izmir: 'https://biletinial.com/tr-tr/sehir/izmir',
    },
    allowedHosts: ['biletinial.com'],
    disallowedPathPrefixes: ['/kino/', '/tr-tr/kino/'],
    ticketProviderLabel: 'Biletinial',
    license: 'SSR olgusal özet (/kino/ hariç robots uyumlu)',
    rateLimitPerDay: 24,
    minDelayMs: 1500,
    defaultEventType: 'tiyatro',
    expectedPeriodHours: 14,
  },
  {
    name: 'mobilet',
    tier: 2,
    // Şehir sayfası 404, şehir filtresi robots.txt ile yasak (2026-12-09).
    disabled: true,
    sourceUrl: 'https://mobilet.com/tr/etkinlikler/ankara/',
    cityUrls: {
      ankara: 'https://mobilet.com/tr/etkinlikler/ankara/',
      istanbul: 'https://mobilet.com/tr/etkinlikler/istanbul/',
      izmir: 'https://mobilet.com/tr/etkinlikler/izmir/',
    },
    allowedHosts: ['mobilet.com'],
    ticketProviderLabel: 'Mobilet',
    license: 'Next.js SSR / Sitemap olgusal özet',
    rateLimitPerDay: 16,
    minDelayMs: 1500,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
  },
  {
    name: 'biletmio',
    tier: 2,
    sourceUrl: 'https://biletmio.com/ankara',
    allowedHosts: ['biletmio.com'],
    ticketProviderLabel: 'Biletmio',
    license: 'SSR olgusal özet + doğrudan bilet linki',
    rateLimitPerDay: 16,
    minDelayMs: 1500,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
  },
  // ================= Tier 2: Gece hayatı biletçisi (herkese açık JSON API) =================
  {
    name: 'jollyjoker',
    tier: 2,
    cities: ['ankara'],
    // Ankara şubesinin kendi alt alanı; diğer şube alt alanları ve Ankara dışı mekânlar elenir.
    sourceUrl: 'https://ankara.jollyjoker.com.tr/etkinlikler',
    htmlLayout: 'jollyjoker-cards',
    allowedHosts: ['ankara.jollyjoker.com.tr'],
    disallowedPathPrefixes: ['/sepet', '/cuzdan', '/profilim', '/ara', '/api/'],
    ticketProviderLabel: 'Jolly Joker',
    license:
      'Mekânın kendi etkinlik listesi (robots: hesap/sepet/api hariç açık) — olgusal özet + bağlantı',
    rateLimitPerDay: 8,
    minDelayMs: 2000,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
  },
  {
    name: 'ifperformance',
    network: 'home',
    tier: 2,
    cities: ['ankara'],
    // Sitenin kendi listesinin kullandığı herkese açık, sayfalı takvim; İstanbul şubesi elenir.
    sourceUrl: 'https://api.ifperformance.com/api/v1/event/calendars?page=1',
    morePages: {
      urls: () =>
        Array.from(
          { length: 14 },
          (_, i) => `https://api.ifperformance.com/api/v1/event/calendars?page=${i + 2}`,
        ),
      stopWhen: /"events"\s*:\s*\[\s*\]/,
    },
    htmlLayout: 'ifperformance-json',
    allowedHosts: ['ifperformance.com'],
    ticketProviderLabel: 'IF Performance',
    license: 'Mekânın kendi etkinlik listesi (robots Allow /) — olgusal özet + bağlantı',
    rateLimitPerDay: 32,
    minDelayMs: 2000,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
  },
  {
    name: 'erimtan',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://erimtanmuseum.org/tr/takvim',
    htmlLayout: 'erimtan',
    allowedHosts: ['erimtanmuseum.org'],
    ticketProviderLabel: 'Erimtan Müzesi',
    license: 'Müze takvimi (robots.txt yok/404) — olgusal özet + bağlantı',
    rateLimitPerDay: 4,
    minDelayMs: 2000,
    defaultEventType: 'atolye',
    expectedPeriodHours: 24,
  },
  {
    name: 'erimtan-sergi',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://erimtanmuseum.org/tr/sureli-sergiler',
    htmlLayout: 'erimtan',
    allowedHosts: ['erimtanmuseum.org'],
    ticketProviderLabel: 'Erimtan Müzesi',
    license: 'Müze süreli sergiler sayfası — olgusal özet + bağlantı',
    rateLimitPerDay: 4,
    minDelayMs: 2000,
    defaultEventType: 'sergi',
    expectedPeriodHours: 24,
  },
  {
    name: 'uniteankara',
    tier: 1,
    cities: ['ankara'],
    // Ay takvimi: her gün kutusunda o günün etkinlikleri ve saatleri; sonraki aylar `bx-ay` ile.
    sourceUrl: 'https://uniteankara.com/program/',
    morePages: {
      urls: (now) =>
        nextMonths(now, 3).map(
          ({ year, month }) =>
            `https://uniteankara.com/program/?bx-ay=${year}-${String(month).padStart(2, '0')}`,
        ),
    },
    htmlLayout: 'unite-program',
    allowedHosts: ['uniteankara.com'],
    disallowedPathPrefixes: ['/wp-admin/', '/sepet/', '/hesabim/'],
    ticketProviderLabel: 'UNITE Ortak Mekan',
    license: 'Mekânın kendi program takvimi (robots açık) — olgusal özet + bağlantı',
    rateLimitPerDay: 16,
    minDelayMs: 2000,
    defaultEventType: 'atolye',
    expectedPeriodHours: 24,
  },
  {
    name: 'ankarakisfestivali',
    tier: 1,
    cities: ['ankara'],
    // Yılda bir festival; bittiğinde kaynak boş döner, bu hata sayılmaz.
    sourceUrl: 'https://ankarakisfestivali.com/',
    htmlLayout: 'festival-ld',
    allowedHosts: ['ankarakisfestivali.com'],
    ticketProviderLabel: 'Ankara Kış Festivali',
    license: 'Festivalin kendi sitesi (robots Allow /) — yalnız ad, tarih, yer + bağlantı',
    rateLimitPerDay: 4,
    minDelayMs: 2000,
    defaultEventType: 'festival',
    expectedPeriodHours: 24,
  },
  {
    name: 'bugece',
    tier: 2,
    cities: ['ankara', 'istanbul', 'izmir'],
    sourceUrl: 'https://bugece.co/api/list?city=ankara&pageSize=48',
    cityUrls: {
      ankara: 'https://bugece.co/api/list?city=ankara&pageSize=48',
      istanbul: 'https://bugece.co/api/list?city=istanbul&pageSize=48',
      izmir: 'https://bugece.co/api/list?city=izmir&pageSize=48',
    },
    allowedHosts: ['bugece.co'],
    disallowedPathPrefixes: ['/ticket/', '/pay/', '/embed/'],
    ticketProviderLabel: 'BUGECE',
    license:
      "Herkese açık okuma API'si (OpenAPI; robots Allow /api/list) — olgusal özet + bilet linki",
    rateLimitPerDay: 8,
    minDelayMs: 2000,
    defaultEventType: 'konser',
    expectedPeriodHours: 14,
    jsonEventPathPrefix: '/tr/event/',
  },
  // ================= Tier 1: Üniversite konser salonu (sunucu HTML) =================
  {
    name: 'bilkent-ticket',
    tier: 1,
    cities: ['ankara'],
    sourceUrl: 'https://ticket.bilkent.edu.tr/live',
    allowedHosts: ['ticket.bilkent.edu.tr'],
    ticketProviderLabel: 'Bilkent Bilet',
    license: 'Kurumsal konser takvimi (robots boş Disallow) — olgusal özet + bilet linki',
    rateLimitPerDay: 4,
    minDelayMs: 2000,
    defaultEventType: 'klasik-muzik',
    expectedPeriodHours: 24,
    htmlLayout: 'concert-blocks',
  },
];
