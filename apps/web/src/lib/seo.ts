import {
  getCityBundle,
  getCityBundles,
  type CityBundle,
  type EventItem,
  type MovieItem,
  type PlaceItem,
  type RouteItem,
} from './data';
import { GUIDES } from './guides';
import { EVENT_TYPE_LABELS, formatEventDateTimeTr, formatPriceRange } from './events';
import { isSafeTmdbPosterUrl } from './movies';
import { normalizeBasePath } from './pwa';
import { isSafeHttpsUrl } from './site';

export interface SitemapEntry {
  loc: string;
  lastmod: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
}

export interface FeedEntry {
  id: string;
  title: string;
  link: string;
  summary: string;
  category: string;
  publishedAt: string;
}

function cleanText(raw: string, maxLen = 400): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if ((code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) {
      continue;
    }
    out += raw[i];
  }
  const normalized = out.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return normalized.length > maxLen ? `${normalized.slice(0, maxLen - 1).trimEnd()}…` : normalized;
}

/**
 * Escapes `<`, `>`, `&`, and Unicode line separators so serialized JSON-LD can never
 * break out of a `<script type="application/ld+json">` tag or trigger script injection.
 */
export function serializeSafeJsonLd(data: unknown): string {
  const json = JSON.stringify(data);
  if (!json) return '{}';
  return json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Escapes XML special characters and removes disallowed control characters. */
export function escapeXml(raw: string): string {
  let stripped = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      stripped += raw[i];
    }
  }
  return stripped
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Resolves a canonical `https://` URL combining site origin, configured base path, and page path. */
export function buildCanonicalUrl(siteOrigin: string, baseUrl: string, routePath: string): string {
  const origin = siteOrigin.replace(/\/+$/, '');
  const base = normalizeBasePath(baseUrl);
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${origin}${base}${cleanPath}`;
}

export function buildWebsiteJsonLd(
  siteOrigin: string,
  baseUrl: string,
  ogImageUrl: string,
  citySlug = 'ankara',
  cityName = 'Ankara',
): Record<string, unknown> {
  const canonical = buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/`);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: `Ubigo ${cityName}`,
    alternateName: 'Ubigo',
    inLanguage: 'tr-TR',
    url: canonical,
    image: ogImageUrl,
    description: `${cityName} için yeme-içme, kahve, gece hayatı, etkinlik, aktivite, sinema ve hazır rotalar rehberi. Sıfır reklam, sıfır üyelik.`,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/kesfet/`)}?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

function mapPlaceSchemaType(place: PlaceItem): string {
  if (place.category === 'yemek') return 'Restaurant';
  if (place.category === 'kahve') return 'CafeOrCoffeeShop';
  if (place.category === 'gece-hayati') return 'BarOrPub';
  if (place.category === 'sinema') return 'MovieTheater';
  if (place.category === 'gezilecek') return 'TouristAttraction';
  return 'LocalBusiness';
}

export function buildPlaceJsonLd(
  place: PlaceItem,
  canonicalUrl: string,
  ogImageUrl: string,
  cityName = 'Ankara',
): Record<string, unknown> {
  const sameAs = [place.links.website, place.links.googleMaps].filter((u): u is string =>
    isSafeHttpsUrl(u),
  );
  return {
    '@context': 'https://schema.org',
    '@type': mapPlaceSchemaType(place),
    name: cleanText(place.name, 140),
    description: cleanText(place.summary, 300),
    url: canonicalUrl,
    image: ogImageUrl,
    priceRange: '₺'.repeat(place.priceLevel),
    address: {
      '@type': 'PostalAddress',
      streetAddress: cleanText(place.address, 200),
      addressLocality: cleanText(place.district, 80),
      addressRegion: cleanText(cityName, 60),
      addressCountry: 'TR',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: place.geo.lat,
      longitude: place.geo.lng,
    },
    ...(place.openingHours ? { openingHours: cleanText(place.openingHours, 120) } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildEventJsonLd(
  event: EventItem,
  canonicalUrl: string,
  ogImageUrl: string,
  cityName = 'Ankara',
): Record<string, unknown> {
  const offers = event.tickets
    .filter((t) => isSafeHttpsUrl(t.url))
    .map((t) => ({
      '@type': 'Offer',
      url: t.url,
      priceCurrency: 'TRY',
      // Fiyat bilinmiyorsa yazılmaz; 0 yazmak arama sonucunda "ücretsiz" gösterir.
      ...(event.isFree ? { price: 0 } : t.priceMin !== undefined ? { price: t.priceMin } : {}),
      availability: t.soldOut
        ? 'https://schema.org/SoldOut'
        : event.lowStock
          ? 'https://schema.org/LimitedAvailability'
          : 'https://schema.org/InStock',
    }));

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: cleanText(event.name, 160),
    description: cleanText(
      event.summary ?? `${event.name} — ${event.venue.name}, ${event.venue.district}`,
      300,
    ),
    url: canonicalUrl,
    image: ogImageUrl,
    startDate: event.startsAt,
    ...(event.endsAt ? { endDate: event.endsAt } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: cleanText(event.venue.name, 120),
      address: {
        '@type': 'PostalAddress',
        addressLocality: cleanText(event.venue.district, 80),
        addressRegion: cleanText(cityName, 60),
        addressCountry: 'TR',
      },
      ...(event.venue.geo
        ? {
            geo: {
              '@type': 'GeoCoordinates',
              latitude: event.venue.geo.lat,
              longitude: event.venue.geo.lng,
            },
          }
        : {}),
    },
    ...(offers.length > 0 ? { offers } : {}),
  };
}

export function buildRouteJsonLd(
  route: RouteItem,
  canonicalUrl: string,
  ogImageUrl: string,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: cleanText(route.name, 160),
    description: cleanText(route.subtitle, 300),
    url: canonicalUrl,
    image: ogImageUrl,
    touristType: route.guestFriendly ? 'Şehir Misafiri ve Yerel Gezgin' : 'Şehir Keşifçisi',
    itinerary: {
      '@type': 'ItemList',
      numberOfItems: route.stops.length,
      itemListElement: route.stops.map((stop) => ({
        '@type': 'ListItem',
        position: stop.order,
        item: {
          '@type': 'TouristAttraction',
          name: cleanText(stop.name, 120),
          description: cleanText(stop.tip, 200),
          geo: {
            '@type': 'GeoCoordinates',
            latitude: stop.geo.lat,
            longitude: stop.geo.lng,
          },
        },
      })),
    },
  };
}

export function buildMovieJsonLd(
  movie: MovieItem,
  canonicalUrl: string,
  ogImageUrl: string,
  cityName = 'Ankara',
): Record<string, unknown> {
  const image = isSafeTmdbPosterUrl(movie.posterUrl) ? movie.posterUrl : ogImageUrl;
  return {
    '@context': 'https://schema.org',
    '@type': 'Movie',
    name: cleanText(movie.name, 160),
    ...(movie.originalTitle !== movie.name
      ? { alternateName: cleanText(movie.originalTitle, 160) }
      : {}),
    description: cleanText(
      movie.overview ?? `${movie.name} ${cityName} sinema salonları ve seans bilgileri.`,
      300,
    ),
    url: canonicalUrl,
    image,
    datePublished: movie.releaseDateTR,
    genre: movie.genres.map((g) => cleanText(g, 40)),
    ...(movie.runtimeMin ? { duration: `PT${movie.runtimeMin}M` } : {}),
  };
}

export interface NamedUrl {
  name: string;
  url: string;
}

/** Arama sonucunda adres yerine "Ubigo › Rehber › …" yolu gösterilmesini sağlar. */
export function buildBreadcrumbJsonLd(trail: readonly NamedUrl[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: cleanText(t.name, 160),
      item: t.url,
    })),
  };
}

/** Rehber sayfası: sayfa yolu ve sayfadaki kayıtların sıralı listesi. */
export function buildGuideJsonLd(
  title: string,
  canonicalUrl: string,
  trail: readonly NamedUrl[],
  items: readonly NamedUrl[],
): Array<Record<string, unknown>> {
  return [
    buildBreadcrumbJsonLd(trail),
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: cleanText(title, 160),
      url: canonicalUrl,
      numberOfItems: items.length,
      itemListElement: items.map((item, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: cleanText(item.name, 160),
        url: item.url,
      })),
    },
  ];
}

export function buildContributionPageJsonLd(
  canonicalUrl: string,
  ogImageUrl: string,
  cityName = 'Ankara',
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `Ubigo ${cityName} — Topluluk Katkısı, PR ile Küratörlük & Moderasyon Şeffaflığı`,
    description:
      'Üyeliksiz mekan/etkinlik önerisi, PR ile küratörlük rehberi, otomatik spam/XSS koruması ve ortalama yayına alma süresi metrikleri.',
    inLanguage: 'tr-TR',
    url: canonicalUrl,
    image: ogImageUrl,
  };
}

function toIsoDate(isoOrDate: string | undefined, fallback: string): string {
  if (!isoOrDate) return fallback;
  const parsed = Date.parse(isoOrDate);
  return Number.isNaN(parsed) ? fallback : new Date(parsed).toISOString().slice(0, 10);
}

function buildCitySitemapEntries(
  bundle: CityBundle,
  siteOrigin: string,
  baseUrl: string,
): SitemapEntry[] {
  const citySlug = bundle.config.slug;
  const defaultMod = toIsoDate(bundle.meta.updatedAt, '2026-12-08');
  const entries: SitemapEntry[] = [
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/`),
      lastmod: defaultMod,
      changefreq: 'daily',
      priority: '1.0',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/kesfet/`),
      lastmod: defaultMod,
      changefreq: 'daily',
      priority: '0.9',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/yemek/`),
      lastmod: defaultMod,
      changefreq: 'daily',
      priority: '0.9',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/etkinlik/`),
      lastmod: defaultMod,
      changefreq: 'daily',
      priority: '0.9',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/sinema/`),
      lastmod: defaultMod,
      changefreq: 'daily',
      priority: '0.9',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/plan/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.9',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/aktivite/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.8',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/rotalar/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.8',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/gezilecek/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.8',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/gizli-cevherler/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.8',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/gunubirlik/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.8',
    },
    {
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/etkinlik/arsiv/`),
      lastmod: defaultMod,
      changefreq: 'weekly',
      priority: '0.6',
    },
  ];

  if (citySlug === 'ankara') {
    for (const path of ['', ...GUIDES.map((g) => `${g.slug}/`)]) {
      entries.push({
        loc: buildCanonicalUrl(siteOrigin, baseUrl, `/ankara/rehber/${path}`),
        lastmod: defaultMod,
        changefreq: 'daily',
        priority: '0.9',
      });
    }
  }

  for (const place of bundle.places) {
    entries.push({
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/mekan/${place.slug}/`),
      lastmod: toIsoDate(place.updatedAt ?? place.firstSeen, defaultMod),
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  for (const ev of bundle.events) {
    entries.push({
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/etkinlik/${ev.slug}/`),
      lastmod: toIsoDate(ev.updatedAt ?? ev.firstSeen, defaultMod),
      changefreq: 'daily',
      priority: '0.7',
    });
  }

  for (const movie of bundle.movies) {
    entries.push({
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/sinema/${movie.slug}/`),
      lastmod: toIsoDate(movie.updatedAt ?? movie.firstSeen, defaultMod),
      changefreq: 'daily',
      priority: '0.7',
    });
  }

  for (const route of bundle.routes) {
    entries.push({
      loc: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/rota/${route.slug}/`),
      lastmod: defaultMod,
      changefreq: 'monthly',
      priority: '0.8',
    });
  }

  return entries;
}

/** Collects indexable static routes for Ankara (preserved for unit tests). */
export function getAnkaraSitemapEntries(siteOrigin: string, baseUrl: string): SitemapEntry[] {
  return buildCitySitemapEntries(getCityBundle('ankara'), siteOrigin, baseUrl);
}

/** Collects all indexable static routes across all enabled cities for `sitemap.xml`. */
export function getAllSitemapEntries(siteOrigin: string, baseUrl: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const bundle of getCityBundles()) {
    entries.push(...buildCitySitemapEntries(bundle, siteOrigin, baseUrl));
  }
  return entries;
}

export function buildSitemapXml(entries: readonly SitemapEntry[]): string {
  const rows = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows}
</urlset>
`;
}

export function buildSitemapIndexXml(sitemapUrl: string, lastmod: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${escapeXml(sitemapUrl)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
  </sitemap>
</sitemapindex>
`;
}

function toIsoTimestamp(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? fallback : new Date(ms).toISOString();
}

function buildCityFeedEntries(
  bundle: CityBundle,
  siteOrigin: string,
  baseUrl: string,
): FeedEntry[] {
  const citySlug = bundle.config.slug;
  const cityName = bundle.config.name;
  const fallbackIso = toIsoTimestamp(bundle.meta.updatedAt, '2026-12-08T00:00:00.000Z');
  const items: FeedEntry[] = [];

  for (const ev of bundle.events) {
    const typeLabel = EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType;
    const summaryText = ev.summary
      ? `${ev.summary} · ${formatEventDateTimeTr(ev.startsAt)} · ${ev.venue.name} (${formatPriceRange(ev)})`
      : `${formatEventDateTimeTr(ev.startsAt)} · ${ev.venue.name} · ${formatPriceRange(ev)}`;
    items.push({
      id: `urn:ubigo:${citySlug}:event:${ev.id}`,
      title: cleanText(`[Etkinlik · ${cityName}] ${ev.name}`, 180),
      link: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/etkinlik/${ev.slug}/`),
      summary: cleanText(summaryText, 380),
      category: typeLabel,
      publishedAt: toIsoTimestamp(ev.firstSeen ?? ev.startsAt, fallbackIso),
    });
  }

  const newestPlaces = [...bundle.places]
    .sort((a, b) => Date.parse(b.firstSeen) - Date.parse(a.firstSeen) || b.score - a.score)
    .slice(0, 12);
  for (const place of newestPlaces) {
    items.push({
      id: `urn:ubigo:${citySlug}:place:${place.id}`,
      title: cleanText(`[Mekan · ${cityName}] ${place.name} (${place.neighborhoodLabel})`, 180),
      link: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/mekan/${place.slug}/`),
      summary: cleanText(place.summary, 380),
      category: place.category,
      publishedAt: toIsoTimestamp(place.firstSeen, fallbackIso),
    });
  }

  for (const movie of bundle.movies.slice(0, 6)) {
    items.push({
      id: `urn:ubigo:${citySlug}:movie:${movie.id}`,
      title: cleanText(`[Sinema · ${cityName}] ${movie.name}`, 180),
      link: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/sinema/${movie.slug}/`),
      summary: cleanText(
        movie.overview ?? `${movie.genres.join(', ')} · Vizyon: ${movie.releaseDateTR}`,
        380,
      ),
      category: 'Sinema',
      publishedAt: toIsoTimestamp(movie.firstSeen ?? movie.releaseDateTR, fallbackIso),
    });
  }

  for (const route of bundle.routes.slice(0, 4)) {
    items.push({
      id: `urn:ubigo:${citySlug}:route:${route.id}`,
      title: cleanText(`[Rota · ${cityName}] ${route.name}`, 180),
      link: buildCanonicalUrl(siteOrigin, baseUrl, `/${citySlug}/rota/${route.slug}/`),
      summary: cleanText(`${route.subtitle} (${route.stops.length} durak)`, 380),
      category: 'Hazır Rota',
      publishedAt: fallbackIso,
    });
  }

  return items;
}

