import ankaraHallsRaw from '../../../../data/ankara/movies/halls.json';
import {
  buildDayStrip,
  calendarDayCount,
  getIstanbulDateKey,
  getIstanbulHour,
  getIstanbulTimeLabel,
  timeWindowDateKeys,
  type DayStripItem,
  type TimeWindowFilter,
} from './events';
import { normalizeTurkish, tokenizeQuery } from './search';

export type CinemaFormat = '2D' | '3D' | 'IMAX' | '4DX' | 'Gold';
export type CinemaLanguage = 'TR-Altyazi' | 'TR-Dublaj' | 'Orijinal';

export interface MovieShowtime {
  cinemaId: string;
  cinemaName: string;
  startsAt: string;
  format: CinemaFormat;
  language: CinemaLanguage;
  ticketUrl?: string;
}

export interface MovieItem {
  id: string;
  city: string;
  kind: 'movie';
  name: string;
  slug: string;
  tmdbId: number;
  originalTitle: string;
  releaseDateTR: string;
  genres: string[];
  runtimeMin?: number;
  posterUrl?: string;
  tmdbRating?: number;
  overview?: string;
  isNewThisWeek: boolean;
  isIndependent: boolean;
  showtimes: MovieShowtime[];
  sources: Array<{
    source: string;
    externalId: string;
    url: string;
    fetchedAt: string;
  }>;
  firstSeen: string;
  lastSeen: string;
  updatedAt: string;
  status: 'active' | 'closed' | 'past' | 'cancelled' | 'stale';
  tags: string[];
  verified: boolean;
}

export type CinemaHallKind =
  'avm-zinciri' | 'bagimsiz' | 'kampus' | 'kultur-merkezi' | 'kultur-enstitusu' | 'acik-hava';
export type CinemaHallDataStatus = 'otomatik' | 'elle' | 'baglanti';

export interface CinemaHallInfo {
  cinemaId: string;
  name: string;
  district: string;
  neighborhood: string;
  neighborhoodLabel: string;
  placeId?: string;
  isIndependent: boolean;
  website: string;
  programUrl?: string;
  kind?: CinemaHallKind;
  chain?: string;
  dataStatus?: CinemaHallDataStatus;
}

interface CinemaHallDirectoryRecord {
  id: string;
  name: string;
  chain?: string;
  kind: CinemaHallKind;
  district: string;
  areaLabel: string;
  neighborhood?: string;
  placeId?: string;
  cinemaId?: string;
  isIndependent: boolean;
  website?: string;
  programUrl?: string;
  dataStatus: CinemaHallDataStatus;
}

/** `data/ankara/movies/halls.json` salon rehberini seans eşleştirme kimlikleriyle eşler. */
export function toCinemaHallInfos(records: readonly CinemaHallDirectoryRecord[]): CinemaHallInfo[] {
  return records.map((r) => ({
    cinemaId: r.cinemaId ?? r.id,
    name: r.name,
    district: r.district,
    neighborhood: r.neighborhood ?? '',
    neighborhoodLabel: r.areaLabel,
    ...(r.placeId ? { placeId: r.placeId } : {}),
    isIndependent: r.isIndependent,
    website: r.website ?? r.programUrl ?? '',
    ...(r.programUrl ? { programUrl: r.programUrl } : {}),
    kind: r.kind,
    ...(r.chain ? { chain: r.chain } : {}),
    dataStatus: r.dataStatus,
  }));
}

export const ANKARA_CINEMA_HALLS: readonly CinemaHallInfo[] = toCinemaHallInfos(
  ankaraHallsRaw as CinemaHallDirectoryRecord[],
);

/** Uydurma (yerel) TMDB kimlikleri bu eşiğin üstündedir; TMDB bağlantısı gösterilmez. */
export const SYNTHETIC_TMDB_ID_THRESHOLD = 900_000_000;

