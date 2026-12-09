import { shortHash, slugifyTurkish } from '../../core/text-tr.js';
import { MovieSchema, type CitySlug, type Movie } from '../../schemas/index.js';
import { sanitizeHttpsUrl, sanitizeText } from '../../sanitize.js';
import type { Collector, CollectorContext, CollectorResult } from '../base.js';
import { computeIsNewThisWeek } from './configs.js';

export const TMDB_NOW_PLAYING_URL =
  'https://api.themoviedb.org/3/movie/now_playing?language=tr-TR&region=TR&page=1';
export const TMDB_UPCOMING_URL =
  'https://api.themoviedb.org/3/movie/upcoming?language=tr-TR&region=TR&page=1';

const SAFE_TMDB_POSTER_PATH_RE = /^\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i;

export const TMDB_GENRE_TR: Record<number, string> = {
  28: 'Aksiyon',
  12: 'Macera',
  16: 'Animasyon',
  35: 'Komedi',
  80: 'Suç',
  99: 'Belgesel',
  18: 'Dram',
  10751: 'Aile',
  14: 'Fantastik',
  36: 'Tarih',
  27: 'Korku',
  10402: 'Müzik',
  9648: 'Gizem',
  10749: 'Romantik',
  878: 'Bilim Kurgu',
  10770: 'TV Filmi',
  53: 'Gerilim',
  10752: 'Savaş',
  37: 'Western',
};

export interface TmdbMovieRaw {
  id: number;
  title?: string;
  original_title?: string;
  release_date?: string;
  genre_ids?: number[];
  genres?: Array<{ id?: number; name?: string }>;
  runtime?: number;
  poster_path?: string | null;
  vote_average?: number;
  overview?: string;
  adult?: boolean;
}

export interface TmdbMovieListResponse {
  results: TmdbMovieRaw[];
}

export interface TmdbFixtureData {
  nowPlaying: TmdbMovieListResponse;
  upcoming?: TmdbMovieListResponse;
}

export interface TmdbCollectorOptions {
  apiKey?: string;
  nowPlayingUrl?: string;
  upcomingUrl?: string;
  fixtureData?: TmdbFixtureData;
}

/**
 * Builds a strictly validated TMDB CDN poster URL (`https://image.tmdb.org/t/p/w500/...`).
 * Returns `undefined` for malformed or non-TMDB paths.
 */
export function buildTmdbPosterUrl(posterPath: string | null | undefined): string | undefined {
  if (!posterPath) return undefined;
  const trimmed = posterPath.trim();
  if (!SAFE_TMDB_POSTER_PATH_RE.test(trimmed)) return undefined;
  return (
    sanitizeHttpsUrl(`https://image.tmdb.org/t/p/w500${trimmed}`, ['image.tmdb.org']) ?? undefined
  );
}

function resolveGenres(raw: TmdbMovieRaw): string[] {
  const fromNames = (raw.genres ?? [])
    .map((g) => (g.name ? sanitizeText(g.name, 40) : ''))
    .filter((g) => g.length > 0);
  if (fromNames.length > 0) return fromNames.slice(0, 6);

  const fromIds = (raw.genre_ids ?? [])
    .map((id) => TMDB_GENRE_TR[id])
    .filter((g): g is string => Boolean(g));
  if (fromIds.length > 0) return fromIds.slice(0, 6);

  return ['Dram'];
}

/**
 * Normalizes a single TMDB movie payload into `MovieSchema`, stripping HTML/XSS and restricting
 * `posterUrl` strictly to `https://image.tmdb.org`.
 */
