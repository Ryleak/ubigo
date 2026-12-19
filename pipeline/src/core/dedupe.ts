import { PlaceSchema, type Place, type SourceRef } from '../schemas/index.js';
import { haversineMeters } from './geo.js';
import { normalizeTurkish, shortHash, slugifyTurkish } from './text-tr.js';

export const DEDUPE_NAME_SIMILARITY_THRESHOLD = 0.88;
export const DEDUPE_DISTANCE_METERS_THRESHOLD = 60;
export const CONFLICT_DISTANCE_METERS_THRESHOLD = 60;
export const CONFLICT_DRIFT_METERS_THRESHOLD = 250;
/** Birebir aynı (Türkçe normalize) adlı kayıtlar bu mesafeye kadar aynı yer sayılır. */
export const EXACT_NAME_MERGE_METERS = 400;
/** Neredeyse aynı noktadaki (≤ 20 m), aynı kategorideki benzer adlı kayıtlar birleştirilir. */
export const SAME_SPOT_METERS = 20;
export const SAME_SPOT_SIMILARITY = 0.8;
/** Aynı işletme kaynağa göre lokanta, kafe ya da bar sayılabilir. */
const EATERY = new Set(['yemek', 'kahve', 'gece-hayati']);

/** Uzamsal ızgara hücre boyu (derece). ~0.0025° ≈ 280 m; 3×3 komşuluk 250 m sapma eşiğini kapsar. */
const GRID_CELL_DEG = 0.0025;

function gridKey(lat: number, lng: number): string {
  return `${Math.floor(lat / GRID_CELL_DEG)}:${Math.floor(lng / GRID_CELL_DEG)}`;
}

export type ConflictReason = 'proximity-ambiguous' | 'name-distance-drift' | 'category-mismatch';

export interface PlaceConflict {
  reason: ConflictReason;
  similarity: number;
  distanceMeters: number;
  existingId: string;
  existingName: string;
  existingCategory: string;
  incomingName: string;
  incomingCategory: string;
  incomingSources: SourceRef[];
  detectedAt: string;
}

export interface DedupeResult {
  places: Place[];
  conflicts: PlaceConflict[];
  matchedIncomingKeys: Set<string>;
  mergedCount: number;
  addedCount: number;
}

/**
 * Computes Jaro-Winkler string similarity in [0, 1].
 */
