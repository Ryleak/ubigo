import { describe, expect, it } from 'vitest';
import rankings from '../../../../data/ankara/listeler.json';
import { parseCuisineParam } from './cuisines';
import type { EventItem } from './events';
import {
  GUIDES,
  buildGuideDescription,
  compareEvents,
  getGuidePlaces,
  isOnWeekend,
} from './guides';

const event = (startsAt: string, rest: Partial<EventItem> = {}): EventItem =>
  ({ startsAt, sessions: [{ startsAt }], ...rest }) as EventItem;

describe('rehber sayfaları', () => {
  it('adresler benzersizdir ve mekan rehberleri boş kalmaz', () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    for (const g of GUIDES) {
      expect(Boolean(g.places) !== Boolean(g.events), g.slug).toBe(true);
      if (g.places) expect(getGuidePlaces(g).length, g.slug).toBeGreaterThan(0);
    }
  });

  it('"en iyi" listesi dosyadaki sırayla ve eksiksiz görünür', () => {
    for (const r of rankings) {
      const guide = GUIDES.find((g) => g.slug === r.slug);
      expect(guide && getGuidePlaces(guide).map((p) => p.id), r.slug).toEqual(r.places);
      if (r.cuisine)
        expect(
          parseCuisineParam(r.cuisine, r.category === 'kahve' ? 'kahve' : 'yemek'),
          r.slug,
        ).toEqual([r.cuisine]);
    }
  });

  it('hafta sonunu İstanbul saatiyle ayırır', () => {
    const thursday = new Date('2026-12-10T12:00:00+03:00');
    expect(isOnWeekend(event('2026-12-12T00:30:00+03:00'), thursday)).toBe(true);
    expect(isOnWeekend(event('2026-12-13T23:30:00+03:00'), thursday)).toBe(true);
    expect(isOnWeekend(event('2026-12-11T23:30:00+03:00'), thursday)).toBe(false);
    expect(isOnWeekend(event('2026-12-19T20:00:00+03:00'), thursday)).toBe(false);
    const exhibition = event('2026-11-01T00:00:00+03:00', {
      allDay: true,
      endsAt: '2026-12-12T23:59:00+03:00',
    });
    expect(isOnWeekend(exhibition, thursday)).toBe(true);
  });

  it('süren sergiyi tarihli etkinliğin arkasına koyar', () => {
    const show = { allDay: true, startsAt: '2026-01-01T00:00:00+03:00' };
    expect(compareEvents(show, { startsAt: '2026-12-12T20:00:00+03:00' })).toBeGreaterThan(0);
  });

  it('açıklama arama sonucuna sığar', () => {
    for (const g of GUIDES) {
      const text = buildGuideDescription(g, 20, ['Örnek Mekan', 'Örnek Mekan', 'x'.repeat(200)]);
      expect(text.length, g.slug).toBeLessThanOrEqual(155);
    }
  });
});
