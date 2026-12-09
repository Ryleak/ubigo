import { describe, expect, it } from 'vitest';
import {
  buildCacheVersion,
  buildManifestObject,
  isCacheableSameOriginRequest,
  resolveCacheStrategy,
  selectObsoleteCaches,
} from './pwa';

describe('PWA manifest & Service Worker security/caching rules', () => {
  it('builds a valid Web App Manifest respecting subpath base URLs', () => {
    const rootManifest = buildManifestObject('/');
    expect(rootManifest.start_url).toBe('/ankara/');
    expect(rootManifest.scope).toBe('/');
    expect(rootManifest.display).toBe('standalone');
    expect(rootManifest.icons.some((i) => i.purpose === 'maskable' && i.type === 'image/png')).toBe(
      true,
    );
    expect(
      rootManifest.icons.some((i) => i.purpose === 'maskable' && i.type === 'image/svg+xml'),
    ).toBe(true);

    const subpathManifest = buildManifestObject('/find-place/');
    expect(subpathManifest.start_url).toBe('/find-place/ankara/');
    expect(subpathManifest.scope).toBe('/find-place/');
    expect(subpathManifest.icons[0]?.src).toBe('/find-place/icons/icon-192.png');
  });

  it('produces deterministic build cache versions and cleans obsolete caches', () => {
    const v1 = buildCacheVersion('2026-12-08T06:50:00Z', '100:26:11');
    const v1Copy = buildCacheVersion('2026-12-08T06:50:00Z', '100:26:11');
    const v2 = buildCacheVersion('2026-12-09T06:50:00Z', '101:26:11');

    expect(v1).toBe(v1Copy);
    expect(v1).not.toBe(v2);
    expect(selectObsoleteCaches(['ubigo-v1-00000001', v1, 'other-cache'], v1)).toEqual([
      'ubigo-v1-00000001',
    ]);
  });

  it('enforces same-origin GET scope and separates navigation vs stale-while-revalidate assets', () => {
    expect(
      isCacheableSameOriginRequest(
        'https://ubigo.github.io/ankara/',
        'GET',
        'https://ubigo.github.io',
        '/',
      ),
    ).toBe(true);
    expect(
      isCacheableSameOriginRequest(
        'https://ubigo.github.io/ankara/',
        'POST',
        'https://ubigo.github.io',
        '/',
      ),
    ).toBe(false);
    expect(
      isCacheableSameOriginRequest(
        'https://image.tmdb.org/t/p/w500/poster.jpg',
        'GET',
        'https://ubigo.github.io',
        '/',
      ),
    ).toBe(false);
    expect(
      isCacheableSameOriginRequest(
        'https://ubigo.github.io/other-repo/',
        'GET',
        'https://ubigo.github.io',
        '/find-place/',
      ),
    ).toBe(false);

    expect(resolveCacheStrategy('navigate', '/ankara/')).toBe('network-first-navigation');
    expect(resolveCacheStrategy('same-origin', '/_astro/ExploreApp.js')).toBe(
      'stale-while-revalidate',
    );
  });
});
