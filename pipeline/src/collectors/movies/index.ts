import type { CityCinemaHall, Movie } from '../../schemas/index.js';
import type { Collector } from '../base.js';
import { BILETINIAL_CONFIG, createBiletinialCollector } from './biletinial.js';
import { CHAIN_SOURCE_CONFIGS, createChainCollector } from './chains.js';
import { MOVIE_SOURCE_CONFIGS, type MovieSourceConfig } from './configs.js';
import { createMovieHallCollector } from './halls.js';
import { createTmdbCollector, type TmdbFixtureData, type TmdbMovieListResponse } from './tmdb.js';

export * from './backup.js';
export * from './biletinial.js';
export * from './chains.js';
export * from './configs.js';
export * from './halls.js';
export * from './parser.js';
export * from './tmdb.js';

/** Ev ağından okunan sinema kaynakları. */
export function homeMovieSources(): ReadonlySet<string> {
  return new Set(CHAIN_SOURCE_CONFIGS.filter((c) => c.network === 'home').map((c) => c.name));
}

export interface MovieCollectorBundleOptions {
  city?: string;
  cinemaHalls?: readonly CityCinemaHall[];
  fixturesMap?: ReadonlyMap<string, string>;
  tmdbApiKey?: string;
}

/**
 * `{kaynak}.pages.json` (URL → fikstür adı) eşlemesinden ek sayfa fikstürlerini kurar.
 */
function resolveFixturePages(
  fixtures: ReadonlyMap<string, string>,
  sourceName: string,
): Record<string, string> | undefined {
  const mappingJson = fixtures.get(`${sourceName}.pages`);
  if (!mappingJson) return undefined;
  const mapping = JSON.parse(mappingJson) as Record<string, unknown>;
  const pages: Record<string, string> = {};
  for (const [url, key] of Object.entries(mapping)) {
    if (typeof key !== 'string') continue;
    const html = fixtures.get(key);
    if (html !== undefined) pages[url] = html;
  }
  return pages;
}

/**
 * Builds the ordered cinema collector list (TMDB metadata + Başka Sinema + Büyülü Fener + Kült + Paribu Cineverse + AVM zinciri salonları).
 */
export function createAllMovieCollectors(
  options: MovieCollectorBundleOptions = {},
): Array<Collector<Movie>> {
  const fixtures = options.fixturesMap ?? new Map<string, string>();
  const citySlug = options.city;
  let tmdbFixture: TmdbFixtureData | undefined;

  const nowPlayingJson = fixtures.get('tmdb-now-playing');
  const upcomingJson = fixtures.get('tmdb-upcoming');
  if (nowPlayingJson) {
    const nowPlaying = JSON.parse(nowPlayingJson) as TmdbMovieListResponse;
    const upcoming = upcomingJson ? (JSON.parse(upcomingJson) as TmdbMovieListResponse) : undefined;
    tmdbFixture = {
      nowPlaying,
      ...(upcoming ? { upcoming } : {}),
    };
  }

  const collectors: Array<Collector<Movie>> = [
    createTmdbCollector({
      ...(options.tmdbApiKey ? { apiKey: options.tmdbApiKey } : {}),
      ...(tmdbFixture ? { fixtureData: tmdbFixture } : {}),
    }),
  ];

  const configs = citySlug
    ? MOVIE_SOURCE_CONFIGS.filter((cfg) => !cfg.cities || cfg.cities.includes(citySlug))
    : MOVIE_SOURCE_CONFIGS;

  for (const cfg of configs) {
    const resolvedUrl = (citySlug && cfg.cityUrls?.[citySlug]) || cfg.sourceUrl;
    const resolvedCfg: MovieSourceConfig =
      resolvedUrl === cfg.sourceUrl ? cfg : { ...cfg, sourceUrl: resolvedUrl };
    const fixtureHtml = fixtures.get(cfg.name);
    const fixturePages = resolveFixturePages(fixtures, cfg.name);
    collectors.push(
      createMovieHallCollector(resolvedCfg, {
        ...(fixtureHtml !== undefined ? { fixtureHtml } : {}),
        ...(fixturePages ? { fixturePages } : {}),
        ...(options.cinemaHalls ? { cinemaHalls: options.cinemaHalls } : {}),
      }),
    );
  }

  // AVM zinciri salon seansları (JSON uç noktaları / salon sayfaları) yalnızca Ankara için tanımlı.
  if (!citySlug || citySlug === 'ankara') {
    for (const chain of CHAIN_SOURCE_CONFIGS) {
      // Fikstür: `{zincir}.json` = { "<istek URL'si>": "<fikstür adı>" } eşlemesi.
      const fixtureMapping = fixtures.get(chain.name);
      const chainFixtures = fixtureMapping
        ? resolveFixtureMapping(fixtures, fixtureMapping)
        : undefined;
      collectors.push(
        createChainCollector(chain, {
          ...(chainFixtures ? { fixtures: chainFixtures } : {}),
          ...(options.cinemaHalls ? { cinemaHalls: options.cinemaHalls } : {}),
        }),
      );
    }
    // Ortak bilet altyapısı: kendi resmi kaynağı olmayan salonlar (Cinevizyon, Avşar, D Vizyon…).
    const biletinialMapping = fixtures.get(BILETINIAL_CONFIG.name);
    collectors.push(
      createBiletinialCollector(BILETINIAL_CONFIG, {
        ...(biletinialMapping
          ? { fixtures: resolveFixtureMapping(fixtures, biletinialMapping) }
          : {}),
        ...(options.cinemaHalls ? { cinemaHalls: options.cinemaHalls } : {}),
      }),
    );
  }

  return collectors;
}

function resolveFixtureMapping(
  fixtures: ReadonlyMap<string, string>,
  mappingJson: string,
): Record<string, string> {
  const mapping = JSON.parse(mappingJson) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [url, key] of Object.entries(mapping)) {
    if (typeof key !== 'string') continue;
    const body = fixtures.get(key);
    if (body !== undefined) out[url] = body;
  }
  return out;
}
