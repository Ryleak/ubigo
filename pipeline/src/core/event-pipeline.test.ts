import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runEventsPipeline } from '../cli/events-runner.js';
import { evaluateEventAnomalyGate } from '../core/event-anomaly.js';
import {
  dropWithdrawnSessions,
  partitionEventsForArchive,
  splitWithdrawnEvents,
} from '../core/event-archive.js';
import { dedupeEvents } from '../core/event-dedupe.js';
import { stripTrailingDate } from '../collectors/events/parser.js';
import { EventSchema, isNewEntity, isNewlyAnnounced, type UbigoEvent } from '../schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

function makeEvent(id: string, overrides: Partial<UbigoEvent> = {}): UbigoEvent {
  return EventSchema.parse({
    id,
    city: 'ankara',
    kind: 'event',
    name: `Etkinlik ${id}`,
    slug: id,
    eventType: 'konser',
    summary: 'Ankara konser gecesi.',
    startsAt: '2026-12-11T21:00:00+03:00',
    endsAt: '2026-12-11T23:00:00+03:00',
    sessions: [
      {
        startsAt: '2026-12-11T21:00:00+03:00',
        endsAt: '2026-12-11T23:00:00+03:00',
        soldOut: false,
      },
    ],
    venue: {
      name: 'IF Performance Hall',
      placeId: 'if-performance-hall-tunus',
      district: 'Çankaya',
      neighborhood: 'tunus-bestekar',
      geo: { lat: 39.9102, lng: 32.8584 },
    },
    isFree: false,
    priceMin: 350,
    priceMax: 600,
    currency: 'TRY',
    tickets: [
      {
        provider: 'Bubilet',
        url: 'https://www.bubilet.com.tr/ankara/etkinlik/test',
        priceMin: 350,
        priceMax: 600,
        soldOut: false,
      },
    ],
    sources: [
      {
        source: 'bubilet',
        externalId: id,
        url: 'https://www.bubilet.com.tr/ankara/etkinlik/test',
        fetchedAt: '2026-12-08T08:00:00Z',
      },
    ],
    firstSeen: '2026-12-08T08:00:00Z',
    lastSeen: '2026-12-08T08:00:00Z',
    updatedAt: '2026-12-08T08:00:00Z',
    status: 'active',
    tags: ['canli-muzik'],
    verified: false,
    ...overrides,
  });
}

