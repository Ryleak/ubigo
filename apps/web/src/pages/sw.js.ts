import type { APIRoute } from 'astro';
import { getCityBundles, getDefaultCitySlug } from '../lib/data';
import { CACHE_PREFIX, buildCacheVersion, normalizeBasePath } from '../lib/pwa';

export const GET: APIRoute = () => {
  const base = normalizeBasePath(import.meta.env.BASE_URL);
  const bundles = getCityBundles();
  const defaultCity = getDefaultCitySlug();

  const signature = bundles
    .map((b) =>
      [
        b.config.slug,
        b.meta.updatedAt,
        b.meta.counts.totalVenues,
        b.meta.counts.events,
        b.meta.counts.movies,
        b.meta.counts.routes,
        b.meta.counts.daytrips,
      ].join(':'),
    )
    .join('|');
  const latestUpdatedAt =
    bundles
      .map((b) => b.meta.updatedAt)
      .sort()
      .pop() ?? '2026-12-08T00:00:00.000Z';
  const cacheName = buildCacheVersion(latestUpdatedAt, signature);

  const defaultOfflineUrl = `${base}/${defaultCity}/cevrimdisi/`;
  const cityOfflineUrls: Record<string, string> = {};
  const precacheUrls: string[] = [`${base}/`];

  for (const b of bundles) {
    const slug = b.config.slug;
    const offline = `${base}/${slug}/cevrimdisi/`;
    cityOfflineUrls[slug] = offline;
    precacheUrls.push(
      `${base}/${slug}/`,
      offline,
      `${base}/${slug}/kesfet/`,
      `${base}/${slug}/yemek/`,
      `${base}/${slug}/rotalar/`,
      `${base}/${slug}/favoriler/`,
    );
  }

  precacheUrls.push(
    `${base}/manifest.webmanifest`,
    `${base}/favicon.svg`,
    `${base}/icons/icon-192.png`,
    `${base}/icons/icon-512.png`,
    `${base}/icons/icon-maskable-512.png`,
    `${base}/icons/icon-maskable.svg`,
    `${base}/icons/apple-touch-icon.png`,
  );

  const script = `/* Ubigo Service Worker — generated at build time */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const CACHE_PREFIX = ${JSON.stringify(CACHE_PREFIX)};
const BASE_PATH = ${JSON.stringify(base)};
const DEFAULT_OFFLINE_URL = ${JSON.stringify(defaultOfflineUrl)};
const CITY_OFFLINE_URLS = ${JSON.stringify(cityOfflineUrls)};
const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};

function isSameOriginGet(request) {
  if (request.method !== 'GET') return false;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return false;
  try {
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return false;
    if (BASE_PATH && url.pathname !== BASE_PATH && !url.pathname.startsWith(BASE_PATH + '/')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function resolveOfflineFallbackUrl(requestUrl) {
  try {
    const pathname = new URL(requestUrl).pathname;
    const stripped = BASE_PATH && pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) : pathname;
    const seg = stripped.split('/').filter(Boolean)[0];
    if (seg && CITY_OFFLINE_URLS[seg]) return CITY_OFFLINE_URLS[seg];
  } catch {
    // Fallback to default city
  }
  return DEFAULT_OFFLINE_URL;
}

async function discoverAssetsFromHtml(htmlText) {
  const found = [];
  const assetRe = /(?:href|src|component-url|renderer-url)="([^"]+\\.(?:css|js)[^"]*)"/gi;
  let match;
  while ((match = assetRe.exec(htmlText)) !== null) {
    const assetUrl = match[1];
    if (assetUrl && assetUrl.startsWith('/') && !found.includes(assetUrl)) {
      found.push(assetUrl);
    }
  }
  return found;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Tek bir eksik sayfa kurulumu düşürmesin; yalnız çevrimdışı sayfası zorunlu
      await Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)));
      if (!(await cache.match(DEFAULT_OFFLINE_URL))) {
        await cache.add(DEFAULT_OFFLINE_URL);
      }
      try {
        const offlineRes = await cache.match(DEFAULT_OFFLINE_URL);
        if (offlineRes) {
          const html = await offlineRes.clone().text();
          const assetUrls = await discoverAssetsFromHtml(html);
          if (assetUrls.length > 0) {
            await cache.addAll(assetUrls);
          }
        }
      } catch {
        // Asset precache is best-effort
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

// Önbelleğe yazma (kota dolu, depolama kapalı) başarısız olsa da ağdan gelen yanıt gösterilir
async function saveToCache(request, response) {
  try {
    if (!response || !response.ok || response.type !== 'basic') return;
    const copy = response.clone();
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, copy);
  } catch {
    // Önbellek isteğe bağlıdır
  }
}

async function handleNavigation(request) {
  let networkRes;
  try {
    networkRes = await fetch(request);
  } catch {
    networkRes = undefined;
  }
  if (networkRes) {
    await saveToCache(request, networkRes);
    return networkRes;
  }
  try {
    const cache = await caches.open(CACHE_NAME);
    const exactMatch = await cache.match(request);
    if (exactMatch) return exactMatch;
    const pathMatch = await cache.match(request, { ignoreSearch: true });
    if (pathMatch) return pathMatch;
    const offlineUrl = resolveOfflineFallbackUrl(request.url);
    const offlineFallback = await cache.match(offlineUrl);
    if (offlineFallback) return offlineFallback;
  } catch {
    // Önbellek de okunamadı
  }
  return new Response('Çevrimdışı', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function handleStaleWhileRevalidate(event) {
  let cached;
  try {
    const cache = await caches.open(CACHE_NAME);
    cached = await cache.match(event.request);
  } catch {
    cached = undefined;
  }

  const revalidate = fetch(event.request)
    .then(async (networkRes) => {
      await saveToCache(event.request, networkRes);
      return networkRes;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(revalidate);
    return cached;
  }

  const networkRes = await revalidate;
  if (networkRes) return networkRes;
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  if (!isSameOriginGet(event.request)) return;
  // Sürüm denetimi her zaman ağdan gelir
  if (event.request.cache === 'no-store') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(handleNavigation(event.request));
    return;
  }
  event.respondWith(handleStaleWhileRevalidate(event));
});
`;

  return new Response(script, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, max-age=0, must-revalidate',
    },
  });
};
