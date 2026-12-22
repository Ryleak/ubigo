import type { CityCinemaHall, Movie } from '../../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from '../base.js';
import { buildIstanbulStart, inferLanguage, istanbulDateKeys, parseTurkishDate } from './chains.js';
import { DISALLOWED_CINEMA_PATH_PREFIXES } from './configs.js';
import {
  buildMoviesFromCandidates,
  decodeHtmlEntities,
  parseIsoDurationMinutes,
  type RawMovieCandidate,
  type RawShowtimeCandidate,
} from './parser.js';

/**
 * biletinial salon seansları (Cinevizyon, Avşar, Prestige vb. salonların kendi sitelerinden
 * yönlendirdiği bilet altyapısı).
 *
 * Akış (robots.txt: yalnız `/kino/` ve `WebLogin` yasak):
 *  1. `/tr-tr/sinema/ankara`: Ankara vizyon listesi (film slug'ları)
 *  2. `/tr-tr/sinema/{slug}`: film sayfası → `eventId`, vizyon tarihi, tür, süre (JSON-LD + bilgi alanı)
 *  3. `/dynamic/get_seances/{eventId}/{şehir}/{gün}/1/tr`: sayfanın kendi kullandığı seans parçası
 *
 * Yalnızca olgusal alanlar alınır (film adı, tür, süre, vizyon tarihi, salon, saat, format/dil).
 * Açıklama metni, yorum, puan ve görseller alınmaz.
 */

const ORIGIN = 'https://biletinial.com';

/** biletinial şehir kimliği (şehir seçicideki `data-val`). */
const BILETINIAL_CITY_IDS: Readonly<Record<string, number>> = { ankara: 3 };

export interface BiletinialConfig {
  readonly name: 'biletinial-salonlar';
  readonly sourceUrl: string;
  readonly allowedHosts: readonly string[];
  readonly license: string;
  readonly rateLimitPerDay: number;
  readonly minDelayMs: number;
  /** Bugünden itibaren kaç günün seansı istenir. */
  readonly days: number;
  /** En çok kaç film sayfası işlenir (istek tavanı). */
  readonly maxFilms: number;
  /**
   * Kendi resmi kaynağından zaten çekilen salonlar (biletinial mekan slug öneki).
   * Bunların biletinial kopyası alınmaz; çift sayım ve ad uyuşmazlığı önlenir.
   */
  readonly skipVenuePrefixes: readonly string[];
  /** biletinial mekan slug'ı → Ubigo salon adı (`resolveAnkaraCinemaHall` ile eşleşir). */
  readonly venueNames: Readonly<Record<string, string>>;
}

export const BILETINIAL_CONFIG: BiletinialConfig = {
  name: 'biletinial-salonlar',
  sourceUrl: `${ORIGIN}/tr-tr/sinema/ankara`,
  allowedHosts: ['biletinial.com'],
  license: 'biletinial kamuya açık sinema seans sayfaları (olgusal alanlar)',
  rateLimitPerDay: 160,
  minDelayMs: 2500,
  days: 3,
  maxFilms: 40,
  skipVenuePrefixes: [
    'world-cinezone',
    'cinemapink',
    'ankara-forum-cinema-pink',
    'ankara-kecioren-cinefora',
    'paribu-cineverse',
    'kavaklidere-sinemasi',
    'kizilirmak-sinemasi',
    'kult-kavaklidere',
  ],
  venueNames: {
    // Kendi sitesi okunabildiğinde bu iki salonun seansı oradan alınır (`dropBackedUpShowtimes`).
    'buyulu-fener-kizilay-sinemasi': 'Büyülü Fener Kızılay Sineması',
    'buyulu-fener-bahcelievler': 'Büyülü Fener Bahçelievler Sineması',
    'ankara-acity-cinevizyon': 'A City Cinevizyon',
    'bilkent-cinevizyon': 'Bilkent Center Cinevizyon',
    'ankara-optimum-avsar': 'Avşar Optimum',
    'd-vizyon-sinemasi': 'D Vizyon Kartaltepe AVM',
    'kalecik-belediye-sinemasi': 'Kalecik Belediye Sineması',
    'ankara-kentpark-prestige': 'Prestige Kentpark',
    'subayevleri-prestige': 'Prestige Subayevleri Vega AVM',
    'ankara-natavega-prestige': 'Prestige Nata Vega (Anatolium AVM)',
  },
};

export function biletinialFilmUrl(slug: string): string {
  return `${ORIGIN}/tr-tr/sinema/${slug}`;
}

export function biletinialSeancesUrl(eventId: number, cityId: number, dateKey: string): string {
  return `${ORIGIN}/dynamic/get_seances/${eventId}/${cityId}/${dateKey}/1/tr`;
}

