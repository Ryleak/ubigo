import { describe, expect, it } from 'vitest';
import { PlaceSchema, type Place } from '../schemas/index.js';
import { dedupePlaces, jaroWinkler, normalizedNameSimilarity } from './dedupe.js';

const NOW = '2026-12-08T10:00:00Z';

function makePlace(overrides: Partial<Place> & { id: string; name: string }): Place {
  return PlaceSchema.parse({
    city: 'ankara',
    kind: 'place',
    slug: overrides.id,
    category: 'yemek',
    subcategories: ['Kebap'],
    summary: 'Ankara lezzet durağı.',
    district: 'Çankaya',
    neighborhood: 'balgat',
    neighborhoodLabel: 'Balgat',
    address: 'Balgat Cad. Çankaya/Ankara',
    geo: { lat: 39.9041, lng: 32.8184 },
    priceLevel: 2,
    score: 80,
    badges: [],
    tags: [],
    verified: false,
    firstSeen: '2026-12-01T10:00:00Z',
    lastSeen: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    status: 'active',
    sources: [
      {
        source: 'ubigo-curated',
        externalId: overrides.id,
        url: 'https://www.google.com/maps/search/?api=1&query=39.9041,32.8184',
        fetchedAt: '2026-12-01T10:00:00Z',
      },
    ],
    links: {
      googleMaps: 'https://www.google.com/maps/search/?api=1&query=39.9041,32.8184',
    },
    ...overrides,
  });
}

