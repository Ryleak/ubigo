import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NeighborhoodListSchema, PlaceListSchema } from '../schemas/index.js';
import { buildUpdatedMeta, writePlaceShards, type CityMeta } from './shard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

describe('writePlaceShards & meta.json updates', () => {
  it('writes neighborhood shards, category shards, index.json, and stays under 150 KB gzip budget', async () => {
    const tmpCityDir = await mkdtemp(path.join(os.tmpdir(), 'ubigo-shards-'));
    try {
      const neighborhoods = NeighborhoodListSchema.parse(
        JSON.parse(
          await readFile(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
        ) as unknown,
      );
      const places = PlaceListSchema.parse(
        JSON.parse(
          await readFile(path.join(repoRoot, 'data', 'ankara', 'curated', 'places.json'), 'utf8'),
        ) as unknown,
      );
      const prevMeta = JSON.parse(
        await readFile(path.join(repoRoot, 'data', 'ankara', 'meta.json'), 'utf8'),
      ) as CityMeta;

      const shardRes = await writePlaceShards(tmpCityDir, places, neighborhoods);
      expect(shardRes.allCount).toBe(places.length);
      expect(shardRes.oversizedShards).toEqual([]);

      const ayranci = PlaceListSchema.parse(
        JSON.parse(
          await readFile(path.join(tmpCityDir, 'places', 'ayranci.json'), 'utf8'),
        ) as unknown,
      );
      expect(ayranci.length).toBeGreaterThan(0);
      expect(ayranci.every((p) => p.neighborhood === 'ayranci')).toBe(true);

      const index = JSON.parse(
        await readFile(path.join(tmpCityDir, 'places', 'index.json'), 'utf8'),
      ) as Array<{ slug: string }>;
      expect(index).toHaveLength(places.filter((p) => p.status === 'active').length);

      const nextMeta = buildUpdatedMeta(
        prevMeta,
        places,
        [
          {
            name: 'osm-overpass',
            status: 'ok',
            lastFetchedAt: '2026-12-08T10:00:00Z',
            itemCount: 42,
          },
        ],
        '2026-12-08T10:00:00Z',
      );
      expect(nextMeta.counts.totalVenues).toBe(places.filter((p) => p.status === 'active').length);
      expect(nextMeta.sources.some((s) => s.name === 'osm-overpass' && s.itemCount === 42)).toBe(
        true,
      );
    } finally {
      await rm(tmpCityDir, { recursive: true, force: true });
    }
  });
});
