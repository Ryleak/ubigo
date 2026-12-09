import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PoliteHttpClient } from '../core/http.js';
import { MovieSchema, NeighborhoodListSchema } from '../schemas/index.js';
import {
  MOVIE_SOURCE_CONFIGS,
  buildTmdbPosterUrl,
  computeIsNewThisWeek,
  createMovieHallCollector,
  createTmdbCollector,
  extractDetailLinks,
  extractNextFlightText,
  getMovieSourceConfig,
  parseIsoDurationMinutes,
  type TmdbMovieListResponse,
} from './movies/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

const neighborhoods = NeighborhoodListSchema.parse(
  JSON.parse(
    readFileSync(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
  ) as unknown,
);

function loadHtmlFixture(source: string): string {
  return readFileSync(
    path.join(repoRoot, 'pipeline', 'fixtures', 'movies', `${source}.html`),
    'utf8',
  );
}

function loadFixturePages(source: string): Record<string, string> | undefined {
  const mappingPath = path.join(repoRoot, 'pipeline', 'fixtures', 'movies', `${source}.pages.json`);
  if (!existsSync(mappingPath)) return undefined;
  const mapping = JSON.parse(readFileSync(mappingPath, 'utf8')) as Record<string, string>;
  return Object.fromEntries(
    Object.entries(mapping).map(([url, key]) => [url, loadHtmlFixture(key)]),
  );
}

function loadJsonFixture<T>(name: string): T {
  return JSON.parse(
    readFileSync(path.join(repoRoot, 'pipeline', 'fixtures', 'movies', `${name}.json`), 'utf8'),
  ) as T;
}

describe('Cinema Collectors (TMDB + Başka Sinema + Büyülü Fener + Kült + Paribu) — Offline Contract Tests', () => {
  it('TMDB collector normalizes now_playing & upcoming fixtures, strips XSS, excludes adult, and validates image.tmdb.org posters', async () => {
    const collector = createTmdbCollector({
      fixtureData: {
        nowPlaying: loadJsonFixture<TmdbMovieListResponse>('tmdb-now-playing'),
        upcoming: loadJsonFixture<TmdbMovieListResponse>('tmdb-upcoming'),
      },
    });

    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:50:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.status).toBe('ok');
    expect(res.items).toHaveLength(9);
    expect(res.skippedCount).toBe(1); // adult: true excluded

    const brutalist = res.items.find((m) => m.tmdbId === 549509);
    expect(brutalist?.overview).not.toContain('<script>');
    expect(brutalist?.isNewThisWeek).toBe(true);

    const flow = res.items.find((m) => m.tmdbId === 823219);
    expect(flow?.posterUrl).toBe('https://image.tmdb.org/t/p/w500/zME0Ul0w48MKkYBnFRn40M5qgLh.jpg');

    const mukadderat = res.items.find((m) => m.tmdbId === 1320101);
    expect(mukadderat?.isNewThisWeek).toBe(false); // upcoming 2026-12-11
  });

  it('TMDB collector skips cleanly without TMDB_API_KEY and rejects non-TMDB poster paths', async () => {
    const prevKey = process.env['TMDB_API_KEY'];
    delete process.env['TMDB_API_KEY'];

    try {
      const collector = createTmdbCollector();
      const res = await collector.collect({
        city: 'ankara',
        now: new Date('2026-12-08T09:50:00+03:00'),
        http: new PoliteHttpClient(),
        neighborhoods,
      });
      expect(res.status).toBe('skipped');
      expect(res.items).toEqual([]);
    } finally {
      if (prevKey !== undefined) process.env['TMDB_API_KEY'] = prevKey;
    }

    expect(buildTmdbPosterUrl('/validPoster_1.jpg')).toBe(
      'https://image.tmdb.org/t/p/w500/validPoster_1.jpg',
    );
    expect(buildTmdbPosterUrl('https://evil.example.com/x.jpg')).toBeUndefined();
    expect(buildTmdbPosterUrl('/../escape.jpg')).toBeUndefined();
    expect(buildTmdbPosterUrl('/bad.svg')).toBeUndefined();
  });

  it('computes Turkish Friday cinema release transitions on the exact release day', () => {
    expect(computeIsNewThisWeek('2026-12-04', new Date('2026-12-08T10:00:00+03:00'))).toBe(true);
    expect(computeIsNewThisWeek('2026-12-11', new Date('2026-12-10T23:59:00+03:00'))).toBe(false);
    expect(computeIsNewThisWeek('2026-12-11', new Date('2026-12-11T08:00:00+03:00'))).toBe(true);
    expect(computeIsNewThisWeek('2026-12-04', new Date('2026-12-11T08:00:00+03:00'))).toBe(false);
  });

  it('verifies every configured cinema hall collector parses its saved fixture cleanly offline', async () => {
    const http = new PoliteHttpClient();
    const now = new Date('2026-12-08T09:50:00+03:00');

    for (const cfg of MOVIE_SOURCE_CONFIGS) {
      const collector = createMovieHallCollector(cfg, {
        fixtureHtml: loadHtmlFixture(cfg.name),
        fixturePages: loadFixturePages(cfg.name),
      });
      const res = await collector.collect({
        city: 'ankara',
        now,
        http,
        neighborhoods,
      });

      expect(res.status, `${cfg.name} status`).toBe('ok');
      expect(res.items.length, `${cfg.name} itemCount`).toBeGreaterThan(0);
      for (const movie of res.items) {
        const parsed = MovieSchema.safeParse(movie);
        expect(parsed.success, `${cfg.name} MovieSchema`).toBe(true);
        expect(movie.name, `${cfg.name} XSS`).not.toMatch(/[<>]/);
      }
    }
  });

  it('baskasinema follows film detail links, resolves @id screenings, keeps only Ankara and drops unsafe tickets', async () => {
    const cfg = getMovieSourceConfig('baskasinema');
    if (!cfg) throw new Error('missing baskasinema config');

    expect(
      extractDetailLinks(
        loadHtmlFixture('baskasinema'),
        cfg.sourceUrl,
        cfg.detailLinkPattern ?? '',
        10,
      ),
    ).toEqual([
      'https://www.baskasinema.com/filmler/bir-arada-yalniz',
      'https://www.baskasinema.com/filmler/artakalan',
      'https://www.baskasinema.com/filmler/hope',
    ]);

    const res = await createMovieHallCollector(cfg, {
      fixtureHtml: loadHtmlFixture('baskasinema'),
      fixturePages: loadFixturePages('baskasinema'),
    }).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:50:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    // Hope yalnızca Muğla'da gösterimde → Ankara listesine girmez.
    expect(res.items.map((m) => m.name).sort()).toEqual(['Artakalan', 'Bir Arada Yalnız']);
    expect(res.items.every((m) => m.isIndependent)).toBe(true);

    const bay = res.items.find((m) => m.name === 'Bir Arada Yalnız');
    expect(bay?.originalTitle).toBe('Life Like');
    expect(bay?.runtimeMin).toBe(115);
    expect(bay?.releaseDateTR).toBe('2026-12-04');
    expect(bay?.posterUrl).toBeUndefined(); // yalnızca image.tmdb.org kabul edilir
    expect(bay?.overview).toBeUndefined(); // dağıtımcı özeti saklanmaz
    // Datça (Muğla) ve Adana elenir; javascript: bilet bağlantılı Arcadium seansı atlanır.
    expect(bay?.showtimes.map((s) => s.cinemaId)).toEqual(['buyulu-fener-sinemasi-kizilay']);
    expect(bay?.showtimes[0]?.ticketUrl).toBe(
      'https://biletinial.com/tr-tr/sinema/bir-arada-yalniz',
    );

    const art = res.items.find((m) => m.name === 'Artakalan');
    // 00:75 geçersiz saat ve /kino/ bilet yolu atlanır; kalan tek Panora seansı.
    expect(art?.showtimes).toHaveLength(1);
    expect(art?.showtimes[0]?.cinemaId).toBe('paribu-cineverse-panora');
    expect(res.warnings.some((w) => w.includes('robots.txt'))).toBe(true);
  });

  it('buyulu-fener reads Next.js seances from both halls, merges films and rejects other cities', async () => {
    const cfg = getMovieSourceConfig('buyulu-fener');
    if (!cfg) throw new Error('missing buyulu-fener config');

    const res = await createMovieHallCollector(cfg, {
      fixtureHtml: loadHtmlFixture('buyulu-fener'),
      fixturePages: loadFixturePages('buyulu-fener'),
    }).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:50:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    const names = res.items.map((m) => m.name).sort();
    expect(names).toEqual(['2 Aile Arasında', 'Artakalan', 'Vahşi Gece 2']);

    const vg = res.items.find((m) => m.name === 'Vahşi Gece 2');
    expect(vg?.runtimeMin).toBe(110);
    expect(vg?.genres).toEqual(['Aksiyon', 'Komedi']);
    expect(vg?.showtimes).toHaveLength(3);
    expect(vg?.showtimes.map((s) => s.cinemaId)).toEqual([
      'buyulu-fener-sinemasi-kizilay',
      'buyulu-fener-sinemasi-kizilay',
      'buyulu-fener-bahcelievler',
    ]);
    expect(vg?.showtimes[0]?.startsAt).toBe('2026-12-09T11:40:00+03:00');
    expect(vg?.showtimes[2]?.language).toBe('TR-Dublaj');

    const aile = res.items.find((m) => m.name === '2 Aile Arasında');
    expect(aile?.showtimes).toHaveLength(1); // yinelenen seans kimliği tekilleşir
    expect(aile?.showtimes[0]?.language).toBe('Orijinal');
  });

  it('kult-kizilirmak reads only Sinema cards from the Kült calendar, ignores script content and unsafe links', async () => {
    const cfg = getMovieSourceConfig('kult-kizilirmak');
    if (!cfg) throw new Error('missing kult config');
    expect(cfg.sourceUrl).toBe('https://etkinlik.kultkavaklidere.org/takvim');

    const res = await createMovieHallCollector(cfg, {
      fixtureHtml: loadHtmlFixture('kult-kizilirmak'),
    }).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:50:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.items.map((m) => m.name).sort()).toEqual([
      'Ben, Rocky',
      'Hamnet',
      "Kabil'in Gizli Kitap Kulübü",
    ]);
    const rocky = res.items.find((m) => m.name === 'Ben, Rocky');
    expect(rocky?.showtimes).toHaveLength(2);
    expect(rocky?.showtimes[0]?.cinemaId).toBe('kizilirmak-sinemasi');
    expect(rocky?.showtimes[0]?.ticketUrl).toBe(
      'https://etkinlik.kultkavaklidere.org/etkinlik/ben-rocky?seans=seans-18996172',
    );
    expect(rocky?.sources[0]?.url).toBe('https://etkinlik.kultkavaklidere.org/etkinlik/ben-rocky');
    const hamnet = res.items.find((m) => m.name === 'Hamnet');
    expect(hamnet?.showtimes[0]?.cinemaId).toBe('kult-teras');
  });

  it('paribu-cineverse reads the national now-showing ItemList and skips blocked or foreign URLs; Tier 3 hosts are blocked', async () => {
    const cfg = getMovieSourceConfig('paribu-cineverse');
    if (!cfg) throw new Error('missing paribu config');

    const res = await createMovieHallCollector(cfg, {
      fixtureHtml: loadHtmlFixture('paribu-cineverse'),
    }).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:50:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });
    expect(res.items.map((m) => m.name).sort()).toEqual(['2 Aile Arasında', 'Vahşi Gece 2']);
    expect(res.skippedCount).toBe(2);
    expect(res.items.find((m) => m.name === '2 Aile Arasında')?.runtimeMin).toBe(137);
    expect(res.items.every((m) => !m.isIndependent)).toBe(true);

    expect(() =>
      createMovieHallCollector({
        name: 'biletix-cinema',
        tier: 2,
        sourceUrl: 'https://www.biletix.com/sinema',
        allowedHosts: ['biletix.com'],
        license: 'Forbidden',
        rateLimitPerDay: 1,
        minDelayMs: 1000,
        isIndependentDefault: false,
        expectedPeriodHours: 24,
      }),
    ).toThrow(/ToS/);

    expect(() =>
      createMovieHallCollector({
        name: 'biletinial-kino',
        tier: 2,
        sourceUrl: 'https://biletinial.com/tr-tr/kino/ankara',
        allowedHosts: ['biletinial.com'],
        license: 'Forbidden',
        rateLimitPerDay: 1,
        minDelayMs: 1000,
        isIndependentDefault: false,
        expectedPeriodHours: 24,
      }),
    ).toThrow(/robots\.txt/);
  });

  it('parses ISO 8601 durations and decodes Next.js flight payload strings safely', () => {
    expect(parseIsoDurationMinutes('PT157M')).toBe(157);
    expect(parseIsoDurationMinutes('PT2H5M')).toBe(125);
    expect(parseIsoDurationMinutes('PT0M')).toBeUndefined();
    expect(parseIsoDurationMinutes('P1D')).toBeUndefined();
    expect(extractNextFlightText('<script>self.__next_f.push([1,"a:\\"x\\"\\n"])</script>')).toBe(
      'a:"x"\n',
    );
  });
});