/** Şehir vizyon sayfasındaki film slug'ları (yalnız `/tr-tr/sinema/{slug}`; `/kino/` asla). */
export function parseBiletinialCityFilms(html: string, max: number): string[] {
  const slugs = new Set<string>();
  for (const m of html.matchAll(/href="\/tr-tr\/sinema\/([a-z0-9-]{2,120})(?:[?#"])/g)) {
    const slug = m[1];
    if (!slug || slug === 'ankara' || slug === 'koltuk_secimi') continue;
    slugs.add(slug);
    if (slugs.size >= max) break;
  }
  return [...slugs];
}

export interface BiletinialFilmInfo {
  eventId: number;
  title: string;
  genres: string[];
  runtimeMin?: number | undefined;
  releaseDateTR?: string | undefined;
}

/** Film sayfasından `eventId` ve olgusal künye. */
export function parseBiletinialFilmPage(html: string): BiletinialFilmInfo | null {
  const eventId = Number(/var eventId\s*=\s*(\d{1,9})\s*;/.exec(html)?.[1]);
  if (!Number.isInteger(eventId) || eventId <= 0) return null;
  let title: string | undefined;
  let runtimeMin: number | undefined;
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1] ?? '') as unknown;
      const items = Array.isArray(data) ? data : [data];
      for (const it of items) {
        const rec = it as Record<string, unknown> | null;
        if (rec?.['@type'] !== 'Movie') continue;
        if (typeof rec['name'] === 'string') title = rec['name'];
        if (typeof rec['duration'] === 'string') {
          runtimeMin = parseIsoDurationMinutes(rec['duration'].replace(/(\d+)S$/, ''));
        }
      }
    } catch {
      // bozuk JSON-LD atlanır
    }
  }
  if (!title) return null;
  const text = decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ');
  const release = /Vizyon Tarihi\s+(\d{1,2}\s+\S+\s+\d{4})/.exec(text)?.[1];
  const genreRaw = /Film Türü\s+(.+?)\s+(?:Süre|Yaş Sınırı|Yönetmen)\b/.exec(text)?.[1] ?? '';
  const genres = genreRaw
    .split(',')
    .map((g) => g.trim())
    .filter((g) => g.length > 1 && g.length < 30)
    .slice(0, 5);
  const minutes = Number(/Süre\s+(\d{2,3})\s+dakika/.exec(text)?.[1]);
  return {
    eventId,
    title: decodeHtmlEntities(title).trim(),
    genres,
    runtimeMin: Number.isFinite(minutes) && minutes > 0 ? minutes : runtimeMin,
    releaseDateTR: parseTurkishDate(release),
  };
}

export interface BiletinialSeance {
  venueSlug: string;
  venueName: string;
  dateKey: string;
  time: string;
  label: string;
  hallLabel: string;
}

/** `get_seances` HTML parçasındaki salon/seanslar. */
export function parseBiletinialSeances(html: string): BiletinialSeance[] {
  const out: BiletinialSeance[] = [];
  for (const block of html.split(/<div class="yn_cinema"[\s>]/).slice(1)) {
    const venue = /href="\/tr-tr\/mekan\/([a-z0-9-]+)"[^>]*>(?:<img[^>]*>)?([^<]+)<\/a>/i.exec(
      block,
    );
    const dateRaw = /yn_cinema_info_date">[\s\S]*?<span>([^<]+)<\/span>/.exec(block)?.[1];
    const dateKey = parseTurkishDate(decodeHtmlEntities(dateRaw ?? ''));
    if (!venue?.[1] || !venue[2] || !dateKey) continue;
    for (const salon of block.split(/<div class="yn_cinema_salon_info">/).slice(1)) {
      const hallLabel = decodeHtmlEntities(/<h2>([^<]*)<\/h2>/.exec(salon)?.[1] ?? '').trim();
      const label = decodeHtmlEntities(/<span>([^<]*)<\/span>/.exec(salon)?.[1] ?? '').trim();
      for (const t of salon.matchAll(
        /<button[^>]*\bdata-title="\d+"[^>]*>\s*(\d{1,2}:\d{2})\s*</g,
      )) {
        if (!t[1]) continue;
        out.push({
          venueSlug: venue[1],
          venueName: decodeHtmlEntities(venue[2]).trim(),
          dateKey,
          time: t[1],
          label,
          hallLabel,
        });
      }
    }
  }
  return out;
}

