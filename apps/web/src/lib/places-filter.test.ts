import { describe, expect, it } from 'vitest';
import { ankaraNeighborhoods, ankaraPlaces, toExplorePlace } from './data';
import {
  DEFAULT_FILTERS,
  filterAndSortPlaces,
  filtersToSearchParams,
  parseFiltersFromSearch,
  pickRandomResult,
  resolveReferenceLocation,
} from './places-filter';

describe('places filter, URL parsing & random picker', () => {
  const places = ankaraPlaces.map(toExplorePlace);
  const neighborhoodSet = new Set(ankaraNeighborhoods.map((n) => n.slug));
  const allSubcategories = [...new Set(places.flatMap((p) => p.subcategories))];

  it('solves "Ayrancı + pide" scenario immediately with normalized search', () => {
    const filters = {
      ...DEFAULT_FILTERS,
      neighborhood: 'ayranci',
      query: 'pide',
    };
    const ref = resolveReferenceLocation(filters.neighborhood, null, ankaraNeighborhoods);
    const results = filterAndSortPlaces(
      places,
      filters,
      ref,
      new Date('2026-12-08T13:00:00+03:00'),
    );

    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0]?.place.slug).toBe('ayranci-tas-firin-pide-lahmacun');
    expect(results[0]?.openStatus.status).toBe('open');
  });

  it('filters by price level, mood tag, and openNow accurately', () => {
    const filters = {
      ...DEFAULT_FILTERS,
      priceLevels: [1 as const],
      tags: ['gizli-cevher'],
      openNow: true,
    };
    const ref = resolveReferenceLocation('tumu', null, ankaraNeighborhoods);
    const noon = new Date('2026-12-08T13:00:00+03:00');
    const results = filterAndSortPlaces(places, filters, ref, noon);

    expect(results.length).toBeGreaterThan(0);
    for (const r of results) {
      expect(r.place.priceLevel).toBe(1);
      expect(r.place.tags).toContain('gizli-cevher');
      expect(r.openStatus.status).toBe('open');
    }
  });

  it('sorts by distance ascending from GPS coordinate', () => {
    const filters = { ...DEFAULT_FILTERS, sort: 'mesafe' as const };
    const ayranciGps = { lat: 39.8978, lng: 32.8548 };
    const ref = resolveReferenceLocation('tumu', ayranciGps, ankaraNeighborhoods);
    const results = filterAndSortPlaces(places, filters, ref);

    expect(results.length).toBe(places.length);
    for (let i = 1; i < results.length; i += 1) {
      const prev = results[i - 1];
      const curr = results[i];
      if (prev && curr && Math.abs(curr.distanceKm - prev.distanceKm) > 0.01) {
        expect(curr.distanceKm).toBeGreaterThanOrEqual(prev.distanceKm);
      }
    }
  });

  it('sanitizes and allowlist-validates URL query parameters', () => {
    const parsed = parseFiltersFromSearch(
      '?semt=ayranci&q=<script>pide</script>&kategori=yemek&fiyat=1,2,9&acik=1&etiket=ekonomik,invalid&sirala=mesafe',
      neighborhoodSet,
      allSubcategories,
    );
    expect(parsed.neighborhood).toBe('ayranci');
    expect(parsed.query).toBe('scriptpide/script');
    expect(parsed.category).toBe('yemek');
    expect(parsed.priceLevels).toEqual([1, 2]);
    expect(parsed.openNow).toBe(true);
    expect(parsed.tags).toEqual(['ekonomik']);
    expect(parsed.sort).toBe('mesafe');

    const roundTrip = filtersToSearchParams({
      ...DEFAULT_FILTERS,
      neighborhood: 'ayranci',
      query: 'pide',
    });
    expect(roundTrip.toString()).toBe('q=pide&semt=ayranci');
  });

  it('picks a random place without repeating when multiple options exist', () => {
    const subset = places.slice(0, 3).map((place) => ({ place }));
    const pick = pickRandomResult(subset, subset[0]?.place.slug, () => 0);
    expect(pick?.place.slug).toBe(subset[1]?.place.slug);
    expect(pickRandomResult([], undefined)).toBeNull();
  });
});
