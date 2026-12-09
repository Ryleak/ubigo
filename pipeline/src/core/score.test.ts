import { describe, expect, it } from 'vitest';
import {
  computeBayesianAverage,
  computeOsmCompleteness,
  computePlaceScore,
  extractCommunitySignalsFromPlace,
} from './score.js';

describe('Bayesian scoring & OSM completeness', () => {
  it('computes S = (v/(v+m))R + (m/(v+m))C correctly', () => {
    // R=90, v=50, C=70, m=50 => (50/100)*90 + (50/100)*70 = 80
    expect(computeBayesianAverage(90, 50, 70, 50)).toBeCloseTo(80, 5);
    // Zero votes falls back cleanly to category average C
    expect(computeBayesianAverage(95, 0, 72, 50)).toBeCloseTo(72, 5);
  });

  it('weights multiple rating sources, rewards verified/freshness, and penalizes stale/closed', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const verifiedFresh = computePlaceScore({
      ratings: [
        { source: 'foursquare', value: 9.0, scaleMax: 10, count: 100 },
        { source: 'curated', value: 92, scaleMax: 100, count: 20 },
      ],
      verified: true,
      sourceCount: 2,
      firstSeen: '2026-12-07T12:00:00Z',
      lastSeen: '2026-12-08T10:00:00Z',
      status: 'active',
      now,
    });

    const stale = computePlaceScore({
      ratings: [{ source: 'foursquare', value: 9.0, scaleMax: 10, count: 100 }],
      verified: false,
      sourceCount: 1,
      firstSeen: '2026-10-01T12:00:00Z',
      lastSeen: '2026-10-15T12:00:00Z',
      status: 'stale',
      now,
    });

    expect(verifiedFresh).toBeGreaterThan(stale);
    expect(verifiedFresh).toBeLessThanOrEqual(100);
    expect(stale).toBeGreaterThanOrEqual(0);
  });

  it('scores rich OSM metadata higher than sparse OSM metadata', () => {
    const sparse = computeOsmCompleteness({ name: 'Basit Kafe', amenity: 'cafe' });
    const rich = computeOsmCompleteness({
      name: 'Zengin Kafe',
      amenity: 'cafe',
      opening_hours: 'Mo-Su 08:00-23:00',
      website: 'https://kafe.example.tr',
      cuisine: 'coffee_shop',
      'addr:street': 'Tunalı Hilmi Cad.',
      outdoor_seating: 'yes',
      wikidata: 'Q12345',
    });
    expect(rich).toBeGreaterThan(sparse);
  });

  it('rewards approved community signals cleanly, caps manipulation, and penalizes spam/staleness', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const baseline = computePlaceScore({
      osmCompleteness: 72,
      verified: false,
      sourceCount: 1,
      status: 'active',
      now,
    });

    const communityBoosted = computePlaceScore({
      osmCompleteness: 72,
      verified: false,
      sourceCount: 1,
      status: 'active',
      community: {
        approvedSuggestions: 2,
        verifiedConfirmations: 1,
        hasCommunityBadge: true,
        legalSourceCount: 2,
      },
      now,
    });

    const capped5 = computePlaceScore({
      osmCompleteness: 72,
      verified: false,
      sourceCount: 1,
      status: 'active',
      community: {
        approvedSuggestions: 5,
        verifiedConfirmations: 5,
        hasCommunityBadge: true,
        legalSourceCount: 3,
      },
      now,
    });

    const inflated500 = computePlaceScore({
      osmCompleteness: 72,
      verified: false,
      sourceCount: 1,
      status: 'active',
      community: {
        approvedSuggestions: 500,
        verifiedConfirmations: 500,
        hasCommunityBadge: true,
        legalSourceCount: 3,
      },
      now,
    });

    const spamPenalized = computePlaceScore({
      osmCompleteness: 72,
      verified: false,
      sourceCount: 1,
      firstSeen: '2026-12-08T10:00:00Z',
      status: 'active',
      community: {
        approvedSuggestions: 3,
        spamFlagged: true,
      },
      now,
    });

    const agedStale = computePlaceScore({
      osmCompleteness: 72,
      verified: false,
      sourceCount: 1,
      status: 'active',
      community: { staleDays: 220 },
      now,
    });

    expect(communityBoosted).toBeGreaterThan(baseline);
    expect(capped5).toBeGreaterThanOrEqual(communityBoosted);
    expect(inflated500).toBe(capped5);
    expect(spamPenalized).toBeLessThan(baseline);
    expect(agedStale).toBeLessThan(baseline);

    const extracted = extractCommunitySignalsFromPlace(
      {
        badges: ['topluluk-onerisi'],
        sources: [
          { source: 'ubigo-curated' },
          { source: 'osm-overpass' },
          { source: 'ubigo-community' },
        ],
        lastSeen: '2026-12-07T12:00:00Z',
      },
      {},
      now,
    );
    expect(extracted.hasCommunityBadge).toBe(true);
    expect(extracted.legalSourceCount).toBe(3);
    expect(extracted.approvedSuggestions).toBe(1);
    expect(extracted.staleDays).toBe(1);
  });
});
