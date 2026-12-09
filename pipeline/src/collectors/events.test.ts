import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PoliteHttpClient } from '../core/http.js';
import { EventSchema, NeighborhoodListSchema, PlaceListSchema } from '../schemas/index.js';
import {
  EVENT_SOURCE_CONFIGS,
  buildTier3AnkaraDeepLinks,
  createEventCollector,
  getEventSourceConfig,
} from './events/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

const neighborhoods = NeighborhoodListSchema.parse(
  JSON.parse(
    readFileSync(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
  ) as unknown,
);

const knownPlaces = PlaceListSchema.parse(
  JSON.parse(
    readFileSync(path.join(repoRoot, 'data', 'ankara', 'curated', 'places.json'), 'utf8'),
  ) as unknown,
);

function loadFixture(source: string): string {
  const dir = path.join(repoRoot, 'pipeline', 'fixtures', 'events');
  const htmlPath = path.join(dir, `${source}.html`);
  // JSON liste API'si kullanan kaynakların fixture'ı .json olarak tutulur.
  return readFileSync(existsSync(htmlPath) ? htmlPath : path.join(dir, `${source}.json`), 'utf8');
}

describe('Tier 1 & Tier 2 Event Collectors — Offline Fixture Contract Tests', () => {
  it('verifies every configured event collector parses its saved fixture cleanly without network access', async () => {
    const http = new PoliteHttpClient();
    const now = new Date('2026-12-08T09:30:00+03:00');

    for (const cfg of EVENT_SOURCE_CONFIGS) {
      const collector = createEventCollector(cfg, {
        fixtureHtml: loadFixture(cfg.name),
        knownPlaces,
      });
      const res = await collector.collect({
        city: 'ankara',
        now,
        http,
        neighborhoods,
      });

      expect(res.status, `${cfg.name} status`).toBe('ok');
      expect(res.items.length, `${cfg.name} itemCount`).toBeGreaterThan(0);
      for (const item of res.items) {
        const parsed = EventSchema.safeParse(item);
        expect(parsed.success, `${cfg.name} schema validity`).toBe(true);
      }
    }
  });

  it('devtiyatro parses subEvent sessions, strips XSS <script>, and flags LimitedAvailability', async () => {
    const cfg = getEventSourceConfig('devtiyatro');
    expect(cfg).toBeDefined();
    if (!cfg) return;

    const collector = createEventCollector(cfg, {
      fixtureHtml: loadFixture('devtiyatro'),
      knownPlaces,
    });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.items).toHaveLength(2);
    const madonna = res.items.find((e) => e.name.includes('Madonna'));
    expect(madonna?.name).toBe('Kürk Mantolu Madonna');
    expect(madonna?.sessions).toHaveLength(4);
    expect(madonna?.lowStock).toBe(true);
    expect(madonna?.eventType).toBe('tiyatro');
  });

  it('csoada strips <img onerror> XSS and links to cso-ada-ankara placeId', async () => {
    const cfg = getEventSourceConfig('csoada');
    if (!cfg) throw new Error('missing csoada config');

    const collector = createEventCollector(cfg, {
      fixtureHtml: loadFixture('csoada'),
      knownPlaces,
    });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.items).toHaveLength(2);
    const sym = res.items.find((e) => e.name.includes('Senfoni'));
    expect(sym?.name).toBe('CSO Haftalık Senfoni Konseri');
    expect(sym?.venue.placeId).toBe('cso-ada-ankara');
    expect(res.items.some((e) => e.eventType === 'cocuk')).toBe(true);
  });

  it('bubilet rejects javascript: XSS URLs and keeps valid Ankara events', async () => {
    const cfg = getEventSourceConfig('bubilet');
    if (!cfg) throw new Error('missing bubilet config');

    const collector = createEventCollector(cfg, {
      fixtureHtml: loadFixture('bubilet'),
      knownPlaces,
    });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.rawCount).toBe(3);
    expect(res.skippedCount).toBe(1);
    expect(res.items).toHaveLength(2);
    expect(res.items.some((e) => e.name.includes('Zararlı'))).toBe(false);
  });

  it('biletinial respects robots.txt by skipping /kino/ URLs and keeps valid events', async () => {
    const cfg = getEventSourceConfig('biletinial');
    if (!cfg) throw new Error('missing biletinial config');

    const collector = createEventCollector(cfg, {
      fixtureHtml: loadFixture('biletinial'),
      knownPlaces,
    });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.rawCount).toBe(4);
    expect(res.skippedCount).toBe(1);
    expect(res.items).toHaveLength(3);
    expect(res.warnings.some((w) => w.includes('robots.txt'))).toBe(true);
  });

  it('spotla and mobilet filter out non-Ankara cities (İstanbul / İzmir)', async () => {
    const spotlaCfg = getEventSourceConfig('spotla');
    const mobiletCfg = getEventSourceConfig('mobilet');
    if (!spotlaCfg || !mobiletCfg) throw new Error('missing config');

    const spotlaRes = await createEventCollector(spotlaCfg, {
      fixtureHtml: loadFixture('spotla'),
      knownPlaces,
    }).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });
    expect(spotlaRes.items).toHaveLength(1);
    expect(spotlaRes.skippedCount).toBe(1);

    const mobiletRes = await createEventCollector(mobiletCfg, {
      fixtureHtml: loadFixture('mobilet'),
      knownPlaces,
    }).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });
    expect(mobiletRes.items).toHaveLength(1);
    expect(mobiletRes.skippedCount).toBe(1);
  });

  it('bugece JSON list API: keeps Ankara events, strips XSS, drops unsafe slugs & other cities, hides undisclosed prices', async () => {
    const cfg = getEventSourceConfig('bugece');
    if (!cfg) throw new Error('missing bugece config');

    const collector = createEventCollector(cfg, {
      fixtureHtml: loadFixture('bugece'),
      knownPlaces,
    });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.status).toBe('ok');
    expect(res.rawCount).toBe(4);
    expect(res.skippedCount).toBe(1);
    expect(res.items).toHaveLength(3);
    for (const item of res.items) {
      expect(EventSchema.safeParse(item).success).toBe(true);
      expect(item.tickets[0]?.url).toMatch(/^https:\/\/bugece\.co\/tr\/event\/[a-z0-9-]+$/);
      expect(item.name).not.toMatch(/<|script/i);
    }
    expect(res.items.some((e) => e.name.includes('Bosphorus'))).toBe(false);
    const pixel = res.items.find((e) => e.name.startsWith('Pixel Presents'));
    expect(pixel?.priceMin).toBe(300);
    expect(pixel?.venue.neighborhood).toBeTruthy();
    const nye = res.items.find((e) => e.name.startsWith('New Year'));
    expect(nye?.priceMin).toBeUndefined();
  });

  it('bilkent-ticket concert blocks: parses EN/TR dates, strips XSS, drops javascript:/foreign hosts and undated rows', async () => {
    const cfg = getEventSourceConfig('bilkent-ticket');
    if (!cfg) throw new Error('missing bilkent-ticket config');

    const collector = createEventCollector(cfg, {
      fixtureHtml: loadFixture('bilkent-ticket'),
      knownPlaces,
    });
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.status).toBe('ok');
    expect(res.rawCount).toBe(4);
    expect(res.skippedCount).toBe(2);
    expect(res.items).toHaveLength(2);
    const bso = res.items.find((e) => e.name.startsWith('Rachmaninoff'));
    expect(bso?.startsAt).toBe('2026-12-19T20:00:00+03:00');
    expect(bso?.eventType).toBe('klasik-muzik');
    expect(bso?.tickets[0]?.url).toBe('https://ticket.bilkent.edu.tr/bilet/9001');
    const nye = res.items.find((e) => e.name.startsWith('Yeni Yıl'));
    expect(nye?.startsAt).toBe('2026-12-29T20:00:00+03:00');
    expect(nye?.name).not.toMatch(/<|script/i);
    expect(nye?.tickets[0]?.url).toBe('https://ticket.bilkent.edu.tr/bilet/9002');
    for (const item of res.items) expect(EventSchema.safeParse(item).success).toBe(true);
  });

  it('Tier 3 Biletix & Passo are never registered as scrapers and only emit safe HTTPS deep links', () => {
    const namesAndHosts = EVENT_SOURCE_CONFIGS.flatMap((c) => [c.name, ...c.allowedHosts]);
    expect(namesAndHosts.some((x) => x.includes('biletix') || x.includes('passo'))).toBe(false);

    expect(() =>
      createEventCollector({
        name: 'biletix-forbidden',
        tier: 2,
        sourceUrl: 'https://www.biletix.com/search/ANKARA/tr',
        allowedHosts: ['biletix.com'],
        ticketProviderLabel: 'Biletix',
        license: 'Forbidden',
        rateLimitPerDay: 1,
        minDelayMs: 1000,
        defaultEventType: 'konser',
        expectedPeriodHours: 24,
      }),
    ).toThrow(/Tier 3/);

    const deepLinks = buildTier3AnkaraDeepLinks('Tarkan <script>');
    expect(deepLinks).toHaveLength(2);
    expect(deepLinks[0]?.url).toMatch(/^https:\/\/www\.biletix\.com\/search\/ANKARA\/tr\?q=Tarkan/);
    expect(deepLinks[1]?.url).toMatch(
      /^https:\/\/www\.passo\.com\.tr\/tr\/etkinlikler\?arama=Tarkan/,
    );
  });
});
