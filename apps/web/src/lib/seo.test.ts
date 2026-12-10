import { describe, expect, it } from 'vitest';
import { ankaraEvents, ankaraMovies, ankaraPlaces, ankaraRoutes } from './data';
import {
  buildAnkaraFeedEntries,
  buildAtomXml,
  buildCanonicalUrl,
  buildEventJsonLd,
  buildMovieJsonLd,
  buildPlaceJsonLd,
  buildRouteJsonLd,
  buildRssXml,
  buildSitemapIndexXml,
  buildSitemapXml,
  buildWebsiteJsonLd,
  escapeXml,
  getAnkaraSitemapEntries,
  serializeSafeJsonLd,
} from './seo';
import { GUIDES } from './guides';

describe('SEO, safe JSON-LD, sitemap & RSS/Atom builders', () => {
  it('neutralizes </script>, HTML tags, and line separators in serializeSafeJsonLd', () => {
    const payload = {
      name: 'Test </script><script>alert(1)</script> & Co.',
      desc: 'Line\u2028Break\u2029End',
    };
    const serialized = serializeSafeJsonLd(payload);
    expect(serialized).not.toContain('</script>');
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u0026');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('builds valid schema.org JSON-LD for WebSite, Place, Event, Route, and Movie', () => {
    const site = buildWebsiteJsonLd(
      'https://ubigo.github.io',
      '/',
      'https://ubigo.github.io/og/ankara.png',
    );
    expect(site['@type']).toBe('WebSite');

    const restaurant = ankaraPlaces.find((p) => p.category === 'yemek');
    const cafe = ankaraPlaces.find((p) => p.category === 'kahve');
    expect(restaurant).toBeDefined();
    expect(cafe).toBeDefined();

    if (restaurant) {
      const ld = buildPlaceJsonLd(
        restaurant,
        buildCanonicalUrl('https://ubigo.github.io', '/', `/ankara/mekan/${restaurant.slug}/`),
        'https://ubigo.github.io/og/ankara.png',
      );
      expect(ld['@type']).toBe('Restaurant');
      expect((ld.geo as { '@type': string })['@type']).toBe('GeoCoordinates');
    }
    if (cafe) {
      const ld = buildPlaceJsonLd(
        cafe,
        buildCanonicalUrl('https://ubigo.github.io', '/', `/ankara/mekan/${cafe.slug}/`),
        'https://ubigo.github.io/og/ankara.png',
      );
      expect(ld['@type']).toBe('CafeOrCoffeeShop');
    }

    const ev = ankaraEvents[0];
    expect(ev).toBeDefined();
    if (ev) {
      const ld = buildEventJsonLd(
        ev,
        `https://ubigo.github.io/ankara/etkinlik/${ev.slug}/`,
        `https://ubigo.github.io/og/etkinlik/${ev.slug}.png`,
      );
      expect(ld['@type']).toBe('Event');
      expect(ld.startDate).toBe(ev.startsAt);
    }

    const route = ankaraRoutes[0];
    expect(route).toBeDefined();
    if (route) {
      const ld = buildRouteJsonLd(
        route,
        `https://ubigo.github.io/ankara/rota/${route.slug}/`,
        `https://ubigo.github.io/og/rota/${route.slug}.png`,
      );
      expect(ld['@type']).toBe('TouristTrip');
    }

    const movie = ankaraMovies[0];
    expect(movie).toBeDefined();
    if (movie) {
      const ld = buildMovieJsonLd(
        movie,
        `https://ubigo.github.io/ankara/sinema/${movie.slug}/`,
        `https://ubigo.github.io/og/sinema/${movie.slug}.png`,
      );
      expect(ld['@type']).toBe('Movie');
    }
  });

  it('builds complete sitemap & sitemap-index excluding offline fallback', () => {
    const entries = getAnkaraSitemapEntries('https://ubigo.github.io', '/find-place/');
    expect(entries.length).toBe(
      12 +
        GUIDES.length +
        ankaraPlaces.length +
        ankaraEvents.length +
        ankaraMovies.length +
        ankaraRoutes.length,
    );
    expect(entries.some((e) => e.loc.includes('/ankara/katki/'))).toBe(false);
    expect(entries.some((e) => e.loc.includes('/ankara/cevrimdisi/'))).toBe(false);
    expect(entries.every((e) => e.loc.startsWith('https://ubigo.github.io/find-place/'))).toBe(
      true,
    );

    const xml = buildSitemapXml(entries);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<loc>https://ubigo.github.io/find-place/ankara/</loc>');

    const idx = buildSitemapIndexXml(
      'https://ubigo.github.io/find-place/sitemap.xml',
      '2026-12-08',
    );
    expect(idx).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(idx).toContain('<loc>https://ubigo.github.io/find-place/sitemap.xml</loc>');
  });

  it('escapes XML characters and builds valid RSS 2.0 and Atom 1.0 feeds', () => {
    expect(escapeXml('<script attr="x">&\x00test</script>')).toBe(
      '&lt;script attr=&quot;x&quot;&gt;&amp;test&lt;/script&gt;',
    );

    const feedEntries = buildAnkaraFeedEntries('https://ubigo.github.io', '/');
    expect(feedEntries.length).toBeGreaterThan(15);

    const rss = buildRssXml(feedEntries, 'https://ubigo.github.io', '/', '2026-12-08T06:50:00Z');
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain('<item>');

    const atom = buildAtomXml(feedEntries, 'https://ubigo.github.io', '/', '2026-12-08T06:50:00Z');
    expect(atom).toContain('<feed xmlns="http://www.w3.org/2005/Atom"');
    expect(atom).toContain('<entry>');
  });
});
