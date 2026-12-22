import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractBubiletRscCandidates } from './events/layouts';
import { PoliteHttpClient } from '../core/http.js';
import { EventSchema, NeighborhoodListSchema, PlaceListSchema } from '../schemas/index.js';
import {
  EVENT_SOURCE_CONFIGS,
  buildTier3AnkaraDeepLinks,
  createEventCollector,
  getEventSourceConfig,
  type EventSourceConfig,
} from './events/index.js';
import { extractFollowLinks } from './events/factory.js';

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

function loadOptionalFixture(file: string): string | undefined {
  const p = path.join(repoRoot, 'pipeline', 'fixtures', 'events', file);
  return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
}

/**
 * Bağlantı izleyen kaynaklarda indeks `{ad}-index.xml|html` (yoksa ana fixture), izlenen sayfalar
 * `{ad}-link.html` (yoksa ana fixture) ile ağsız beslenir.
 */
function fixtureOptions(cfg: EventSourceConfig): {
  fixtureHtml: string;
  fixtureLinkDocs?: Record<string, string>;
  knownPlaces: typeof knownPlaces;
} {
  const main = loadFixture(cfg.name);
  if (!cfg.followLinks) return { fixtureHtml: main, knownPlaces };
  const index =
    loadOptionalFixture(`${cfg.name}-index.xml`) ??
    loadOptionalFixture(`${cfg.name}-index.html`) ??
    main;
  const linkDoc = loadOptionalFixture(`${cfg.name}-link.html`) ?? main;
  const fixtureLinkDocs = Object.fromEntries(
    extractFollowLinks(index, cfg).map((u) => [u, linkDoc] as const),
  );
  return { fixtureHtml: index, fixtureLinkDocs, knownPlaces };
}

