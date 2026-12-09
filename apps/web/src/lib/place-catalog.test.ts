import { describe, expect, it } from 'vitest';
import type { NeighborhoodItem } from './data';
import {
  decodeCatalogEntry,
  placeDetailHref,
  selectShards,
  type CatalogManifest,
} from './place-catalog';

const nb = new Map<string, NeighborhoodItem>([
  [
    'kizilay',
    {
      slug: 'kizilay',
      name: 'Kızılay',
      district: 'Çankaya',
      geo: { lat: 39.92, lng: 32.85 },
      neighbors: [],
      vibe: '',
    },
  ],
]);

describe('place-catalog', () => {
  it('decodes a compact shard entry and builds a catalog detail link', () => {
    const p = decodeCatalogEntry(
      {
        i: 'ornek-kafe-abc123',
        n: 'Örnek Kafe',
        k: 'p',
        c: 'kahve',
        s: ['Kafe', 'Kahve'],
        h: 'kizilay',
        g: [39.92, 32.85],
        p: 2,
        r: 70,
        f: '2026-12-08',
        w: 'https://ornek.example/',
        x: 'node/1',
      },
      nb,
      'kahve-1.json',
    );
    expect(p?.neighborhoodLabel).toBe('Kızılay');
    expect(p?.summary).toContain('Kızılay');
    expect(p?.website).toBe('https://ornek.example/');
    expect(p && placeDetailHref('', 'ankara', p)).toBe(
      '/ankara/yer/?id=ornek-kafe-abc123&k=kahve-1',
    );
    expect(placeDetailHref('', 'ankara', { slug: 'anitkabir' })).toBe('/ankara/mekan/anitkabir/');
  });

  it('rejects malformed ids/coords and drops unsafe URLs', () => {
    expect(
      decodeCatalogEntry(
        { i: '<script>', n: 'x', c: 'kahve', h: 'kizilay', g: [1, 2] },
        nb,
        'a.json',
      ),
    ).toBeNull();
    expect(
      decodeCatalogEntry(
        { i: 'ok-id', n: 'x', c: 'kahve', h: 'kizilay', g: ['a', 2] },
        nb,
        'a.json',
      ),
    ).toBeNull();
    const p = decodeCatalogEntry(
      {
        i: 'ok-id',
        n: 'X',
        c: 'kahve',
        h: 'kizilay',
        g: [39.9, 32.8],
        w: ['java', 'script:alert(1)'].join(''),
        ig: 'http://insecure.example',
      },
      nb,
      'a.json',
    );
    expect(p?.website).toBeUndefined();
    expect(p?.instagram).toBeUndefined();
  });

  it('selects shards by category and neighborhood', () => {
    const m: CatalogManifest = {
      version: '1',
      generatedAt: '2026-12-08T00:00:00Z',
      total: 3,
      featuredTotal: 0,
      countsByCategory: {},
      countsByNeighborhood: {},
      shards: [
        {
          file: 'yemek-1.json',
          category: 'yemek',
          count: 1,
          neighborhoods: ['kizilay'],
          gzipBytes: 1,
        },
        {
          file: 'yemek-2.json',
          category: 'yemek',
          count: 1,
          neighborhoods: ['ulus'],
          gzipBytes: 1,
        },
        {
          file: 'kahve-1.json',
          category: 'kahve',
          count: 1,
          neighborhoods: ['kizilay'],
          gzipBytes: 1,
        },
      ],
    };
    expect(selectShards(m, { categories: ['yemek'] }).map((s) => s.file)).toEqual([
      'yemek-1.json',
      'yemek-2.json',
    ]);
    expect(selectShards(m, { neighborhood: 'kizilay' }).map((s) => s.file)).toEqual([
      'yemek-1.json',
      'kahve-1.json',
    ]);
  });
});
