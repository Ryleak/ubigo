import type { CityCinemaHall } from '../../schemas/index.js';
import type { Movie } from '../../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from '../base.js';
import {
  DISALLOWED_CINEMA_HOSTS,
  DISALLOWED_CINEMA_PATH_PREFIXES,
  type MovieSourceConfig,
} from './configs.js';
import { parseMovieDocument } from './parser.js';

export interface MovieHallCollectorOptions {
  fixtureHtml?: string;
  /** Ek/detay sayfa fikstürleri (mutlak URL → HTML); ağsız testler için. */
  fixturePages?: Readonly<Record<string, string>> | undefined;
  cinemaHalls?: readonly CityCinemaHall[];
}

/** Liste sayfasından desenle eşleşen detay bağlantılarını (aynı köken) çıkarır. */
export function extractDetailLinks(
  html: string,
  baseUrl: string,
  pattern: string,
  max: number,
): string[] {
  const origin = new URL(baseUrl).origin;
  const re = new RegExp(pattern);
  const links: string[] = [];
  for (const m of html.matchAll(/href=["']([^"'#?]+)["']/gi)) {
    const raw = m[1] ?? '';
    let pathname: string;
    try {
      const u = new URL(raw, origin);
      if (u.origin !== origin) continue;
      pathname = u.pathname;
    } catch {
      continue;
    }
    if (!re.test(pathname)) continue;
    const abs = `${origin}${pathname}`;
    if (!links.includes(abs)) links.push(abs);
    if (links.length >= max) break;
  }
  return links;
}

function mergeMoviePages(pages: readonly Movie[][]): Movie[] {
  const byId = new Map<string, Movie>();
  for (const list of pages) {
    for (const movie of list) {
      const prev = byId.get(movie.id);
      if (!prev) {
        byId.set(movie.id, movie);
        continue;
      }
      const seen = new Set(prev.showtimes.map((s) => `${s.cinemaId}|${s.startsAt}`));
      const extra = movie.showtimes.filter((s) => !seen.has(`${s.cinemaId}|${s.startsAt}`));
      byId.set(movie.id, {
        ...prev,
        runtimeMin: prev.runtimeMin ?? movie.runtimeMin,
        showtimes: [...prev.showtimes, ...extra].sort(
          (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
        ),
      });
    }
  }
  return [...byId.values()];
}

function assertAllowedCinemaTarget(config: MovieSourceConfig): void {
  const parsed = new URL(config.sourceUrl);
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  const isBlockedHost =
    DISALLOWED_CINEMA_HOSTS.some((b) => host === b || host.endsWith(`.${b}`)) ||
    config.allowedHosts.some((h) => DISALLOWED_CINEMA_HOSTS.includes(h as never));

  const isBlockedPath = DISALLOWED_CINEMA_PATH_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );

  if (isBlockedHost || isBlockedPath) {
    throw new Error(
      `ToS / robots.txt güvenlik ihlali: Yasaklı sinema kaynağı (${host}${pathname}) collector olarak kaydedilemez.`,
    );
  }
}

/**
 * Creates a compliant Başka Sinema / Ankara cinema hall collector using `PoliteHttpClient`,
 * `robots.txt` validation, conditional requests, and shared JSON-LD / HTML parsing.
 */
