import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveCityConfig } from '../cities/registry.js';
import type { CollectorResult } from '../collectors/base.js';
import {
  createAllMovieCollectors,
  dropBackedUpShowtimes,
  homeMovieSources,
} from '../collectors/movies/index.js';
import { selectSource } from '../core/source-select.js';
import { collectWithRetry, withTypicalCount } from '../core/source-watch.js';
import { sourceQuarantineReason, type SourceRunMetric } from '../core/anomaly.js';
import { PoliteHttpClient } from '../core/http.js';
import { evaluateMovieAnomalyGate, type MovieAnomalyReport } from '../core/movie-anomaly.js';
import { dedupeMovies, reconcileMovieLifecycle } from '../core/movie-dedupe.js';
import type { CityMeta, CitySourceMeta } from '../core/shard.js';
import {
  MovieListSchema,
  NeighborhoodListSchema,
  type CitySlug,
  type Movie,
} from '../schemas/index.js';

export interface RunCinemaOptions {
  rootDir: string;
  city?: CitySlug;
  now?: Date;
  dryRun?: boolean;
  curatedOnly?: boolean;
  fixturesDir?: string;
  /** `--sources=` seçimi; bkz. `selectSource`. */
  sources?: string;
  tmdbApiKey?: string;
  httpClient?: PoliteHttpClient;
}

export interface RunCinemaOutcome {
  exitCode: number;
  anomalyReport: MovieAnomalyReport;
  totalMovies: number;
  newThisWeekCount: number;
  independentCount: number;
  mergedCount: number;
  addedCount: number;
  conflictsCount: number;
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

async function loadFixturesMap(dir: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!(await fileExists(dir))) return map;
  const files = await readdir(dir);
  for (const f of files) {
    if (!/\.(html|json|js)$/.test(f)) continue;
    const base = f.replace(/\.(html|json|js)$/, '');
    const content = await readFile(path.join(dir, f), 'utf8');
    map.set(base, content);
  }
  return map;
}

