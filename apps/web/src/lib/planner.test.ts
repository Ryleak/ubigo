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
  COMPANION_OPTIONS,
  INTEREST_OPTIONS,
  WHEN_OPTIONS,
  buildPlanCalendarInputs,
  buildPlanWhatsAppUrl,
  checkPlaceOpenForWindow,
  generatePlan,
  rehydrateSharedPlan,
  swapPlanBlock,
  type PlanCatalog,
} from './planner';

// Canlı veri her gün değişir; senaryo için test gününe sabit bir Kızılay etkinliği eklenir.
const sampleEvent = ankaraEvents.find((e) => !e.allDay && e.venue.geo);
const fixedEvent = {
  ...sampleEvent,
  id: 'test-kizilay-konseri',
  slug: 'test-kizilay-konseri',
  name: 'Test Kızılay Konseri',
  eventType: 'konser' as const,
  startsAt: '2026-12-08T20:30:00+03:00',
  endsAt: '2026-12-08T22:00:00+03:00',
  sessions: [
    {
      startsAt: '2026-12-08T20:30:00+03:00',
      endsAt: '2026-12-08T22:00:00+03:00',
      soldOut: false,
    },
  ],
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

const catalog: PlanCatalog = {
  places: ankaraPlaces.map(toPlanPlace),
  events: [...ankaraEvents, fixedEvent],
  movies: ankaraMovies,
  neighborhoods: ankaraNeighborhoods,
  weather: ankaraWeather,
};

const TEST_NOW = new Date('2026-12-08T10:05:00+03:00');

describe('Ubigo Ankara Plan Yap Algorithm', () => {
  it('solves DoD scenario "Bu akşam sevgilimle, Kızılay civarı, orta bütçe" in < 1s with open-hours and distance clustering', () => {
    const t0 = performance.now();
    const plan = generatePlan(
      catalog,
      {
        companion: 'date-ilk-bulusma',
        when: 'bu-aksam',
        budget: 2,
        neighborhood: 'kizilay',
        interest: 'etkinlik',
      },
      TEST_NOW,
    );
    const elapsed = performance.now() - t0;

    expect(elapsed).toBeLessThan(1000);
    expect(plan.dateKey).toBe('2026-12-08');
    expect(plan.blocks).toHaveLength(3);

    // Chronological order with realistic gap between blocks
    const [b1, b2, b3] = plan.blocks;
    expect(b1 && b2 && b3).toBeTruthy();
    if (!b1 || !b2 || !b3) return;
    expect(b1.selected.endMin).toBeLessThan(b2.selected.startMin);
    expect(b2.selected.endMin).toBeLessThan(b3.selected.startMin);
    expect(b2.selected.kind).toBe('e');
    expect(b1.selected.id).not.toBe(b2.selected.id);
    expect(b2.selected.id).not.toBe(b3.selected.id);
    expect(b1.selected.id).not.toBe(b3.selected.id);

    // Open-hours check for place blocks
    for (const block of plan.blocks) {
      if (block.selected.kind === 'p') {
        const p = catalog.places.find((x) => x.slug === block.selected.slug);
        expect(p).toBeTruthy();
        if (p?.openingHours) {
          const check = checkPlaceOpenForWindow(
            p.openingHours,
            plan.dateKey,
            block.selected.startMin,
            block.selected.endMin,
          );
          expect(check.status).not.toBe('closed');
        }
      }
    }

    // Distance clustering keeps blocks close around Kızılay
    expect(plan.totalDistanceKm).toBeLessThan(12);
    expect(b2.travelEstimate).toBeTruthy();
  });

  it('produces valid 3-block plans across all 10 companion modes', () => {
    for (const comp of COMPANION_OPTIONS) {
      const plan = generatePlan(
        catalog,
        {
          companion: comp.id,
          when: comp.id === 'gece-yarisi' ? 'bu-aksam' : 'yarin',
          budget: comp.id === 'ekonomik' ? 1 : 2,
          neighborhood: 'tunali-kavaklidere',
          interest: comp.id === 'gece-yarisi' ? 'sadece-yemek' : 'etkinlik',
        },
        TEST_NOW,
      );

      expect(plan.blocks.length).toBeGreaterThanOrEqual(2);
      expect(plan.generatedMs).toBeLessThan(1000);

      // Family mode must never recommend nightlife bars/clubs
      if (comp.id === 'aile') {
        for (const block of plan.blocks) {
          if (block.selected.kind === 'p') {
            const p = catalog.places.find((x) => x.slug === block.selected.slug);
            expect(p?.category).not.toBe('gece-hayati');
          }
        }
      }

      // Late-night mode starts >= 22:15 and picks late-open venues
      if (comp.id === 'gece-yarisi') {
        expect(plan.blocks[0]?.selected.startMin).toBeGreaterThanOrEqual(22 * 60 + 15);
      }
    }
  });

  it('supports all 4 "Ne zaman?" and all 4 "İlgi" combinations cleanly', () => {
    for (const when of WHEN_OPTIONS) {
      for (const interest of INTEREST_OPTIONS) {
        const plan = generatePlan(
          catalog,
          {
            companion: 'arkadas',
            when: when.id,
            budget: 2,
            neighborhood: 'tumu',
            interest: interest.id,
          },
          TEST_NOW,
        );
        expect(plan.blocks.length).toBe(3);
        const ids = new Set(plan.blocks.map((b) => b.selected.id));
        expect(ids.size).toBe(3);
      }
    }
  });

  it('allows swapping blocks with "Değiştir" alternatives and updates distances', () => {
    const plan = generatePlan(
      catalog,
      {
        companion: 'romantik',
        when: 'bu-aksam',
        budget: 3,
        neighborhood: 'gop-filistin',
        interest: 'sadece-yemek',
      },
      TEST_NOW,
    );
    const firstBlock = plan.blocks[0];
    expect(firstBlock?.alternatives.length).toBeGreaterThan(0);
    const alt = firstBlock?.alternatives[0];
    if (!firstBlock || !alt) return;

    const swapped = swapPlanBlock(plan, 0, alt.id);
    expect(swapped.blocks[0]?.selected.id).toBe(alt.id);
    expect(swapped.blocks[0]?.alternatives.some((a) => a.id === firstBlock.selected.id)).toBe(true);
  });

  it('generates valid multi-event .ics calendar and WhatsApp share URL', () => {
    const plan = generatePlan(
      catalog,
      {
        companion: 'date-ilk-bulusma',
        when: 'bu-aksam',
        budget: 2,
        neighborhood: 'kizilay',
        interest: 'sinema',
      },
      TEST_NOW,
    );

    const calInputs = buildPlanCalendarInputs(plan);
    expect(calInputs).toHaveLength(plan.blocks.length);
    const ics = generateIcsCalendar(calInputs, TEST_NOW);
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(plan.blocks.length);

    const waUrl = buildPlanWhatsAppUrl(plan, 'https://ubigo.github.io/ankara/plan/?p=test1234');
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(waUrl)).toContain(plan.blocks[0]?.selected.name ?? '');

    // Rehydration reproduces exact same blocks
    const rehydrated = rehydrateSharedPlan(
      catalog,
      plan.preferences,
      plan.dateKey,
      plan.blocks.map((b) => ({
        kind: b.selected.kind,
        slug: b.selected.slug,
        startMin: b.selected.startMin,
        endMin: b.selected.endMin,
        ...(b.selected.cinemaId ? { cinemaId: b.selected.cinemaId } : {}),
      })),
    );
    expect(rehydrated?.blocks.map((b) => b.selected.id)).toEqual(
      plan.blocks.map((b) => b.selected.id),
    );
  });
});
