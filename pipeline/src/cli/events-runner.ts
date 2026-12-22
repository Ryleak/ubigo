import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveCityConfig } from '../cities/registry.js';
import { createEventCollectorsForCity, EVENT_SOURCE_CONFIGS } from '../collectors/events/index.js';
import type { CollectorResult } from '../collectors/base.js';
import { sourceQuarantineReason, type SourceRunMetric } from '../core/anomaly.js';
import { evaluateEventAnomalyGate, type EventAnomalyReport } from '../core/event-anomaly.js';
import {
  dropWithdrawnSessions,
  mergeAndWriteArchiveMonths,
  partitionEventsForArchive,
  splitWithdrawnEvents,
} from '../core/event-archive.js';
import { selectSource } from '../core/source-select.js';
import { collectWithRetry, withTypicalCount } from '../core/source-watch.js';
import { EventTypeOverridesSchema, NO_OVERRIDES, reclassifyEvent } from '../core/event-classify.js';
import { dedupeEvents } from '../core/event-dedupe.js';
import { PoliteHttpClient } from '../core/http.js';
import type { CityMeta, CitySourceMeta } from '../core/shard.js';
import {
  EventListSchema,
  NeighborhoodListSchema,
  PlaceListSchema,
  type CitySlug,
  type UbigoEvent,
} from '../schemas/index.js';

export interface RunEventsOptions {
  rootDir: string;
  city?: CitySlug;
  now?: Date;
  dryRun?: boolean;
  curatedOnly?: boolean;
  fixturesDir?: string;
  /** `--sources=` seçimi; bkz. `selectSource`. */
  sources?: string;
  httpClient?: PoliteHttpClient;
}

export interface RunEventsOutcome {
  exitCode: number;
  anomalyReport: EventAnomalyReport;
  totalEvents: number;
  archivedCount: number;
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
    if (!f.endsWith('.html') && !f.endsWith('.json')) continue;
    const base = f.replace(/\.(html|json)$/, '');
    const content = await readFile(path.join(dir, f), 'utf8');
    map.set(base, content);
  }
  return map;
}

