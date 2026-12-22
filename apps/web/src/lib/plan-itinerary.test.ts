import { describe, expect, it } from 'vitest';
import {
  ankaraEvents,
  ankaraMovies,
  ankaraNeighborhoods,
  ankaraPlaces,
  ankaraWeather,
  toPlanPlace,
} from './data';
import { generateIcsCalendar } from './ics';
import {
  ADD_BLOCK_OPTIONS,
  addPlanBlock,
  buildPlan,
  canMovePlanBlock,
  chooseSecondNeighborhood,
  movePlanBlock,
  placeTimedInTemplate,
  buildDayTemplate,
  rehydratePlan,
  removePlanBlock,
  resolveWeekendDateKeys,
} from './plan-itinerary';
import {
  buildPlanCalendarInputs,
  buildPlanWhatsAppUrl,
  checkPlaceOpenForWindow,
  defaultFiltersFor,
  getBlockDateKey,
  swapPlanBlock,
  type GeneratedPlan,
  type PlanCatalog,
  type PlanPreferences,
  type PlannerPlace,
} from './planner';

const catalog: PlanCatalog = {
  places: ankaraPlaces.map(toPlanPlace),
  events: ankaraEvents,
  movies: ankaraMovies,
  neighborhoods: ankaraNeighborhoods,
  weather: ankaraWeather,
};

const TEST_NOW = new Date('2026-12-08T10:05:00+03:00');

const FULL_DAY: PlanPreferences = {
  companion: 'arkadas',
  when: 'yarin',
  budget: 2,
  neighborhood: 'kizilay',
  interest: 'aktivite',
  duration: 'tam-gun',
};

function placeOf(slug: string) {
  return catalog.places.find((p) => p.slug === slug);
}

function assertChronological(plan: GeneratedPlan) {
  for (let i = 1; i < plan.blocks.length; i += 1) {
    const prev = plan.blocks[i - 1];
    const cur = plan.blocks[i];
    if (!prev || !cur) continue;
    if ((prev.day ?? 0) !== (cur.day ?? 0)) {
      expect(cur.day ?? 0).toBeGreaterThan(prev.day ?? 0);
      continue;
    }
    expect(cur.selected.startMin).toBeGreaterThanOrEqual(prev.selected.endMin);
  }
}

/** Binlerce mekanlı katalog: mevcut mekanlar küçük konum kaymasıyla çoğaltılır. */
function buildLargeCatalog(copies: number): PlanCatalog {
  const places: PlannerPlace[] = [];
  for (let c = 0; c < copies; c += 1) {
    for (const p of catalog.places) {
      places.push({
        ...p,
        id: `${p.id}-${c}`,
        slug: `${p.slug}-k${c}`,
        geo: { lat: p.geo.lat + (c % 7) * 0.0009, lng: p.geo.lng + (c % 5) * 0.0011 },
        score: p.score - (c % 9),
      });
    }
  }
  return { ...catalog, places };
}