/** Bir filmin tüm seanslarını aday filme çevirir (atlanacak salonlar süzülür). */
export function buildBiletinialCandidate(
  slug: string,
  film: BiletinialFilmInfo,
  seances: readonly BiletinialSeance[],
  config: BiletinialConfig = BILETINIAL_CONFIG,
): RawMovieCandidate | null {
  const kept = seances.filter(
    (s) => !config.skipVenuePrefixes.some((p) => s.venueSlug.startsWith(p)),
  );
  if (kept.length === 0) return null;
  // Aynı filmin altyazılı seansı varsa film yabancıdır; "Türkçe" etiketli seansları dublajdır.
  const isForeign = seances.some((s) => /altyaz|orijinal/i.test(s.label));
  const filmUrl = biletinialFilmUrl(slug);
  const seen = new Set<string>();
  const showtimes: RawShowtimeCandidate[] = [];
  for (const s of kept) {
    const start = buildIstanbulStart(s.dateKey, s.time);
    if (!start) continue;
    const key = `${s.venueSlug}|${start}|${s.hallLabel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    showtimes.push({
      cinemaName: config.venueNames[s.venueSlug] ?? s.venueName,
      cityHint: 'Ankara',
      startsAtRaw: start,
      formatRaw: `${s.hallLabel} ${s.label}`,
      languageRaw: inferLanguage(s.label, isForeign, film.genres),
      ticketUrl: filmUrl,
    });
  }
  if (showtimes.length === 0) return null;
  return {
    externalId: `biletinial-${film.eventId}`,
    title: film.title,
    ...(film.genres.length > 0 ? { genres: film.genres } : {}),
    ...(film.runtimeMin ? { runtimeMin: film.runtimeMin } : {}),
    ...(film.releaseDateTR ? { releaseDateTR: film.releaseDateTR } : {}),
    url: filmUrl,
    showtimes,
  };
}

export interface BiletinialCollectorOptions {
  /** URL → yanıt gövdesi; verilirse ağ kullanılmaz. */
  fixtures?: Readonly<Record<string, string>> | undefined;
  cinemaHalls?: readonly CityCinemaHall[] | undefined;
}

export function createBiletinialCollector(
  config: BiletinialConfig = BILETINIAL_CONFIG,
  options: BiletinialCollectorOptions = {},
): Collector<Movie> {
  return {
    name: config.name,
    kind: 'movies',
    sourceUrl: config.sourceUrl,
    license: config.license,
    rateLimitPerDay: config.rateLimitPerDay,
    minDelayMs: config.minDelayMs,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<Movie>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];
      const cityId = BILETINIAL_CITY_IDS[ctx.city];
      if (!cityId) {
        return {
          source: config.name,
          status: 'skipped',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings: [`[${config.name}] ${ctx.city} için şehir kimliği tanımlı değil.`],
        };
      }

      const get = async (url: string, ajax = false): Promise<string | null> => {
        if (options.fixtures) return options.fixtures[url] ?? null;
        try {
          const res = await ctx.http.requestText(url, {
            method: 'GET',
            headers: ajax
              ? { Accept: 'text/html, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest' }
              : { Accept: 'text/html,application/xhtml+xml' },
            allowedHosts: config.allowedHosts,
          });
          return res.data;
        } catch (err: unknown) {
          warnings.push(
            `[${config.name}] ${url} alınamadı: ${err instanceof Error ? err.message : String(err)}`,
          );
          return null;
        }
      };

      const cityHtml = await get(config.sourceUrl);
      if (!cityHtml) {
        return {
          source: config.name,
          status: 'error',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings,
          error: `${config.name}: şehir vizyon listesi alınamadı.`,
        };
      }

      const days = istanbulDateKeys(ctx.now, config.days);
      const candidates: RawMovieCandidate[] = [];
      for (const slug of parseBiletinialCityFilms(cityHtml, config.maxFilms)) {
        const filmHtml = await get(biletinialFilmUrl(slug));
        const film = filmHtml ? parseBiletinialFilmPage(filmHtml) : null;
        if (!film) continue;
        const seances: BiletinialSeance[] = [];
        for (const d of days) {
          const body = await get(biletinialSeancesUrl(film.eventId, cityId, d), true);
          if (body) seances.push(...parseBiletinialSeances(body));
        }
        const candidate = buildBiletinialCandidate(slug, film, seances, config);
        if (candidate) candidates.push(candidate);
      }

      const outcome = buildMoviesFromCandidates(candidates, {
        city: ctx.city,
        sourceName: config.name,
        sourceUrl: config.sourceUrl,
        allowedHosts: config.allowedHosts,
        disallowedPathPrefixes: [
          ...DISALLOWED_CINEMA_PATH_PREFIXES,
          '/dynamic/',
          '/tr-tr/WebLogin',
        ],
        isIndependentDefault: false,
        fetchedAtIso: fetchedAt,
        now: ctx.now,
        requireCityShowtimes: true,
        ...(options.cinemaHalls ? { cinemaHalls: options.cinemaHalls } : {}),
      });

      return {
        source: config.name,
        status: 'ok',
        fetchedAt,
        items: outcome.movies,
        rawCount: outcome.rawCount,
        skippedCount: outcome.skippedCount,
        warnings: [...warnings, ...outcome.warnings],
      };
    },
  };
}