export function normalizeTmdbMovie(
  raw: TmdbMovieRaw,
  city: CitySlug,
  now: Date,
  isUpcomingFeed: boolean,
): Movie | null {
  if (!Number.isInteger(raw.id) || raw.id <= 0) return null;
  if (raw.adult) return null;

  const title = sanitizeText(raw.title ?? raw.original_title ?? '', 140);
  if (title.length < 1) return null;

  const originalTitle = sanitizeText(raw.original_title ?? title, 180) || title;
  const releaseDateTR =
    raw.release_date && /^\d{4}-\d{2}-\d{2}$/.test(raw.release_date)
      ? raw.release_date
      : now.toISOString().slice(0, 10);

  const posterUrl = buildTmdbPosterUrl(raw.poster_path);
  const overview = raw.overview ? sanitizeText(raw.overview, 400) : undefined;
  const runtimeMin =
    typeof raw.runtime === 'number' &&
    Number.isInteger(raw.runtime) &&
    raw.runtime > 0 &&
    raw.runtime <= 600
      ? raw.runtime
      : undefined;
  const tmdbRating =
    typeof raw.vote_average === 'number' &&
    Number.isFinite(raw.vote_average) &&
    raw.vote_average > 0
      ? Number(Math.min(10, raw.vote_average).toFixed(1))
      : undefined;

  const nowIso = now.toISOString();
  const slugBase = slugifyTurkish(title, 80);
  const id = `${slugBase}-${shortHash(`tmdb:${raw.id}`, 6)}`;
  const isNewThisWeek = !isUpcomingFeed && computeIsNewThisWeek(releaseDateTR, now);

  const candidate = {
    id,
    city,
    kind: 'movie' as const,
    name: title,
    slug: id,
    tmdbId: raw.id,
    originalTitle,
    releaseDateTR,
    genres: resolveGenres(raw),
    ...(runtimeMin !== undefined ? { runtimeMin } : {}),
    ...(posterUrl ? { posterUrl } : {}),
    ...(tmdbRating !== undefined ? { tmdbRating } : {}),
    ...(overview ? { overview } : {}),
    isNewThisWeek,
    isIndependent: false,
    showtimes: [],
    sources: [
      {
        source: 'tmdb',
        externalId: String(raw.id),
        url: `https://www.themoviedb.org/movie/${raw.id}`,
        fetchedAt: nowIso,
      },
    ],
    firstSeen: nowIso,
    lastSeen: nowIso,
    updatedAt: nowIso,
    status: 'active' as const,
    tags: [],
    verified: false,
  };

  const parsed = MovieSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function buildAuthFetch(
  baseUrl: string,
  apiKey: string,
): { url: string; headers: Record<string, string> } {
  const trimmed = apiKey.trim();
  const isBearer = trimmed.startsWith('eyJ') || trimmed.length > 40;
  if (isBearer) {
    return {
      url: baseUrl,
      headers: {
        Authorization: `Bearer ${trimmed}`,
        Accept: 'application/json',
      },
    };
  }
  const url = new URL(baseUrl);
  url.searchParams.set('api_key', trimmed);
  return {
    url: url.toString(),
    headers: { Accept: 'application/json' },
  };
}

/**
 * TMDB REST API collector (`now_playing` + `upcoming`, `region=TR`, `language=tr-TR`).
 * Supports optional live fetching via `TMDB_API_KEY` env and deterministic offline `fixtureData`.
 */
export function createTmdbCollector(options: TmdbCollectorOptions = {}): Collector<Movie> {
  const nowPlayingUrl = options.nowPlayingUrl ?? TMDB_NOW_PLAYING_URL;
  const upcomingUrl = options.upcomingUrl ?? TMDB_UPCOMING_URL;

  return {
    name: 'tmdb',
    kind: 'movies',
    sourceUrl: 'https://www.themoviedb.org/',
    license: 'TMDB API Terms (Atıf zorunlu, ticari kullanım dışı ücretsiz API)',
    rateLimitPerDay: 24,
    minDelayMs: 1100,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<Movie>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];
      const apiKey = options.apiKey ?? process.env['TMDB_API_KEY'];

      let nowPlayingData: TmdbMovieListResponse | null = options.fixtureData?.nowPlaying ?? null;
      let upcomingData: TmdbMovieListResponse | null = options.fixtureData?.upcoming ?? null;
      let etag: string | undefined;
      let lastModified: string | undefined;

      if (!nowPlayingData) {
        if (!apiKey || !apiKey.trim()) {
          return {
            source: 'tmdb',
            status: 'skipped',
            fetchedAt,
            items: [],
            rawCount: 0,
            skippedCount: 0,
            warnings: [
              'TMDB_API_KEY tanımlı değil — canlı TMDB çekimi atlandı, mevcut veriler ve salon programları korunuyor.',
            ],
          };
        }

        try {
          const reqNow = buildAuthFetch(nowPlayingUrl, apiKey);
          const resNow = await ctx.http.requestJson<TmdbMovieListResponse>(reqNow.url, {
            method: 'GET',
            headers: reqNow.headers,
            ...(ctx.etag ? { etag: ctx.etag } : {}),
            ...(ctx.lastModified ? { lastModified: ctx.lastModified } : {}),
            allowedHosts: ['api.themoviedb.org'],
          });

          if (resNow.notModified) {
            return {
              source: 'tmdb',
              status: 'not-modified',
              fetchedAt,
              items: [],
              rawCount: 0,
              skippedCount: 0,
              warnings,
              ...(resNow.etag ? { etag: resNow.etag } : {}),
              ...(resNow.lastModified ? { lastModified: resNow.lastModified } : {}),
            };
          }

          nowPlayingData = resNow.data;
          etag = resNow.etag;
          lastModified = resNow.lastModified;

          const reqUp = buildAuthFetch(upcomingUrl, apiKey);
          const resUp = await ctx.http.requestJson<TmdbMovieListResponse>(reqUp.url, {
            method: 'GET',
            headers: reqUp.headers,
            allowedHosts: ['api.themoviedb.org'],
          });
          upcomingData = resUp.data;
        } catch (err: unknown) {
          return {
            source: 'tmdb',
            status: 'error',
            fetchedAt,
            items: [],
            rawCount: 0,
            skippedCount: 0,
            warnings,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }

      const nowResults = Array.isArray(nowPlayingData?.results) ? nowPlayingData.results : [];
      const upResults = Array.isArray(upcomingData?.results) ? upcomingData.results : [];

      const byTmdbId = new Map<number, Movie>();
      let skippedCount = 0;

      for (const raw of nowResults) {
        const movie = normalizeTmdbMovie(raw, ctx.city, ctx.now, false);
        if (movie) {
          byTmdbId.set(movie.tmdbId, movie);
        } else {
          skippedCount += 1;
        }
      }

      for (const raw of upResults) {
        if (byTmdbId.has(raw.id)) continue;
        const movie = normalizeTmdbMovie(raw, ctx.city, ctx.now, true);
        if (movie) {
          byTmdbId.set(movie.tmdbId, movie);
        } else {
          skippedCount += 1;
        }
      }

      const items = [...byTmdbId.values()];
      return {
        source: 'tmdb',
        status: 'ok',
        fetchedAt,
        items,
        rawCount: nowResults.length + upResults.length,
        skippedCount,
        warnings,
        ...(etag ? { etag } : {}),
        ...(lastModified ? { lastModified } : {}),
      };
    },
  };
}
