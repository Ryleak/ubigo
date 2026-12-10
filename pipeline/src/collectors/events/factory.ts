import type { CityBounds } from '../../core/geo.js';
import type { Place, UbigoEvent } from '../../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from '../base.js';
import { DISALLOWED_SCRAPER_HOSTS, type EventSourceConfig } from './configs.js';
import { parseEventDocument } from './parser.js';

export interface EventCollectorOptions {
  fixtureHtml?: string;
  knownPlaces?: readonly Place[];
  bounds?: CityBounds;
  /** Ağsız testler için `followLinks` hedeflerinin fixture içerikleri (URL → belge). */
  fixtureLinkDocs?: Readonly<Record<string, string>>;
}

const MAX_FOLLOW_LINKS = 400;

/** İndeks belgesinden (HTML / sitemap XML) izlenecek mutlak bağlantıları çıkarır. */
export function extractFollowLinks(doc: string, config: EventSourceConfig): string[] {
  const follow = config.followLinks;
  if (!follow) return [];
  const pattern = new RegExp(follow.pattern, 'i');
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /(?:href=["']|<loc>\s*)([^"'<>\s]{1,400})/gi;
  for (const m of doc.matchAll(re)) {
    if (follow.requireContext) {
      const before = doc.slice(Math.max(0, (m.index ?? 0) - 200), m.index ?? 0);
      if (!before.includes(follow.requireContext)) continue;
    }
    let abs: URL;
    try {
      abs = new URL((m[1] ?? '').replace(/&amp;/g, '&'), config.sourceUrl);
    } catch {
      continue;
    }
    if (abs.protocol !== 'https:') continue;
    const host = abs.hostname.toLowerCase();
    if (!config.allowedHosts.some((h) => host === h || host.endsWith(`.${h}`))) continue;
    if (config.disallowedPathPrefixes?.some((p) => abs.pathname.startsWith(p))) continue;
    abs.hash = '';
    const url = abs.toString();
    if (url === config.sourceUrl || seen.has(url) || !pattern.test(url)) continue;
    seen.add(url);
    out.push(url);
    if (out.length >= Math.min(follow.max, MAX_FOLLOW_LINKS)) break;
  }
  return out;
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

      const multiPage = Boolean(config.followLinks ?? config.morePages);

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
            // İndeks değişmese de izlenen sayfaların seansları değişebilir.
            ...(ctx.etag && !multiPage ? { etag: ctx.etag } : {}),
            ...(ctx.lastModified && !multiPage ? { lastModified: ctx.lastModified } : {}),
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

      const parserCtx = {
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
        skipEndedBeforeIso: fetchedAt,
        neighborhoods: ctx.neighborhoods,
        ...(options.knownPlaces ? { knownPlaces: options.knownPlaces } : {}),
        ...(config.jsonEventPathPrefix ? { jsonEventPathPrefix: config.jsonEventPathPrefix } : {}),
        ...(config.htmlLayout ? { htmlLayout: config.htmlLayout } : {}),
      } satisfies Parameters<typeof parseEventDocument>[1];

      const docs: string[] = [];
      const enrich = config.followLinks?.enrichIndex === true;
      const linkDocs = new Map<string, string>();
      const addLinkDoc = (url: string, doc: string): void => {
        if (enrich) linkDocs.set(url, doc);
        else docs.push(doc);
      };
      // Fixture modunda izlenen sayfa fixture'ı verilmemişse fixture'ın kendisi ayrıştırılır.
      const fixtureOnly = options.fixtureHtml !== undefined && !options.fixtureLinkDocs;
      if (!config.followLinks || config.followLinks.parseIndex || enrich || fixtureOnly) {
        docs.push(html);
      }
      if (config.morePages) {
        for (const url of config.morePages.urls(ctx.now)) {
          let doc: string | null;
          if (options.fixtureHtml !== undefined) {
            doc = options.fixtureLinkDocs?.[url] ?? null;
          } else {
            try {
              const res = await ctx.http.requestText(url, {
                method: 'GET',
                headers: { Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
                allowedHosts: config.allowedHosts,
              });
              doc = res.data;
            } catch (err: unknown) {
              // Alınamayan sayfadaki kayıtlar silinmez (4 günlük pay); sonraki çalışmada denenir.
              warnings.push(
                `[${config.name}] Sayfa alınamadı: ${url} (${err instanceof Error ? err.message : String(err)})`,
              );
              continue;
            }
          }
          if (!doc) continue;
          if (config.morePages.stopWhen?.test(doc)) break;
          docs.push(doc);
        }
      }
      if (config.followLinks) {
        const links = extractFollowLinks(html, config);
        let failed = 0;
        for (const link of links) {
          if (options.fixtureHtml !== undefined) {
            const fx = options.fixtureLinkDocs?.[link];
            if (fx) addLinkDoc(link, fx);
            continue;
          }
          try {
            const res = await ctx.http.requestText(link, {
              method: 'GET',
              headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' },
              allowedHosts: config.allowedHosts,
            });
            if (!res.notModified && res.data) addLinkDoc(link, res.data);
          } catch (err: unknown) {
            failed += 1;
            warnings.push(
              `[${config.name}] Bağlantı alınamadı: ${link} (${err instanceof Error ? err.message : String(err)})`,
            );
            if (failed >= 5) {
              warnings.push(
                `[${config.name}] Tekrarlanan hatalar nedeniyle bağlantı izleme durduruldu.`,
              );
              break;
            }
          }
        }
      }

      const byId = new Map<string, UbigoEvent>();
      let rawCount = 0;
      let skippedCount = 0;
      const parseWarnings: string[] = [];
      for (const doc of docs) {
        const one = parseEventDocument(
          doc,
          linkDocs.size > 0 ? { ...parserCtx, linkDocs } : parserCtx,
        );
        rawCount += one.rawCount;
        skippedCount += one.skippedCount;
        parseWarnings.push(...one.warnings);
        for (const ev of one.events) if (!byId.has(ev.id)) byId.set(ev.id, ev);
      }
      const parsed = {
        events: [...byId.values()],
        rawCount,
        skippedCount,
        warnings: parseWarnings,
      };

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
