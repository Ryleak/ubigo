import { describe, expect, it } from 'vitest';
import {
  buildRouteMapsLegs,
  estimateRouteStayMin,
  summarizeRouteBudget,
  type RouteStopLike,
} from './routes';

function makeStops(count: number): RouteStopLike[] {
  return Array.from({ length: count }, (_, idx) => ({
    order: idx + 1,
    name: `Durak ${idx + 1}`,
    geo: { lat: 39.9 + idx * 0.004, lng: 32.84 + idx * 0.004 },
    stayMin: 30,
    costNote: idx % 2 === 0 ? 'Ücretsiz' : '₺₺',
  }));
}

describe('buildRouteMapsLegs', () => {
  it('returns empty array when fewer than 2 stops are provided', () => {
    expect(buildRouteMapsLegs([], 'walking')).toEqual([]);
    expect(buildRouteMapsLegs(makeStops(1), 'walking')).toEqual([]);
  });

  it('builds a single Maps leg for routes with up to 10 stops', () => {
    const legs3 = buildRouteMapsLegs(makeStops(3), 'walking');
    expect(legs3).toHaveLength(1);
    expect(legs3[0]?.partNumber).toBe(1);
    expect(legs3[0]?.totalParts).toBe(1);
    expect(legs3[0]?.label).toBe('Google Maps’te Rotayı Aç');
    expect(legs3[0]?.googleMapsUrl).toContain('https://www.google.com/maps/dir/?');
    expect(legs3[0]?.googleMapsUrl).toContain('travelmode=walking');
    expect(legs3[0]?.googleMapsUrl).toContain('waypoints=');

    const legs10 = buildRouteMapsLegs(makeStops(10), 'transit');
    expect(legs10).toHaveLength(1);
    const leg10 = legs10[0];
    if (!leg10) throw new Error('Expected single leg');
    expect(leg10.stopCount).toBe(10);
    const params = new URL(leg10.googleMapsUrl).searchParams;
    expect(params.get('waypoints')?.split('|')).toHaveLength(8);
  });

  it('splits +9 / >10 stop routes cleanly into overlapping Bölüm 1, Bölüm 2... legs', () => {
    const legs12 = buildRouteMapsLegs(makeStops(12), 'transit');
    expect(legs12).toHaveLength(2);

    const leg1 = legs12[0];
    const leg2 = legs12[1];
    if (!leg1 || !leg2) throw new Error('Expected 2 legs');

    expect(leg1.label).toBe('Bölüm 1 (Durak 1–10)');
    expect(leg1.startOrder).toBe(1);
    expect(leg1.endOrder).toBe(10);
    expect(leg1.stopCount).toBe(10);

    expect(leg2.label).toBe('Bölüm 2 (Durak 10–12)');
    expect(leg2.startOrder).toBe(10);
    expect(leg2.endOrder).toBe(12);
    expect(leg2.stopCount).toBe(3);

    // Continuity check: Leg 1 destination == Leg 2 origin
    const leg1Params = new URL(leg1.googleMapsUrl).searchParams;
    const leg2Params = new URL(leg2.googleMapsUrl).searchParams;
    expect(leg1Params.get('destination')).toBe(leg2Params.get('origin'));
    expect(leg1Params.get('travelmode')).toBe('transit');
    expect(leg2Params.get('travelmode')).toBe('transit');
    expect(leg2Params.get('waypoints')?.split('|')).toHaveLength(1);
  });

  it('splits 20 stops into 3 overlapping legs cleanly', () => {
    const legs20 = buildRouteMapsLegs(makeStops(20), 'driving');
    expect(legs20).toHaveLength(3);
    expect(legs20.map((l) => [l.startOrder, l.endOrder])).toEqual([
      [1, 10],
      [10, 19],
      [19, 20],
    ]);
    const leg3 = legs20[2];
    if (!leg3) throw new Error('Expected 3rd leg');
    expect(leg3.label).toBe('Bölüm 3 (Durak 19–20)');
    expect(new URL(leg3.googleMapsUrl).searchParams.get('waypoints')).toBeNull();
  });

  it('builds safe Apple Maps start links for each leg', () => {
    const legs = buildRouteMapsLegs(makeStops(4), 'walking');
    expect(legs[0]?.appleMapsUrl).toMatch(/^https:\/\/maps\.apple\.com\/\?ll=39\.9%2C32\.84/);
  });
});

describe('estimateRouteStayMin & summarizeRouteBudget', () => {
  it('sums stop stay durations and summarizes cost notes', () => {
    const stops = makeStops(4);
    expect(estimateRouteStayMin(stops)).toBe(120);
    expect(summarizeRouteBudget(stops)).toBe('Ücretsiz duraklar · ₺₺');
    expect(
      summarizeRouteBudget([
        { costNote: 'MüzeKart geçerli' },
        { costNote: '₺' },
        { costNote: '₺₺–₺₺₺' },
      ]),
    ).toBe('MüzeKart geçerli · ₺–₺₺₺');
  });
});
