import type { CityBounds } from '../../core/geo.js';
import type { Place, UbigoEvent } from '../../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from '../base.js';
import { DISALLOWED_SCRAPER_HOSTS, type EventSourceConfig } from './configs.js';
import { parseEventDocument } from './parser.js';

export interface EventCollectorOptions {
  fixtureHtml?: string;
  knownPlaces?: readonly Place[];
  bounds?: CityBounds;
}

function assertAllowedCollectorTarget(config: EventSourceConfig): void {
  const host = new URL(config.sourceUrl).hostname.toLowerCase();
  const isBlocked = DISALLOWED_SCRAPER_HOSTS.some(
    (blocked) => host === blocked || host.endsWith(`.${blocked}`),
  );
  if (isBlocked || config.allowedHosts.some((h) => DISALLOWED_SCRAPER_HOSTS.includes(h as never))) {
    throw new Error(
      `ToS güvenlik ihlali: Tier 3 kaynak (${host}) otomatik collector olarak kaydedilemez.`,
    );
  }
}

/**
 * Creates a compliant Tier 1 / Tier 2 event collector using `PoliteHttpClient`,
 * `robots.txt` validation, conditional requests, and shared JSON-LD / SSR HTML parsing.
 */
export function createEventCollector(
  config: EventSourceConfig,
  options: EventCollectorOptions = {},
): Collector<UbigoEvent> {
  assertAllowedCollectorTarget(config);

  return {
    name: config.name,
    kind: 'events',
    sourceUrl: config.sourceUrl,
    license: config.license,
    rateLimitPerDay: config.rateLimitPerDay,
    minDelayMs: config.minDelayMs,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<UbigoEvent>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];

      let html: string | null = options.fixtureHtml ?? null;
      let etag: string | undefined;
      let lastModified: string | undefined;

      if (html === null) {
        try {
          const res = await ctx.http.requestText(config.sourceUrl, {
            method: 'GET',
            headers: {
              Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
            },
            ...(ctx.etag ? { etag: ctx.etag } : {}),
            ...(ctx.lastModified ? { lastModified: ctx.lastModified } : {}),
            allowedHosts: config.allowedHosts,
          });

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

          html = res.data;
          etag = res.etag;
          lastModified = res.lastModified;
        } catch (err: unknown) {
          return {
            source: config.name,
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

      if (!html) {
        return {
          source: config.name,
          status: 'error',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings,
          error: `${config.name} boş HTML/JSON yanıtı döndürdü.`,
        };
      }

      const parsed = parseEventDocument(html, {
        city: ctx.city,
        ...(options.bounds ? { bounds: options.bounds } : {}),
        sourceName: config.name,
        sourceUrl: config.sourceUrl,
        allowedHosts: config.allowedHosts,
        ...(config.disallowedPathPrefixes
          ? { disallowedPathPrefixes: config.disallowedPathPrefixes }
          : {}),
        ticketProviderLabel: config.ticketProviderLabel,
        defaultEventType: config.defaultEventType,
        ...(config.defaultIsFree !== undefined ? { defaultIsFree: config.defaultIsFree } : {}),
        fetchedAtIso: fetchedAt,
        neighborhoods: ctx.neighborhoods,
        ...(options.knownPlaces ? { knownPlaces: options.knownPlaces } : {}),
        ...(config.jsonEventPathPrefix ? { jsonEventPathPrefix: config.jsonEventPathPrefix } : {}),
        ...(config.htmlLayout ? { htmlLayout: config.htmlLayout } : {}),
      });

      return {
        source: config.name,
        status: 'ok',
        fetchedAt,
        items: parsed.events,
        rawCount: parsed.rawCount,
        skippedCount: parsed.skippedCount,
        warnings: [...warnings, ...parsed.warnings],
        ...(etag ? { etag } : {}),
        ...(lastModified ? { lastModified } : {}),
      };
    },
  };
}
