import { describe, expect, it } from 'vitest';
import {
  buildBiletixAnkaraUrl,
  buildPassoAnkaraUrl,
  buildDayStrip,
  calendarDayCount,
  filterAndSortEvents,
  formatCardSessionTimesTr,
  formatEventDateRangeTr,
  formatEventUntilTr,
  formatPriceRange,
  formatSessionTimesTr,
  groupDaysByMonth,
  isEventNewlyAnnounced,
  parseEventTypeParam,
  toggleEventType,
  type EventItem,
  type TimeWindowFilter,
} from './events';

function makeEvent(id: string, startsAt: string, overrides: Partial<EventItem> = {}): EventItem {
  return {
    id,
    city: 'ankara',
    kind: 'event',
    name: `Etkinlik ${id}`,
    slug: id,
    eventType: 'konser',
    startsAt,
    sessions: [{ startsAt, soldOut: false }],
    venue: {
      name: 'IF Performance Hall',
      placeId: 'if-performance-hall-tunus',
      district: 'Çankaya',
      neighborhood: 'tunus-bestekar',
      geo: { lat: 39.9102, lng: 32.8584 },
    },
    isFree: false,
    priceMin: 200,
    priceMax: 450,
    currency: 'TRY',
    tickets: [{ provider: 'Bubilet', url: 'https://www.bubilet.com.tr/ankara' }],
    sources: [
      {
        source: 'bubilet',
        externalId: id,
        url: 'https://www.bubilet.com.tr/ankara',
        fetchedAt: '2026-12-08T08:00:00Z',
      },
    ],
    firstSeen: '2026-12-08T08:00:00Z',
    lastSeen: '2026-12-08T08:00:00Z',
    updatedAt: '2026-12-08T08:00:00Z',
    status: 'active',
    tags: [],
    verified: false,
    ...overrides,
  };
}