describe('dedupePlaces — Jaro-Winkler + haversine + external ID matching', () => {
  it('computes Turkish-normalized Jaro-Winkler similarity accurately', () => {
    expect(jaroWinkler('duveroglu', 'duveroglu')).toBe(1);
    const sim = normalizedNameSimilarity('Düveroğlu Kebap', 'Duveroglu Kebap Salonu');
    expect(sim).toBeGreaterThanOrEqual(0.88);
  });

  it('merges same venue within 60 m and >= 0.88 similarity while protecting curated metadata', () => {
    const curated = makePlace({
      id: 'duveroglu-kebap-balgat',
      name: 'Düveroğlu Kebap',
      summary: 'Küratör özeti korunmalı.',
      score: 94,
      verified: true,
      badges: ['editor-secimi'],
      geo: { lat: 39.9041, lng: 32.8184 },
    });

    const osmIncoming = makePlace({
      id: 'duveroglu-osm-1',
      name: 'Duveroglu Kebap',
      summary: 'OSM ham özeti',
      score: 70,
      verified: false,
      lastSeen: NOW,
      openingHours: 'Mo-Su 11:00-22:30',
      geo: { lat: 39.90425, lng: 32.8185 }, // ~20 meters away
      sources: [
        {
          source: 'osm-overpass',
          externalId: 'node/9001001',
          url: 'https://www.openstreetmap.org/node/9001001',
          fetchedAt: NOW,
        },
      ],
      links: {
        googleMaps: 'https://www.google.com/maps/search/?api=1&query=39.90425,32.8185',
        website: 'https://duveroglu.example.tr',
      },
    });

    const res = dedupePlaces([curated], [osmIncoming], NOW);
    expect(res.places).toHaveLength(1);
    expect(res.mergedCount).toBe(1);
    expect(res.addedCount).toBe(0);
    expect(res.places[0]?.summary).toBe('Küratör özeti korunmalı.');
    expect(res.places[0]?.score).toBe(94);
    expect(res.places[0]?.openingHours).toBe('Mo-Su 11:00-22:30');
    expect(res.places[0]?.links.website).toBe('https://duveroglu.example.tr/');
    expect(res.places[0]?.sources).toHaveLength(2);
    expect(res.places[0]?.firstSeen).toBe('2026-12-01T10:00:00Z');
    expect(res.places[0]?.lastSeen).toBe(NOW);
  });

  it('logs conflicts for ambiguous proximity or distance drift without merging blindly', () => {
    const existing = makePlace({
      id: 'ayranci-kahve',
      name: 'Ayrancı Kahve Evi',
      geo: { lat: 39.8995, lng: 32.8565 },
      sources: [
        {
          source: 'osm-overpass',
          externalId: 'node/776',
          url: 'https://www.openstreetmap.org/node/776',
          fetchedAt: NOW,
        },
      ],
    });

    // İki ayrı OSM şubesi, ~140 m arayla aynı ad -> name-distance-drift çakışması, ayrı kalır
    const drifted = makePlace({
      id: 'ayranci-kahve-2',
      name: 'Ayrancı Kahve Evi',
      geo: { lat: 39.9008, lng: 32.8565 },
      sources: [
        {
          source: 'osm-overpass',
          externalId: 'node/777',
          url: 'https://www.openstreetmap.org/node/777',
          fetchedAt: NOW,
        },
      ],
    });

    const res = dedupePlaces([existing], [drifted], NOW);
    expect(res.places).toHaveLength(2);
    expect(res.conflicts.some((c) => c.reason === 'name-distance-drift')).toBe(true);
  });

  it('merges a curated venue with the same-named OSM record up to 400 m away (curated wins)', () => {
    const curated = makePlace({
      id: 'segmenler-parki',
      name: 'Seğmenler Parkı',
      geo: { lat: 39.8965, lng: 32.8605 },
    });
    const osm = makePlace({
      id: 'segmenler-parki-abc123',
      name: 'Seğmenler Parkı',
      summary: 'Otomatik özet.',
      geo: { lat: 39.8995, lng: 32.8605 },
      verified: false,
      sources: [
        {
          source: 'osm-overpass',
          externalId: 'way/1001',
          url: 'https://www.openstreetmap.org/way/1001',
          fetchedAt: NOW,
        },
      ],
    });

    const res = dedupePlaces([curated], [osm], NOW);
    expect(res.places).toHaveLength(1);
    expect(res.places[0]?.id).toBe('segmenler-parki');
    expect(res.places[0]?.summary).toBe(curated.summary);
    expect(res.places[0]?.sources.map((s) => s.source).sort()).toEqual([
      'osm-overpass',
      'ubigo-curated',
    ]);
  });

  it('lets an incoming curated record override an OSM-only record it matches', () => {
    const osm = makePlace({
      id: 'cafe-x-abc123',
      name: 'Cafe X',
      summary: 'Otomatik özet.',
      geo: { lat: 39.91, lng: 32.85 },
      sources: [
        {
          source: 'osm-overpass',
          externalId: 'node/55',
          url: 'https://www.openstreetmap.org/node/55',
          fetchedAt: NOW,
        },
      ],
    });
    const curated = makePlace({
      id: 'cafe-x',
      name: 'Cafe X',
      summary: 'Editör özeti.',
      geo: { lat: 39.91001, lng: 32.85001 },
      badges: ['gizli-cevher'],
    });

    const res = dedupePlaces([osm], [curated], NOW);
    expect(res.places).toHaveLength(1);
    expect(res.places[0]?.id).toBe('cafe-x');
    expect(res.places[0]?.summary).toBe('Editör özeti.');
    expect(res.places[0]?.badges).toContain('gizli-cevher');
  });

  it('doğrulanmış kaydın aynı noktadaki eski otomatik ikizini tek kayıtta toplar', () => {
    const osm = (id: string, name: string, lat: number) =>
      makePlace({
        id,
        name,
        category: 'kahve',
        geo: { lat, lng: 32.82 },
        sources: [
          {
            source: 'osm-overpass',
            externalId: `node/${id}`,
            url: 'https://www.openstreetmap.org/node/1',
            fetchedAt: NOW,
          },
        ],
      });
    const curated = makePlace({
      id: 'ornek-kahve-1919-sube',
      name: 'Örnek Kahve 1919 (7. Cadde)',
      verified: true,
      geo: { lat: 39.92, lng: 32.82 },
    });
    const twin = osm('ikiz', 'Örnek Kahve 1919', 39.9205);
    const branch = osm('baska-sube', 'Örnek Kahve 1919', 39.925);
    const other = osm('komsu', 'Örnek Pastane', 39.92);

    const res = dedupePlaces([curated, twin, branch, other], [], NOW);
    expect(res.places.map((p) => p.id)).toEqual(['ornek-kahve-1919-sube', 'baska-sube', 'komsu']);
    expect(res.places[0]?.sources.map((s) => s.externalId)).toContain('node/ikiz');
    // Sonraki toplamada aynı OSM kaydı yeni kart açmaz.
    expect(dedupePlaces(res.places, [twin], NOW).places).toHaveLength(3);
  });
});
