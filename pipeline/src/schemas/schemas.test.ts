import { describe, expect, it } from 'vitest';
import {
  DaytripSchema,
  EventSchema,
  MovieSchema,
  PlaceSchema,
  RouteSchema,
  buildGoogleMapsRouteUrls,
  isNewEntity,
} from './index.js';

const nowIso = '2026-12-07T12:00:00Z';

describe('isNewEntity — 7-day YENİ badge window', () => {
  it('returns true within 7 days and false after 7 days', () => {
    const now = new Date('2026-12-07T12:00:00Z');
    expect(isNewEntity('2026-12-05T12:00:00Z', now)).toBe(true);
    expect(isNewEntity('2026-11-30T12:00:00Z', now)).toBe(true);
    expect(isNewEntity('2026-11-29T11:59:00Z', now)).toBe(false);
    expect(isNewEntity('invalid-date', now)).toBe(false);
  });
});

describe('PlaceSchema — validation & XSS stripping', () => {
  const basePlace = {
    id: 'ayranci-pide-1',
    city: 'ankara',
    kind: 'place',
    name: 'Ayrancı Taş Fırın Pide',
    slug: 'ayranci-tas-firin-pide',
    category: 'yemek',
    subcategories: ['Pide', 'Lahmacun'],
    summary: 'Odun ateşinde çıtır kuşbaşılı pide ve lahmacun.',
    district: 'Çankaya',
    neighborhood: 'ayranci',
    neighborhoodLabel: 'Ayrancı',
    address: 'Hoşdere Cad. Ayrancı, Çankaya/Ankara',
    geo: { lat: 39.903, lng: 32.856 },
    priceLevel: 2,
    score: 88,
    badges: ['mahalle-favorisi'],
    tags: ['grup-uygun', 'aile-dostu'],
    verified: true,
    firstSeen: nowIso,
    lastSeen: nowIso,
    updatedAt: nowIso,
    status: 'active',
    sources: [
      {
        source: 'ubigo-curated',
        externalId: 'ayranci-pide-1',
        url: 'https://www.google.com/maps/search/?api=1&query=Ayranci+Ankara',
        fetchedAt: nowIso,
      },
    ],
    links: {
      googleMaps: 'https://www.google.com/maps/search/?api=1&query=Ayranci+Ankara',
    },
  };

  it('parses valid place and strips injected HTML from name/summary', () => {
    const parsed = PlaceSchema.parse({
      ...basePlace,
      name: '<b>Ayrancı</b><script>alert(1)</script> Pide',
    });
    expect(parsed.name).toBe('Ayrancı Pide');
  });

  it('rejects non-Google-Maps or javascript URLs in links.googleMaps', () => {
    expect(
      PlaceSchema.safeParse({
        ...basePlace,
        links: { googleMaps: 'https://evil.example.com/phish' },
      }).success,
    ).toBe(false);
    expect(
      PlaceSchema.safeParse({
        ...basePlace,
        links: { googleMaps: ['java', 'script:alert(1)'].join('') },
      }).success,
    ).toBe(false);
  });
});