export async function runEventsPipeline(options: RunEventsOptions): Promise<RunEventsOutcome> {
  const cityConfig = await resolveCityConfig(options.rootDir, options.city);
  const city: CitySlug = cityConfig.slug;
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();

  const cityDir = path.join(options.rootDir, 'data', city);
  const eventsDir = path.join(cityDir, 'events');
  const reviewDir = path.join(options.rootDir, 'pipeline', 'review');
  await mkdir(eventsDir, { recursive: true });
  await mkdir(reviewDir, { recursive: true });

  const neighborhoods = NeighborhoodListSchema.parse(
    await readJson<unknown>(path.join(cityDir, 'neighborhoods.json')),
  );

  const allPlacesPath = path.join(cityDir, 'places', 'all.json');
  const curatedPlacesPath = path.join(cityDir, 'curated', 'places.json');
  const knownPlaces = (await fileExists(allPlacesPath))
    ? PlaceListSchema.parse(await readJson<unknown>(allPlacesPath))
    : (await fileExists(curatedPlacesPath))
      ? PlaceListSchema.parse(await readJson<unknown>(curatedPlacesPath))
      : [];

  const curatedEventsPath = path.join(eventsDir, 'curated.json');
  const curatedEvents = (await fileExists(curatedEventsPath))
    ? EventListSchema.parse(await readJson<unknown>(curatedEventsPath))
    : [];

  const overridesPath = path.join(eventsDir, 'type-overrides.json');
  const typeOverrides = (await fileExists(overridesPath))
    ? EventTypeOverridesSchema.parse(await readJson<unknown>(overridesPath))
    : NO_OVERRIDES;

  const currentEventsPath = path.join(eventsDir, 'current.json');
  const previousEvents = (await fileExists(currentEventsPath))
    ? EventListSchema.parse(await readJson<unknown>(currentEventsPath))
    : curatedEvents;

  const metaPath = path.join(cityDir, 'meta.json');
  const prevMeta = await readJson<CityMeta>(metaPath);
  const prevSourceByName = new Map(prevMeta.sources.map((s) => [s.name, s]));

  // Start from active previous events + curated anchor events
  const activePrev = previousEvents
    .filter((e) => e.status === 'active')
    .map((e) => reclassifyEvent(e, typeOverrides));
  const baseMerged = dedupeEvents(
    activePrev,
    curatedEvents.map((e) => reclassifyEvent(e, typeOverrides)),
    nowIso,
  );
  let workingEvents = baseMerged.events;
  const allConflicts = [...baseMerged.conflicts];
  let mergedCount = baseMerged.mergedCount;
  let addedCount = baseMerged.addedCount;

  /** Bu çalışmada başarıyla okunan kaynak → listelediği en geç etkinlik zamanı. */
  const sourceHorizon = new Map<string, number>();
  const sourceUpdates: CitySourceMeta[] = [];

  if (!options.curatedOnly) {
    const fixturesMap = options.fixturesDir
      ? await loadFixturesMap(options.fixturesDir)
      : new Map<string, string>();
    const collectors = createEventCollectorsForCity(
      city,
      fixturesMap,
      knownPlaces,
      cityConfig.bounds,
    );
    const http = options.httpClient ?? new PoliteHttpClient();

    for (const collector of collectors) {
      // When fixturesDir is explicitly provided, only run collectors with a matching fixture
      if (options.fixturesDir) {
        if (!fixturesMap.has(collector.name)) continue;
      } else {
        const network = EVENT_SOURCE_CONFIGS.find((c) => c.name === collector.name)?.network;
        if (!selectSource(collector.name, network, options.sources)) continue;
      }

      const prevMetaSrc = prevSourceByName.get(collector.name);
      const res: CollectorResult<UbigoEvent> = await collectWithRetry(collector, {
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
        if (!EVENT_SOURCE_CONFIGS.find((c) => c.name === res.source)?.partialListing) {
          sourceHorizon.set(
            res.source,
            Math.max(
              0,
              ...res.items.map((e) =>
                Math.max(...e.sessions.map((s) => Date.parse(s.startsAt)), Date.parse(e.startsAt)),
              ),
            ),
          );
        }
        const merged = dedupeEvents(
          workingEvents,
          res.items.map((e) => reclassifyEvent(e, typeOverrides)),
          nowIso,
        );
        workingEvents = merged.events;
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
      } else if (res.status === 'error') {
        // Source independence: preserve existing data and continue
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

  const curatedIds = new Set(curatedEvents.map((e) => e.id));
  const { kept, withdrawnByMonth, withdrawnCount } = splitWithdrawnEvents(
    dropWithdrawnSessions(workingEvents, sourceHorizon, curatedIds, now),
    sourceHorizon,
    curatedIds,
    now,
  );
  if (withdrawnCount > 0) {
    console.log(`• Kaynağından kaldırılan ${withdrawnCount} etkinlik yayından çekildi.`);
  }
  const partitioned = partitionEventsForArchive(kept, now);
  const anomaly = evaluateEventAnomalyGate({
    // Günü geçip arşive giden kayıtlar düşüş sayılmaz.
    previousEvents: partitionEventsForArchive(activePrev, now).active,
    nextEvents: partitioned.active,
    // Kaynak bazlı sorunlar yukarıda karantinaya alındı; kapı yalnız toplamı denetler.
    sourceRuns: [],
  });

  if (!anomaly.passed) {
    if (!options.dryRun) {
      await writeFile(
        path.join(reviewDir, 'last-events-anomaly-report.md'),
        `${anomaly.markdownSummary}\n`,
        'utf8',
      );
    }
    return {
      exitCode: 1,
      anomalyReport: anomaly,
      totalEvents: partitioned.active.length,
      archivedCount: partitioned.archivedCount,
      mergedCount,
      addedCount,
      conflictsCount: allConflicts.length,
      errorMessage: anomaly.markdownSummary,
    };
  }

  if (!options.dryRun) {
    await writeFile(currentEventsPath, `${JSON.stringify(partitioned.active, null, 2)}\n`, 'utf8');
    await mergeAndWriteArchiveMonths(cityDir, partitioned.archivedByMonth);
    await mergeAndWriteArchiveMonths(cityDir, withdrawnByMonth);

    const sourceMap = new Map(prevMeta.sources.map((s) => [s.name, s]));
    const disabledSources = new Set(
      EVENT_SOURCE_CONFIGS.filter((c) => c.disabled).map((c) => c.name),
    );
    for (const u of sourceUpdates) {
      sourceMap.set(u.name, withTypicalCount(u, sourceMap.get(u.name)));
    }
    const nextMeta: CityMeta = {
      ...prevMeta,
      updatedAt: nowIso,
      counts: {
        ...prevMeta.counts,
        events: partitioned.active.length,
      },
      sources: [...sourceMap.values()].filter((s) => !disabledSources.has(s.name)),
    };
    await writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');

    await writeFile(
      path.join(reviewDir, 'event-conflicts.json'),
      `${JSON.stringify(allConflicts, null, 2)}\n`,
      'utf8',
    );
  }

  return {
    exitCode: 0,
    anomalyReport: anomaly,
    totalEvents: partitioned.active.length,
    archivedCount: partitioned.archivedCount,
    mergedCount,
    addedCount,
    conflictsCount: allConflicts.length,
  };
}
