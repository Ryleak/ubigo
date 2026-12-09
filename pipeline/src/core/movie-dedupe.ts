import { computeIsNewThisWeek } from '../collectors/movies/configs.js';
import { MovieSchema, type Movie, type SourceRef } from '../schemas/index.js';
import { normalizedNameSimilarity } from './dedupe.js';
import { normalizeTurkish, shortHash, slugifyTurkish } from './text-tr.js';

export const MOVIE_DEDUPE_SIMILARITY_THRESHOLD = 0.9;
const SYNTHETIC_TMDB_THRESHOLD = 900_000_000;

export interface MovieMergeConflict {
  reason: 'tmdb-id-mismatch' | 'release-year-mismatch';
  similarity: number;
  existingId: string;
  existingName: string;
  incomingName: string;
  incomingSources: SourceRef[];
  detectedAt: string;
}

export interface MovieDedupeResult {
  movies: Movie[];
  conflicts: MovieMergeConflict[];
  mergedCount: number;
  addedCount: number;
}

function sourceKey(ref: SourceRef): string {
  return `${ref.source}:${ref.externalId}`;
}

function mergeSources(existing: readonly SourceRef[], incoming: readonly SourceRef[]): SourceRef[] {
  const map = new Map<string, SourceRef>();
  for (const s of existing) map.set(sourceKey(s), s);
  for (const s of incoming) {
    const k = sourceKey(s);
    const prev = map.get(k);
    if (!prev || Date.parse(s.fetchedAt) >= Date.parse(prev.fetchedAt)) {
      map.set(k, s);
    }
  }
  return [...map.values()].slice(0, 20);
}

