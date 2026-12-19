import { access, readdir, readFile } from 'node:fs/promises';
import { listCuratedPlaceFiles } from './core/curated.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCityRoutesFileName, loadCityRegistry } from './cities/registry.js';
import {
  CinemaFestivalListSchema,
  CinemaHallDirectorySchema,
  CommunityMetricsSchema,
  DaytripListSchema,
  EventListSchema,
  MovieListSchema,
  NeighborhoodListSchema,
  PlaceListSchema,
  PlaceRankingListSchema,
  RouteListSchema,
  WeatherForecastSchema,
  type CityConfig,
} from './schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readJson(filePath: string): Promise<unknown> {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw) as unknown;
}

function assertUnique(items: readonly { id?: string; slug: string }[], label: string): void {
  const seenSlugs = new Set<string>();
  const seenIds = new Set<string>();
  for (const item of items) {
    if (seenSlugs.has(item.slug)) {
      throw new Error(`[${label}] Yinelenen slug: ${item.slug}`);
    }
    seenSlugs.add(item.slug);
    if (item.id) {
      if (seenIds.has(item.id)) {
        throw new Error(`[${label}] Yinelenen id: ${item.id}`);
      }
      seenIds.add(item.id);
    }
  }
}

function assertUniqueIdsAndCity(
  items: readonly { id: string; city: string }[],
  citySlug: string,
  label: string,
): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) throw new Error(`${label}: yinelenen id ${item.id}`);
    seen.add(item.id);
    if (item.city !== citySlug) throw new Error(`${label}: ${item.id} şehir uyuşmazlığı`);
  }
}

function assertCityMatch(
  items: readonly { id?: string; slug: string; city: string }[],
  citySlug: string,
  label: string,
): void {
  for (const item of items) {
    if (item.city !== citySlug) {
      throw new Error(
        `[${label}] "${item.slug}" city="${item.city}" beklenenden farklı ("${citySlug}")`,
      );
    }
  }
}