/** Collects newest Ankara items for RSS & Atom feeds (preserved for unit tests). */
export function buildAnkaraFeedEntries(siteOrigin: string, baseUrl: string): FeedEntry[] {
  return buildCityFeedEntries(getCityBundle('ankara'), siteOrigin, baseUrl)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 45);
}

/** Collects newest places, events, movies, and routes across all enabled cities. */
export function buildAllFeedEntries(siteOrigin: string, baseUrl: string): FeedEntry[] {
  const items: FeedEntry[] = [];
  for (const bundle of getCityBundles()) {
    items.push(...buildCityFeedEntries(bundle, siteOrigin, baseUrl));
  }
  return items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 60);
}

export function buildRssXml(
  entries: readonly FeedEntry[],
  siteOrigin: string,
  baseUrl: string,
  updatedAt: string,
): string {
  const homeUrl = buildCanonicalUrl(siteOrigin, baseUrl, '/');
  const feedUrl = buildCanonicalUrl(siteOrigin, baseUrl, '/rss.xml');
  const lastBuild = new Date(Date.parse(updatedAt) || Date.now()).toUTCString();

  const itemsXml = entries
    .map((item) => {
      const pubDate = new Date(Date.parse(item.publishedAt) || Date.now()).toUTCString();
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(item.category)}</category>
      <description>${escapeXml(item.summary)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Ubigo — Yeni Mekanlar, Etkinlikler ve Sinema</title>
    <link>${escapeXml(homeUrl)}</link>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    <description>Ankara için reklamsız, sıfır üyelikli şehir keşif ve etkinlik akışı.</description>
    <language>tr</language>
    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;
}

export function buildAtomXml(
  entries: readonly FeedEntry[],
  siteOrigin: string,
  baseUrl: string,
  updatedAt: string,
): string {
  const homeUrl = buildCanonicalUrl(siteOrigin, baseUrl, '/');
  const feedUrl = buildCanonicalUrl(siteOrigin, baseUrl, '/atom.xml');
  const updatedIso = toIsoTimestamp(updatedAt, '2026-12-08T00:00:00.000Z');

  const entriesXml = entries
    .map(
      (item) => `  <entry>
    <id>${escapeXml(item.id)}</id>
    <title>${escapeXml(item.title)}</title>
    <link href="${escapeXml(item.link)}" rel="alternate" type="text/html" />
    <updated>${escapeXml(item.publishedAt)}</updated>
    <category term="${escapeXml(item.category)}" />
    <summary>${escapeXml(item.summary)}</summary>
  </entry>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="tr">
  <id>${escapeXml(feedUrl)}</id>
  <title>Ubigo — Yeni Mekanlar, Etkinlikler ve Sinema</title>
  <subtitle>Ankara için reklamsız şehir keşif, etkinlik ve vizyon akışı.</subtitle>
  <link href="${escapeXml(feedUrl)}" rel="self" type="application/atom+xml" />
  <link href="${escapeXml(homeUrl)}" rel="alternate" type="text/html" />
  <updated>${escapeXml(updatedIso)}</updated>
  <author>
    <name>Ubigo Editör</name>
  </author>
${entriesXml}
</feed>
`;
}
