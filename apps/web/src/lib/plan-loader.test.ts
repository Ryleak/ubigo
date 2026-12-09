import { describe, expect, it } from 'vitest';
import { ankaraNeighborhoods, ankaraPlaces, getCityBundle } from './data';
import { buildPlanDataset } from './plan-data';
import {
  PLAN_FEATURED_SHARD,
  PlanPlaceStore,
  parsePlanIndexPayload,
  parsePlanShardPayload,
  planShardUrl,
  shardIdForNeighborhood,
  shardIdsForPreferences,
} from './plan-loader';
import { DEFAULT_PLAN_PREFERENCES } from './planner';

const dataset = buildPlanDataset('ankara', getCityBundle('ankara').places);

function fakeFetch(calls: string[]) {
  return async (url: string) => {
    calls.push(url);
    const shardMatch = /\/plan\/veri\/([a-z0-9-]+)\.json$/.exec(url);
    const id = shardMatch?.[1] ?? '';
    if (id === 'dizin') {
      return {
        ok: true,
        json: async () => JSON.parse(JSON.stringify({ v: 1, shards: dataset.index })),
      };
    }
    const places = dataset.shards.get(id);
    if (!places) return { ok: false, json: async () => null };
    return { ok: true, json: async () => JSON.parse(JSON.stringify({ v: 1, places })) };
  };
}

describe('plan veri parçaları ve tembel yükleme', () => {
  it('builds per-neighborhood shards, a featured shard and a slug index covering every place', () => {
    const ids = dataset.manifest.shards.map((s) => s.id);
    expect(ids).toContain(PLAN_FEATURED_SHARD);
    expect(ids).toContain(shardIdForNeighborhood('kizilay'));
    const semtTotal = dataset.manifest.shards
      .filter((s) => s.id !== PLAN_FEATURED_SHARD)
      .reduce((acc, s) => acc + s.count, 0);
    expect(semtTotal).toBe(ankaraPlaces.length);
    const indexed = new Set(
      Object.entries(dataset.index)
        .filter(([id]) => id !== PLAN_FEATURED_SHARD)
        .flatMap(([, slugs]) => slugs),
    );
    expect(indexed.size).toBe(ankaraPlaces.length);
    // Lite records carry no summary/badges payload
    const sample = dataset.shards.get(PLAN_FEATURED_SHARD)?.[0] as unknown as Record<
      string,
      unknown
    >;
    expect(sample.summary).toBeUndefined();
    expect(shardIdForNeighborhood('../../etc')).toBe('semt-diger');
  });

  it('chooses the selected neighborhood, its neighbors and the Sunday neighborhood', () => {
    const kizilay = ankaraNeighborhoods.find((n) => n.slug === 'kizilay');
    const ids = shardIdsForPreferences(
      {
        ...DEFAULT_PLAN_PREFERENCES,
        neighborhood: 'kizilay',
        duration: 'hafta-sonu',
        neighborhood2: 'ulus',
      },
      ankaraNeighborhoods,
      dataset.manifest,
    );
    expect(ids).toContain(PLAN_FEATURED_SHARD);
    expect(ids).toContain('semt-kizilay');
    expect(ids).toContain('semt-ulus');
    for (const nb of kizilay?.neighbors ?? []) {
      const id = shardIdForNeighborhood(nb);
      if (dataset.manifest.shards.some((s) => s.id === id)) expect(ids).toContain(id);
    }
    expect(
      shardIdsForPreferences(
        { ...DEFAULT_PLAN_PREFERENCES, neighborhood: 'tumu' },
        ankaraNeighborhoods,
        dataset.manifest,
      ),
    ).toEqual([PLAN_FEATURED_SHARD]);
  });

  it('drops malformed or hostile shard records and rejects wrong envelopes', () => {
    const good = dataset.shards.get('semt-kizilay')?.[0];
    const parsed = parsePlanShardPayload({
      v: 1,
      places: [
        good,
        { ...good, slug: '<script>' },
        { ...good, geo: { lat: 999, lng: 0 } },
        { ...good, priceLevel: 9 },
        { ...good, category: 'X Y' },
        'metin',
        null,
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsePlanShardPayload({ v: 2, places: [good] })).toEqual([]);
    expect(parsePlanShardPayload(null)).toEqual([]);
    expect(parsePlanIndexPayload({ v: 1, shards: { 'semt-../x': ['a'] } }).size).toBe(0);
  });

  it('loads shards lazily once, dedupes places and resolves shared slugs via the index', async () => {
    const calls: string[] = [];
    const store = new PlanPlaceStore('/taban', 'ankara', dataset.manifest, fakeFetch(calls));
    await Promise.all([
      store.ensure([PLAN_FEATURED_SHARD, 'semt-kizilay']),
      store.ensure(['semt-kizilay', 'semt-yok-boyle']),
    ]);
    expect(calls.filter((c) => c.endsWith('semt-kizilay.json'))).toHaveLength(1);
    expect(calls.some((c) => c.includes('semt-yok-boyle'))).toBe(false);
    expect(calls[0]).toBe(planShardUrl('/taban', 'ankara', PLAN_FEATURED_SHARD));
    const slugs = store.places.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const ulusPlace = ankaraPlaces.find((p) => p.neighborhood === 'ulus');
    if (ulusPlace && !store.places.some((p) => p.slug === ulusPlace.slug)) {
      await store.ensureSlugs([ulusPlace.slug]);
      expect(calls.some((c) => c.endsWith('dizin.json'))).toBe(true);
      expect(store.places.some((p) => p.slug === ulusPlace.slug)).toBe(true);
    }
  });
});