async function validateCity(cityConfig: CityConfig): Promise<void> {
  const citySlug = cityConfig.slug;
  const cityDir = path.join(rootDir, 'data', citySlug);

  const neighborhoods = NeighborhoodListSchema.parse(
    await readJson(path.join(cityDir, 'neighborhoods.json')),
  );
  assertUnique(neighborhoods, `${citySlug}/neighborhoods`);
  const neighborhoodSet = new Set(neighborhoods.map((n) => n.slug));

  for (const n of neighborhoods) {
    for (const neighbor of n.neighbors) {
      if (!neighborhoodSet.has(neighbor)) {
        throw new Error(
          `[${citySlug}/neighborhoods] "${n.slug}" bilinmeyen komşu içeriyor: "${neighbor}"`,
        );
      }
    }
  }

  const curatedPlaces = PlaceListSchema.parse(
    await readJson(path.join(cityDir, 'curated', 'places.json')),
  );
  assertUnique(curatedPlaces, `${citySlug}/curated/places`);
  assertCityMatch(curatedPlaces, citySlug, `${citySlug}/curated/places`);
  for (const p of curatedPlaces) {
    if (!neighborhoodSet.has(p.neighborhood)) {
      throw new Error(
        `[${citySlug}/curated/places] "${p.id}" bilinmeyen semt slug'ı kullanıyor: "${p.neighborhood}"`,
      );
    }
  }

  // Diğer elle seçilmiş mekan dosyaları (ör. places-forum.json, places-instagram.json)
  for (const file of await listCuratedPlaceFiles(path.join(cityDir, 'curated'))) {
    const fileList =
      file === 'places.json'
        ? curatedPlaces
        : PlaceListSchema.parse(await readJson(path.join(cityDir, 'curated', file)));
    // Dedupe `(source, externalId)` eşleşmesini kesin kimlik sayar: aynı dosyada iki mekan aynı
    // kaynak kimliğini (ör. ortak bir liste kimliği) taşırsa biri sessizce yutulur.
    const seenSourceKeys = new Map<string, string>();
    for (const p of fileList) {
      for (const s of p.sources) {
        const key = `${s.source}:${s.externalId}`;
        const other = seenSourceKeys.get(key);
        if (other && other !== p.id) {
          throw new Error(
            `[${citySlug}/curated/${file}] "${p.id}" ve "${other}" aynı kaynak kimliğini taşıyor: "${key}"`,
          );
        }
        seenSourceKeys.set(key, p.id);
      }
    }
    if (file === 'places.json') continue;
    const extra = fileList;
    assertUnique(extra, `${citySlug}/curated/${file}`);
    assertCityMatch(extra, citySlug, `${citySlug}/curated/${file}`);
    for (const p of extra) {
      if (!neighborhoodSet.has(p.neighborhood)) {
        throw new Error(
          `[${citySlug}/curated/${file}] "${p.id}" bilinmeyen semt slug'ı kullanıyor: "${p.neighborhood}"`,
        );
      }
    }
  }

  const allPlacesPath = path.join(cityDir, 'places', 'all.json');
  let activePlacesCount = curatedPlaces.length;
  let hiddenGems = curatedPlaces.filter((p) => p.badges.includes('gizli-cevher')).length;

  if (await exists(allPlacesPath)) {
    const allPlaces = PlaceListSchema.parse(await readJson(allPlacesPath));
    assertUnique(allPlaces, `${citySlug}/places/all`);
    assertCityMatch(allPlaces, citySlug, `${citySlug}/places/all`);
    for (const p of allPlaces) {
      if (!neighborhoodSet.has(p.neighborhood)) {
        throw new Error(
          `[${citySlug}/places/all] "${p.id}" bilinmeyen semt slug'ı kullanıyor: "${p.neighborhood}"`,
        );
      }
    }
    activePlacesCount = allPlaces.filter((p) => p.status !== 'closed').length;
    hiddenGems = allPlaces.filter(
      (p) => p.status !== 'closed' && p.badges.includes('gizli-cevher'),
    ).length;

    const rankingsPath = path.join(cityDir, 'listeler.json');
    if (await exists(rankingsPath)) {
      const rankings = PlaceRankingListSchema.parse(await readJson(rankingsPath));
      assertUnique(rankings, `${citySlug}/listeler`);
      const open = new Set(allPlaces.filter((p) => p.status !== 'closed').map((p) => p.id));
      for (const list of rankings) {
        if (new Set(list.places).size !== list.places.length) {
          throw new Error(`[${citySlug}/listeler] "${list.slug}" aynı mekanı iki kez içeriyor`);
        }
        const missing = list.places.filter((id) => !open.has(id));
        if (missing.length > 0) {
          throw new Error(
            `[${citySlug}/listeler] "${list.slug}" kapalı ya da bilinmeyen mekan içeriyor: ${missing.join(', ')}`,
          );
        }
      }
    }

    const placesDir = path.join(cityDir, 'places');
    const shardFiles = (await readdir(placesDir)).filter(
      (f) => f.endsWith('.json') && f !== 'all.json' && f !== 'index.json',
    );
    for (const shardFile of shardFiles) {
      const shardItems = PlaceListSchema.parse(await readJson(path.join(placesDir, shardFile)));
      assertUnique(shardItems, `${citySlug}/places/${shardFile}`);
    }
  }

  const weatherPath = path.join(cityDir, 'weather.json');
  if (await exists(weatherPath)) {
    const weather = WeatherForecastSchema.parse(await readJson(weatherPath));
    if (weather.city !== citySlug) {
      throw new Error(
        `[${citySlug}/weather] city="${weather.city}" beklenen "${citySlug}" ile uyuşmuyor`,
      );
    }
  }

  let activeEventsCount = 0;
  let archivedEventsCount = 0;
  const currentEventsPath = path.join(cityDir, 'events', 'current.json');
  if (await exists(currentEventsPath)) {
    const events = EventListSchema.parse(await readJson(currentEventsPath));
    assertUnique(events, `${citySlug}/events/current`);
    assertCityMatch(events, citySlug, `${citySlug}/events/current`);
    for (const ev of events) {
      if (ev.venue.neighborhood && !neighborhoodSet.has(ev.venue.neighborhood)) {
        throw new Error(
          `[${citySlug}/events/current] "${ev.id}" bilinmeyen semt slug'ı kullanıyor: "${ev.venue.neighborhood}"`,
        );
      }
    }
    activeEventsCount = events.length;
  }

  const archiveDir = path.join(cityDir, 'events', 'archive');
  if (await exists(archiveDir)) {
    const archiveFiles = (await readdir(archiveDir)).filter((f) => f.endsWith('.json'));
    for (const af of archiveFiles) {
      const archived = EventListSchema.parse(await readJson(path.join(archiveDir, af)));
      assertUnique(archived, `${citySlug}/events/archive/${af}`);
      assertCityMatch(archived, citySlug, `${citySlug}/events/archive/${af}`);
      archivedEventsCount += archived.length;
    }
  }

  const routesFile = getCityRoutesFileName(cityConfig);
  const routes = RouteListSchema.parse(await readJson(path.join(cityDir, 'routes', routesFile)));
  assertUnique(routes, `${citySlug}/routes`);
  assertCityMatch(routes, citySlug, `${citySlug}/routes`);

  const daytrips = DaytripListSchema.parse(
    await readJson(path.join(cityDir, 'curated', 'daytrips.json')),
  );
  assertUnique(daytrips, `${citySlug}/daytrips`);
  assertCityMatch(daytrips, citySlug, `${citySlug}/daytrips`);

  let activeMoviesCount = 0;
  const currentMoviesPath = path.join(cityDir, 'movies', 'current.json');
  if (await exists(currentMoviesPath)) {
    const movies = MovieListSchema.parse(await readJson(currentMoviesPath));
    assertUnique(movies, `${citySlug}/movies/current`);
    assertCityMatch(movies, citySlug, `${citySlug}/movies/current`);
    activeMoviesCount = movies.filter((m) => m.status === 'active').length;
  }

  const cinemaHallsPath = path.join(cityDir, 'movies', 'halls.json');
  if (await exists(cinemaHallsPath)) {
    const halls = CinemaHallDirectorySchema.parse(await readJson(cinemaHallsPath));
    assertUniqueIdsAndCity(halls, citySlug, `${citySlug}/movies/halls`);
    const nbSlugs = new Set(neighborhoods.map((n) => n.slug));
    for (const hall of halls) {
      if (hall.neighborhood && !nbSlugs.has(hall.neighborhood)) {
        throw new Error(
          `${citySlug}/movies/halls: ${hall.id} bilinmeyen semt (${hall.neighborhood})`,
        );
      }
    }
  }
  const festivalsPath = path.join(cityDir, 'movies', 'festivals.json');
  if (await exists(festivalsPath)) {
    const festivals = CinemaFestivalListSchema.parse(await readJson(festivalsPath));
    assertUniqueIdsAndCity(festivals, citySlug, `${citySlug}/movies/festivals`);
  }

  let communityRecordsCount = 0;
  const communityMetricsPath = path.join(cityDir, 'community-metrics.json');
  if (await exists(communityMetricsPath)) {
    const metrics = CommunityMetricsSchema.parse(await readJson(communityMetricsPath));
    if (metrics.city !== citySlug) {
      throw new Error(
        `[${citySlug}/community-metrics] city="${metrics.city}" beklenen "${citySlug}" ile uyuşmuyor`,
      );
    }
    communityRecordsCount = metrics.records.length;
  }

  console.log(
    `✓ ${cityConfig.name} veri doğrulaması geçti: ${neighborhoods.length} semt, ${activePlacesCount} mekan (${hiddenGems} gizli cevher), ${activeEventsCount} etkinlik (+${archivedEventsCount} arşiv), ${activeMoviesCount} film, ${routes.length} rota, ${daytrips.length} günübirlik, ${communityRecordsCount} topluluk kaydı.`,
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityArg = args.find((a) => a.startsWith('--city='));
  const requestedCity = cityArg ? cityArg.slice('--city='.length) : undefined;

  const registry = await loadCityRegistry(rootDir);
  const targets = requestedCity
    ? registry.cities.filter((c) => c.slug === requestedCity)
    : registry.cities.filter((c) => c.enabled);

  if (targets.length === 0) {
    throw new Error(`Doğrulanacak aktif şehir bulunamadı (--city=${requestedCity ?? 'all'}).`);
  }

  for (const cityConfig of targets) {
    await validateCity(cityConfig);
  }
}

main().catch((err: unknown) => {
  console.error('✗ Veri doğrulama hatası:', err);
  process.exit(1);
});
