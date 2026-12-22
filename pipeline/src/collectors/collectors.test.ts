import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NeighborhoodListSchema, WeatherForecastSchema } from '../schemas/index.js';
import { PoliteHttpClient } from '../core/http.js';
import { createFoursquareCollector, type FoursquareSearchResponse } from './foursquare.js';
import {
  createMetNorwayCollector,
  metSymbolToWmo,
  type MetNorwayRawResponse,
} from './met-norway.js';
import { createOsmOverpassCollector, type OverpassResponse } from './osm-overpass.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

const neighborhoods = NeighborhoodListSchema.parse(
  JSON.parse(
    readFileSync(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
  ) as unknown,
);

describe('Collector Contract Tests (offline fixtures, zero network calls)', () => {
  it('Overpass sunucularının hepsi doluysa bekleyip yeni turda dener', async () => {
    const waits: number[] = [];
    let calls = 0;
    const http = new PoliteHttpClient({
      minDelayMs: 0,
      jitterMs: 0,
      maxRetries: 0,
      respectRobotsTxt: false,
      fetchFn: async () => {
        calls += 1;
        return calls <= 2
          ? new Response('dolu', { status: 504 })
          : new Response('{"elements":[]}', { status: 200 });
      },
    });
    const collect = (roundWaitsMs: readonly number[]) =>
      createOsmOverpassCollector({
        endpointUrl: 'https://overpass-api.de/api/interpreter',
        fallbackUrls: ['https://maps.mail.ru/osm/tools/overpass/api/interpreter'],
        query: 'deneme',
        roundWaitsMs,
        sleepFn: async (ms) => {
          waits.push(ms);
        },
      }).collect({ city: 'ankara', now: new Date(), http, neighborhoods: [] });

    expect((await collect([60_000])).status).toBe('ok');
    expect(calls).toBe(3);
    expect(waits).toEqual([60_000]);

    calls = 0;
    expect((await collect([])).status).toBe('error');
  });

  it('OSM Overpass collector normalizes nodes/ways, detects disused venues, strips XSS, and rejects http/out-of-bounds', async () => {
    const fixture = JSON.parse(
      readFileSync(path.join(repoRoot, 'pipeline', 'fixtures', 'osm-overpass-ankara.json'), 'utf8'),
    ) as OverpassResponse;

    const collector = createOsmOverpassCollector({ fixtureData: fixture });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T10:00:00Z'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.status).toBe('ok');
    expect(res.rawCount).toBe(8);
    expect(res.skippedCount).toBe(2); // missing name + Istanbul out-of-bounds
    expect(res.items).toHaveLength(6);

    const kahve = res.items.find((i) => i.name.includes('Tunalı Kavaklı'));
    expect(kahve?.name).toBe('Tunalı Kavaklı Kahve');
    expect(kahve?.links.website).toBeUndefined(); // insecure http:// stripped
    expect(kahve?.links.instagram).toBe('https://www.instagram.com/tunalikavaklikahve');

    const escape = res.items.find((i) => i.name.includes('Labirent'));
    expect(escape?.kind).toBe('activity');
    expect(escape?.category).toBe('aktivite');
    expect(escape?.links.website).toBeUndefined(); // javascript: stripped

    const closed = res.items.find((i) => i.name.includes('Eski Bahçeli'));
    expect(closed?.status).toBe('closed');
  });

  it('MET Norway collector normalizes the Ankara forecast to hourly points into WeatherForecastSchema', async () => {
    const fixture = JSON.parse(
      readFileSync(path.join(repoRoot, 'pipeline', 'fixtures', 'met-norway-ankara.json'), 'utf8'),
    ) as MetNorwayRawResponse;

    const collector = createMetNorwayCollector({ fixtureData: fixture });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T10:00:00Z'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.status).toBe('ok');
    expect(res.items).toHaveLength(1);
    const parsed = WeatherForecastSchema.parse(res.items[0]);
    expect(parsed.hourly).toHaveLength(8);
    expect(parsed.hourly[0]?.time).toBe('2026-12-08T09:00:00+03:00');
    // 6 saatlik dilim saat saat tamamlanır; yağış olasılığı uydurulmaz.
    expect(parsed.hourly.slice(2).map((h) => h.tempC)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(parsed.hourly.map((h) => h.weatherCode)).toEqual([2, 45, 71, 71, 71, 71, 71, 71]);
    expect(parsed.hourly.every((h) => h.precipitationProb === undefined)).toBe(true);
    expect(metSymbolToWmo('heavyrainshowersandthunder_night')).toBe(95);
    expect(metSymbolToWmo('rain')).toBe(63);
    expect(metSymbolToWmo('clearsky_day')).toBe(0);
  });

  it('Foursquare collector skips cleanly without opt-in/key and parses fixture cleanly when enabled', async () => {
    const skippedCollector = createFoursquareCollector({ enabled: false });
    const skippedRes = await skippedCollector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T10:00:00Z'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });
    expect(skippedRes.status).toBe('skipped');

    const fixture = JSON.parse(
      readFileSync(path.join(repoRoot, 'pipeline', 'fixtures', 'foursquare-ankara.json'), 'utf8'),
    ) as FoursquareSearchResponse;
    const enabledCollector = createFoursquareCollector({ enabled: true, fixtureData: fixture });
    const res = await enabledCollector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T10:00:00Z'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.status).toBe('ok');
    expect(res.items).toHaveLength(2);
    const roastery = res.items.find((i) => i.name.includes('GOP Teras'));
    expect(roastery?.name).toBe('GOP Teras Roastery');
    expect(roastery?.category).toBe('kahve');
  });
});

describe('GitHub Actions Workflow Security Audit', () => {
  it('verifies all workflows pin external actions to full commit SHA, ban pull_request_target, and enforce persist-credentials: false', () => {
    const workflowsDir = path.join(repoRoot, '.github', 'workflows');
    const files = readdirSync(workflowsDir).filter((f) => f.endsWith('.yml'));
    expect(files).toContain('data-places.yml');
    expect(files).toContain('data-events.yml');
    expect(files).toContain('data-archive.yml');
    expect(files).toContain('health.yml');

    const usesRe = /^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm;
    for (const file of files) {
      const content = readFileSync(path.join(workflowsDir, file), 'utf8');
      expect(content).not.toContain('pull_request_target');

      for (const match of content.matchAll(usesRe)) {
        const ref = match[1] ?? '';
        if (ref.startsWith('./')) continue;
        expect(ref).toMatch(/@[0-9a-f]{40}$/);
      }

      if (content.includes('actions/checkout@')) {
        expect(content).toContain('persist-credentials: false');
      }
    }
  });
});
