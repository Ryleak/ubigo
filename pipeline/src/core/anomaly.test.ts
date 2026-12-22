import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PlaceSchema, type Place } from '../schemas/index.js';
import { runPlacesPipeline } from '../cli/places-runner.js';
import { evaluateAnomalyGate } from './anomaly.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

function makePlace(id: string, overrides: Partial<Place> = {}): Place {
  return PlaceSchema.parse({
    id,
    city: 'ankara',
    kind: 'place',
    name: `Mekan ${id}`,
    slug: id,
    category: 'yemek',
    subcategories: ['Kebap'],
    summary: 'Ankara mekanı.',
    district: 'Çankaya',
    neighborhood: 'kizilay',
    neighborhoodLabel: 'Kızılay',
    address: 'Kızılay Meydanı, Çankaya/Ankara',
    geo: { lat: 39.9208, lng: 32.8541 },
    priceLevel: 2,
    openingHours: 'Mo-Su 10:00-22:00',
    score: 82,
    badges: [],
    tags: [],
    verified: true,
    firstSeen: '2026-12-07T10:00:00Z',
    lastSeen: '2026-12-07T10:00:00Z',
    updatedAt: '2026-12-07T10:00:00Z',
    status: 'active',
    sources: [
      {
        source: 'ubigo-curated',
        externalId: id,
        url: 'https://www.google.com/maps/search/?api=1&query=39.9208,32.8541',
        fetchedAt: '2026-12-07T10:00:00Z',
      },
    ],
    links: {
      googleMaps: 'https://www.google.com/maps/search/?api=1&query=39.9208,32.8541',
    },
    ...overrides,
  });
}

describe('Anomaly Gate — halts on >40% drop, validation spike, or field collapse', () => {
  it('passes when dataset is healthy', () => {
    const prev = Array.from({ length: 10 }, (_, i) => makePlace(`p-${i}`));
    const next = Array.from({ length: 10 }, (_, i) => makePlace(`p-${i}`));
    const report = evaluateAnomalyGate({
      previousPlaces: prev,
      nextPlaces: next,
      sourceRuns: [
        { source: 'osm-overpass', status: 'ok', rawCount: 10, validCount: 10, skippedCount: 0 },
      ],
    });
    expect(report.passed).toBe(true);
    expect(report.violations).toHaveLength(0);
  });

  it('halts when total active places drop more than 40%', () => {
    const prev = Array.from({ length: 10 }, (_, i) => makePlace(`p-${i}`));
    const next = Array.from({ length: 5 }, (_, i) => makePlace(`p-${i}`)); // 50% drop
    const report = evaluateAnomalyGate({
      previousPlaces: prev,
      nextPlaces: next,
      sourceRuns: [],
    });
    expect(report.passed).toBe(false);
    expect(report.violations.some((v) => v.code === 'COUNT_DROP_EXCEEDED')).toBe(true);
  });

  it('halts when openingHours coverage collapses or validation failures spike', () => {
    const prev = Array.from({ length: 10 }, (_, i) => makePlace(`p-${i}`)); // 100% hours
    const next = Array.from({ length: 10 }, (_, i) =>
      makePlace(`p-${i}`, { openingHours: undefined }),
    ); // 0% hours
    const report = evaluateAnomalyGate({
      previousPlaces: prev,
      nextPlaces: next,
      sourceRuns: [
        { source: 'osm-overpass', status: 'ok', rawCount: 10, validCount: 3, skippedCount: 7 },
      ],
    });
    expect(report.passed).toBe(false);
    expect(report.violations.some((v) => v.code === 'FIELD_COMPLETENESS_COLLAPSE')).toBe(true);
    expect(report.violations.some((v) => v.code === 'VALIDATION_FAILURE_SPIKE')).toBe(true);
  });

  it(
    'halts pipeline runner with exitCode=1 on corrupt OSM fixture without overwriting good data',
    { timeout: 30_000 },
    async () => {
      const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ubigo-anomaly-'));
      try {
        await cp(path.join(repoRoot, 'data'), path.join(tmpDir, 'data'), { recursive: true });
        await cp(
          path.join(repoRoot, 'pipeline', 'fixtures'),
          path.join(tmpDir, 'pipeline', 'fixtures'),
          { recursive: true },
        );

        const metaBefore = await readFile(path.join(tmpDir, 'data', 'ankara', 'meta.json'), 'utf8');
        const outcome = await runPlacesPipeline({
          rootDir: tmpDir,
          city: 'ankara',
          osmFixturePath: path.join(tmpDir, 'pipeline', 'fixtures', 'corrupt-anomaly-osm.json'),
        });

        expect(outcome.exitCode).toBe(1);
        expect(outcome.anomalyReport.passed).toBe(false);
        const metaAfter = await readFile(path.join(tmpDir, 'data', 'ankara', 'meta.json'), 'utf8');
        expect(metaAfter).toBe(metaBefore);

        // Verify actual CLI process also exits with code 1 when fed corrupt fixture
        const tsxLoaderUrl = pathToFileURL(
          path.join(repoRoot, 'pipeline', 'node_modules', 'tsx', 'dist', 'loader.mjs'),
        ).href;
        const cliRes = spawnSync(
          process.execPath,
          [
            '--import',
            tsxLoaderUrl,
            path.join(repoRoot, 'pipeline', 'src', 'cli', 'run-places.ts'),
            '--osm-fixture=pipeline/fixtures/corrupt-anomaly-osm.json',
            '--dry-run',
          ],
          { cwd: repoRoot, encoding: 'utf8' },
        );
        expect(cliRes.status).toBe(1);
        expect(cliRes.stderr).toContain('Anomali Kapısı DURDURULDU');
      } finally {
        await rm(tmpDir, { recursive: true, force: true });
      }
    },
  );
});
