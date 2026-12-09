import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveCityConfig } from '../cities/registry.js';
import {
  createFoursquareCollector,
  type FoursquareSearchResponse,
} from '../collectors/foursquare.js';
import {
  createOsmOverpassCollector,
  OSM_CITY_AREAS,
  type OverpassResponse,
} from '../collectors/osm-overpass.js';
import type { CollectorResult } from '../collectors/base.js';
import { evaluateAnomalyGate, type AnomalyReport, type SourceRunMetric } from '../core/anomaly.js';
import { loadCuratedPlaces } from '../core/curated.js';
import { dedupePlaces } from '../core/dedupe.js';
import { reconcileLifecycleAndDiff, type PipelineState } from '../core/diff.js';
import { PoliteHttpClient } from '../core/http.js';
import { computePlaceScore, extractCommunitySignalsFromPlace } from '../core/score.js';
import {
  buildUpdatedMeta,
  writePlaceShards,
  type CityMeta,
  type CitySourceMeta,
} from '../core/shard.js';
import {
  CommunityMetricsSchema,
  NeighborhoodListSchema,
  PlaceListSchema,
  type CitySlug,
  type Place,
} from '../schemas/index.js';

export interface RunPlacesOptions {
  rootDir: string;
  city?: CitySlug;
  now?: Date;
  curatedOnly?: boolean;
  dryRun?: boolean;
  osmFixturePath?: string;
  foursquareFixturePath?: string;
  httpClient?: PoliteHttpClient;
}