export function createMovieHallCollector(
  config: MovieSourceConfig,
  options: MovieHallCollectorOptions = {},
): Collector<Movie> {
  assertAllowedCinemaTarget(config);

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
      const multiPage = Boolean(config.detailLinkPattern) || (config.extraUrls?.length ?? 0) > 0;

      const fetchPage = async (
        url: string,
        conditional: boolean,
      ): Promise<{
        html: string | null;
        notModified: boolean;
        etag?: string;
        lastModified?: string;
      }> => {
        const res = await ctx.http.requestText(url, {
          method: 'GET',
          headers: {
            Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          },
          ...(conditional && ctx.etag ? { etag: ctx.etag } : {}),
          ...(conditional && ctx.lastModified ? { lastModified: ctx.lastModified } : {}),
          allowedHosts: config.allowedHosts,
        });
        return {
          html: res.notModified ? null : res.data,
          notModified: Boolean(res.notModified),
          ...(res.etag ? { etag: res.etag } : {}),
          ...(res.lastModified ? { lastModified: res.lastModified } : {}),
        };
      };

      const errorResult = (message: string): CollectorResult<Movie> => ({
        source: config.name,
        status: 'error',
        fetchedAt,
        items: [],
        rawCount: 0,
        skippedCount: 0,
        warnings,
        error: message,
      });

      let mainHtml: string | null = options.fixtureHtml ?? null;
      let etag: string | undefined;
      let lastModified: string | undefined;

      if (mainHtml === null) {
        try {
          const res = await fetchPage(config.sourceUrl, !multiPage);
          if (res.notModified) {
            return {
              source: config.name,
              status: 'not-modified',
              fetchedAt,
              items: [],
              rawCount: 0,
              skippedCount: 0,
              warnings,
              ...(res.etag ? { etag: res.etag } : {}),
              ...(res.lastModified ? { lastModified: res.lastModified } : {}),
            };
          }
          mainHtml = res.html;
          etag = res.etag;
          lastModified = res.lastModified;
        } catch (err: unknown) {
          return errorResult(err instanceof Error ? err.message : String(err));
        }
      }

      if (!mainHtml) {
        return errorResult(`${config.name} boş HTML/JSON yanıtı döndürdü.`);
      }

      const pageUrls: string[] = [config.sourceUrl];
      const pageHtml = new Map<string, string>([[config.sourceUrl, mainHtml]]);
      const followUps = [
        ...(config.extraUrls ?? []),
        ...(config.detailLinkPattern
          ? extractDetailLinks(
              mainHtml,
              config.sourceUrl,
              config.detailLinkPattern,
              config.maxDetailPages ?? 20,
            )
          : []),
      ];

      for (const url of followUps) {
        if (pageHtml.has(url)) continue;
        if (options.fixtureHtml !== undefined) {
          const fixture = options.fixturePages?.[url];
          if (fixture !== undefined) {
            pageUrls.push(url);
            pageHtml.set(url, fixture);
          }
          continue;
        }
        try {
          const res = await fetchPage(url, false);
          if (res.html) {
            pageUrls.push(url);
            pageHtml.set(url, res.html);
          }
        } catch (err: unknown) {
          warnings.push(
            `[${config.name}] ${url} alınamadı: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const pages: Movie[][] = [];
      let rawCount = 0;
      let skippedCount = 0;
      for (const url of pageUrls) {
        const html = pageHtml.get(url);
        if (!html) continue;
        const parsed = parseMovieDocument(html, {
          city: ctx.city,
          sourceName: config.name,
          sourceUrl: url,
          allowedHosts: config.allowedHosts,
          ...(config.disallowedPathPrefixes
            ? { disallowedPathPrefixes: config.disallowedPathPrefixes }
            : {}),
          isIndependentDefault: config.isIndependentDefault,
          fetchedAtIso: fetchedAt,
          now: ctx.now,
          ...(options.cinemaHalls ? { cinemaHalls: options.cinemaHalls } : {}),
          ...(config.format ? { format: config.format } : {}),
          ...(config.requireCityShowtimes ? { requireCityShowtimes: true } : {}),
          ...(config.keepOverview ? { keepOverview: true } : {}),
        });
        pages.push(parsed.movies);
        rawCount += parsed.rawCount;
        skippedCount += parsed.skippedCount;
        warnings.push(...parsed.warnings);
      }

      return {
        source: config.name,
        status: 'ok',
        fetchedAt,
        items: mergeMoviePages(pages),
        rawCount,
        skippedCount,
        warnings,
        ...(etag ? { etag } : {}),
        ...(lastModified ? { lastModified } : {}),
      };
    },
  };
}
