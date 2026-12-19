import { CATEGORY_LABELS, getCityBundles, type CityBundle } from './data';
import { EVENT_TYPE_LABELS } from './events';
import { IndexedCanvas, encodeIndexedPng, wrapBitmapText } from './png';
import { ROUTE_THEME_LABELS } from './routes';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

// 0: canvas, 1: surface, 2: surface-alt, 3: border, 4: ink, 5: muted, 6: accent, 7: accent-soft, 8: accent-ink, 9: gem-soft, 10: gem-ink, 11: free-soft, 12: free-ink
const OG_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0xfa, 0xf8, 0xf5], // 0 canvas #faf8f5
  [0xff, 0xff, 0xff], // 1 surface #ffffff
  [0xf3, 0xef, 0xe8], // 2 surface-alt #f3efe8
  [0xe5, 0xdf, 0xd4], // 3 border #e5dfd4
  [0x17, 0x16, 0x14], // 4 ink #171614
  [0x57, 0x52, 0x4a], // 5 muted #57524a
  [0xb8, 0x42, 0x14], // 6 accent #b84214
  [0xfd, 0xec, 0xe5], // 7 accent-soft #fdece5
  [0x8f, 0x30, 0x0b], // 8 accent-ink #8f300b
  [0xed, 0xe9, 0xfe], // 9 gem-soft #ede9fe
  [0x5b, 0x21, 0xb6], // 10 gem-ink #5b21b6
  [0xdc, 0xfc, 0xe7], // 11 free-soft #dcfce7
  [0x16, 0x65, 0x34], // 12 free-ink #166534
];

export type OgTone = 'accent' | 'gem' | 'free';

export interface OgCardSpec {
  slug: string;
  cityName?: string;
  badge: string;
  title: string;
  subtitle: string;
  footerMeta: string;
  tone?: OgTone;
}

/**
 * Resolves the canonical relative OG PNG path (`og/...png`), preserving Ankara's legacy root-level paths
 * (`og/ankara.png`, `og/mekan/...png`) while scoping other cities under `og/<city>/...`.
 */
export function buildCityOgPath(citySlug: string, subPath?: string): string {
  if (!subPath) {
    return `og/${citySlug}.png`;
  }
  const cleanSub = subPath.replace(/^\/+/, '').replace(/\.png$/i, '');
  if (citySlug === 'ankara') {
    return `og/${cleanSub}.png`;
  }
  return `og/${citySlug}/${cleanSub}.png`;
}

function buildCityOgSlug(citySlug: string, subSlug?: string): string {
  if (!subSlug) return citySlug;
  return citySlug === 'ankara' ? subSlug : `${citySlug}/${subSlug}`;
}

/**
 * Renders a deterministic 1200x630 indexed PNG OpenGraph card using Ubigo's warm palette.
 */
export function renderOgCardPng(spec: OgCardSpec): Uint8Array {
  const canvas = new IndexedCanvas(OG_WIDTH, OG_HEIGHT, 0);

  // Subtle decorative grid dots in background margins
  for (let gx = 48; gx < OG_WIDTH - 40; gx += 44) {
    for (let gy = 40; gy < OG_HEIGHT - 32; gy += 44) {
      canvas.fillRect(gx, gy, 3, 3, 3);
    }
  }

  // Main surface card with crisp border and top accent bar
  canvas.fillRoundedRect(56, 48, 1088, 534, 28, 1, 3, 3);
  canvas.fillRect(59, 48, 1082, 14, 6);

  // Top-left brand mark: terracotta rounded square + cream pin
  canvas.fillRoundedRect(108, 96, 68, 68, 16, 6);
  canvas.fillCircle(142, 126, 15, 1);
  canvas.fillTriangle(128, 132, 156, 132, 142, 152, 1);
  canvas.fillCircle(142, 126, 6, 6);

  canvas.drawText('Ubigo', 194, 104, 5, 4);
  canvas.drawText(`${spec.cityName ?? 'Ankara'} Sehir Rehberi`, 196, 145, 2, 5);

  // Top-right badge pill
  const badgeText = spec.badge.slice(0, 28);
  const badgeBg = spec.tone === 'gem' ? 9 : spec.tone === 'free' ? 11 : 7;
  const badgeFg = spec.tone === 'gem' ? 10 : spec.tone === 'free' ? 12 : 8;
  const badgeW = Math.min(460, badgeText.length * 18 + 44);
  const badgeX = 1092 - badgeW;
  canvas.fillRoundedRect(badgeX, 106, badgeW, 48, 24, badgeBg);
  canvas.drawText(badgeText, badgeX + 22, 120, 3, badgeFg);

  // Main Title (up to 3 wrapped lines)
  const titleLines = wrapBitmapText(spec.title, 26, 3);
  let cursorY = 216;
  for (const line of titleLines) {
    canvas.drawText(line, 108, cursorY, 6, 4);
    cursorY += 62;
  }

  // Subtitle (up to 2 wrapped lines)
  const subLines = wrapBitmapText(spec.subtitle, 54, 2);
  let subY = Math.max(cursorY + 14, 396);
  for (const line of subLines) {
    canvas.drawText(line, 108, subY, 3, 5);
    subY += 34;
  }

  // Footer divider & metadata
  canvas.fillRect(108, 502, 984, 2, 3);
  canvas.drawText(spec.footerMeta.slice(0, 48), 108, 526, 3, 8);
  canvas.drawText('Sifir Reklam · Sifir Uyelik', 728, 526, 3, 5);

  return encodeIndexedPng(OG_WIDTH, OG_HEIGHT, OG_PALETTE, canvas.pixels);
}