describe('Events Filter, 7-Day Strip, Badges & Deep Links', () => {
  const now = new Date('2026-12-08T10:00:00+03:00'); // Tuesday
  const events: EventItem[] = [
    makeEvent('day-matinee', '2026-12-08T13:00:00+03:00', {
      isFree: true,
      priceMin: 0,
      priceMax: 0,
    }),
    makeEvent('tonight-jazz', '2026-12-08T20:30:00+03:00', {
      name: 'Çankaya Akşam Cazı',
      announcedAt: '2026-12-07T18:00:00+03:00',
    }),
    makeEvent('tomorrow-play', '2026-12-09T20:00:00+03:00', { eventType: 'tiyatro' }),
    makeEvent('weekend-dance', '2026-12-12T22:00:00+03:00', { eventType: 'dans-gecesi' }),
  ];

  it('builds a 7-day horizontal strip with accurate Istanbul-timezone session counts', () => {
    const strip = buildDayStrip(events, now, calendarDayCount(events, now));
    expect(strip).toHaveLength(7);
    expect(strip[0]?.dateKey).toBe('2026-12-08');
    expect(strip[0]?.count).toBe(2);
    expect(strip[1]?.dateKey).toBe('2026-12-09');
    expect(strip[1]?.count).toBe(1);
    expect(strip[4]?.dateKey).toBe('2026-12-12');
    expect(strip[4]?.isWeekend).toBe(true);
    expect(strip[4]?.count).toBe(1);
  });

  it('takvim son seansa kadar uzar, aylara bölünür ve uzun sergiyle uzamaz', () => {
    const list = [
      ...events,
      makeEvent('ocak', '2027-01-15T21:00:00+03:00'),
      makeEvent('sergi', '2026-12-01T00:00:00+03:00', {
        allDay: true,
        endsAt: '2027-06-30T23:59:00+03:00',
      }),
    ];
    const count = calendarDayCount(list, now);
    const strip = buildDayStrip(list, now, count);
    expect(strip.at(-1)?.dateKey).toBe('2027-01-15');
    expect(strip.at(-1)?.count).toBe(2);
    const months = groupDaysByMonth(strip);
    expect(months.map((x) => x.label)).toEqual(['Aralık 2026', 'Ocak 2027']);
    expect(months.map((x) => x.days.length)).toEqual([24, 15]);
  });

  it('filters tonight (18:00+), tomorrow, weekend, free, and Turkish normalized search', () => {
    const tonight = filterAndSortEvents(
      events,
      {
        timeWindow: 'tonight',
        eventType: 'tumu',
        freeOnly: false,
        newlyAnnouncedOnly: false,
        neighborhood: 'tumu',
        query: '',
        sort: 'date',
      },
      null,
      now,
    );
    expect(tonight.map((r) => r.event.id)).toEqual(['tonight-jazz']);

    const asciiSearch = filterAndSortEvents(
      events,
      {
        timeWindow: 'all',
        eventType: 'tumu',
        freeOnly: false,
        newlyAnnouncedOnly: false,
        neighborhood: 'tumu',
        query: 'cankaya cazi',
        sort: 'date',
      },
      null,
      now,
    );
    expect(asciiSearch.map((r) => r.event.id)).toEqual(['tonight-jazz']);

    const weekend = filterAndSortEvents(
      events,
      {
        timeWindow: 'weekend',
        eventType: 'tumu',
        freeOnly: false,
        newlyAnnouncedOnly: false,
        neighborhood: 'tumu',
        query: '',
        sort: 'date',
      },
      null,
      now,
    );
    expect(weekend.map((r) => r.event.id)).toEqual(['weekend-dance']);
  });

  it('etkinliği oynandığı her günde ayrı kart, o günün saati ve biletiyle gösterir', () => {
    const url = (d: string) => `https://example.com/${d}`;
    const play = makeEvent('oyun', '2026-12-10T18:30:00+03:00', {
      endsAt: '2026-12-10T20:00:00+03:00',
      sessions: [
        {
          startsAt: '2026-12-10T18:30:00+03:00',
          endsAt: '2026-12-10T20:00:00+03:00',
          ticketUrls: [url('10')],
        },
        { startsAt: '2026-12-12T20:00:00+03:00', ticketUrls: [url('12')] },
        { startsAt: '2026-12-12T15:00:00+03:00', ticketUrls: [url('12')] },
      ],
      tickets: ['10', '12'].map((d) => ({ provider: 'IF', url: url(d) })),
    });
    const single = makeEvent('erken', '2026-12-12T11:00:00+03:00');
    const cards = (timeWindow: TimeWindowFilter) =>
      filterAndSortEvents(
        [play, single],
        {
          timeWindow,
          eventType: 'tumu',
          freeOnly: false,
          newlyAnnouncedOnly: false,
          neighborhood: 'tumu',
          query: '',
          sort: 'date',
        },
        null,
        now,
      ).map(({ event: e }) => [
        e.id,
        e.startsAt.slice(0, 10),
        formatSessionTimesTr(e.sessions),
        e.endsAt,
        e.tickets.map((t) => t.url.slice(-2)).join(),
      ]);
    const on10 = ['oyun', '2026-12-10', '18:30', '2026-12-10T20:00:00+03:00', '10'];
    const on12 = ['oyun', '2026-12-12', '15:00 ve 20:00', undefined, '12'];
    expect(cards('all').filter((c) => c[0] === 'oyun')).toEqual([on10, on12]);
    expect(cards('day:2026-12-12').map((c) => c[0])).toEqual(['erken', 'oyun']);
    expect(cards('weekend')[1]).toEqual(on12);
    expect(cards('day:2026-12-11')).toEqual([]);
  });

  it('formats price range, 48h newly announced badge, and Tier 3 deep links', () => {
    expect(formatPriceRange({ isFree: true })).toBe('Ücretsiz');
    expect(formatPriceRange({ isFree: false, priceMin: 250, priceMax: 850 })).toBe('250 – 850 ₺');
    const announcedEv = events[1];
    expect(announcedEv).toBeDefined();
    if (announcedEv) {
      expect(isEventNewlyAnnounced(announcedEv, now)).toBe(true);
    }
    expect(buildBiletixAnkaraUrl('CSO')).toBe('https://www.biletix.com/search/ANKARA/tr?q=CSO');
    expect(buildPassoAnkaraUrl('Konser')).toBe(
      'https://www.passo.com.tr/tr/etkinlikler?arama=Konser',
    );
  });
});

describe('gün boyu (allDay) kayıtlar', () => {
  it('çok günlü sergiyi aralıktaki her gün için "bugün" filtresinde gösterir ve saat yazmaz', () => {
    const ex = makeEvent('sergi', '2026-11-10T00:00:00+03:00', {
      eventType: 'sergi',
      allDay: true,
      endsAt: '2026-12-20T23:59:00+03:00',
      sessions: [
        {
          startsAt: '2026-11-10T00:00:00+03:00',
          endsAt: '2026-12-20T23:59:00+03:00',
          soldOut: false,
        },
      ],
    });
    const filters = {
      timeWindow: 'today' as const,
      eventType: 'tumu',
      freeOnly: false,
      newlyAnnouncedOnly: false,
      neighborhood: 'tumu',
      query: '',
      sort: 'date' as const,
    };
    const now = new Date('2026-12-09T12:00:00+03:00');
    expect(filterAndSortEvents([ex], filters, null, now)).toHaveLength(1);
    expect(
      filterAndSortEvents([ex], filters, null, new Date('2026-12-22T12:00:00+03:00')),
    ).toHaveLength(0);
    expect(formatEventDateRangeTr(ex.startsAt, ex.endsAt)).toBe('10 Kas – 20 Ara');
    expect(formatEventDateRangeTr('2026-12-14T00:00:00+03:00', '2026-12-14T23:59:00+03:00')).toBe(
      '14 Ara · gün boyu',
    );
  });
});

