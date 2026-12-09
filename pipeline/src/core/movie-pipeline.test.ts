import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCinemaPipeline } from '../cli/cinema-runner.js';
import { evaluateMovieAnomalyGate } from '../core/movie-anomaly.js';
import { dedupeMovies, reconcileMovieLifecycle } from '../core/movie-dedupe.js';
import { MovieSchema, type Movie } from '../schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

function makeMovie(id: string, overrides: Partial<Movie> = {}): Movie {
  return MovieSchema.parse({
    id,
    city: 'ankara',
    kind: 'movie',
    name: `Film ${id}`,
    slug: id,
    tmdbId: 823219,
    originalTitle: `Movie ${id}`,
    releaseDateTR: '2026-12-04',
    genres: ['Dram'],
    runtimeMin: 110,
    posterUrl: 'https://image.tmdb.org/t/p/w500/zME0Ul0w48MKkYBnFRn40M5qgLh.jpg',
    tmdbRating: 7.9,
    overview: 'Ankara sinema gösterimi.',
    isNewThisWeek: true,
    isIndependent: false,
    showtimes: [
      {
        cinemaId: 'buyulu-fener-sinemasi-kizilay',
        cinemaName: 'Büyülü Fener Sineması (Kızılay)',
        startsAt: '2026-12-08T18:30:00+03:00',
        format: '2D',
        language: 'TR-Altyazi',
        ticketUrl: 'https://www.buyulufener.com.tr/bilet/test',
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
    ...overrides,
  });
}

describe('Movie Dedupe, Lifecycle & Cinema Anomaly Gate', () => {
  it('merges TMDB metadata, Başka Sinema independent flag, and multi-hall showtimes into one card', () => {
    const tmdbMovie = makeMovie('flow-tmdb', {
      name: 'Flow: Bir Kedinin Yolculuğu',
      originalTitle: 'Straume',
      showtimes: [],
    });
    const bsMovie = makeMovie('flow-bs', {
      name: 'Flow: Bir Kedinin Yolculuğu',
      originalTitle: 'Straume',
      tmdbId: 912345678,
      posterUrl: undefined,
      isIndependent: true,
      showtimes: [
        {
          cinemaId: 'kizilirmak-sinemasi',
          cinemaName: 'Kült Kavaklıdere & Kızılırmak Sineması',
          startsAt: '2026-12-09T19:00:00+03:00',
          format: '2D',
          language: 'Orijinal',
          ticketUrl: 'https://www.baskasinema.com/filmler/flow/',
        },
      ],
      sources: [
        {
          source: 'baskasinema',
          externalId: 'bs-flow',
          url: 'https://www.baskasinema.com/filmler/flow/',
          fetchedAt: '2026-12-08T07:00:00Z',
        },
      ],
    });

    const merged = dedupeMovies([bsMovie], [tmdbMovie], '2026-12-08T09:50:00Z');
    expect(merged.movies).toHaveLength(1);
    const card = merged.movies[0];
    expect(card?.tmdbId).toBe(823219);
    expect(card?.posterUrl).toBe('https://image.tmdb.org/t/p/w500/zME0Ul0w48MKkYBnFRn40M5qgLh.jpg');
    expect(card?.isIndependent).toBe(true);
    expect(card?.showtimes).toHaveLength(1);
    expect(card?.sources).toHaveLength(2);
  });

  it('merges subtitle variants from hall chains without letting showtime-only sources override the release date', () => {
    const src = (source: string, ext: string) => [
      {
        source,
        externalId: `${source}-${ext}`,
        url: 'https://cinefora.com.tr/',
        fetchedAt: '2026-12-09T06:00:00Z',
      },
    ];
    const existing = makeMovie('nils', {
      name: 'Nils ve Uçan Kaz: Bulutların Ötesinde',
      originalTitle: 'Nils ve Uçan Kaz: Bulutların Ötesinde',
      tmdbId: 900_000_101,
      releaseDateTR: '2026-12-04',
      sources: src('paribu-cineverse', 'nils'),
    });
    const incoming = makeMovie('nils-kisa', {
      name: 'Nils ve Uçan Kaz',
      originalTitle: 'Nils ve Uçan Kaz',
      tmdbId: 900_000_102,
      releaseDateTR: '2026-12-01',
      sources: src('cinefora', 'nils-kisa'),
      showtimes: [
        {
          cinemaId: 'cinefora-kecioren',
          cinemaName: 'Cinefora Keçiören',
          startsAt: '2026-12-09T11:00:00+03:00',
          format: '2D',
          language: 'TR-Dublaj',
          ticketUrl: 'https://cinefora.com.tr/',
        },
      ],
    });
    const merged = dedupeMovies([existing], [incoming], '2026-12-09T06:00:00Z');
    expect(merged.movies).toHaveLength(1);
    expect(merged.movies[0]?.releaseDateTR).toBe('2026-12-04');
    expect(merged.movies[0]?.showtimes.map((s) => s.cinemaId)).toContain('cinefora-kecioren');

    const sequel = makeMovie('avatar', {
      name: 'Avatar',
      originalTitle: 'Avatar',
      tmdbId: 900_000_103,
      releaseDateTR: '2009-12-18',
      sources: src('cinefora', 'avatar'),
    });
    const sequelNew = makeMovie('avatar-3', {
      name: 'Avatar: Ateş ve Kül',
      originalTitle: 'Avatar: Ateş ve Kül',
      tmdbId: 900_000_104,
      releaseDateTR: '2026-12-18',
      sources: src('cinefora', 'avatar-3'),
    });
    expect(dedupeMovies([sequel], [sequelNew], '2026-12-09T06:00:00Z').movies).toHaveLength(2);
  });

  it('recomputes Friday release badges and transitions aged records to past without deletion', () => {
    const upcomingFriday = makeMovie('friday-new', {
      releaseDateTR: '2026-12-11',
      isNewThisWeek: false,
      showtimes: [],
    });
    const oldMovie = makeMovie('old-movie', {
      releaseDateTR: '2026-09-01',
      isNewThisWeek: false,
      showtimes: [],
      sources: [
        {
          source: 'tmdb',
          externalId: '100',
          url: 'https://www.themoviedb.org/movie/100',
          fetchedAt: '2026-09-01T09:00:00Z',
        },
      ],
    });

    const onFriday = reconcileMovieLifecycle(
      [upcomingFriday, oldMovie],
      new Date('2026-12-11T10:00:00+03:00'),
    );
    expect(onFriday).toHaveLength(2);
    expect(onFriday[0]?.isNewThisWeek).toBe(true);
    expect(onFriday[1]?.status).toBe('past');
  });

  it('halts cinema anomaly gate on >40% drop or validation spike and protects current.json', async () => {
    const prev = Array.from({ length: 10 }, (_, i) => makeMovie(`mv-${i}`, { tmdbId: 1000 + i }));
    const next = Array.from({ length: 4 }, (_, i) => makeMovie(`mv-${i}`, { tmdbId: 1000 + i }));

    const report = evaluateMovieAnomalyGate({
      previousMovies: prev,
      nextMovies: next,
      sourceRuns: [
        { source: 'baskasinema', status: 'ok', rawCount: 6, validCount: 1, skippedCount: 5 },
      ],
    });
    expect(report.passed).toBe(false);
    expect(report.violations.some((v) => v.code === 'COUNT_DROP_EXCEEDED')).toBe(true);
    expect(report.violations.some((v) => v.code === 'VALIDATION_FAILURE_SPIKE')).toBe(true);

    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ubigo-cinema-anomaly-'));
    try {
      await cp(path.join(repoRoot, 'data'), path.join(tmpDir, 'data'), { recursive: true });
      await cp(
        path.join(repoRoot, 'pipeline', 'fixtures'),
        path.join(tmpDir, 'pipeline', 'fixtures'),
        { recursive: true },
      );

      const before = await readFile(
        path.join(tmpDir, 'data', 'ankara', 'movies', 'current.json'),
        'utf8',
      );
      const outcome = await runCinemaPipeline({
        rootDir: tmpDir,
        city: 'ankara',
        fixturesDir: path.join(tmpDir, 'pipeline', 'fixtures', 'movies-corrupt'),
      });
      // Bozuk kaynak karantinaya alınır: akış sürer, kaynağın hiçbir yeni kaydı yayına girmez.
      expect(outcome.exitCode).toBe(0);
      const after = await readFile(
        path.join(tmpDir, 'data', 'ankara', 'movies', 'current.json'),
        'utf8',
      );
      const ids = (json: string) =>
        new Set((JSON.parse(json) as { id: string }[]).map((x) => x.id));
      const beforeIds = ids(before);
      expect([...ids(after)].filter((id) => !beforeIds.has(id))).toEqual([]);
      const meta = JSON.parse(
        await readFile(path.join(tmpDir, 'data', 'ankara', 'meta.json'), 'utf8'),
      ) as { sources: { name: string; status: string }[] };
      expect(meta.sources.find((s) => s.name === 'baskasinema')?.status).toBe('error');
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