describe('Tier 1 & Tier 2 Event Collectors — Offline Fixture Contract Tests', () => {
  it('verifies every configured event collector parses its saved fixture cleanly without network access', async () => {
    const http = new PoliteHttpClient();
    const now = new Date('2026-12-08T09:30:00+03:00');

    for (const cfg of EVENT_SOURCE_CONFIGS) {
      const collector = createEventCollector(cfg, fixtureOptions(cfg));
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

    const collector = createEventCollector(cfg, fixtureOptions(cfg));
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

  it('csoada reads the data-events calendar, strips XSS and links to cso-ada-ankara placeId', async () => {
    const cfg = getEventSourceConfig('csoada');
    if (!cfg) throw new Error('missing csoada config');

    const collector = createEventCollector(cfg, fixtureOptions(cfg));
    const res = await collector.collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });

    expect(res.rawCount).toBe(3);
    expect(res.items).toHaveLength(3);
    expect(res.items.find((e) => e.name === 'Gişe')?.eventType).toBe('tiyatro');
    const sym = res.items.find((e) => e.name.includes('Senfoni'));
    expect(sym?.name).toBe('CSO Haftalık Senfoni Konseri');
    expect(sym?.startsAt).toBe('2026-12-11T20:00:00+03:00');
    expect(sym?.tickets[0]?.url.startsWith('https://csoadaankara.gov.tr/')).toBe(true);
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

    expect(res.rawCount).toBe(2);
    expect(res.skippedCount).toBe(0);
    expect(res.items).toHaveLength(2);
    expect(res.items.some((e) => e.name.includes('Zararlı'))).toBe(false);
    const su = res.items.find((e) => e.name.startsWith('Stand Up'));
    expect(su?.name).toBe('Stand Up Gecesi yeni');
    expect(su?.eventType).toBe('stand-up');
    const play = res.items.find((e) => e.name === 'Örnek Oyun');
    expect(play?.sessions).toHaveLength(2);
    expect(play?.priceMin).toBe(450);
    expect(play?.tickets[0]?.url).toBe('https://www.bubilet.com.tr/ankara/etkinlik/ornek-oyun');
  });

  it('bubilet kategori sayfası, adında tırnak olan etkinlik ve çok salonlu etkinlik', () => {
    const events = [
      {
        id: 1,
        name: 'Şef "Usta" Gecesi',
        slug: 'sef-usta-gecesi',
        dates: ['2027-01-10T18:00:00+00:00'],
        venues: [{ name: 'Congresium Ankara' }],
      },
      {
        id: 2,
        name: 'Gezici Oyun',
        slug: 'gezici-oyun',
        dates: ['2027-01-11T18:00:00+00:00', '2027-01-12T18:00:00+00:00'],
        venues: [{ name: 'Birinci Salon' }, { name: 'İkinci Salon' }],
      },
    ];
    const payload = JSON.stringify(`7:["$","$L32",null,{"events":${JSON.stringify(events)}}]`);
    const out = extractBubiletRscCandidates(`<script>self.__next_f.push([1,${payload}])</script>`);
    expect(out.map((e) => e.name)).toEqual(['Şef "Usta" Gecesi']);

    const cfg = getEventSourceConfig('bubilet');
    expect(cfg?.partialListing).toBe(true);
    const pages = 1 + (cfg?.morePages?.urls(new Date()).length ?? 0);
    expect(pages * 3).toBeLessThanOrEqual(cfg?.rateLimitPerDay ?? 0);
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
    expect(spotlaRes.skippedCount).toBe(0);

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
    expect(mobiletRes.skippedCount).toBe(0);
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
    expect(res.rawCount).toBe(3);
    expect(res.skippedCount).toBe(0);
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

  async function collectFixture(name: string) {
    const cfg = getEventSourceConfig(name);
    if (!cfg) throw new Error(`missing ${name} config`);
    return createEventCollector(cfg, fixtureOptions(cfg)).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });
  }

  it('devtiyatro follows only /oyunlar/ sitemap links (no /api/, no foreign or javascript: URLs)', () => {
    const cfg = getEventSourceConfig('devtiyatro');
    if (!cfg) throw new Error('missing devtiyatro config');
    const index = loadOptionalFixture('devtiyatro-index.xml') ?? '';
    expect(extractFollowLinks(index, cfg)).toEqual([
      'https://devtiyatro.gov.tr/oyunlar/kurk-mantolu-madonna',
    ]);
  });

  it('operabale reads the DOB temsil JSON: sessions, stages, safe slugs and ticket links', async () => {
    const res = await collectFixture('operabale');
    expect(res.rawCount).toBe(2);
    expect(res.items).toHaveLength(2);
    const ballet = res.items.find((e) => e.name === 'Fındıkkıran');
    expect(ballet?.eventType).toBe('opera-bale');
    expect(ballet?.venue.placeId).toBeUndefined();
    expect(ballet?.venue.neighborhood).toBe('ulus');
    expect(ballet?.tickets[0]?.url).toBe(
      'https://biletinial.com/opera-bale/findikkiran-ankara-dob',
    );
    const chamber = res.items.find((e) => e.name === 'Oda Müziği Konseri');
    expect(chamber?.sessions).toHaveLength(2);
    expect(chamber?.venue.name).toBe('CUMHURİYET MÜZESİ');
    expect(chamber?.tickets[0]?.url).toBe(
      'https://www.operabale.gov.tr/eser/oda-muzigi-konseri-9002',
    );
    expect(JSON.stringify(res.items)).not.toContain('Uzun program');
  });

  it('abb-kultur follows pagination on its own host and drops past or undated items', async () => {
    const res = await collectFixture('abb-kultur');
    expect(res.items.map((e) => e.name).sort()).toEqual([
      'Gümüş Pullu Balık (Çocuk Oyunu)',
      "Şefika Kutluer Kocatepe Kültür Merkezi'nde",
    ]);
    const kocatepe = res.items.find((e) => e.name.startsWith('Şefika'));
    expect(kocatepe?.venue.name).toBe('Kocatepe Kültür Merkezi');
    expect(kocatepe?.startsAt).toBe('2026-12-15T20:00:00+03:00');
    expect(res.items.find((e) => e.name.startsWith('Gümüş'))?.eventType).toBe('cocuk');
  });

  it('cermodern: ranges stay all-day; single-day cards take the time from the detail page', async () => {
    const res = await collectFixture('cermodern');
    expect(res.items).toHaveLength(2);
    for (const ev of res.items) {
      expect(ev.venue.placeId).toBe('cermodern-ankara');
      expect(ev.name).not.toContain('<');
    }
    const concert = res.items.find((e) => e.name === 'Örnek Gitar Konseri');
    expect(concert?.allDay).toBeUndefined();
    expect(concert?.startsAt).toBe('2026-12-14T20:00:00+03:00');
    expect(res.items.find((e) => e.name.startsWith('Çocuk'))?.allDay).toBe(true);
    const ws = res.items.find((e) => e.name.startsWith('Çocuk Atölyeleri'));
    expect(ws?.startsAt).toBe('2026-12-05T00:00:00+03:00');
    expect(ws?.endsAt).toBe('2026-12-29T23:59:00+03:00');
    expect(ws?.eventType).toBe('cocuk');

    const ex = await collectFixture('cermodern-sergi');
    expect(ex.items).toHaveLength(1);
    expect(ex.items[0]?.eventType).toBe('sergi');
    expect(ex.items[0]?.endsAt).toBe('2026-12-20T23:59:00+03:00');
  });
});

describe('tek mekânlı / çok şubeli kaynaklar', () => {
  async function collectNamed(name: string) {
    const cfg = getEventSourceConfig(name);
    if (!cfg) throw new Error(`missing ${name} config`);
    return createEventCollector(cfg, fixtureOptions(cfg)).collect({
      city: 'ankara',
      now: new Date('2026-12-08T09:30:00+03:00'),
      http: new PoliteHttpClient(),
      neighborhoods,
    });
  }

  it('jollyjoker keeps only Ankara-branch cards, de-duplicates, and never invents a time', async () => {
    const res = await collectNamed('jollyjoker');
    expect(res.items.map((e) => e.name).sort()).toEqual(['Saatsiz Gece', 'Örnek Grup']);
    const grp = res.items.find((e) => e.name === 'Örnek Grup');
    expect(grp?.startsAt).toBe('2026-12-18T22:30:00+03:00');
    expect(grp?.tickets[0]?.url).toBe(
      'https://ankara.jollyjoker.com.tr/etkinlik/AB12C/ornek-grup/2026-12-18',
    );
    expect(res.items.find((e) => e.name === 'Saatsiz Gece')?.allDay).toBe(true);
  });

  it('ifperformance keeps Ankara branches (Tunus, Tepe Prime) and drops İstanbul / unsafe slugs', async () => {
    const res = await collectNamed('ifperformance');
    expect(res.items).toHaveLength(2);
    const tunus = res.items.find((e) => e.name === 'Örnek Trio');
    expect(tunus?.venue.neighborhood).toBe('tunus-bestekar');
    expect(tunus?.tickets[0]?.url).toBe(
      'https://www.ifperformance.com/etkinlik/1230/ornek-trio/4263',
    );
    const tepe = res.items.find((e) => e.name === 'Örnek Gece');
    expect(tepe?.venue.name).toBe('IF Performance Tepe Prime');
    expect(tepe?.venue.placeId).toBe('if-performance-hall-tepe-prime');
  });

  it('csoada sonraki ayları, ifperformance sonraki sayfaları da okur; boş sayfada durur', async () => {
    const now = new Date('2026-12-08T09:30:00+03:00');
    const run = async (name: string, page: string, docFor: (i: number) => string) => {
      const cfg = getEventSourceConfig(name);
      const urls = cfg?.morePages?.urls(now) ?? [];
      if (!cfg) throw new Error(`missing ${name} config`);
      expect(urls[0]).toBe(page);
      const res = await createEventCollector(cfg, {
        fixtureHtml: loadFixture(name),
        fixtureLinkDocs: Object.fromEntries(urls.map((u, i) => [u, docFor(i)])),
        knownPlaces,
      }).collect({ city: 'ankara', now, http: new PoliteHttpClient(), neighborhoods });
      return res.items;
    };

    const cso = await run(
      'csoada',
      'https://csoadaankara.gov.tr/tr/Home/ReloadEvents?year=2027&month=1',
      (i) =>
        i === 0
          ? `<div data-date="2 OCAK 2027" data-events='[{"title":"Ocak Konseri","url":"http://csoadaankara.gov.tr/tr/event/detail/1/2/ocak","time":"20:00"}]'></div>`
          : '',
    );
    expect(cso.find((e) => e.name === 'Ocak Konseri')?.startsAt).toBe('2027-01-02T20:00:00+03:00');

    const page = (id: number) =>
      `{"payload":{"events":[{"event_id":${id},"calendar_id":${id},"title":"Sayfa ${id}","slug":"s","full_date":"2027-01-0${id} 21:00:00","event_location":"Tunus / Ankara"}]}}`;
    const ifp = await run(
      'ifperformance',
      'https://api.ifperformance.com/api/v1/event/calendars?page=2',
      (i) => (i === 1 ? '{"payload":{"events":[]}}' : page(i + 1)),
    );
    expect(ifp.map((e) => e.name)).toContain('Sayfa 1');
    expect(ifp.map((e) => e.name)).not.toContain('Sayfa 3');
  });

  it('erimtan merges same-day sessions, strips XSS, keeps exhibitions as all-day ranges', async () => {
    const res = await collectNamed('erimtan');
    expect(res.items).toHaveLength(2);
    const ws = res.items.find((e) => e.name === 'Örnek Kolaj Atölyesi');
    expect(ws?.sessions).toHaveLength(2);
    expect(ws?.venue.neighborhood).toBe('ulus');
    expect(res.items.find((e) => e.name.startsWith('Örnek İkili'))?.name).toBe('Örnek İkili');
    const ex = await collectNamed('erimtan-sergi');
    expect(ex.items).toHaveLength(1);
    expect(ex.items[0]?.allDay).toBe(true);
    expect(ex.items[0]?.eventType).toBe('sergi');
    expect(ex.items[0]?.endsAt).toBe('2027-01-10T23:59:00+03:00');
  });

  it('uniteankara ay takviminden her günü seans yapar, o güne yazılmamış saati uydurmaz', async () => {
    const res = await collectNamed('uniteankara');
    expect(res.items.map((e) => e.name).sort()).toEqual([
      'Örnek Eğitim',
      'Örnek Film Gecesi',
      'Örnek Market',
      'Örnek Sergi',
    ]);
    const byName = (n: string) => res.items.find((e) => e.name === n);
    const egitim = byName('Örnek Eğitim');
    // Pazar (13 Aralık) için saat yazılmadığından o gün seans üretilmez.
    expect(egitim?.sessions.map((s) => s.startsAt)).toEqual([
      '2026-12-12T16:00:00+03:00',
      '2026-12-15T18:30:00+03:00',
    ]);
    expect(egitim?.eventType).toBe('atolye');
    expect(egitim?.priceMin).toBe(4400);
    expect(egitim?.summary).toBeUndefined();
    expect(byName('Örnek Market')?.sessions).toHaveLength(2);
    expect(byName('Örnek Market')?.eventType).toBe('festival');
    const sergi = byName('Örnek Sergi');
    expect(sergi?.allDay).toBe(true);
    expect(sergi?.eventType).toBe('sergi');
    expect(sergi?.endsAt).toBe('2026-12-20T23:59:00+03:00');
    expect(sergi?.venue.placeId).toBe('unite-ortak-mekan-cinnah');
    const months = getEventSourceConfig('uniteankara')?.morePages?.urls(
      new Date('2026-12-08T09:30:00+03:00'),
    );
    expect(months?.[0]).toBe('https://uniteankara.com/program/?bx-ay=2027-01');
  });

  it('ankarakisfestivali yalnız gün verdiği için gün boyu aralık olur', async () => {
    const res = await collectNamed('ankarakisfestivali');
    expect(res.items).toHaveLength(1);
    const f = res.items[0];
    expect(f?.allDay).toBe(true);
    expect(f?.eventType).toBe('festival');
    expect(f?.startsAt).toBe('2026-12-18T00:00:00+03:00');
    expect(f?.endsAt).toBe('2026-12-27T23:59:00+03:00');
    expect(f?.venue.name).toBe('Bilkent Center');
    expect(f?.sources[0]?.externalId).toBe('ankara-kis-festivali-2026');
  });
});

describe('başka il adresli JSON-LD kayıtları', () => {
  it('addressLocality başka bir il ise ad benzerliğiyle Ankara mekânına eşlemez', async () => {
    const { parseEventDocument } = await import('./events/index.js');
    const doc = `<script type="application/ld+json">${JSON.stringify([
      {
        '@type': 'TheaterEvent',
        name: 'Uzak Oyun',
        startDate: '2026-12-20T20:00:00+03:00',
        url: 'https://devtiyatro.gov.tr/oyunlar/uzak-oyun',
        location: {
          name: 'ERZURUM DT SAHNESİ',
          address: { addressLocality: 'Erzurum' },
        },
      },
      {
        '@type': 'TheaterEvent',
        name: 'Yakın Oyun',
        startDate: '2026-12-20T20:00:00+03:00',
        url: 'https://devtiyatro.gov.tr/oyunlar/yakin-oyun',
        location: { name: 'AKÜN SAHNESİ', address: { addressLocality: 'Ankara' } },
      },
    ])}</script>`;
    const out = parseEventDocument(doc, {
      city: 'ankara',
      sourceName: 'devtiyatro',
      sourceUrl: 'https://devtiyatro.gov.tr/plays-sitemap.xml',
      allowedHosts: ['devtiyatro.gov.tr'],
      ticketProviderLabel: 'Devlet Tiyatroları',
      defaultEventType: 'tiyatro',
      fetchedAtIso: '2026-12-09T09:00:00.000Z',
      skipEndedBeforeIso: '2026-12-09T09:00:00.000Z',
      neighborhoods,
      knownPlaces,
    });
    expect(out.events.map((e) => e.name)).toEqual(['Yakın Oyun']);
  });
});