function buildCityOgEntries(bundle: CityBundle): OgCardSpec[] {
  const { config, neighborhoods, places, events, movies, routes, daytrips, meta } = bundle;
  const citySlug = config.slug;
  const cityName = config.name;

  const entries: OgCardSpec[] = [
    {
      slug: buildCityOgSlug(citySlug),
      cityName,
      badge: `${cityName} Rehberi`,
      title: `${cityName}’da nerede yesek, ne yapsak?`,
      subtitle: `${meta.counts.totalVenues} mekan ve aktivite, ${events.length} etkinlik, ${movies.length} film ve ${routes.length} hazır rota.`,
      footerMeta: `ubigo · ${cityName} Keşif`,
      tone: 'free',
    },
    {
      slug: buildCityOgSlug(citySlug, 'kesfet'),
      cityName,
      badge: 'Mekan Keşfi',
      title: `${neighborhoods.length} ${cityName} Semtinde Anlık Mekan Keşfi`,
      subtitle: 'Mesafe, fiyat, çalışma saati, ruh hali filtreleri ve tembel harita görünümü.',
      footerMeta: `${places.length} Mekan & Aktivite`,
    },
    {
      slug: buildCityOgSlug(citySlug, 'yemek'),
      cityName,
      badge: 'Yemek',
      title: `${cityName}’da ne yenir, nerede yenir?`,
      subtitle: 'Semte, konumuna ya da haritada seçtiğin noktaya göre yemek yerleri.',
      footerMeta: `${places.filter((p) => p.category === 'yemek').length} Seçme Yer`,
    },
    {
      slug: buildCityOgSlug(citySlug, 'etkinlik'),
      cityName,
      badge: 'Etkinlik Takvimi',
      title: `${cityName} Etkinlikleri & Kültür Takvimi`,
      subtitle: 'Tiyatro, konser, sergi, dans geceleri ve saatlik hava durumu.',
      footerMeta: `${events.length} Yaklaşan Etkinlik`,
    },
    {
      slug: buildCityOgSlug(citySlug, 'etkinlik-arsiv'),
      cityName,
      badge: 'Etkinlik Arşivi',
      title: `${cityName} Geçmiş Etkinlik Arşivi`,
      subtitle: `Hiçbir kayıt silinmez — ay ay arşivlenen ${cityName} kültür sanat takvimi.`,
      footerMeta: 'ubigo · Şeffaf Arşiv',
    },
    {
      slug: buildCityOgSlug(citySlug, 'aktivite'),
      cityName,
      badge: 'Aktiviteler',
      title: `${cityName} Aktivite & Deneyim Rehberi`,
      subtitle: 'Kutu oyunu kafeleri, kaçış odaları, atölyeler ve açık hava deneyimleri.',
      footerMeta: 'Sürekli Açık Deneyimler',
    },
    {
      slug: buildCityOgSlug(citySlug, 'sinema'),
      cityName,
      badge: 'Sinema & Seanslar',
      title: `${cityName} Sinema Vizyonu & Başka Sinema`,
      subtitle: 'Bağımsız sinemalar ve şehir salonları tek ekranda.',
      footerMeta: `${movies.length} Film Listeleniyor`,
      tone: 'gem',
    },
    {
      slug: buildCityOgSlug(citySlug, 'plan'),
      cityName,
      badge: 'Plan Yap Sihirbazı',
      title: `5 Adımda Kişisel ${cityName} Planı`,
      subtitle: 'Açık saatler, mesafe ve bütçeyle uyumlu 3 duraklı rota ve WhatsApp paylaşımı.',
      footerMeta: '1 Saniyede Hazır Plan',
    },
    {
      slug: buildCityOgSlug(citySlug, 'gezilecek'),
      cityName,
      badge: 'Gezilecek Yerler',
      title: `${cityName} Müzeleri, Parkları & Tarihi Yerler`,
      subtitle: 'Müzeler, tarihi yapılar, antik kalıntılar ve şehir içi seyir noktaları.',
      footerMeta: 'Küratörlü Gezi Durakları',
    },
    {
      slug: buildCityOgSlug(citySlug, 'gizli-cevherler'),
      cityName,
      badge: 'Gizli Cevherler',
      title: `${cityName}’ın Az Bilinen Gizli Cevherleri`,
      subtitle: 'Zincir olmayan esnaf lokantaları, butik müzeler ve mahalle favorileri.',
      footerMeta: `${meta.counts.hiddenGems} Küratörlü Cevher`,
      tone: 'gem',
    },
    {
      slug: buildCityOgSlug(citySlug, 'rotalar'),
      cityName,
      badge: 'Hazır Rotalar',
      title: `${cityName} Misafir & Keşif Rotaları`,
      subtitle: 'Çok duraklı Google Maps rotaları, QR kod ve yazdırılabilir rehber.',
      footerMeta: `${routes.length} Hazır Rota`,
    },
    {
      slug: buildCityOgSlug(citySlug, 'gunubirlik'),
      cityName,
      badge: 'Günübirlik',
      title: `${cityName} Çevresi Günübirlik Kaçamaklar`,
      subtitle: 'Yakın doğa, tarih, kıyı ve lezzet kaçamakları.',
      footerMeta: `${daytrips.length} Doğa & Tarih Durağı`,
      tone: 'free',
    },
    {
      slug: buildCityOgSlug(citySlug, 'favoriler'),
      cityName,
      badge: 'Favorilerim',
      title: `Cihazında Saklanan ${cityName} Favorilerin`,
      subtitle: 'Üyelik olmadan favorilerini yönet ve JSON dosyası olarak yedekle.',
      footerMeta: 'Yerel & Gizlilik Odaklı',
      tone: 'free',
    },
  ];

  for (const place of places) {
    const cat = CATEGORY_LABELS[place.category] ?? place.category;
    const isGem = place.badges.includes('gizli-cevher');
    entries.push({
      slug: buildCityOgSlug(citySlug, `mekan/${place.slug}`),
      cityName,
      badge: isGem ? 'Gizli Cevher' : cat,
      title: place.name,
      subtitle: place.summary,
      footerMeta: `${place.neighborhoodLabel} · ${'₺'.repeat(place.priceLevel)} · Skor ${place.score}/100`,
      tone: isGem ? 'gem' : 'accent',
    });
  }

  for (const ev of events) {
    const typeLabel = EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType;
    entries.push({
      slug: buildCityOgSlug(citySlug, `etkinlik/${ev.slug}`),
      cityName,
      badge: ev.isFree ? `${typeLabel} · Ücretsiz` : typeLabel,
      title: ev.name,
      subtitle: ev.summary ?? `${ev.venue.name} (${ev.venue.district})`,
      footerMeta: `${ev.venue.name} · ${ev.venue.district}`,
      tone: ev.isFree ? 'free' : 'accent',
    });
  }

  for (const movie of movies) {
    entries.push({
      slug: buildCityOgSlug(citySlug, `sinema/${movie.slug}`),
      cityName,
      badge: movie.isIndependent ? 'Başka Sinema' : 'Sinema Vizyonu',
      title: movie.name,
      subtitle: movie.overview ?? `${movie.genres.join(', ')} · Vizyon: ${movie.releaseDateTR}`,
      footerMeta:
        movie.showtimes.length > 0
          ? `${movie.showtimes.length} ${cityName} Seansı`
          : `Vizyon: ${movie.releaseDateTR}`,
      tone: movie.isIndependent ? 'gem' : 'accent',
    });
  }

  for (const route of routes) {
    const themeLabel = ROUTE_THEME_LABELS[route.theme] ?? route.theme;
    entries.push({
      slug: buildCityOgSlug(citySlug, `rota/${route.slug}`),
      cityName,
      badge: `${themeLabel} · ${route.stops.length} Durak`,
      title: route.name,
      subtitle: route.subtitle,
      footerMeta: `${Math.round(route.durationMin / 60)} Saatlik Rota`,
      tone: route.guestFriendly ? 'free' : 'accent',
    });
  }

  return entries;
}

/** Returns all build-time OG image specifications across all enabled cities. */
export function getOgEntries(): OgCardSpec[] {
  const entries: OgCardSpec[] = [];
  for (const bundle of getCityBundles()) {
    entries.push(...buildCityOgEntries(bundle));
  }
  return entries;
}