describe('RouteSchema & buildGoogleMapsRouteUrls', () => {
  it('generates a single Maps URL for <= 10 stops and splits > 10 stops into overlapping legs', () => {
    const stops3 = [
      { geo: { lat: 39.925, lng: 32.836 } },
      { geo: { lat: 39.941, lng: 32.854 } },
      { geo: { lat: 39.939, lng: 32.864 } },
    ];
    const single = buildGoogleMapsRouteUrls(stops3, 'walking');
    expect(single).toHaveLength(1);
    expect(single[0]).toContain('travelmode=walking');
    expect(single[0]).toContain('waypoints=39.941%2C32.854');

    const stops12 = Array.from({ length: 12 }, (_, i) => ({
      geo: { lat: 39.9 + i * 0.005, lng: 32.85 + i * 0.005 },
    }));
    const split = buildGoogleMapsRouteUrls(stops12, 'driving');
    expect(split).toHaveLength(2);
  });

  it('validates a RouteSchema cleanly', () => {
    const parsed = RouteSchema.safeParse({
      id: 'cumhuriyet-rotasi',
      city: 'ankara',
      kind: 'route',
      name: 'Anıtkabir & Cumhuriyet Rotası',
      slug: 'anitkabir-cumhuriyet-rotasi',
      subtitle: 'Ankara’ya ilk kez gelen misafirler için yarım günlük temel rota.',
      theme: 'cumhuriyet',
      durationMin: 240,
      mode: 'transit',
      bestTime: 'Sabah 09:30',
      guestFriendly: true,
      firstSeen: nowIso,
      lastSeen: nowIso,
      updatedAt: nowIso,
      status: 'active',
      verified: true,
      sources: [
        {
          source: 'ubigo-curated',
          externalId: 'cumhuriyet-rotasi',
          url: 'https://www.kulturportali.gov.tr/',
          fetchedAt: nowIso,
        },
      ],
      stops: [
        {
          order: 1,
          name: 'Anıtkabir',
          geo: { lat: 39.925, lng: 32.8369 },
          stayMin: 120,
          tip: 'Aslanlı Yol girişinden başlayın.',
        },
        {
          order: 2,
          name: 'Kurtuluş Savaşı Müzesi (I. TBMM)',
          geo: { lat: 39.9419, lng: 32.8539 },
          stayMin: 60,
          tip: 'Ulus Meydanı’na yürüyerek 3 dk.',
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});

describe('EventSchema & DaytripSchema sanity', () => {
  it('validates multi-session event with multi-provider tickets', () => {
    const res = EventSchema.safeParse({
      id: 'cso-senfoni-1',
      city: 'ankara',
      kind: 'event',
      eventType: 'klasik-muzik',
      name: 'CSO Haftalık Konser',
      slug: 'cso-haftalik-konser',
      startsAt: '2026-12-11T20:00:00+03:00',
      sessions: [{ startsAt: '2026-12-11T20:00:00+03:00', hall: 'Ziraat Bankası Ana Salon' }],
      venue: { name: 'CSO Ada Ankara', district: 'Altındağ', neighborhood: 'ulus' },
      isFree: false,
      priceMin: 150,
      priceMax: 450,
      tickets: [{ provider: 'Biletinial', url: 'https://biletinial.com/tr-tr/sehir/ankara' }],
      firstSeen: nowIso,
      lastSeen: nowIso,
      updatedAt: nowIso,
      status: 'active',
      sources: [
        {
          source: 'csoada',
          externalId: 'cso-1',
          url: 'https://csoadaankara.gov.tr/',
          fetchedAt: nowIso,
        },
      ],
    });
    expect(res.success).toBe(true);
  });

  it('rejects untrusted trail host in DaytripSchema', () => {
    const res = DaytripSchema.safeParse({
      id: 'kizilcahamam',
      city: 'ankara',
      kind: 'daytrip',
      name: 'Kızılcahamam Soğuksu',
      slug: 'kizilcahamam-soguksu',
      region: 'Kızılcahamam',
      summary: 'Çam ormanları ve termal sular.',
      geo: { lat: 40.467, lng: 32.648 },
      distanceKm: 80,
      driveMin: 65,
      bestSeasons: ['ilkbahar', 'sonbahar'],
      whatToEat: ['Bazlama', 'Yöresel gözleme'],
      whatToDo: ['Soğuksu Milli Parkı yürüyüşü'],
      links: {
        googleMaps: 'https://www.google.com/maps/search/?api=1&query=Soguksu+Kizilcahamam',
        trailUrl: 'https://not-allowed.example.com/trail',
      },
      firstSeen: nowIso,
      lastSeen: nowIso,
      updatedAt: nowIso,
      status: 'active',
      sources: [
        {
          source: 'ubigo-curated',
          externalId: 'kizilcahamam',
          url: 'https://www.kulturportali.gov.tr/',
          fetchedAt: nowIso,
        },
      ],
    });
    expect(res.success).toBe(false);
  });

  it('validates MovieSchema, strips XSS from overview, and restricts posterUrl to image.tmdb.org', () => {
    const valid = MovieSchema.safeParse({
      id: 'flow-823219',
      city: 'ankara',
      kind: 'movie',
      tmdbId: 823219,
      name: 'Flow: Bir Kedinin Yolculuğu',
      slug: 'flow-823219',
      originalTitle: 'Straume',
      releaseDateTR: '2026-12-04',
      genres: ['Animasyon', 'Macera'],
      posterUrl: 'https://image.tmdb.org/t/p/w500/zME0Ul0w48MKkYBnFRn40M5qgLh.jpg',
      overview: 'Harika bir macera.<script>alert(1)</script>',
      firstSeen: nowIso,
      lastSeen: nowIso,
      updatedAt: nowIso,
      status: 'active',
      sources: [
        {
          source: 'tmdb',
          externalId: '823219',
          url: 'https://www.themoviedb.org/movie/823219',
          fetchedAt: nowIso,
        },
      ],
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.overview).toBe('Harika bir macera.');
    }

    const badPoster = MovieSchema.safeParse({
      id: 'flow-bad-poster',
      city: 'ankara',
      kind: 'movie',
      tmdbId: 823219,
      name: 'Flow',
      slug: 'flow-bad-poster',
      originalTitle: 'Straume',
      releaseDateTR: '2026-12-04',
      genres: ['Animasyon'],
      posterUrl: 'https://evil.example.com/poster.jpg',
      firstSeen: nowIso,
      lastSeen: nowIso,
      updatedAt: nowIso,
      status: 'active',
      sources: [
        {
          source: 'tmdb',
          externalId: '823219',
          url: 'https://www.themoviedb.org/movie/823219',
          fetchedAt: nowIso,
        },
      ],
    });
    expect(badPoster.success).toBe(false);
  });
});