export function jaroWinkler(rawA: string, rawB: string): number {
  if (rawA === rawB) return 1;
  const lenA = rawA.length;
  const lenB = rawB.length;
  if (lenA === 0 || lenB === 0) return 0;

  const matchWindow = Math.max(0, Math.floor(Math.max(lenA, lenB) / 2) - 1);
  const matchedA = new Array<boolean>(lenA).fill(false);
  const matchedB = new Array<boolean>(lenB).fill(false);

  let matches = 0;
  for (let i = 0; i < lenA; i += 1) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, lenB);
    for (let j = start; j < end; j += 1) {
      if (matchedB[j] || rawA[i] !== rawB[j]) continue;
      matchedA[i] = true;
      matchedB[j] = true;
      matches += 1;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < lenA; i += 1) {
    if (!matchedA[i]) continue;
    while (k < lenB && !matchedB[k]) k += 1;
    if (k < lenB && rawA[i] !== rawB[k]) transpositions += 1;
    k += 1;
  }

  const jaro = (matches / lenA + matches / lenB + (matches - transpositions / 2) / matches) / 3;

  let prefix = 0;
  const maxPrefix = Math.min(4, lenA, lenB);
  for (let i = 0; i < maxPrefix; i += 1) {
    if (rawA[i] === rawB[i]) prefix += 1;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Computes Turkish-normalized Jaro-Winkler similarity between two place names.
 */
export function normalizedNameSimilarity(nameA: string, nameB: string): number {
  return jaroWinkler(normalizeTurkish(nameA), normalizeTurkish(nameB));
}

function sourceKey(ref: SourceRef): string {
  return `${ref.source}:${ref.externalId}`;
}

function mergeSources(existing: readonly SourceRef[], incoming: readonly SourceRef[]): SourceRef[] {
  const map = new Map<string, SourceRef>();
  for (const s of existing) {
    map.set(sourceKey(s), s);
  }
  for (const s of incoming) {
    const key = sourceKey(s);
    const prev = map.get(key);
    if (!prev || Date.parse(s.fetchedAt) >= Date.parse(prev.fetchedAt)) {
      map.set(key, s);
    }
  }
  return [...map.values()].slice(0, 20);
}

function mergeUniqueStrings(
  primary: readonly string[],
  secondary: readonly string[],
  limit: number,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function earliestIso(a: string, b: string): string {
  const tA = Date.parse(a);
  const tB = Date.parse(b);
  if (Number.isNaN(tA)) return b;
  if (Number.isNaN(tB)) return a;
  return tA <= tB ? a : b;
}

function latestIso(a: string, b: string): string {
  const tA = Date.parse(a);
  const tB = Date.parse(b);
  if (Number.isNaN(tA)) return b;
  if (Number.isNaN(tB)) return a;
  return tA >= tB ? a : b;
}

/** Otomatik toplayıcı kaynakları; bunların dışındaki her kaynak (editör, forum, topluluk) elle seçilmiştir. */
const AUTOMATED_SOURCES = new Set(['osm-overpass', 'foursquare']);

export function isCuratedPlace(place: Place): boolean {
  return place.verified || place.sources.some((s) => !AUTOMATED_SOURCES.has(s.source));
}

function mergePlacePair(existing: Place, incoming: Place, nowIso: string): Place {
  const existingCurated = isCuratedPlace(existing);
  const incomingCurated = isCuratedPlace(incoming);

  const mergedSources = mergeSources(existing.sources, incoming.sources);
  const incomingMaxFetched = incoming.sources.reduce(
    (acc, s) => latestIso(acc, s.fetchedAt),
    incoming.lastSeen,
  );
  const nextLastSeen = latestIso(existing.lastSeen, incomingMaxFetched);

  // Elle seçilmiş kayıt gelirse (yeni kürasyon ya da güncellenmiş kürasyon), editoryal alanlar
  // (özet, not, rozet, ruh hali, fiyat, skor) ondan alınır; otomatik kaynağın bağlantı ve
  // saat bilgisi yalnız boşlukları doldurur. Var olan kürasyon kaydının kimliği korunur.
  if (incomingCurated) {
    const keepId = existingCurated ? existing : incoming;
    const candidate: Place = {
      ...incoming,
      id: keepId.id,
      slug: keepId.slug,
      sources: mergedSources,
      firstSeen: earliestIso(existing.firstSeen, incoming.firstSeen),
      lastSeen: nextLastSeen,
      updatedAt: nowIso,
      status: incoming.status === 'closed' ? 'closed' : 'active',
      verified: incoming.verified || existing.verified,
      tags: mergeUniqueStrings(incoming.tags, existing.tags, 16) as Place['tags'],
      badges: (existingCurated
        ? mergeUniqueStrings(incoming.badges, existing.badges, 5)
        : incoming.badges) as Place['badges'],
      features: { ...existing.features, ...incoming.features },
      links: {
        ...existing.links,
        ...incoming.links,
        googleMaps: incoming.links.googleMaps,
      },
      ...(incoming.openingHours || existing.openingHours
        ? { openingHours: incoming.openingHours ?? existing.openingHours }
        : {}),
    };
    return PlaceSchema.parse(candidate);
  }

  const mergedFeatures = { ...incoming.features, ...existing.features };
  const mergedLinks = {
    googleMaps: existing.links.googleMaps,
    ...(existing.links.website || incoming.links.website
      ? { website: existing.links.website ?? incoming.links.website }
      : {}),
    ...(existing.links.instagram || incoming.links.instagram
      ? { instagram: existing.links.instagram ?? incoming.links.instagram }
      : {}),
    ...(existing.links.menu || incoming.links.menu
      ? { menu: existing.links.menu ?? incoming.links.menu }
      : {}),
  };

  const openingHours = existingCurated
    ? (existing.openingHours ?? incoming.openingHours)
    : (incoming.openingHours ?? existing.openingHours);

  const nextStatus = incoming.status === 'closed' && !existingCurated ? 'closed' : 'active';

  const mergedCandidate: Place = {
    ...existing,
    ...(existingCurated
      ? {}
      : {
          name: incoming.name,
          address:
            incoming.address.length >= existing.address.length
              ? incoming.address
              : existing.address,
          geo: incoming.geo,
          subcategories: mergeUniqueStrings(existing.subcategories, incoming.subcategories, 8),
          // Otomatik kaynak yeniden sınıflandırınca semt/özet de güncel kalsın.
          summary: incoming.summary,
          neighborhood: incoming.neighborhood,
          neighborhoodLabel: incoming.neighborhoodLabel,
          district: incoming.district,
          kind: incoming.kind,
          category: incoming.category,
          priceLevel: incoming.priceLevel,
        }),
    sources: mergedSources,
    firstSeen: earliestIso(existing.firstSeen, incoming.firstSeen),
    lastSeen: nextLastSeen,
    updatedAt: nowIso,
    status: nextStatus,
    tags: mergeUniqueStrings(existing.tags, incoming.tags, 16) as Place['tags'],
    badges: incoming.badges.includes('topluluk-onerisi')
      ? (mergeUniqueStrings(existing.badges, ['topluluk-onerisi'], 5) as Place['badges'])
      : existing.badges,
    features: mergedFeatures,
    links: mergedLinks,
    ...(openingHours ? { openingHours } : {}),
    score: existingCurated ? existing.score : Math.max(existing.score, incoming.score),
  };

  return PlaceSchema.parse(mergedCandidate);
}

function allocateUniqueSlug(
  desiredSlug: string,
  sourceSeed: string,
  usedSlugs: Set<string>,
): string {
  const base = slugifyTurkish(desiredSlug, 90);
  if (!usedSlugs.has(base)) {
    usedSlugs.add(base);
    return base;
  }

  const hash = shortHash(sourceSeed, 6);
  const candidate = `${base.slice(0, 110)}-${hash}`;
  if (!usedSlugs.has(candidate)) {
    usedSlugs.add(candidate);
    return candidate;
  }

  let idx = 2;
  while (usedSlugs.has(`${candidate}-${idx}`)) {
    idx += 1;
  }
  const unique = `${candidate}-${idx}`;
  usedSlugs.add(unique);
  return unique;
}

/**
 * Merges incoming places into the existing dataset using:
 * 1) Exact external `(source, externalId)` matching, or
 * 2) Turkish-normalized Jaro-Winkler >= 0.88 AND haversine distance <= 60 m.
 * Ambiguous pairs are recorded in `conflicts` for human review.
 */
export function dedupePlaces(
  existing: readonly Place[],
  incoming: readonly Place[],
  nowIso: string,
): DedupeResult {
  const working = existing.map((p) => structuredClone(p));
  const conflicts: PlaceConflict[] = [];
  const matchedIncomingKeys = new Set<string>();
  const usedIds = new Set<string>(working.map((p) => p.id));
  const usedSlugs = new Set<string>(working.map((p) => p.slug));

  // Kaynak kimliği dizini ve ~250 m'lik ızgara hücreleriyle uzamsal dizin: binlerce kayıtta
  // her gelen öğe yalnız komşu hücrelerdeki adaylarla karşılaştırılır (O(n²) yerine ~O(n)).
  const indexBySourceKey = new Map<string, number>();
  const grid = new Map<string, number[]>();
  const byExactName = new Map<string, number[]>();
  const indexPlace = (place: Place, idx: number): void => {
    const nameKey = normalizeTurkish(place.name);
    const named = byExactName.get(nameKey);
    if (named) {
      if (!named.includes(idx)) named.push(idx);
    } else {
      byExactName.set(nameKey, [idx]);
    }
    for (const s of place.sources) {
      indexBySourceKey.set(sourceKey(s), idx);
    }
    const key = gridKey(place.geo.lat, place.geo.lng);
    const bucket = grid.get(key);
    if (bucket) {
      if (!bucket.includes(idx)) bucket.push(idx);
    } else {
      grid.set(key, [idx]);
    }
  };
  const nearbyIndices = (lat: number, lng: number): number[] => {
    const cy = Math.floor(lat / GRID_CELL_DEG);
    const cx = Math.floor(lng / GRID_CELL_DEG);
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const bucket = grid.get(`${cy + dy}:${cx + dx}`);
        if (bucket) out.push(...bucket);
      }
    }
    return out;
  };
  working.forEach((place, idx) => indexPlace(place, idx));

  let mergedCount = 0;
  let addedCount = 0;

  for (const item of incoming) {
    // 1. Exact external source ID match
    let matchedIdx: number | undefined;
    for (const s of item.sources) {
      const idx = indexBySourceKey.get(sourceKey(s));
      if (idx !== undefined) {
        matchedIdx = idx;
        break;
      }
    }

    // 2a. Aynı (normalize) ad, ≤ 400 m: büyük alanlı yerlerde (park, anıt) ve yaklaşık
    // koordinatlı kürasyon kayıtlarında merkez noktası farkı yüzlerce metre olabilir.
    if (matchedIdx === undefined) {
      let bestDist = Infinity;
      for (const i of byExactName.get(normalizeTurkish(item.name)) ?? []) {
        const candidate = working[i];
        if (!candidate) continue;
        // Yalnız kürasyon ↔ otomatik kaynak eşleşmesinde: iki OSM şubesi (ör. aynı zincir)
        // birbirine yakın olsa da ayrı kalır.
        if (isCuratedPlace(candidate) === isCuratedPlace(item)) continue;
        const d = haversineMeters(candidate.geo, item.geo);
        if (d <= EXACT_NAME_MERGE_METERS && d < bestDist) {
          bestDist = d;
          matchedIdx = i;
        }
      }
    }

    // 2. Fuzzy name + proximity match
    if (matchedIdx === undefined) {
      let bestSim = 0;
      let bestDist = Infinity;

      for (const i of nearbyIndices(item.geo.lat, item.geo.lng)) {
        const candidate = working[i];
        if (!candidate) continue;

        const distMeters = haversineMeters(candidate.geo, item.geo);
        if (distMeters > CONFLICT_DRIFT_METERS_THRESHOLD) continue;

        const sim = normalizedNameSimilarity(candidate.name, item.name);

        const sameSpot =
          distMeters <= SAME_SPOT_METERS &&
          sim >= SAME_SPOT_SIMILARITY &&
          candidate.category === item.category;
        if (
          (sim >= DEDUPE_NAME_SIMILARITY_THRESHOLD &&
            distMeters <= DEDUPE_DISTANCE_METERS_THRESHOLD) ||
          sameSpot
        ) {
          if (sim > bestSim || (sim === bestSim && distMeters < bestDist)) {
            bestSim = sim;
            bestDist = distMeters;
            matchedIdx = i;
          }
        } else if (distMeters <= CONFLICT_DISTANCE_METERS_THRESHOLD && sim >= 0.72) {
          conflicts.push({
            reason: 'proximity-ambiguous',
            similarity: Number(sim.toFixed(3)),
            distanceMeters: Math.round(distMeters),
            existingId: candidate.id,
            existingName: candidate.name,
            existingCategory: candidate.category,
            incomingName: item.name,
            incomingCategory: item.category,
            incomingSources: item.sources,
            detectedAt: nowIso,
          });
        } else if (
          sim >= 0.9 &&
          distMeters > DEDUPE_DISTANCE_METERS_THRESHOLD &&
          distMeters <= CONFLICT_DRIFT_METERS_THRESHOLD
        ) {
          conflicts.push({
            reason: 'name-distance-drift',
            similarity: Number(sim.toFixed(3)),
            distanceMeters: Math.round(distMeters),
            existingId: candidate.id,
            existingName: candidate.name,
            existingCategory: candidate.category,
            incomingName: item.name,
            incomingCategory: item.category,
            incomingSources: item.sources,
            detectedAt: nowIso,
          });
        }
      }
    }

    if (matchedIdx !== undefined) {
      const target = working[matchedIdx];
      if (!target) continue;

      if (target.category !== item.category) {
        conflicts.push({
          reason: 'category-mismatch',
          similarity: Number(normalizedNameSimilarity(target.name, item.name).toFixed(3)),
          distanceMeters: Math.round(haversineMeters(target.geo, item.geo)),
          existingId: target.id,
          existingName: target.name,
          existingCategory: target.category,
          incomingName: item.name,
          incomingCategory: item.category,
          incomingSources: item.sources,
          detectedAt: nowIso,
        });
      }

      const mergedPlace = mergePlacePair(target, item, nowIso);
      if (mergedPlace.id !== target.id) {
        if (usedIds.has(mergedPlace.id)) {
          // Kimlik başka bir kayıtta kullanılıyorsa mevcut kimliği koru.
          mergedPlace.id = target.id;
          mergedPlace.slug = target.slug;
        } else {
          usedIds.add(mergedPlace.id);
          usedSlugs.add(mergedPlace.slug);
        }
      }
      working[matchedIdx] = mergedPlace;
      matchedIncomingKeys.add(target.id);
      mergedCount += 1;
      indexPlace(mergedPlace, matchedIdx);
      continue;
    }

    // 3. New place -> assign collision-free slug & id
    const seedKey = item.sources[0] ? sourceKey(item.sources[0]) : `${item.name}:${item.geo.lat}`;
    const slug = allocateUniqueSlug(item.slug, seedKey, usedSlugs);
    const id = usedIds.has(item.id) ? allocateUniqueSlug(item.id, seedKey, usedIds) : item.id;
    usedIds.add(id);

    const created: Place = PlaceSchema.parse({
      ...item,
      id,
      slug,
    });
    working.push(created);
    matchedIncomingKeys.add(created.id);
    addedCount += 1;
    indexPlace(created, working.length - 1);
  }

  return {
    places: absorbAutomatedTwins(working, nowIso),
    conflicts,
    matchedIncomingKeys,
    mergedCount,
    addedCount,
  };
}