export interface RunPlacesOutcome {
  exitCode: number;
  anomalyReport: AnomalyReport;
  totalPlaces: number;
  addedCount: number;
  updatedCount: number;
  conflictsCount: number;
  oversizedShards: string[];
  errorMessage?: string;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readJson<T>(p: string): Promise<T> {
  const raw = await readFile(p, 'utf8');
  return JSON.parse(raw) as T;
}

export async function runPlacesPipeline(options: RunPlacesOptions): Promise<RunPlacesOutcome> {
  const cityConfig = await resolveCityConfig(options.rootDir, options.city);
  const city: CitySlug = cityConfig.slug;
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();

  const cityDir = path.join(options.rootDir, 'data', city);
  const reviewDir = path.join(options.rootDir, 'pipeline', 'review');
  await mkdir(reviewDir, { recursive: true });

  const neighborhoods = NeighborhoodListSchema.parse(
    await readJson<unknown>(path.join(cityDir, 'neighborhoods.json')),
  );
  const curatedLoad = await loadCuratedPlaces(path.join(cityDir, 'curated'), nowIso);
  for (const bad of curatedLoad.invalidFiles) {
    console.warn(`! Elle seçilmiş dosya atlandı (curated/${bad.file}): ${bad.error.slice(0, 300)}`);
  }
  const curatedPlaces = curatedLoad.places;

  const allPlacesPath = path.join(cityDir, 'places', 'all.json');
  const previousPlaces = (await fileExists(allPlacesPath))
    ? PlaceListSchema.parse(await readJson<unknown>(allPlacesPath))
    : curatedPlaces;

  const statePath = path.join(cityDir, 'pipeline-state.json');
  const prevState: PipelineState = (await fileExists(statePath))
    ? await readJson<PipelineState>(statePath)
    : { city, updatedAt: nowIso, missingStreaks: {} };

  const metaPath = path.join(cityDir, 'meta.json');
  const prevMeta = await readJson<CityMeta>(metaPath);

  if (options.curatedOnly) {
    const emptySeen = new Map<string, ReadonlySet<string>>();
    const reconciled = reconcileLifecycleAndDiff({
      city,
      previousPlaces,
      mergedPlaces: dedupePlaces(previousPlaces, curatedPlaces, nowIso).places,
      seenIdsBySource: emptySeen,
      successfulFullSources: [],
      prevState,
      now,
    });
    const anomaly = evaluateAnomalyGate({
      previousPlaces,
      nextPlaces: reconciled.places,
      sourceRuns: [],
    });
    if (!anomaly.passed) {
      if (!options.dryRun) {
        await writeFile(
          path.join(reviewDir, 'last-anomaly-report.md'),
          `${anomaly.markdownSummary}\n`,
          'utf8',
        );
      }
      return {
        exitCode: 1,
        anomalyReport: anomaly,
        totalPlaces: reconciled.places.length,
        addedCount: 0,
        updatedCount: 0,
        conflictsCount: 0,
        oversizedShards: [],
        errorMessage: 'Anomali kapısı başarısız oldu.',
      };
    }

    if (!options.dryRun) {
      const shardRes = await writePlaceShards(cityDir, reconciled.places, neighborhoods, nowIso);
      const nextMeta = buildUpdatedMeta(prevMeta, reconciled.places, [], nowIso);
      await writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');
      await writeFile(statePath, `${JSON.stringify(reconciled.state, null, 2)}\n`, 'utf8');
      return {
        exitCode: 0,
        anomalyReport: anomaly,
        totalPlaces: shardRes.allCount,
        addedCount: reconciled.changelog.summary.added,
        updatedCount: reconciled.changelog.summary.updated,
        conflictsCount: 0,
        oversizedShards: shardRes.oversizedShards.map((s) => s.file),
      };
    }

    return {
      exitCode: 0,
      anomalyReport: anomaly,
      totalPlaces: reconciled.places.length,
      addedCount: reconciled.changelog.summary.added,
      updatedCount: reconciled.changelog.summary.updated,
      conflictsCount: 0,
      oversizedShards: [],
    };
  }

  const http = options.httpClient ?? new PoliteHttpClient();
  const prevSourceByName = new Map(prevMeta.sources.map((s) => [s.name, s]));

  const osmFixtureData = options.osmFixturePath
    ? await readJson<OverpassResponse>(options.osmFixturePath)
    : undefined;
  const fsqFixtureData = options.foursquareFixturePath
    ? await readJson<FoursquareSearchResponse>(options.foursquareFixturePath)
    : undefined;

  // İl alanı tanımlı şehirlerde (Ankara) tüm ilçeler taranır; diğerlerinde şehir sınır kutusu.
  const osmCollector = createOsmOverpassCollector({
    ...(OSM_CITY_AREAS[city] ? {} : { bounds: cityConfig.bounds }),
    cityName: cityConfig.name,
    ...(osmFixtureData ? { fixtureData: osmFixtureData } : {}),
  });
  const fsqCollector = createFoursquareCollector({
    center: cityConfig.center,
    bounds: cityConfig.bounds,
    cityName: cityConfig.name,
    ...(fsqFixtureData ? { enabled: true, fixtureData: fsqFixtureData } : {}),
  });

  const osmPrevMeta = prevSourceByName.get('osm-overpass');
  const fsqPrevMeta = prevSourceByName.get('foursquare');

  const collectorResults: Array<{
    collectorName: string;
    isFullSnapshot: boolean;
    res: CollectorResult<Place>;
    prevItemCount: number | undefined;
  }> = [];

  const osmRes = await osmCollector.collect({
    city,
    now,
    http,
    neighborhoods,
    ...(osmPrevMeta?.etag ? { etag: osmPrevMeta.etag } : {}),
    ...(osmPrevMeta?.lastModified ? { lastModified: osmPrevMeta.lastModified } : {}),
  });
  collectorResults.push({
    collectorName: osmCollector.name,
    isFullSnapshot: osmCollector.isFullSnapshot,
    res: osmRes,
    prevItemCount: osmPrevMeta?.itemCount,
  });

  const fsqRes = await fsqCollector.collect({
    city,
    now,
    http,
    neighborhoods,
    ...(fsqPrevMeta?.etag ? { etag: fsqPrevMeta.etag } : {}),
    ...(fsqPrevMeta?.lastModified ? { lastModified: fsqPrevMeta.lastModified } : {}),
  });
  collectorResults.push({
    collectorName: fsqCollector.name,
    isFullSnapshot: fsqCollector.isFullSnapshot,
    res: fsqRes,
    prevItemCount: fsqPrevMeta?.itemCount,
  });

  // Start from existing places, ensuring curated overrides/anchors stay present
  const curatedMerged = dedupePlaces(previousPlaces, curatedPlaces, nowIso);
  let workingPlaces = curatedMerged.places;
  const allConflicts = [...curatedLoad.conflicts, ...curatedMerged.conflicts];
  const seenIdsBySource = new Map<string, Set<string>>();
  const successfulFullSources: string[] = [];
  const sourceRunMetrics: SourceRunMetric[] = [];
  const sourceUpdates: CitySourceMeta[] = [];

  for (const entry of collectorResults) {
    const { res, isFullSnapshot, prevItemCount } = entry;
    sourceRunMetrics.push({
      source: res.source,
      status: res.status,
      rawCount: res.rawCount,
      validCount: res.items.length,
      skippedCount: res.skippedCount,
      ...(prevItemCount !== undefined ? { previousItemCount: prevItemCount } : {}),
    });

    if (res.status === 'ok') {
      const merged = dedupePlaces(workingPlaces, res.items, nowIso);
      workingPlaces = merged.places;
      allConflicts.push(...merged.conflicts);

      const seen = new Set<string>(merged.matchedIncomingKeys);
      seenIdsBySource.set(res.source, seen);
      if (isFullSnapshot) successfulFullSources.push(res.source);

      sourceUpdates.push({
        name: res.source,
        status: 'ok',
        lastFetchedAt: res.fetchedAt,
        itemCount: res.items.length,
        ...(res.etag ? { etag: res.etag } : {}),
        ...(res.lastModified ? { lastModified: res.lastModified } : {}),
      });
    } else if (res.status === 'not-modified') {
      const prev = prevSourceByName.get(res.source);
      const etagVal = res.etag ?? prev?.etag;
      const lastModVal = res.lastModified ?? prev?.lastModified;
      sourceUpdates.push({
        name: res.source,
        status: 'not-modified',
        lastFetchedAt: res.fetchedAt,
        itemCount: prev?.itemCount ?? 0,
        ...(etagVal ? { etag: etagVal } : {}),
        ...(lastModVal ? { lastModified: lastModVal } : {}),
      });
    } else if (res.status === 'error') {
      // Source independence: retain previous data for failed source and log error
      const prev = prevSourceByName.get(res.source);
      sourceUpdates.push({
        name: res.source,
        status: 'error',
        lastFetchedAt: prev?.lastFetchedAt ?? res.fetchedAt,
        itemCount: prev?.itemCount ?? 0,
        ...(res.error ? { error: res.error } : {}),
      });
    }
  }

  // Bir kaynağın ilk başarılı toplu içe aktarımı "bootstrap" olarak işaretlenir.
  const hadSourceBefore = (name: string): boolean =>
    previousPlaces.some((p) => p.sources.some((s) => s.source === name));
  const bootstrapAt: Record<string, string> = { ...(prevState.bootstrapAt ?? {}) };
  for (const name of successfulFullSources) {
    if (!bootstrapAt[name] && !hadSourceBefore(name)) bootstrapAt[name] = nowIso;
  }
  const stateForReconcile: PipelineState =
    Object.keys(bootstrapAt).length > 0 ? { ...prevState, bootstrapAt } : prevState;

  const reconciled = reconcileLifecycleAndDiff({
    city,
    previousPlaces,
    mergedPlaces: workingPlaces,
    seenIdsBySource,
    successfulFullSources,
    prevState: stateForReconcile,
    now,
  });

  // Apply legal community moderation signals from community-metrics.json (if present)
  const communityMetricsPath = path.join(cityDir, 'community-metrics.json');
  if (await fileExists(communityMetricsPath)) {
    const metrics = CommunityMetricsSchema.parse(await readJson<unknown>(communityMetricsPath));
    const publishedBySlug = new Map<string, number>();
    for (const rec of metrics.records) {
      if (rec.status === 'published' && rec.targetSlug) {
        publishedBySlug.set(rec.targetSlug, (publishedBySlug.get(rec.targetSlug) ?? 0) + 1);
      }
    }
    reconciled.places = reconciled.places.map((p) => {
      const communityCount = publishedBySlug.get(p.slug) ?? 0;
      if (communityCount === 0 && !p.badges.includes('topluluk-onerisi')) {
        return p;
      }
      const signals = extractCommunitySignalsFromPlace(
        p,
        communityCount > 0 ? { approvedSuggestions: communityCount } : {},
        now,
      );
      const nextScore = computePlaceScore({
        osmCompleteness: 76,
        verified: p.verified,
        sourceCount: p.sources.length,
        firstSeen: p.firstSeen,
        lastSeen: p.lastSeen,
        status: p.status,
        ...(p.verified ? { curatedBaseScore: p.score } : {}),
        community: signals,
        now,
      });
      return {
        ...p,
        score: p.verified ? Math.max(p.score, nextScore) : nextScore,
      };
    });
  }

  const anomaly = evaluateAnomalyGate({
    previousPlaces,
    nextPlaces: reconciled.places,
    sourceRuns: sourceRunMetrics,
  });

  if (!anomaly.passed) {
    if (!options.dryRun) {
      await writeFile(
        path.join(reviewDir, 'last-anomaly-report.md'),
        `${anomaly.markdownSummary}\n`,
        'utf8',
      );
    }
    return {
      exitCode: 1,
      anomalyReport: anomaly,
      totalPlaces: reconciled.places.length,
      addedCount: reconciled.changelog.summary.added,
      updatedCount: reconciled.changelog.summary.updated,
      conflictsCount: allConflicts.length,
      oversizedShards: [],
      errorMessage: anomaly.markdownSummary,
    };
  }

  let oversizedShards: string[] = [];
  if (!options.dryRun) {
    const shardRes = await writePlaceShards(cityDir, reconciled.places, neighborhoods, nowIso);
    oversizedShards = shardRes.oversizedShards.map((s) => s.file);

    const nextMeta = buildUpdatedMeta(prevMeta, reconciled.places, sourceUpdates, nowIso);
    await writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');
    await writeFile(statePath, `${JSON.stringify(reconciled.state, null, 2)}\n`, 'utf8');

    const changelogDir = path.join(cityDir, 'changelog');
    await mkdir(changelogDir, { recursive: true });
    await writeFile(
      path.join(changelogDir, `${reconciled.changelog.date}.json`),
      `${JSON.stringify(reconciled.changelog, null, 2)}\n`,
      'utf8',
    );

    await writeFile(
      path.join(reviewDir, 'conflicts.json'),
      `${JSON.stringify(allConflicts, null, 2)}\n`,
      'utf8',
    );
  }

  return {
    exitCode: 0,
    anomalyReport: anomaly,
    totalPlaces: reconciled.places.length,
    addedCount: reconciled.changelog.summary.added,
    updatedCount: reconciled.changelog.summary.updated,
    conflictsCount: allConflicts.length,
    oversizedShards,
  };
}