export async function runCinemaPipeline(options: RunCinemaOptions): Promise<RunCinemaOutcome> {
  const cityConfig = await resolveCityConfig(options.rootDir, options.city);
  const city: CitySlug = cityConfig.slug;
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();

  const cityDir = path.join(options.rootDir, 'data', city);
  const moviesDir = path.join(cityDir, 'movies');
  const reviewDir = path.join(options.rootDir, 'pipeline', 'review');
  await mkdir(moviesDir, { recursive: true });
  await mkdir(reviewDir, { recursive: true });

  const neighborhoods = NeighborhoodListSchema.parse(
    await readJson<unknown>(path.join(cityDir, 'neighborhoods.json')),
  );

  const curatedMoviesPath = path.join(moviesDir, 'curated.json');
  const curatedMovies = (await fileExists(curatedMoviesPath))
    ? MovieListSchema.parse(await readJson<unknown>(curatedMoviesPath))
    : [];

  const currentMoviesPath = path.join(moviesDir, 'current.json');
  const previousMovies = (await fileExists(currentMoviesPath))
    ? MovieListSchema.parse(await readJson<unknown>(currentMoviesPath))
    : curatedMovies;

  const metaPath = path.join(cityDir, 'meta.json');
  const prevMeta = await readJson<CityMeta>(metaPath);
  const prevSourceByName = new Map(prevMeta.sources.map((s) => [s.name, s]));

  const activePrev = previousMovies.filter((m) => m.status === 'active');
  const baseMerged = dedupeMovies(previousMovies, curatedMovies, nowIso);
  let workingMovies = baseMerged.movies;
  const allConflicts = [...baseMerged.conflicts];
  let mergedCount = baseMerged.mergedCount;
  let addedCount = baseMerged.addedCount;

  const sourceUpdates: CitySourceMeta[] = [];

  if (!options.curatedOnly) {
    const fixturesMap = options.fixturesDir
      ? await loadFixturesMap(options.fixturesDir)
      : new Map<string, string>();

    const collectors = createAllMovieCollectors({
      city,
      cinemaHalls: cityConfig.cinemaHalls,
      fixturesMap,
      ...(options.tmdbApiKey ? { tmdbApiKey: options.tmdbApiKey } : {}),
    });
    const http = options.httpClient ?? new PoliteHttpClient();
    const homeSources = homeMovieSources();
    const okSources = new Set<string>();

    for (const collector of collectors) {
      if (options.fixturesDir) {
        const hasFixture =
          collector.name === 'tmdb'
            ? fixturesMap.has('tmdb-now-playing')
            : fixturesMap.has(collector.name);
        if (!hasFixture) continue;
      } else if (
        !selectSource(
          collector.name,
          homeSources.has(collector.name) ? 'home' : undefined,
          options.sources,
        )
      ) {
        continue;
      }

      const prevMetaSrc = prevSourceByName.get(collector.name);
      const res: CollectorResult<Movie> = await collectWithRetry(collector, {
        city,
        now,
        http,
        neighborhoods,
        ...(prevMetaSrc?.etag ? { etag: prevMetaSrc.etag } : {}),
        ...(prevMetaSrc?.lastModified ? { lastModified: prevMetaSrc.lastModified } : {}),
      });

      const run: SourceRunMetric = {
        source: res.source,
        status: res.status,
        rawCount: res.rawCount,
        validCount: res.items.length,
        skippedCount: res.skippedCount,
        ...(prevMetaSrc?.itemCount !== undefined
          ? { previousItemCount: prevMetaSrc.itemCount }
          : {}),
      };
      const quarantine = sourceQuarantineReason(run);

      if (quarantine) {
        console.warn(`::warning::[${res.source}] ${quarantine}`);
        sourceUpdates.push({
          name: res.source,
          status: 'error',
          lastFetchedAt: prevMetaSrc?.lastFetchedAt ?? res.fetchedAt,
          itemCount: prevMetaSrc?.itemCount ?? 0,
          error: quarantine,
        });
      } else if (res.status === 'ok') {
        okSources.add(res.source);
        const items = dropBackedUpShowtimes(res.source, res.items, okSources);
        const merged = dedupeMovies(workingMovies, items, nowIso);
        workingMovies = merged.movies;
        allConflicts.push(...merged.conflicts);
        mergedCount += merged.mergedCount;
        addedCount += merged.addedCount;

        sourceUpdates.push({
          name: res.source,
          status: 'ok',
          lastFetchedAt: res.fetchedAt,
          itemCount: res.items.length,
          ...(res.etag ? { etag: res.etag } : {}),
          ...(res.lastModified ? { lastModified: res.lastModified } : {}),
        });
      } else if (res.status === 'not-modified') {
        const etagVal = res.etag ?? prevMetaSrc?.etag;
        const lastModVal = res.lastModified ?? prevMetaSrc?.lastModified;
        sourceUpdates.push({
          name: res.source,
          status: 'not-modified',
          lastFetchedAt: res.fetchedAt,
          itemCount: prevMetaSrc?.itemCount ?? 0,
          ...(etagVal ? { etag: etagVal } : {}),
          ...(lastModVal ? { lastModified: lastModVal } : {}),
        });
      } else if (res.status === 'skipped') {
        sourceUpdates.push({
          name: res.source,
          status: 'skipped',
          lastFetchedAt: prevMetaSrc?.lastFetchedAt ?? res.fetchedAt,
          itemCount: prevMetaSrc?.itemCount ?? 0,
        });
      } else if (res.status === 'error') {
        sourceUpdates.push({
          name: res.source,
          status: 'error',
          lastFetchedAt: prevMetaSrc?.lastFetchedAt ?? res.fetchedAt,
          itemCount: prevMetaSrc?.itemCount ?? 0,
          ...(res.error ? { error: res.error } : {}),
        });
      }
    }
  }

  const reconciled = reconcileMovieLifecycle(workingMovies, now);
  const activeMovies = reconciled.filter((m) => m.status === 'active');

  const anomaly = evaluateMovieAnomalyGate({
    // Vizyondan kalkanlar düşüş sayılmaz; kaynak bazlı sorunlar yukarıda karantinaya alındı.
    previousMovies: reconcileMovieLifecycle(activePrev, now).filter((m) => m.status === 'active'),
    nextMovies: activeMovies,
    sourceRuns: [],
  });

  if (!anomaly.passed) {
    if (!options.dryRun) {
      await writeFile(
        path.join(reviewDir, 'last-cinema-anomaly-report.md'),
        `${anomaly.markdownSummary}\n`,
        'utf8',
      );
    }
    return {
      exitCode: 1,
      anomalyReport: anomaly,
      totalMovies: activeMovies.length,
      newThisWeekCount: activeMovies.filter((m) => m.isNewThisWeek).length,
      independentCount: activeMovies.filter((m) => m.isIndependent).length,
      mergedCount,
      addedCount,
      conflictsCount: allConflicts.length,
      errorMessage: anomaly.markdownSummary,
    };
  }

  const sorted = [...reconciled].sort((a, b) => {
    if (a.isNewThisWeek !== b.isNewThisWeek) return a.isNewThisWeek ? -1 : 1;
    if (b.showtimes.length !== a.showtimes.length) return b.showtimes.length - a.showtimes.length;
    return b.releaseDateTR.localeCompare(a.releaseDateTR) || a.name.localeCompare(b.name, 'tr');
  });

  if (!options.dryRun) {
    await writeFile(currentMoviesPath, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');

    const sourceMap = new Map(prevMeta.sources.map((s) => [s.name, s]));
    for (const u of sourceUpdates) {
      sourceMap.set(u.name, withTypicalCount(u, sourceMap.get(u.name)));
    }
    const nextMeta: CityMeta = {
      ...prevMeta,
      updatedAt: nowIso,
      counts: {
        ...prevMeta.counts,
        movies: activeMovies.length,
      },
      sources: [...sourceMap.values()],
    };
    await writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');

    await writeFile(
      path.join(reviewDir, 'movie-conflicts.json'),
      `${JSON.stringify(allConflicts, null, 2)}\n`,
      'utf8',
    );
  }

  return {
    exitCode: 0,
    anomalyReport: anomaly,
    totalMovies: activeMovies.length,
    newThisWeekCount: activeMovies.filter((m) => m.isNewThisWeek).length,
    independentCount: activeMovies.filter((m) => m.isIndependent).length,
    mergedCount,
    addedCount,
    conflictsCount: allConflicts.length,
  };
}
