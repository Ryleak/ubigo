import { isNewEntity, type EntityStatus } from '../schemas/index.js';

export interface RatingSignal {
  source: string;
  value: number;
  scaleMax: number;
  count: number;
}

export interface CommunitySignals {
  /** Number of moderated & approved community suggestions (`topluluk-onerisi`), capped at 5. */
  approvedSuggestions?: number;
  /** Number of verified community confirmations (hours/location/status), capped at 5. */
  verifiedConfirmations?: number;
  /** True when the venue carries `topluluk-onerisi` or an approved `ubigo-community` source. */
  hasCommunityBadge?: boolean;
  /** Number of independent legal sources (`ubigo-curated`, `osm-overpass`, `ubigo-community`, etc.). */
  legalSourceCount?: number;
  /** True if flagged with unverified promotional spam or data-poisoning warning. */
  spamFlagged?: boolean;
  /** Days since last confirmed update; applies gentle decay past 180 days. */
  staleDays?: number;
}

export interface ScoreInput {
  ratings?: readonly RatingSignal[];
  osmCompleteness?: number;
  categoryAverage?: number;
  confidenceThreshold?: number;
  verified?: boolean;
  status?: EntityStatus;
  sourceCount?: number;
  firstSeen?: string;
  lastSeen?: string;
  curatedBaseScore?: number;
  community?: CommunitySignals;
  now?: Date;
}

/**
 * Pure Bayesian weighted score formula:
 * S = (v / (v + m)) * R + (m / (v + m)) * C
 */
export function computeBayesianAverage(
  rating: number,
  voteCount: number,
  categoryAverage = 72,
  confidenceThreshold = 50,
): number {
  const v = Math.max(0, voteCount);
  const m = Math.max(1, confidenceThreshold);
  return (v / (v + m)) * rating + (m / (v + m)) * categoryAverage;
}

/**
 * Computes a 0-100 quality/completeness rating from raw OpenStreetMap tags.
 */
export function computeOsmCompleteness(tags: Record<string, string | undefined>): number {
  let score = 52;
  if (tags['opening_hours']) score += 16;
  if (tags['website'] || tags['contact:website']) score += 10;
  if (tags['cuisine'] || tags['drink:coffee'] || tags['sport']) score += 8;
  if (tags['addr:street'] || tags['addr:full'] || tags['addr:housenumber']) score += 8;
  if (
    tags['outdoor_seating'] ||
    tags['wheelchair'] ||
    tags['internet_access'] ||
    tags['contact:instagram']
  ) {
    score += 6;
  }
  if (tags['wikidata'] || tags['wikipedia'] || tags['heritage']) score += 8;
  return Math.min(96, Math.max(40, score));
}

/**
 * Extracts legal, non-scraped community & multi-source signals from a Place record.
 */
export function extractCommunitySignalsFromPlace(
  place: {
    badges: readonly string[];
    sources: readonly { source: string }[];
    lastSeen?: string;
    updatedAt?: string;
  },
  stats: {
    approvedSuggestions?: number;
    verifiedConfirmations?: number;
    spamFlagged?: boolean;
  } = {},
  now = new Date(),
): CommunitySignals {
  const uniqueSources = new Set(place.sources.map((s) => s.source)).size;
  const hasCommunitySource = place.sources.some((s) => s.source === 'ubigo-community');
  const hasCommunityBadge = place.badges.includes('topluluk-onerisi') || hasCommunitySource;

  const refIso = place.lastSeen ?? place.updatedAt;
  let staleDays: number | undefined;
  if (refIso) {
    const parsedMs = Date.parse(refIso);
    if (!Number.isNaN(parsedMs)) {
      staleDays = Math.max(0, Math.floor((now.getTime() - parsedMs) / (24 * 60 * 60 * 1000)));
    }
  }

  return {
    ...(stats.approvedSuggestions !== undefined
      ? { approvedSuggestions: stats.approvedSuggestions }
      : hasCommunitySource
        ? { approvedSuggestions: 1 }
        : {}),
    ...(stats.verifiedConfirmations !== undefined
      ? { verifiedConfirmations: stats.verifiedConfirmations }
      : {}),
    hasCommunityBadge,
    legalSourceCount: Math.max(1, uniqueSources),
    ...(stats.spamFlagged !== undefined ? { spamFlagged: stats.spamFlagged } : {}),
    ...(staleDays !== undefined ? { staleDays } : {}),
  };
}