describe('gün boyu aralıklı etkinlik', () => {
  it('bitiş gününü "Son gün" olarak yazar', () => {
    expect(formatEventUntilTr('2026-12-20T23:59:00+03:00')).toBe('Son gün 20 Ara');
    expect(formatEventUntilTr()).toBe('Gün boyu');
  });
});

describe('çoklu tür seçimi', () => {
  it('adresteki türleri süzer, eski tek değeri de tanır', () => {
    expect(parseEventTypeParam('parti,gece,yok,parti')).toBe('parti,gece');
    expect(parseEventTypeParam('konser')).toBe('konser');
    expect(parseEventTypeParam('toString')).toBe('tumu');
  });

  it('türü ekler ve çıkarır; son tür çıkınca hepsine döner', () => {
    expect(toggleEventType('tumu', 'parti')).toBe('parti');
    expect(toggleEventType('parti', 'konser')).toBe('parti,konser');
    expect(toggleEventType('parti', 'parti')).toBe('tumu');
  });
});

describe('çoklu seans saat gösterimi ve gün boyu sıralaması', () => {
  it('aynı gün saatli etkinlikleri gün boyu süren sergilerden önce sıralar', () => {
    const now = new Date('2026-12-26T10:00:00+03:00');
    const sergi = makeEvent('sergi-1', '2026-12-01T00:00:00+03:00', {
      eventType: 'sergi',
      allDay: true,
      endsAt: '2026-12-31T23:59:00+03:00',
      sessions: [{ startsAt: '2026-12-01T00:00:00+03:00', endsAt: '2026-12-31T23:59:00+03:00' }],
    });
    const workshop = makeEvent('atolye-1', '2026-12-26T14:00:00+03:00', {
      name: 'Seramik Atölyesi',
      eventType: 'atolye',
      sessions: [
        { startsAt: '2026-12-26T12:00:00+03:00' },
        { startsAt: '2026-12-26T14:00:00+03:00' },
        { startsAt: '2026-12-26T16:00:00+03:00' },
        { startsAt: '2026-12-26T18:00:00+03:00' },
      ],
    });
    const list = filterAndSortEvents(
      [sergi, workshop],
      {
        timeWindow: 'today',
        eventType: 'tumu',
        freeOnly: false,
        newlyAnnouncedOnly: false,
        neighborhood: 'tumu',
        query: '',
        sort: 'date',
      },
      null,
      now,
    );
    expect(list.map((r) => r.event.id)).toEqual(['atolye-1', 'sergi-1']);

    // "worksop" araması Atölye etkinliğini eşleştirir
    const ws = filterAndSortEvents(
      [sergi, workshop],
      {
        timeWindow: 'today',
        eventType: 'tumu',
        freeOnly: false,
        newlyAnnouncedOnly: false,
        neighborhood: 'tumu',
        query: 'worksop',
        sort: 'date',
      },
      null,
      now,
    );
    expect(ws.map((r) => r.event.id)).toEqual(['atolye-1']);
  });

  it('formatCardSessionTimesTr çoklu seansları kesilmeden özetler', () => {
    expect(formatCardSessionTimesTr([{ startsAt: '2026-12-26T20:00:00+03:00' }])).toEqual({
      short: '20:00',
      full: '20:00',
      extraCount: 0,
    });
    expect(
      formatCardSessionTimesTr([
        { startsAt: '2026-12-26T14:00:00+03:00' },
        { startsAt: '2026-12-26T16:00:00+03:00' },
      ]),
    ).toEqual({
      short: '14:00 · 16:00',
      full: '14:00, 16:00',
      extraCount: 0,
    });
    expect(
      formatCardSessionTimesTr([
        { startsAt: '2026-12-26T12:00:00+03:00' },
        { startsAt: '2026-12-26T14:00:00+03:00' },
        { startsAt: '2026-12-26T16:00:00+03:00' },
        { startsAt: '2026-12-26T18:00:00+03:00' },
      ]),
    ).toEqual({
      short: '12:00 · 14:00',
      full: '12:00, 14:00, 16:00, 18:00',
      extraCount: 2,
    });
  });
});