describe('Plan Yap: tam gün ve hafta sonu', () => {
  it('builds a full-day plan from breakfast to night with ordered, unique, open blocks', () => {
    const plan = buildPlan(catalog, FULL_DAY, TEST_NOW);
    expect(plan.dateKey).toBe('2026-12-09');
    const slots = plan.blocks.map((b) => b.slotId);
    expect(slots[0]).toBe('kahvalti');
    expect(slots).toContain('ogle');
    expect(slots).toContain('aksam');
    expect(slots).toContain('tatli');
    expect(slots[slots.length - 1]).toMatch(/gece|dans/);
    expect(plan.blocks.length).toBeGreaterThanOrEqual(6);

    const ids = plan.blocks.map((b) => b.selected.id);
    expect(new Set(ids).size).toBe(ids.length);
    assertChronological(plan);

    for (const block of plan.blocks) {
      expect(block.alternatives.length).toBeGreaterThan(3);
      expect(block.alternatives.some((a) => a.id === block.selected.id)).toBe(false);
      if (block.selected.kind === 'p') {
        const p = placeOf(block.selected.slug);
        const check = checkPlaceOpenForWindow(
          p?.openingHours,
          plan.dateKey,
          block.selected.startMin,
          block.selected.endMin,
        );
        expect(check.status).not.toBe('closed');
      }
    }
    expect(plan.blocks[1]?.travelEstimate).toBeTruthy();
  });

  it('places a timed event into the day and shifts meals around it', () => {
    // Canlı veri her gün değişir; test gününe sabit bir akşam etkinliği eklenir.
    const sample = ankaraEvents.find((e) => !e.allDay && e.venue.geo);
    const session = {
      startsAt: '2026-12-09T20:30:00+03:00',
      endsAt: '2026-12-09T22:00:00+03:00',
    };
    const fixedEvent = {
      ...sample,
      ...session,
      id: 'test-kizilay-konseri',
      slug: 'test-kizilay-konseri',
      name: 'Test Kızılay Konseri',
      eventType: 'konser',
      sessions: [{ ...session, soldOut: false }],
      venue: {
        name: 'Test Sahnesi',
        district: 'Çankaya',
        neighborhood: 'kizilay',
        geo: { lat: 39.9208, lng: 32.8541 },
      },
      isFree: false,
      priceMin: 200,
      priceMax: 300,
    } as (typeof ankaraEvents)[number];
    const plan = buildPlan(
      { ...catalog, events: [...catalog.events, fixedEvent] },
      { ...FULL_DAY, interest: 'etkinlik', companion: 'romantik' },
      TEST_NOW,
    );
    const ev = plan.blocks.find((b) => b.selected.kind === 'e');
    expect(ev).toBeTruthy();
    expect(plan.blocks.some((b) => b.slotId === 'aksam' || b.slotId === 'ogle')).toBe(true);
    assertChronological(plan);
  });

  it('template placement moves a displaced dinner before the event', () => {
    const prefs = { ...FULL_DAY, interest: 'etkinlik' as const };
    const filters = defaultFiltersFor('arkadas');
    const template = buildDayTemplate('tam-gun', prefs, filters);
    const out = placeTimedInTemplate(
      template,
      { start: 19 * 60 + 30, end: 21 * 60 + 15 },
      prefs,
      filters,
    );
    const dinner = out.find((s) => s.slotId === 'aksam');
    expect(dinner).toBeTruthy();
    expect(dinner?.end).toBeLessThanOrEqual(19 * 60 + 15);
    for (const s of out) {
      expect(s.end <= 19 * 60 + 20 || s.start >= 21 * 60 + 25).toBe(true);
    }
  });

  it('dance filter turns the night into a dance block (salsa/bachata event or venue)', () => {
    const plan = buildPlan(
      catalog,
      {
        ...FULL_DAY,
        companion: 'gece-dans',
        filters: { ...defaultFiltersFor('gece-dans'), dans: true, gece: true },
      },
      new Date('2026-12-11T08:00:00+03:00'),
      '',
      '2026-12-11',
    );
    const last = plan.blocks[plan.blocks.length - 1];
    expect(last?.slotId).toBe('dans');
    expect(last?.selected.startMin).toBeGreaterThanOrEqual(20 * 60);
  });

  it('family + alcohol-free filters skip night and avoid alcohol/nightlife venues', () => {
    const plan = buildPlan(catalog, { ...FULL_DAY, companion: 'aile' }, TEST_NOW);
    expect(plan.blocks.some((b) => b.slotId === 'gece' || b.slotId === 'dans')).toBe(false);
    for (const b of plan.blocks) {
      if (b.selected.kind !== 'p') continue;
      const p = placeOf(b.selected.slug);
      expect(p?.category).not.toBe('gece-hayati');
      expect(p?.tags.includes('alkollu') && !p.tags.includes('aile-dostu')).toBe(false);
    }
  });

  it('weekend plan spans Saturday + Sunday in different neighborhoods without repeats', () => {
    const plan = buildPlan(
      catalog,
      { ...FULL_DAY, duration: 'hafta-sonu', neighborhood: 'tunali-kavaklidere' },
      TEST_NOW,
    );
    expect(plan.days).toHaveLength(2);
    expect(plan.days?.[0]?.dateKey).toBe('2026-12-12');
    expect(plan.days?.[1]?.dateKey).toBe('2026-12-13');
    expect(plan.days?.[0]?.neighborhood).not.toBe(plan.days?.[1]?.neighborhood);
    expect(plan.preferences.neighborhood2).toBeTruthy();

    const day2 = plan.blocks.filter((b) => b.day === 1);
    expect(day2[0]?.slotId).toBe('pazar-kahvalti');
    expect(
      plan.blocks.some((b) => b.day === 0 && (b.slotId === 'gece' || b.slotId === 'dans')),
    ).toBe(true);
    const ids = plan.blocks.map((b) => b.selected.id);
    expect(new Set(ids).size).toBe(ids.length);
    assertChronological(plan);
    // No distance across the day boundary
    expect(day2[0]?.travelEstimate).toBeUndefined();

    const ics = generateIcsCalendar(buildPlanCalendarInputs(plan), TEST_NOW);
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(plan.blocks.length);
    expect(ics).toContain('DTSTART');
    const lastBlock = plan.blocks[plan.blocks.length - 1];
    if (lastBlock) expect(getBlockDateKey(plan, lastBlock)).toBe('2026-12-13');
    expect(lastBlock?.selected.startsAt.startsWith('2026-12-13')).toBe(true);

    const wa = decodeURIComponent(
      buildPlanWhatsAppUrl(plan, 'https://ornek.test/ankara/plan/?p=x'),
    );
    expect(wa).toContain(plan.days?.[1]?.dateLabel ?? '-');
  });

  it('an all-day market does not swallow the day or its dinner', () => {
    const sample = ankaraEvents[0];
    if (!sample) throw new Error('etkinlik verisi boş');
    const market = {
      ...sample,
      slug: 'test-pazari',
      status: 'active' as const,
      isFree: true,
      sessions: [
        {
          startsAt: '2026-12-09T12:00:00+03:00',
          endsAt: '2026-12-09T20:00:00+03:00',
          soldOut: false,
        },
      ],
    };
    const plan = buildPlan(
      { ...catalog, events: [market] },
      { ...FULL_DAY, interest: 'etkinlik' },
      TEST_NOW,
    );
    const visit = plan.blocks.find((b) => b.slotId === 'etkinlik');
    expect(visit?.selected.slug).toBe('test-pazari');
    expect((visit?.selected.endMin ?? 0) - (visit?.selected.startMin ?? 0)).toBe(120);
    expect(plan.blocks.some((b) => b.slotId === 'aksam')).toBe(true);
    expect(plan.blocks.length).toBeGreaterThanOrEqual(5);
    assertChronological(plan);
  });

  it('resolves weekend dates and picks a distinct, data-rich Sunday neighborhood', () => {
    expect(resolveWeekendDateKeys(new Date('2026-12-08T10:00:00+03:00'))).toEqual([
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(resolveWeekendDateKeys(new Date('2026-12-12T10:00:00+03:00'))[0]).toBe('2026-12-12');
    expect(resolveWeekendDateKeys(new Date('2026-12-13T10:00:00+03:00'))[0]).toBe('2026-12-19');
    const second = chooseSecondNeighborhood('kizilay', ankaraNeighborhoods, {
      ulus: 40,
      bilkent: 2,
    });
    expect(second).not.toBe('kizilay');
  });

  it('late "today" full-day request rolls over to tomorrow', () => {
    const plan = buildPlan(
      catalog,
      { ...FULL_DAY, when: 'simdi' },
      new Date('2026-12-08T22:40:00+03:00'),
    );
    expect(plan.dateKey).toBe('2026-12-09');
    expect(plan.summary).toContain('yarına');
  });

  it('supports add / remove / reorder / swap editing', () => {
    let plan = buildPlan(catalog, FULL_DAY, TEST_NOW);
    const count = plan.blocks.length;

    const added = addPlanBlock(catalog, plan, 0, 'kahve');
    if (added) {
      expect(added.blocks.length).toBe(count + 1);
      const ids = added.blocks.map((b) => b.selected.id);
      expect(new Set(ids).size).toBe(ids.length);
      plan = added;
    }
    expect(ADD_BLOCK_OPTIONS.length).toBeGreaterThan(4);

    const removed = removePlanBlock(plan, 1);
    expect(removed.blocks.length).toBe(plan.blocks.length - 1);
    expect(removed.blocks.map((b) => b.index)).toEqual(removed.blocks.map((_, i) => i));

    const movable = removed.blocks.findIndex((_, i) => canMovePlanBlock(removed, i, 1));
    expect(movable).toBeGreaterThanOrEqual(0);
    const a = removed.blocks[movable];
    const b = removed.blocks[movable + 1];
    const moved = movePlanBlock(removed, movable, 1);
    expect(moved.blocks[movable]?.selected.id).toBe(b?.selected.id);
    expect(moved.blocks[movable + 1]?.selected.id).toBe(a?.selected.id);
    // Time windows stay in chronological slots
    expect(moved.blocks[movable]?.selected.startMin).toBe(a?.selected.startMin);
    assertChronological(moved);

    const alt = moved.blocks[0]?.alternatives[3];
    if (alt) {
      const swapped = swapPlanBlock(moved, 0, alt.id);
      expect(swapped.blocks[0]?.selected.id).toBe(alt.id);
      expect(swapped.blocks[0]?.slotId).toBe(moved.blocks[0]?.slotId);
    }
  });

  it('rehydrates a weekend plan from block refs with identical stops and alternatives', () => {
    const plan = buildPlan(catalog, { ...FULL_DAY, duration: 'hafta-sonu' }, TEST_NOW);
    const restored = rehydratePlan(
      catalog,
      plan.preferences,
      plan.dateKey,
      plan.blocks.map((b) => ({
        kind: b.selected.kind,
        slug: b.selected.slug,
        startMin: b.selected.startMin,
        endMin: b.selected.endMin,
        day: b.day ?? 0,
        slot: b.slotId ?? 'serbest',
        ...(b.selected.cinemaId ? { cinemaId: b.selected.cinemaId } : {}),
      })),
    );
    expect(restored?.days).toHaveLength(2);
    expect(restored?.blocks.map((b) => [b.selected.id, b.day, b.roleLabel])).toEqual(
      plan.blocks.map((b) => [b.selected.id, b.day, b.roleLabel]),
    );
    expect(restored?.blocks.every((b) => b.alternatives.length > 0)).toBe(true);
  });

  it('stays fast with ~3000 places for a weekend plan', () => {
    const big = buildLargeCatalog(30);
    expect(big.places.length).toBeGreaterThanOrEqual(3000);
    const t0 = performance.now();
    const plan = buildPlan(big, { ...FULL_DAY, duration: 'hafta-sonu' }, TEST_NOW);
    const elapsed = performance.now() - t0;
    expect(plan.blocks.length).toBeGreaterThanOrEqual(10);
    // Makineye göre oynar; amaç yalnız kat kat yavaşlamayı yakalamak.
    expect(elapsed).toBeLessThan(4000);
    for (const b of plan.blocks) expect(b.alternatives.length).toBeGreaterThanOrEqual(6);
  });
});
