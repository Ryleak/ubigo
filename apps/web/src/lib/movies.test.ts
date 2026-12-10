import { describe, expect, it } from 'vitest';
import {
  filterAndSortMovies,
  formatMovieReleaseDateTr,
  formatRuntimeTr,
  isSafeTmdbPosterUrl,
  groupShowtimesByHall,
  narrowShowtimes,
  type MovieItem,
} from './movies';

const sampleMovies: MovieItem[] = [
  {
    id: 'flow-1',
    city: 'ankara',
    kind: 'movie',
    name: 'Flow: Bir Kedinin Yolculuğu',
    slug: 'flow-1',
    tmdbId: 823219,
    originalTitle: 'Straume',
    releaseDateTR: '2026-12-04',
    genres: ['Animasyon', 'Macera'],
    runtimeMin: 85,
    posterUrl: 'https://image.tmdb.org/t/p/w500/zME0Ul0w48MKkYBnFRn40M5qgLh.jpg',
    tmdbRating: 8.4,
    isNewThisWeek: true,
    isIndependent: true,
    showtimes: [
      {
        cinemaId: 'buyulu-fener-sinemasi-kizilay',
        cinemaName: 'Büyülü Fener Sineması (Kızılay)',
        startsAt: '2026-12-08T18:30:00+03:00',
        format: '2D',
        language: 'Orijinal',
      },
    ],
    sources: [
      {
        source: 'tmdb',
        externalId: '823219',
        url: 'https://www.themoviedb.org/movie/823219',
        fetchedAt: '2026-12-08T06:50:00Z',
      },
    ],
    firstSeen: '2026-12-08T06:50:00Z',
    lastSeen: '2026-12-08T06:50:00Z',
    updatedAt: '2026-12-08T06:50:00Z',
    status: 'active',
    tags: [],
    verified: false,
  },
  {
    id: 'gladyator-2',
    city: 'ankara',
    kind: 'movie',
    name: 'Gladyatör II',
    slug: 'gladyator-2',
    tmdbId: 558449,
    originalTitle: 'Gladiator II',
    releaseDateTR: '2026-11-22',
    genres: ['Aksiyon', 'Dram'],
    runtimeMin: 148,
    tmdbRating: 7.0,
    isNewThisWeek: false,
    isIndependent: false,
    showtimes: [
      {
        cinemaId: 'paribu-cineverse-ankamall',
        cinemaName: 'Paribu Cineverse ANKAmall',
        startsAt: '2026-12-08T20:00:00+03:00',
        format: 'IMAX',
        language: 'TR-Altyazi',
      },
    ],
    sources: [
      {
        source: 'tmdb',
        externalId: '558449',
        url: 'https://www.themoviedb.org/movie/558449',
        fetchedAt: '2026-12-08T06:50:00Z',
      },
    ],
    firstSeen: '2026-12-08T06:50:00Z',
    lastSeen: '2026-12-08T06:50:00Z',
    updatedAt: '2026-12-08T06:50:00Z',
    status: 'active',
    tags: [],
    verified: false,
  },
  {
    id: 'nosferatu-yakinda',
    city: 'ankara',
    kind: 'movie',
    name: 'Nosferatu',
    slug: 'nosferatu-yakinda',
    tmdbId: 426063,
    originalTitle: 'Nosferatu',
    releaseDateTR: '2026-12-18',
    genres: ['Korku', 'Fantastik'],
    runtimeMin: 132,
    tmdbRating: 7.7,
    isNewThisWeek: false,
    isIndependent: false,
    showtimes: [],
    sources: [
      {
        source: 'tmdb',
        externalId: '426063',
        url: 'https://www.themoviedb.org/movie/426063',
        fetchedAt: '2026-12-08T06:50:00Z',
      },
    ],
    firstSeen: '2026-12-08T06:50:00Z',
    lastSeen: '2026-12-08T06:50:00Z',
    updatedAt: '2026-12-08T06:50:00Z',
    status: 'active',
    tags: [],
    verified: false,
  },
];

describe('movies helper & filtering', () => {
  it('validates image.tmdb.org URLs strictly', () => {
    expect(isSafeTmdbPosterUrl('https://image.tmdb.org/t/p/w500/abc.jpg')).toBe(true);
    expect(isSafeTmdbPosterUrl('http://image.tmdb.org/t/p/w500/abc.jpg')).toBe(false);
    expect(isSafeTmdbPosterUrl('https://evil.example.com/abc.jpg')).toBe(false);
    expect(isSafeTmdbPosterUrl(undefined)).toBe(false);
  });

  it('filters by section, format, cinema, and ASCII-normalized Turkish query', () => {
    const now = new Date('2026-12-08T10:00:00+03:00');
    const baseFilter = {
      section: 'all' as const,
      genre: 'tumu',
      cinemaId: 'tumu',
      format: 'tumu',
      language: 'tumu',
      query: '',
      sort: 'featured' as const,
    };

    expect(
      filterAndSortMovies(sampleMovies, { ...baseFilter, section: 'bu-hafta' }, now),
    ).toHaveLength(1);
    expect(
      filterAndSortMovies(sampleMovies, { ...baseFilter, section: 'yakinda' }, now),
    ).toHaveLength(1);
    expect(filterAndSortMovies(sampleMovies, { ...baseFilter, format: 'IMAX' }, now)).toHaveLength(
      1,
    );
    expect(
      filterAndSortMovies(sampleMovies, { ...baseFilter, query: 'kedinin yolculugu' }, now),
    ).toHaveLength(1);
    expect(
      filterAndSortMovies(
        sampleMovies,
        { ...baseFilter, cinemaId: 'buyulu-fener-sinemasi-kizilay' },
        now,
      ),
    ).toHaveLength(1);
  });

  it('formats Turkish release dates and runtimes cleanly', () => {
    expect(formatMovieReleaseDateTr('2026-12-04')).toBe('4 Ara 2026');
    expect(formatRuntimeTr(148)).toBe('2 sa 28 dk');
    expect(formatRuntimeTr(55)).toBe('55 dk');
  });
});

describe('seçili tarihe göre seanslar', () => {
  const now = new Date('2026-12-08T10:00:00+03:00');
  const all = { cinemaId: 'tumu', format: 'tumu', language: 'tumu' } as const;
  const hall = { cinemaId: 'a', cinemaName: 'A', format: '2D', language: 'Orijinal' } as const;
  const movie: MovieItem = {
    ...(sampleMovies[0] as MovieItem),
    showtimes: [
      { ...hall, startsAt: '2026-12-08T21:00:00+03:00' },
      { ...hall, startsAt: '2026-12-08T14:00:00+03:00' },
      { ...hall, startsAt: '2026-12-09T12:00:00+03:00' },
    ],
  };
  const times = (movies: MovieItem[]) =>
    movies.flatMap((m) => groupShowtimesByHall(m.showtimes).flatMap((h) => h.times));

  it('yalnız o günün seanslarını bırakır', () => {
    expect(times(narrowShowtimes([movie], { ...all, timeWindow: 'today' }, now))).toEqual([
      '14:00',
      '21:00',
    ]);
    expect(times(narrowShowtimes([movie], { ...all, timeWindow: 'tonight' }, now))).toEqual([
      '21:00',
    ]);
    expect(times(narrowShowtimes([movie], { ...all, timeWindow: 'day:2026-12-09' }, now))).toEqual([
      '12:00',
    ]);
  });

  it('o gün seansı olmayan filmi düşürür', () => {
    expect(narrowShowtimes([movie], { ...all, timeWindow: 'day:2026-12-20' }, now)).toEqual([]);
  });
});