export function hasRealTmdbId(movie: Pick<MovieItem, 'tmdbId'>): boolean {
  return (
    Number.isInteger(movie.tmdbId) && movie.tmdbId > 0 && movie.tmdbId < SYNTHETIC_TMDB_ID_THRESHOLD
  );
}

export const LANGUAGE_LABELS: Record<CinemaLanguage, string> = {
  'TR-Altyazi': 'TR Altyazı',
  'TR-Dublaj': 'TR Dublaj',
  Orijinal: 'Orijinal Dil',
};

export const FORMAT_OPTIONS: readonly CinemaFormat[] = ['2D', '3D', 'IMAX', '4DX', 'Gold'];

export type MovieSectionTab = 'all' | 'vizyonda' | 'bu-hafta' | 'bagimsiz' | 'yakinda';
export type MovieSortOption = 'featured' | 'rating' | 'release' | 'title';

export interface MovieFilterState {
  section: MovieSectionTab;
  genre: string;
  cinemaId: string;
  format: string;
  language: string;
  query: string;
  sort: MovieSortOption;
}

const TR_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
] as const;

/** Validates that a movie poster URL strictly points to TMDB's official HTTPS CDN. */
export function isSafeTmdbPosterUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'image.tmdb.org';
  } catch {
    return false;
  }
}

export function isMovieUpcoming(movie: MovieItem, todayKey: string): boolean {
  return movie.releaseDateTR > todayKey && movie.showtimes.length === 0;
}

export function formatMovieReleaseDateTr(releaseDateTR: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDateTR)) return releaseDateTR;
  const year = releaseDateTR.slice(0, 4);
  const monthIdx = Number(releaseDateTR.slice(5, 7)) - 1;
  const day = Number(releaseDateTR.slice(8, 10));
  return `${day} ${TR_MONTHS_SHORT[monthIdx] ?? ''} ${year}`;
}

