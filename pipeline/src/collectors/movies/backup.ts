import type { Movie } from '../../schemas/index.js';
import { MOVIE_SOURCE_CONFIGS, type MovieSourceConfig } from './configs.js';

/**
 * Yedek kaynaktan gelen seansları, asıl kaynağı bu çalışmada okunmuş salonlar için atar:
 * aynı seans iki kaynaktan farklı dil/format etiketiyle iki kez görünmesin.
 */
export function dropBackedUpShowtimes(
  sourceName: string,
  movies: readonly Movie[],
  okSources: ReadonlySet<string>,
  configs: readonly MovieSourceConfig[] = MOVIE_SOURCE_CONFIGS,
): Movie[] {
  const covered = new Set(
    configs
      .filter((c) => c.backup?.source === sourceName && okSources.has(c.name))
      .flatMap((c) => c.backup?.cinemaIds ?? []),
  );
  if (covered.size === 0) return [...movies];
  return movies
    .map((m) => ({ ...m, showtimes: m.showtimes.filter((s) => !covered.has(s.cinemaId)) }))
    .filter((m) => m.showtimes.length > 0);
}