/** Biri ötekinin başlangıcı olan adlar aynı yeri anlatır: "Kocatepe Coffee 1919 (7. Cadde)". */
function isNamePrefix(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long === short || long.startsWith(`${short} `);
}

/**
 * Elle doğrulanmış kayıtla aynı noktada duran eski otomatik kayıt ikinci kart olarak kalmasın:
 * kaynakları doğrulanmış kayda geçer, sonraki toplamada yeniden açılmaz.
 */
function absorbAutomatedTwins(places: readonly Place[], nowIso: string): Place[] {
  const automated = places.filter((p) => p.status === 'active' && !isCuratedPlace(p));
  const absorbed = new Set<string>();
  const out = places.map((p) => {
    if (p.status !== 'active' || !isCuratedPlace(p)) return p;
    const name = normalizeTurkish(p.name);
    let merged = p;
    for (const a of automated) {
      if (Math.abs(a.geo.lat - p.geo.lat) > 0.001 || absorbed.has(a.id)) continue;
      const other = normalizeTurkish(a.name);
      if (!isNamePrefix(name, other)) continue;
      const limit = Math.min(name.length, other.length) >= 12 ? 100 : SAME_SPOT_METERS;
      if (haversineMeters(p.geo, a.geo) > limit) continue;
      if (a.category !== p.category && !(EATERY.has(a.category) && EATERY.has(p.category)))
        continue;
      absorbed.add(a.id);
      merged = { ...merged, sources: mergeSources(merged.sources, a.sources), updatedAt: nowIso };
    }
    return merged;
  });
  return absorbed.size === 0 ? out : out.filter((p) => !absorbed.has(p.id));
}
