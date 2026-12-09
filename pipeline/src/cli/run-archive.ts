import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reconcileLifecycleAndDiff, type PipelineState } from '../core/diff.js';
import { mergeAndWriteArchiveMonths, partitionEventsForArchive } from '../core/event-archive.js';
import { buildUpdatedMeta, writePlaceShards, type CityMeta } from '../core/shard.js';
import {
  EventListSchema,
  NeighborhoodListSchema,
  PlaceListSchema,
  type CitySlug,
} from '../schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityArg = args.find((a) => a.startsWith('--city='));
  const city = (cityArg ? cityArg.slice('--city='.length) : 'ankara') as CitySlug;
  const now = new Date();
  const nowIso = now.toISOString();

  const cityDir = path.join(rootDir, 'data', city);
  const neighborhoods = NeighborhoodListSchema.parse(
    JSON.parse(await readFile(path.join(cityDir, 'neighborhoods.json'), 'utf8')) as unknown,
  );
  const allPlacesPath = path.join(cityDir, 'places', 'all.json');
  const currentPlacesPath = (await exists(allPlacesPath))
    ? allPlacesPath
    : path.join(cityDir, 'curated', 'places.json');
  const previousPlaces = PlaceListSchema.parse(
    JSON.parse(await readFile(currentPlacesPath, 'utf8')) as unknown,
  );

  const statePath = path.join(cityDir, 'pipeline-state.json');
  const prevState: PipelineState = (await exists(statePath))
    ? (JSON.parse(await readFile(statePath, 'utf8')) as PipelineState)
    : { city, updatedAt: nowIso, missingStreaks: {} };

  const reconciled = reconcileLifecycleAndDiff({
    city,
    previousPlaces,
    mergedPlaces: previousPlaces,
    seenIdsBySource: new Map(),
    successfulFullSources: [],
    prevState,
    now,
  });

  // Archive past events if events/current.json exists (multi-session aware)
  let archivedCount = 0;
  let activeEventsCount = 0;
  const currentEventsPath = path.join(cityDir, 'events', 'current.json');

  if (await exists(currentEventsPath)) {
    const events = EventListSchema.parse(
      JSON.parse(await readFile(currentEventsPath, 'utf8')) as unknown,
    );
    const partitioned = partitionEventsForArchive(events, now);
    archivedCount = partitioned.archivedCount;
    activeEventsCount = partitioned.active.length;

    if (archivedCount > 0 || JSON.stringify(partitioned.active) !== JSON.stringify(events)) {
      await writeFile(
        currentEventsPath,
        `${JSON.stringify(partitioned.active, null, 2)}\n`,
        'utf8',
      );
      await mergeAndWriteArchiveMonths(cityDir, partitioned.archivedByMonth);
    }
  }

  const changedPlaces = reconciled.changelog.summary.updated > 0;
  if (changedPlaces || !(await exists(allPlacesPath))) {
    await writePlaceShards(cityDir, reconciled.places, neighborhoods);
    await writeFile(statePath, `${JSON.stringify(reconciled.state, null, 2)}\n`, 'utf8');
  }

  if (changedPlaces || archivedCount > 0) {
    const metaPath = path.join(cityDir, 'meta.json');
    const prevMeta = JSON.parse(await readFile(metaPath, 'utf8')) as CityMeta;
    const nextMeta = buildUpdatedMeta(prevMeta, reconciled.places, [], nowIso);
    if (await exists(currentEventsPath)) {
      nextMeta.counts.events = activeEventsCount;
    }
    await writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');
  }

  console.log(
    `✓ Arşiv ve yaşam döngüsü tamamlandı (${city}): ${reconciled.places.length} mekan (${reconciled.changelog.summary.updated} rozet/durum güncellemesi), ${archivedCount} arşivlenen etkinlik.`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Arşiv pipeline hatası:', err);
  process.exit(1);
});