/**
 * Computes final 0..100 Ubigo venue score using Bayesian smoothing across multi-source ratings,
 * OSM tag richness, legal community signals, editorial verification, freshness, and staleness/spam penalties.
 */
export function computePlaceScore(input: ScoreInput): number {
  const now = input.now ?? new Date();
  const C = input.categoryAverage ?? 72;
  const m = input.confidenceThreshold ?? 50;
  const community = input.community;
  const spamFlagged = community?.spamFlagged === true;

  let totalWeight = 0;
  let weightedSum = 0;

  if (input.ratings) {
    for (const r of input.ratings) {
      if (r.scaleMax <= 0 || r.count <= 0) continue;
      const normalized = Math.min(100, Math.max(0, (r.value / r.scaleMax) * 100));
      weightedSum += normalized * r.count;
      totalWeight += r.count;
    }
  }

  if (input.osmCompleteness !== undefined) {
    const osmWeight = totalWeight > 0 ? 10 : 18;
    const clampedOsm = Math.min(100, Math.max(0, input.osmCompleteness));
    weightedSum += clampedOsm * osmWeight;
    totalWeight += osmWeight;
  }

  const approvedSuggestions = spamFlagged
    ? 0
    : Math.min(5, Math.max(0, Math.floor(community?.approvedSuggestions ?? 0)));
  const verifiedConfirmations = spamFlagged
    ? 0
    : Math.min(5, Math.max(0, Math.floor(community?.verifiedConfirmations ?? 0)));

  if (approvedSuggestions > 0 || verifiedConfirmations > 0) {
    const communityVotes = approvedSuggestions * 3 + verifiedConfirmations * 2;
    weightedSum += 86 * communityVotes;
    totalWeight += communityVotes;
  }

  const R = totalWeight > 0 ? weightedSum / totalWeight : C;
  let score = computeBayesianAverage(R, totalWeight, C, m);

  if (input.curatedBaseScore !== undefined && input.verified) {
    score = Math.max(score, input.curatedBaseScore);
  }

  if (input.verified) {
    score += 5;
  }

  const effectiveSourceCount = Math.max(input.sourceCount ?? 1, community?.legalSourceCount ?? 1);
  if (effectiveSourceCount >= 2) {
    score += 3;
  }
  if (effectiveSourceCount >= 3) {
    score += 1;
  }

  const isHealthyStatus =
    input.status !== 'stale' && input.status !== 'closed' && input.status !== 'cancelled';

  if (!spamFlagged && isHealthyStatus) {
    if (approvedSuggestions > 0 || verifiedConfirmations > 0) {
      score += Math.min(4, approvedSuggestions * 1.5 + verifiedConfirmations * 0.5);
    } else if (community?.hasCommunityBadge) {
      score += 2;
    }
  }

  const isFresh =
    (input.firstSeen ? isNewEntity(input.firstSeen, now, 7) : false) ||
    (input.lastSeen ? isNewEntity(input.lastSeen, now, 14) : false);
  if (isFresh && !spamFlagged && input.status !== 'stale' && input.status !== 'closed') {
    score += 2;
  }

  if (spamFlagged) {
    score -= 25;
  }

  if (community?.staleDays !== undefined && community.staleDays > 180 && !isFresh) {
    score -= 4;
  }

  if (input.status === 'stale') {
    score -= 15;
  } else if (input.status === 'closed' || input.status === 'cancelled') {
    score -= 40;
  }

  return Math.round(Math.min(100, Math.max(0, score)));
}
