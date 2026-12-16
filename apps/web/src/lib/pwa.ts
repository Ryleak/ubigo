export interface WebManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: 'any' | 'maskable' | 'any maskable';
}

export interface WebManifestShortcut {
  name: string;
  short_name?: string;
  description?: string;
  url: string;
}

export interface WebAppManifest {
  name: string;
  short_name: string;
  description: string;
  id: string;
  start_url: string;
  scope: string;
  display: 'standalone' | 'minimal-ui' | 'browser';
  orientation: 'any' | 'portrait-primary';
  lang: string;
  dir: 'ltr';
  background_color: string;
  theme_color: string;
  categories: string[];
  icons: WebManifestIcon[];
  shortcuts: WebManifestShortcut[];
}

export const CACHE_PREFIX = 'ubigo-v1-';

/** Normalizes Astro `BASE_URL` into a leading-slash path without trailing slash (or `''` for root). */
export function normalizeBasePath(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '/') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/** Deterministic 32-bit FNV-1a hash for build cache invalidation. */
export function buildCacheVersion(updatedAt: string, signature: string): string {
  const input = `${updatedAt}|${signature}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${CACHE_PREFIX}${hash.toString(16).padStart(8, '0')}`;
}

/** Builds the Ubigo Web App Manifest using the configured base path. */
export function buildManifestObject(baseUrl: string): WebAppManifest {
  const base = normalizeBasePath(baseUrl);
  const rootScope = `${base}/`;

  return {
    name: 'Ubigo Ankara — Şehir Rehberi',
    short_name: 'Ubigo',
    description:
      'Ankara’da yeme-içme, kahve, gece hayatı, etkinlikler, aktiviteler, sinema ve hazır rotalar. Sıfır reklam, sıfır üyelik, çevrimdışı destekli.',
    id: `${base}/ankara/`,
    start_url: `${base}/ankara/`,
    scope: rootScope,
    display: 'standalone',
    orientation: 'any',
    lang: 'tr',
    dir: 'ltr',
    background_color: '#faf8f5',
    theme_color: '#b84214',
    categories: ['navigation', 'travel', 'entertainment', 'food'],
    icons: [
      {
        src: `${base}/icons/icon-192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${base}/icons/icon-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${base}/icons/icon-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: `${base}/icons/icon-maskable.svg`,
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
      {
        src: `${base}/favicon.svg`,
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'Mekan Keşfet',
        short_name: 'Keşfet',
        description: 'Semt, mesafe ve ruh haline göre mekan bul',
        url: `${base}/ankara/kesfet/`,
      },
      {
        name: 'Yemek ve Kahve',
        short_name: 'Yemek',
        description: 'Semte, konuma ya da haritaya göre yemek yeri ve kahveci',
        url: `${base}/ankara/yemek/`,
      },
      {
        name: 'Etkinlik Takvimi',
        short_name: 'Etkinlik',
        description: 'Tiyatro, konser ve dans takvimi',
        url: `${base}/ankara/etkinlik/`,
      },
      {
        name: 'Plan Yap Sihirbazı',
        short_name: 'Plan Yap',
        description: '5 adımda hazır Ankara planı',
        url: `${base}/ankara/plan/`,
      },
      {
        name: 'Favorilerim',
        short_name: 'Favoriler',
        description: 'Cihazda kayıtlı favori mekanlar',
        url: `${base}/ankara/favoriler/`,
      },
    ],
  };
}

/** Returns true if a request URL is same-origin, GET, and within Ubigo's base path scope. */
export function isCacheableSameOriginRequest(
  requestUrl: string,
  method: string,
  origin: string,
  baseUrl: string,
): boolean {
  if (method.toUpperCase() !== 'GET') return false;
  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return false;
  }
  if (parsed.origin !== origin) return false;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

  const base = normalizeBasePath(baseUrl);
  if (base && parsed.pathname !== base && !parsed.pathname.startsWith(`${base}/`)) {
    return false;
  }
  return true;
}

/** Determines the caching strategy for a validated same-origin request. */
export function resolveCacheStrategy(
  mode: string,
  pathname: string,
): 'network-first-navigation' | 'stale-while-revalidate' {
  if (mode === 'navigate') return 'network-first-navigation';
  if (pathname.endsWith('/') || pathname.endsWith('.html')) return 'network-first-navigation';
  return 'stale-while-revalidate';
}

/** Returns obsolete cache keys that should be purged during SW activation. */
export function selectObsoleteCaches(
  cacheKeys: readonly string[],
  activeCacheName: string,
): string[] {
  return cacheKeys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== activeCacheName);
}

/** Safely registers Ubigo's Service Worker without inline scripts or CSP violations. */
export function registerServiceWorker(baseUrl: string): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = normalizeBasePath(baseUrl);
  const swUrl = `${base}/sw.js`;
  const scope = `${base}/`;

  const doRegister = () => {
    void navigator.serviceWorker
      .register(swUrl, { scope, updateViaCache: 'none' })
      .catch(() => undefined);
  };

  if (document.readyState === 'complete') {
    doRegister();
  } else {
    window.addEventListener('load', doRegister, { once: true });
  }
}