describe('Event Dedupe, Multi-Session/Ticketer Merge, Archiving & Anomaly Gate', () => {
  it('merges multi-ticketer and multi-session occurrences into a single UbigoEvent card', () => {
    const bubiletEv = makeEvent('kalben-bub', {
      name: 'Kalben Akustik Konser',
      priceMin: 400,
      priceMax: 700,
      tickets: [
        {
          provider: 'Bubilet',
          url: 'https://www.bubilet.com.tr/ankara/etkinlik/kalben',
          priceMin: 400,
          priceMax: 700,
          soldOut: false,
        },
      ],
    });
    const biletinialEv = makeEvent('kalben-bin', {
      name: 'Kalben Akustik Konser',
      startsAt: '2026-12-12T21:00:00+03:00',
      sessions: [{ startsAt: '2026-12-12T21:00:00+03:00', soldOut: false }],
      priceMin: 420,
      priceMax: 850,
      lowStock: true,
      tickets: [
        {
          provider: 'Biletinial',
          url: 'https://biletinial.com/tr-tr/muzik/kalben',
          priceMin: 420,
          priceMax: 850,
          soldOut: false,
          lowStock: true,
        },
      ],
      sources: [
        {
          source: 'biletinial',
          externalId: 'kalben-bin',
          url: 'https://biletinial.com/tr-tr/muzik/kalben',
          fetchedAt: '2026-12-08T09:00:00Z',
        },
      ],
    });

    const merged = dedupeEvents([bubiletEv], [biletinialEv], '2026-12-08T09:00:00Z');
    expect(merged.events).toHaveLength(1);
    const card = merged.events[0];
    expect(card?.tickets).toHaveLength(2);
    expect(card?.sessions).toHaveLength(2);
    expect(card?.priceMin).toBe(400);
    expect(card?.priceMax).toBe(850);
    expect(card?.lowStock).toBe(true);
  });

  it('archives only when all sessions are past and advances startsAt to next upcoming session', () => {
    const multiSessionActive = makeEvent('multi-active', {
      startsAt: '2026-12-07T20:00:00+03:00',
      sessions: [
        {
          startsAt: '2026-12-07T20:00:00+03:00',
          endsAt: '2026-12-07T22:00:00+03:00',
          soldOut: true,
        },
        {
          startsAt: '2026-12-10T20:00:00+03:00',
          endsAt: '2026-12-10T22:00:00+03:00',
          soldOut: false,
        },
      ],
    });
    const completelyPast = makeEvent('past-ev', {
      startsAt: '2026-12-05T20:00:00+03:00',
      endsAt: '2026-12-05T22:00:00+03:00',
      sessions: [
        {
          startsAt: '2026-12-05T20:00:00+03:00',
          endsAt: '2026-12-05T22:00:00+03:00',
          soldOut: false,
        },
      ],
    });

    const res = partitionEventsForArchive(
      [multiSessionActive, completelyPast],
      new Date('2026-12-08T10:00:00+03:00'),
    );
    expect(res.active).toHaveLength(1);
    expect(res.active[0]?.startsAt).toBe('2026-12-10T20:00:00+03:00');
    expect(res.archivedCount).toBe(1);
    expect(res.archivedByMonth.get('2026-12')?.[0]?.status).toBe('past');
  });

  it('evaluates 7-day NEW and 48-hour Newly Announced badges accurately', () => {
    const now = new Date('2026-12-08T12:00:00+03:00');
    expect(isNewEntity('2026-12-03T12:00:00+03:00', now)).toBe(true);
    expect(isNewEntity('2026-11-29T12:00:00+03:00', now)).toBe(false);
    expect(isNewlyAnnounced('2026-12-07T18:00:00+03:00', now)).toBe(true);
    expect(isNewlyAnnounced('2026-12-05T10:00:00+03:00', now)).toBe(false);
  });

  it('halts event anomaly gate on >40% drop or validation spike and protects current.json', async () => {
    const prev = Array.from({ length: 10 }, (_, i) => makeEvent(`ev-${i}`));
    const next = Array.from({ length: 4 }, (_, i) => makeEvent(`ev-${i}`));

    const report = evaluateEventAnomalyGate({
      previousEvents: prev,
      nextEvents: next,
      sourceRuns: [
        { source: 'bubilet', status: 'ok', rawCount: 10, validCount: 3, skippedCount: 7 },
      ],
    });
    expect(report.passed).toBe(false);
    expect(report.violations.some((v) => v.code === 'COUNT_DROP_EXCEEDED')).toBe(true);
    expect(report.violations.some((v) => v.code === 'VALIDATION_FAILURE_SPIKE')).toBe(true);

    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ubigo-ev-anomaly-'));
    try {
      await cp(path.join(repoRoot, 'data'), path.join(tmpDir, 'data'), { recursive: true });
      await cp(
        path.join(repoRoot, 'pipeline', 'fixtures'),
        path.join(tmpDir, 'pipeline', 'fixtures'),
        { recursive: true },
      );

      const before = await readFile(
        path.join(tmpDir, 'data', 'ankara', 'events', 'current.json'),
        'utf8',
      );
      const outcome = await runEventsPipeline({
        rootDir: tmpDir,
        city: 'ankara',
        fixturesDir: path.join(tmpDir, 'pipeline', 'fixtures', 'events-corrupt'),
      });
      // Bozuk kaynak karantinaya alınır: akış sürer, kaynağın hiçbir yeni kaydı yayına girmez.
      expect(outcome.exitCode).toBe(0);
      const after = await readFile(
        path.join(tmpDir, 'data', 'ankara', 'events', 'current.json'),
        'utf8',
      );
      const ids = (json: string) =>
        new Set((JSON.parse(json) as { id: string }[]).map((x) => x.id));
      const curated = await readFile(
        path.join(tmpDir, 'data', 'ankara', 'events', 'curated.json'),
        'utf8',
      );
      // Elle eklenen kayıtlar her çalışmada yeniden katılır; yalnız bozuk kaynaktan gelen aranır.
      const beforeIds = new Set([...ids(before), ...ids(curated)]);
      expect([...ids(after)].filter((id) => !beforeIds.has(id))).toEqual([]);
      const meta = JSON.parse(
        await readFile(path.join(tmpDir, 'data', 'ankara', 'meta.json'), 'utf8'),
      ) as { sources: { name: string; status: string }[] };
      expect(meta.sources.find((s) => s.name === 'devtiyatro')?.status).toBe('error');
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('gün boyu kaydın saatli kayıtla birleşmesi', () => {
  it('saatsiz (allDay) oturumu atıp saatli oturumu esas alır', () => {
    const allDayEv = makeEvent('ev-ad', {
      allDay: true,
      startsAt: '2026-12-15T00:00:00+03:00',
      endsAt: '2026-12-15T23:59:00+03:00',
      sessions: [
        {
          startsAt: '2026-12-15T00:00:00+03:00',
          endsAt: '2026-12-15T23:59:00+03:00',
          soldOut: false,
        },
      ],
    });
    const timedEv = makeEvent('ev-ad', {
      startsAt: '2026-12-15T20:30:00+03:00',
      sessions: [{ startsAt: '2026-12-15T20:30:00+03:00', soldOut: false }],
    });
    const { endsAt: _drop, ...timedNoEnd } = timedEv;
    void _drop;
    const out = dedupeEvents(
      [allDayEv],
      [EventSchema.parse(timedNoEnd)],
      '2026-12-09T09:00:00.000Z',
    );
    const merged = out.events.find((e) => e.id === 'ev-ad');
    expect(merged?.allDay).toBeUndefined();
    expect(merged?.sessions.map((s) => s.startsAt)).toEqual(['2026-12-15T20:30:00+03:00']);
    expect(merged?.startsAt).toBe('2026-12-15T20:30:00+03:00');
  });
});

describe('kaynağından kaldırılan etkinlik', () => {
  const now = new Date('2026-12-20T12:00:00+03:00');
  const ev = (lastSeen: string) =>
    makeEvent('ev-w', {
      startsAt: '2026-12-25T20:00:00+03:00',
      endsAt: '2026-12-25T22:00:00+03:00',
      sessions: [{ startsAt: '2026-12-25T20:00:00+03:00', soldOut: false }],
      verified: false,
      lastSeen,
    });
  const horizonFor = (e: ReturnType<typeof ev>, iso: string) =>
    new Map(e.sources.map((s) => [s.source, Date.parse(iso)]));

  it('kaynak okunuyor ama 4 gündür listelemiyorsa yayından çekilir', () => {
    const old = ev('2026-12-14T12:00:00+03:00');
    const out = splitWithdrawnEvents(
      [old],
      horizonFor(old, '2027-01-10T20:00:00+03:00'),
      new Set(),
      now,
    );
    expect(out.kept).toHaveLength(0);
    expect(out.withdrawnByMonth.get('2026-12')?.[0]?.status).toBe('stale');
  });

  it('kaynak okunamadıysa, liste o tarihe ulaşmıyorsa ya da yeni görüldüyse kalır', () => {
    const old = ev('2026-12-14T12:00:00+03:00');
    const fresh = ev('2026-12-19T12:00:00+03:00');
    const far = horizonFor(old, '2027-01-10T20:00:00+03:00');
    expect(splitWithdrawnEvents([old], new Map(), new Set(), now).kept).toHaveLength(1);
    expect(
      splitWithdrawnEvents([old], horizonFor(old, '2026-12-22T20:00:00+03:00'), new Set(), now)
        .kept,
    ).toHaveLength(1);
    expect(splitWithdrawnEvents([fresh], far, new Set(), now).kept).toHaveLength(1);
    expect(splitWithdrawnEvents([old], far, new Set([old.id]), now).kept).toHaveLength(1);
  });
});

describe('çok tarihli etkinliğin tek tek seansları', () => {
  const at = (d: string) => `2026-12-${d}T20:00:00+03:00`;
  const url = (d: string) => `https://www.ifperformance.com/etkinlik/1/gece/${d}`;
  const show = (days: string[], seenAt: string) =>
    makeEvent('gece', {
      startsAt: at(days[0] ?? '20'),
      endsAt: undefined,
      sessions: days.map((d) => ({
        startsAt: at(d),
        soldOut: false,
        ticketUrls: [url(d)],
        lastSeen: seenAt,
      })),
      tickets: days.map((d) => ({ provider: 'IF', url: url(d), soldOut: false })),
      lastSeen: seenAt,
    });
  const days = (e: { sessions: { startsAt: string }[] } | undefined) =>
    e?.sessions.map((s) => s.startsAt.slice(8, 10));

  it('kaynaktan kalkan tarih 4 gün sonra düşer, kaynak okunmadıysa kalır', () => {
    const before = show(['20', '21', '28'], '2026-12-10T08:00:00Z');
    const run = '2026-12-15T08:00:00Z';
    const merged = dedupeEvents([before], [show(['20', '28'], run)], run).events;
    expect(days(merged[0])).toEqual(['20', '21', '28']);
    const horizon = new Map([['bubilet', Date.parse(at('28'))]]);
    const prune = (h: Map<string, number>) =>
      days(dropWithdrawnSessions(merged, h, new Set(), new Date(run))[0]);
    expect(prune(horizon)).toEqual(['20', '28']);
    expect(prune(new Map())).toEqual(['20', '21', '28']);
  });

  it('türü farklı yazılmış aynı etkinliği ve salonu eksik aynı seansı tekler', () => {
    const run = '2026-12-10T08:00:00Z';
    const s = { startsAt: at('23'), soldOut: false };
    const base = { name: 'HEPYEK', startsAt: at('23'), endsAt: undefined };
    const a = makeEvent('hepyek-a', { ...base, eventType: 'tiyatro', sessions: [s] });
    const b = makeEvent('hepyek-b', {
      ...base,
      name: 'Hepyek',
      eventType: 'sergi',
      sessions: [{ ...s, hall: 'Ana Salon' }],
      sources: a.sources.map((x) => ({ ...x, externalId: 'baska' })),
    });
    const merged = dedupeEvents([a, b], [], run).events;
    expect(merged.map((e) => [e.id, e.eventType, e.sessions.length])).toEqual([
      ['hepyek-a', 'tiyatro', 1],
    ]);
  });

  it('aynı kaynağın başka şubesini ve benzer adlı gecesini birleştirmez, addaki tarihi atar', () => {
    const run = '2026-12-10T08:00:00Z';
    const ifEvent = (id: string, name: string, venue: string) =>
      makeEvent(id, {
        name,
        venue: { name: venue, district: 'Çankaya' },
        sources: [{ source: 'ifperformance', externalId: id, url: url('1'), fetchedAt: run }],
      });
    const list = [
      ifEvent('gece-a', "90'lar Türkçe Pop Partisi", 'IF Performance Tepe Prime'),
      ifEvent('gece-b', "90'lar Türkçe Pop Partisi", 'IF Performance Hall Tunus'),
      ifEvent('gece-c', "80'ler Türkçe Pop Partisi", 'IF Performance Tepe Prime'),
    ];
    expect(dedupeEvents([], list, run).events).toHaveLength(3);
    expect(stripTrailingDate("90'lar Türkçe Pop Partisi 12 Aralık Cumartesi")).toBe(
      "90'lar Türkçe Pop Partisi",
    );
    expect(stripTrailingDate('11 Aralık Konseri')).toBe('11 Aralık Konseri');
  });

  it('geçmiş tarihin biletini düşürür, yeni tarihler eski seanslar yüzünden kaybolmaz', () => {
    const run = '2026-12-21T08:00:00Z';
    const merged = dedupeEvents([show(['20'], run)], [show(['28'], run)], run).events[0];
    expect(days(merged)).toEqual(['20', '28']);
    expect(merged?.tickets.map((t) => t.url)).toEqual([url('28')]);

    const long = Array.from({ length: 70 }, (_, i) =>
      new Date(Date.UTC(2026, 9, 1 + i, 17)).toISOString(),
    );
    const weekly = makeEvent('uzun', {
      startsAt: long[0] ?? '',
      endsAt: undefined,
      sessions: long.slice(0, 60).map((startsAt) => ({ startsAt, soldOut: false })),
    });
    const next = makeEvent('uzun', {
      startsAt: long[69] ?? '',
      endsAt: undefined,
      sessions: [{ startsAt: long[69] ?? '', soldOut: false }],
    });
    expect(dedupeEvents([weekly], [next], run).events[0]?.sessions.at(-1)?.startsAt).toBe(long[69]);
  });
});