export function formatRuntimeTr(minutes: number | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} dk`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
}

export function formatShowtimeShortTr(startsAt: string): string {
  const dateKey = getIstanbulDateKey(startsAt);
  const timeLabel = getIstanbulTimeLabel(startsAt);
  if (!dateKey || !timeLabel) return startsAt;
  const monthIdx = Number(dateKey.slice(5, 7)) - 1;
  const day = Number(dateKey.slice(8, 10));
  return `${day} ${TR_MONTHS_SHORT[monthIdx] ?? ''} · ${timeLabel}`;
}

export function getCinemaHallInfo(
  cinemaId: string,
  halls: readonly CinemaHallInfo[] = ANKARA_CINEMA_HALLS,
): CinemaHallInfo | undefined {
  return halls.find((h) => h.cinemaId === cinemaId);
}

/**
 * Filmin seanslarını seçili tarih, salon, format ve dile indirger; kart yalnız uyan seansı yazar.
 * Bunlardan biri seçiliyken uyan seansı kalmayan film listeden düşer.
 */
export function narrowShowtimes(
  movies: readonly MovieItem[],
  filters: Pick<MovieFilterState, 'cinemaId' | 'format' | 'language'> & {
    timeWindow: TimeWindowFilter;
  },
  now = new Date(),
): MovieItem[] {
  const { timeWindow, cinemaId, format, language } = filters;
  if (timeWindow === 'all' && cinemaId === 'tumu' && format === 'tumu' && language === 'tumu') {
    return [...movies];
  }
  const days = timeWindowDateKeys(timeWindow, now);
  const out: MovieItem[] = [];
  for (const m of movies) {
    const showtimes = m.showtimes.filter(
      (s) =>
        (timeWindow === 'all' || days.has(getIstanbulDateKey(s.startsAt))) &&
        (timeWindow !== 'tonight' || getIstanbulHour(s.startsAt) >= 18) &&
        (cinemaId === 'tumu' || s.cinemaId === cinemaId) &&
        (format === 'tumu' || s.format === format) &&
        (language === 'tumu' || s.language === language),
    );
    if (showtimes.length > 0) out.push({ ...m, showtimes });
  }
  return out;
}

/** Takvim şeridi: her günde seansı olan kayıt (film ya da tek seans) sayısı. */
export function buildShowtimeDays(
  items: ReadonlyArray<ReadonlyArray<{ startsAt: string }>>,
  now: Date,
): DayStripItem[] {
  const entries = items.map((sessions) => ({ allDay: false, startsAt: '', sessions }));
  return buildDayStrip(entries, now, calendarDayCount(entries, now));
}

/** Seansları salona göre, saat sırasıyla toplar. */
export function groupShowtimesByHall(
  showtimes: readonly MovieShowtime[],
): Array<{ cinemaId: string; cinemaName: string; times: string[] }> {
  const halls = new Map<string, { cinemaId: string; cinemaName: string; times: string[] }>();
  for (const s of [...showtimes].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    let hall = halls.get(s.cinemaId);
    if (!hall) {
      hall = { cinemaId: s.cinemaId, cinemaName: s.cinemaName, times: [] };
      halls.set(s.cinemaId, hall);
    }
    const time = getIstanbulTimeLabel(s.startsAt);
    if (!hall.times.includes(time)) hall.times.push(time);
  }
  return [...halls.values()];
}

/** Filters and sorts Ankara movies across sections, genres, halls, formats, languages & Turkish search. */
export function filterAndSortMovies(
  movies: readonly MovieItem[],
  filters: MovieFilterState,
  now = new Date(),
): MovieItem[] {
  const todayKey = getIstanbulDateKey(now) || now.toISOString().slice(0, 10);
  const tokens = tokenizeQuery(filters.query);

  const filtered = movies.filter((m) => {
    if (m.status !== 'active') return false;

    const upcoming = isMovieUpcoming(m, todayKey);
    if (filters.section === 'vizyonda' && upcoming) return false;
    if (filters.section === 'bu-hafta' && !m.isNewThisWeek) return false;
    if (filters.section === 'bagimsiz' && !m.isIndependent) return false;
    if (filters.section === 'yakinda' && !upcoming) return false;

    if (filters.genre !== 'tumu') {
      const targetGenre = normalizeTurkish(filters.genre);
      if (!m.genres.some((g) => normalizeTurkish(g) === targetGenre)) return false;
    }

    if (filters.cinemaId !== 'tumu') {
      if (!m.showtimes.some((s) => s.cinemaId === filters.cinemaId)) return false;
    }

    if (filters.format !== 'tumu') {
      if (!m.showtimes.some((s) => s.format === filters.format)) return false;
    }

    if (filters.language !== 'tumu') {
      if (!m.showtimes.some((s) => s.language === filters.language)) return false;
    }

    if (tokens.length > 0) {
      const haystack = normalizeTurkish(
        [
          m.name,
          m.originalTitle,
          m.overview ?? '',
          m.genres.join(' '),
          m.showtimes.map((s) => `${s.cinemaName} ${s.format}`).join(' '),
        ].join(' '),
      );
      if (!tokens.every((tok) => haystack.includes(tok))) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (filters.sort === 'rating') {
      return (b.tmdbRating ?? 0) - (a.tmdbRating ?? 0) || a.name.localeCompare(b.name, 'tr');
    }
    if (filters.sort === 'release') {
      return b.releaseDateTR.localeCompare(a.releaseDateTR) || a.name.localeCompare(b.name, 'tr');
    }
    if (filters.sort === 'title') {
      return a.name.localeCompare(b.name, 'tr');
    }
    // featured: new this week -> has showtimes -> TMDB rating -> title
    if (a.isNewThisWeek !== b.isNewThisWeek) return a.isNewThisWeek ? -1 : 1;
    if (b.showtimes.length !== a.showtimes.length) return b.showtimes.length - a.showtimes.length;
    return (b.tmdbRating ?? 0) - (a.tmdbRating ?? 0) || a.name.localeCompare(b.name, 'tr');
  });

  return sorted;
}