function mergeShowtimes(
  existing: Movie['showtimes'],
  incoming: Movie['showtimes'],
): Movie['showtimes'] {
  const byKey = new Map<string, Movie['showtimes'][number]>();
  for (const s of [...existing, ...incoming]) {
    const key = `${s.cinemaId}::${s.startsAt.slice(0, 16)}::${s.format}::${s.language}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, s);
    } else {
      byKey.set(key, {
        ...prev,
        ...(prev.ticketUrl || s.ticketUrl ? { ticketUrl: prev.ticketUrl ?? s.ticketUrl } : {}),
      });
    }
  }
  return [...byKey.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

function earliestIso(a: string, b: string): string {
  const tA = Date.parse(a);
  const tB = Date.parse(b);
  if (Number.isNaN(tA)) return b;
  if (Number.isNaN(tB)) return a;
  return tA <= tB ? a : b;
}

function latestIso(a: string, b: string): string {
  const tA = Date.parse(a);
  const tB = Date.parse(b);
  if (Number.isNaN(tA)) return b;
  if (Number.isNaN(tB)) return a;
  return tA >= tB ? a : b;
}

function isRealTmdbId(id: number): boolean {
  return Number.isInteger(id) && id > 0 && id < SYNTHETIC_TMDB_THRESHOLD;
}

function isFromTmdb(movie: Movie): boolean {
  return movie.sources.some((s) => s.source === 'tmdb') || isRealTmdbId(movie.tmdbId);
}

/** Yalnızca salon seansı sağlayan, vizyon tarihi güvenilir olmayan kaynaklar. */
const SHOWTIME_ONLY_SOURCES: ReadonlySet<string> = new Set([
  'paribu-salonlar',
  'cinemapink',
  'biletiva',
  'biletinial-salonlar',
  'worldcinezone',
  'cinefora',
]);

function isShowtimeOnly(movie: Movie): boolean {
  return (
    movie.sources.length > 0 && movie.sources.every((s) => SHOWTIME_ONLY_SOURCES.has(s.source))
  );
}

/**
 * Alt başlıklı ad ile kısa adın eşleşmesi ("Nils ve Uçan Kaz" ↔ "Nils ve Uçan Kaz: Bulutların Ötesinde").
 * Devam filmlerini karıştırmamak için vizyon tarihleri en fazla 45 gün ayrık olmalı.
 */
function subtitleVariantMatch(a: Movie, b: Movie): boolean {
  const da = Date.parse(`${a.releaseDateTR}T00:00:00Z`);
  const db = Date.parse(`${b.releaseDateTR}T00:00:00Z`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return false;
  if (Math.abs(da - db) > 45 * 24 * 60 * 60 * 1000) return false;
  const mainTitle = (t: string) => normalizeTurkish(t.split(/\s*[:–-]\s+|\s*:\s*/)[0] ?? t);
  const na = normalizeTurkish(a.name);
  const nb = normalizeTurkish(b.name);
  const short = na.length <= nb.length ? na : nb;
  const long = na.length <= nb.length ? b.name : a.name;
  return (
    short.split(' ').length >= 2 && short !== normalizeTurkish(long) && mainTitle(long) === short
  );
}

function titlesMatch(a: Movie, b: Movie): { matched: boolean; similarity: number } {
  const namesA = [a.name, a.originalTitle].filter(Boolean);
  const namesB = [b.name, b.originalTitle].filter(Boolean);
  let best = 0;

  for (const na of namesA) {
    const normA = normalizeTurkish(na);
    for (const nb of namesB) {
      const normB = normalizeTurkish(nb);
      if (normA && normB && normA === normB) {
        return { matched: true, similarity: 1 };
      }
      const sim = normalizedNameSimilarity(na, nb);
      if (sim > best) best = sim;
    }
  }

  if (best < MOVIE_DEDUPE_SIMILARITY_THRESHOLD && subtitleVariantMatch(a, b)) {
    return { matched: true, similarity: 0.95 };
  }

  return {
    matched: best >= MOVIE_DEDUPE_SIMILARITY_THRESHOLD,
    similarity: best,
  };
}

function releaseYearsCompatible(a: string, b: string): boolean {
  const yearA = Number(a.slice(0, 4));
  const yearB = Number(b.slice(0, 4));
  if (!Number.isFinite(yearA) || !Number.isFinite(yearB)) return true;
  return Math.abs(yearA - yearB) <= 1;
}

function mergeMoviePair(existing: Movie, incoming: Movie, nowIso: string): Movie {
  const preferIncomingMeta = isFromTmdb(incoming) && !isFromTmdb(existing);
  const primary = preferIncomingMeta ? incoming : existing;
  const secondary = preferIncomingMeta ? existing : incoming;

  const tmdbId = isRealTmdbId(primary.tmdbId)
    ? primary.tmdbId
    : isRealTmdbId(secondary.tmdbId)
      ? secondary.tmdbId
      : primary.tmdbId;

  const posterUrl = primary.posterUrl ?? secondary.posterUrl;
  const tmdbRating = primary.tmdbRating ?? secondary.tmdbRating;
  const runtimeMin = primary.runtimeMin ?? secondary.runtimeMin;
  const overview =
    primary.overview && primary.overview.length >= (secondary.overview?.length ?? 0)
      ? primary.overview
      : (secondary.overview ?? primary.overview);

  const genres = [...new Set([...primary.genres, ...secondary.genres])].slice(0, 6);
  const showtimes = mergeShowtimes(existing.showtimes, incoming.showtimes);
  const sources = mergeSources(existing.sources, incoming.sources);
  const tags = [...new Set([...existing.tags, ...incoming.tags])].slice(0, 16);

  // Salon seans kaynakları (AVM zincirleri) vizyon tarihini güvenilir vermez; mevcut tarihi ezmez.
  const releaseDateTR = isFromTmdb(primary)
    ? primary.releaseDateTR
    : isShowtimeOnly(incoming) && !isShowtimeOnly(existing)
      ? existing.releaseDateTR
      : secondary.releaseDateTR;
  const now = new Date(nowIso);

  return MovieSchema.parse({
    ...existing,
    name: primary.name,
    originalTitle: primary.originalTitle || secondary.originalTitle,
    tmdbId,
    releaseDateTR,
    genres: genres.length > 0 ? genres : ['Dram'],
    ...(runtimeMin !== undefined ? { runtimeMin } : {}),
    ...(posterUrl ? { posterUrl } : {}),
    ...(tmdbRating !== undefined ? { tmdbRating } : {}),
    ...(overview ? { overview } : {}),
    isNewThisWeek: computeIsNewThisWeek(releaseDateTR, now),
    isIndependent: existing.isIndependent || incoming.isIndependent,
    showtimes,
    sources,
    tags,
    verified: existing.verified || incoming.verified,
    firstSeen: earliestIso(existing.firstSeen, incoming.firstSeen),
    lastSeen: latestIso(existing.lastSeen, incoming.lastSeen),
    updatedAt: nowIso,
    status: existing.status === 'past' ? 'active' : existing.status,
  });
}

function makeStableMovieId(movie: Movie): string {
  const base = slugifyTurkish(movie.name, 80);
  const hash = shortHash(`${movie.city}:${movie.tmdbId}:${normalizeTurkish(movie.name)}`, 6);
  return `${base}-${hash}`;
}

/**
 * Deduplicates and merges TMDB metadata, Başka Sinema selections, and Ankara cinema showtimes.
 */
export function dedupeMovies(
  existing: readonly Movie[],
  incoming: readonly Movie[],
  nowIso: string,
): MovieDedupeResult {
  const working = existing.map((m) => MovieSchema.parse(m));
  const conflicts: MovieMergeConflict[] = [];
  let mergedCount = 0;
  let addedCount = 0;

  for (const rawInc of incoming) {
    const inc = MovieSchema.parse(rawInc);
    const incKeys = inc.sources.map(sourceKey);

    let matchIdx = working.findIndex((w) => w.id === inc.id);
    if (matchIdx === -1) {
      matchIdx = working.findIndex((w) => w.sources.some((s) => incKeys.includes(sourceKey(s))));
    }
    if (matchIdx === -1 && isRealTmdbId(inc.tmdbId)) {
      matchIdx = working.findIndex((w) => w.tmdbId === inc.tmdbId);
    }

    if (matchIdx === -1) {
      for (let i = 0; i < working.length; i += 1) {
        const cand = working[i];
        if (!cand) continue;
        const { matched, similarity } = titlesMatch(cand, inc);
        if (!matched) continue;

        if (isRealTmdbId(cand.tmdbId) && isRealTmdbId(inc.tmdbId) && cand.tmdbId !== inc.tmdbId) {
          conflicts.push({
            reason: 'tmdb-id-mismatch',
            similarity: Number(similarity.toFixed(3)),
            existingId: cand.id,
            existingName: cand.name,
            incomingName: inc.name,
            incomingSources: inc.sources,
            detectedAt: nowIso,
          });
          continue;
        }

        if (!releaseYearsCompatible(cand.releaseDateTR, inc.releaseDateTR)) {
          conflicts.push({
            reason: 'release-year-mismatch',
            similarity: Number(similarity.toFixed(3)),
            existingId: cand.id,
            existingName: cand.name,
            incomingName: inc.name,
            incomingSources: inc.sources,
            detectedAt: nowIso,
          });
          continue;
        }

        matchIdx = i;
        break;
      }
    }

    if (matchIdx >= 0) {
      const target = working[matchIdx];
      if (target) {
        working[matchIdx] = mergeMoviePair(target, inc, nowIso);
        mergedCount += 1;
        continue;
      }
    }

    const usedIds = new Set(working.map((w) => w.id));
    let nextId = inc.id;
    if (usedIds.has(nextId)) {
      nextId = makeStableMovieId(inc);
    }
    working.push(
      MovieSchema.parse({
        ...inc,
        id: nextId,
        slug: nextId,
        isNewThisWeek: computeIsNewThisWeek(inc.releaseDateTR, new Date(nowIso)),
      }),
    );
    addedCount += 1;
  }

  return {
    movies: working,
    conflicts,
    mergedCount,
    addedCount,
  };
}

/**
 * Recomputes Friday release badges (`isNewThisWeek`) and updates non-deletion `status` lifecycle.
 */
export function reconcileMovieLifecycle(
  movies: readonly Movie[],
  now = new Date(),
  staleDays = 14,
  pastDays = 45,
): Movie[] {
  const nowMs = now.getTime();
  const staleCutoffMs = nowMs - staleDays * 24 * 60 * 60 * 1000;
  const pastCutoffMs = nowMs - pastDays * 24 * 60 * 60 * 1000;

  return movies.map((m) => {
    const isCurated = m.verified || m.sources.some((s) => s.source === 'ubigo-curated');
    const upcomingShows = m.showtimes.filter(
      (s) => Date.parse(s.startsAt) >= nowMs - 2 * 60 * 60 * 1000,
    );
    const releaseMs = Date.parse(`${m.releaseDateTR}T00:00:00+03:00`);
    const lastSeenMs = Date.parse(m.lastSeen);

    let nextStatus = m.status;
    if (
      !isCurated &&
      upcomingShows.length === 0 &&
      !Number.isNaN(releaseMs) &&
      releaseMs < pastCutoffMs &&
      // Bir kaynak filmi son 2 günde hâlâ vizyonda listeliyorsa eski vizyon tarihi tek başına yetmez.
      !(lastSeenMs >= nowMs - 2 * 24 * 60 * 60 * 1000)
    ) {
      nextStatus = 'past';
    } else if (
      !isCurated &&
      upcomingShows.length === 0 &&
      !Number.isNaN(lastSeenMs) &&
      lastSeenMs < staleCutoffMs &&
      nextStatus === 'active'
    ) {
      nextStatus = 'stale';
    }

    return MovieSchema.parse({
      ...m,
      isNewThisWeek: computeIsNewThisWeek(m.releaseDateTR, now),
      status: nextStatus,
    });
  });
}
