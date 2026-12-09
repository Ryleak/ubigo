import { describe, expect, it } from 'vitest';
import { PlaceSchema, type Place } from '../schemas/index.js';
import { reconcileLifecycleAndDiff, syncNewBadge, type PipelineState } from './diff.js';

function makeOsmPlace(id: string, overrides: Partial<Place> = {}): Place {
  return PlaceSchema.parse({
    id,
    city: 'ankara',
    kind: 'place',
    name: `Mekan ${id}`,
    slug: id,
    category: 'kahve',
    subcategories: ['Kahve'],
    summary: 'Ankara kahve noktası.',
    district: 'Çankaya',
    neighborhood: 'ayranci',
    neighborhoodLabel: 'Ayrancı',
    address: 'Ayrancı, Çankaya/Ankara',
    geo: { lat: 39.8995, lng: 32.8565 },
    priceLevel: 2,
    score: 74,
    badges: [],
    tags: [],
    verified: false,
    firstSeen: '2026-12-07T10:00:00Z',
    lastSeen: '2026-12-07T10:00:00Z',
    updatedAt: '2026-12-07T10:00:00Z',
    status: 'active',
    sources: [
      {
        source: 'osm-overpass',
        externalId: `node/${id}`,
        url: 'https://www.openstreetmap.org/node/1',
        fetchedAt: '2026-12-07T10:00:00Z',
      },
    ],
    links: {
      googleMaps: 'https://www.google.com/maps/search/?api=1&query=39.8995,32.8565',
    },
    ...overrides,
  });
}

describe('reconcileLifecycleAndDiff — YENİ badge, non-deletion & stale/closed lifecycle', () => {
  it('syncs 7-day YENİ badge and expires it cleanly after 7 days', () => {
    const place = makeOsmPlace('yeni-kafe', { firstSeen: '2026-12-01T10:00:00Z' });
    const day6 = syncNewBadge(place, new Date('2026-12-07T10:00:00Z'));
    expect(day6.badges).toContain('yeni');

    const day9 = syncNewBadge(day6, new Date('2026-12-10T10:00:00Z'));
    expect(day9.badges).not.toContain('yeni');
  });

  it('marks automated missing places stale after 3 misses and closed after 30 days without deleting', () => {
    const missingPlace = makeOsmPlace('kayip-kafe', {
      firstSeen: '2026-10-01T10:00:00Z',
      lastSeen: '2026-10-15T10:00:00Z',
      status: 'active',
    });
    const curatedPlace = makeOsmPlace('kurator-pide', {
      verified: true,
      sources: [
        {
          source: 'ubigo-curated',
          externalId: 'kurator-pide',
          url: 'https://www.google.com/maps/search/?api=1&query=39.8995,32.8565',
          fetchedAt: '2026-12-01T10:00:00Z',
        },
      ],
    });

    const seenBySource = new Map<string, ReadonlySet<string>>([['osm-overpass', new Set()]]);
    let state: PipelineState = {
      city: 'ankara',
      updatedAt: '2026-12-01T00:00:00Z',
      missingStreaks: { 'osm-overpass': { 'kayip-kafe': 2 } },
    };

    // 3rd consecutive miss (30+ days since lastSeen 2026-10-15 -> transitions directly to closed, or stale if <30 days)
    const resNear = reconcileLifecycleAndDiff({
      city: 'ankara',
      previousPlaces: [{ ...missingPlace, lastSeen: '2026-12-01T10:00:00Z' }, curatedPlace],
      mergedPlaces: [{ ...missingPlace, lastSeen: '2026-12-01T10:00:00Z' }, curatedPlace],
      seenIdsBySource: seenBySource,
      successfulFullSources: ['osm-overpass'],
      prevState: state,
      now: new Date('2026-12-08T10:00:00Z'),
    });

    const staleItem = resNear.places.find((p) => p.id === 'kayip-kafe');
    const curatedItem = resNear.places.find((p) => p.id === 'kurator-pide');
    expect(staleItem?.status).toBe('stale');
    expect(curatedItem?.status).toBe('active');
    expect(resNear.changelog.summary.markedStale).toBe(1);

    // After 30+ days missing -> transitions to closed (still preserved, never deleted)
    state = resNear.state;
    const res30Days = reconcileLifecycleAndDiff({
      city: 'ankara',
      previousPlaces: [missingPlace, curatedPlace],
      mergedPlaces: [{ ...missingPlace, status: 'stale' }, curatedPlace],
      seenIdsBySource: seenBySource,
      successfulFullSources: ['osm-overpass'],
      prevState: state,
      now: new Date('2026-12-08T10:00:00Z'),
    });

    const closedItem = res30Days.places.find((p) => p.id === 'kayip-kafe');
    expect(closedItem?.status).toBe('closed');
    expect(res30Days.places).toHaveLength(2);
    expect(res30Days.changelog.summary.markedClosed).toBe(1);
  });
});
