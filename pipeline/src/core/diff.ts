import { isNewEntity, type CitySlug, type EntityStatus, type Place } from '../schemas/index.js';

export interface PipelineState {
  city: CitySlug;
  updatedAt: string;
  missingStreaks: Record<string, Record<string, number>>;
  /**
   * Bir kaynağın ilk toplu içe aktarım zamanı. Bu andan önce/bu anda görülen ve yalnız o
   * kaynaktan gelen kayıtlar "YENİ" sayılmaz (ilk yükleme yeni açılış demek değildir).
   */
  bootstrapAt?: Record<string, string>;
}

export interface ChangelogEntryAdded {
  id: string;
  name: string;
  category: string;
  neighborhood: string;
  sources: string[];
}

export interface ChangelogEntryUpdated {
  id: string;
  name: string;
  changedFields: string[];
}

export interface ChangelogStatusChange {
  id: string;
  name: string;
  from: EntityStatus;
  to: EntityStatus;
  reason: string;
}

export interface ChangelogReport {
  date: string;
  generatedAt: string;
  city: CitySlug;
  summary: {
    added: number;
    updated: number;
    markedStale: number;
    markedClosed: number;
    reactivated: number;
    total: number;
  };
  added: ChangelogEntryAdded[];
  updated: ChangelogEntryUpdated[];
  statusChanged: ChangelogStatusChange[];
}

export interface ReconcileInput {
  city: CitySlug;
  previousPlaces: readonly Place[];
  mergedPlaces: readonly Place[];
  seenIdsBySource: ReadonlyMap<string, ReadonlySet<string>>;
  successfulFullSources: readonly string[];
  prevState: PipelineState;
  now: Date;
  staleMissThreshold?: number;
  closedDaysThreshold?: number;
}

export interface ReconcileResult {
  places: Place[];
  state: PipelineState;
  changelog: ChangelogReport;
}

/**
 * Synchronizes the `'yeni'` badge cleanly based on the 7-day `firstSeen` window.
 */
export function syncNewBadge(place: Place, now: Date, days = 7): Place {
  const isNew = isNewEntity(place.firstSeen, now, days);
  const hasYeni = place.badges.includes('yeni');

  if (isNew && !hasYeni) {
    if (place.badges.length >= 5) return place;
    return { ...place, badges: [...place.badges, 'yeni'] };
  }

  if (!isNew && hasYeni) {
    return { ...place, badges: place.badges.filter((b) => b !== 'yeni') };
  }

  return place;
}

/**
 * İlk toplu içe aktarımda gelen (yalnız o kaynaktan) kayıtların "yeni" rozetini kaldırır.
 */
export function stripBootstrapNewBadges(
  places: readonly Place[],
  bootstrapAt: Readonly<Record<string, string>> | undefined,
): Place[] {
  if (!bootstrapAt || Object.keys(bootstrapAt).length === 0) return [...places];
  return places.map((p) => {
    if (!p.badges.includes('yeni') || p.sources.length === 0) return p;
    const allBootstrap = p.sources.every((s) => {
      const at = bootstrapAt[s.source];
      return at !== undefined && Date.parse(p.firstSeen) <= Date.parse(at);
    });
    return allBootstrap ? { ...p, badges: p.badges.filter((b) => b !== 'yeni') } : p;
  });
}

function diffPlaceFields(prev: Place, next: Place): string[] {
  const fields: string[] = [];
  if (prev.name !== next.name) fields.push('name');
  if (prev.summary !== next.summary) fields.push('summary');
  if (prev.address !== next.address) fields.push('address');
  if (prev.openingHours !== next.openingHours) fields.push('openingHours');
  if (prev.score !== next.score) fields.push('score');
  if (prev.status !== next.status) fields.push('status');
  if (JSON.stringify(prev.links) !== JSON.stringify(next.links)) fields.push('links');
  if (JSON.stringify(prev.subcategories) !== JSON.stringify(next.subcategories)) {
    fields.push('subcategories');
  }
  if (JSON.stringify(prev.badges) !== JSON.stringify(next.badges)) fields.push('badges');
  return fields;
}

function daysBetween(olderIso: string, now: Date): number {
  const parsed = Date.parse(olderIso);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, (now.getTime() - parsed) / (24 * 60 * 60 * 1000));
}

/**
 * Enforces Ubigo's non-deletion lifecycle:
 * - Preserves all historical records (`firstSeen` immutable).
 * - Syncs 7-day `yeni` badges.
 * - Marks automated records missing for `>= 3` consecutive full runs as `stale`,
 *   and `>= 30` days missing as `closed`.
 * - Produces a structured daily changelog report.
 */
export function reconcileLifecycleAndDiff(input: ReconcileInput): ReconcileResult {
  const nowIso = input.now.toISOString();
  const staleThreshold = input.staleMissThreshold ?? 3;
  const closedDays = input.closedDaysThreshold ?? 30;

  const prevById = new Map(input.previousPlaces.map((p) => [p.id, p]));
  const nextStreaks: Record<string, Record<string, number>> = structuredClone(
    input.prevState.missingStreaks,
  );

  const added: ChangelogEntryAdded[] = [];
  const updated: ChangelogEntryUpdated[] = [];
  const statusChanged: ChangelogStatusChange[] = [];

  let markedStale = 0;
  let markedClosed = 0;
  let reactivated = 0;

  const finalPlaces: Place[] = input.mergedPlaces.map((rawPlace) => {
    let place = syncNewBadge(rawPlace, input.now);
    place = stripBootstrapNewBadges([place], input.prevState.bootstrapAt)[0] ?? place;
    const prev = prevById.get(place.id);
    const isCurated = place.verified || place.sources.some((s) => s.source === 'ubigo-curated');

    for (const srcName of input.successfulFullSources) {
      const seenSet = input.seenIdsBySource.get(srcName);
      const belongsToSource = place.sources.some((s) => s.source === srcName);
      if (!belongsToSource) continue;

      const sourceStreaks = (nextStreaks[srcName] ??= {});
      if (seenSet?.has(place.id)) {
        sourceStreaks[place.id] = 0;
        if (
          prev &&
          (prev.status === 'stale' || prev.status === 'closed') &&
          place.status === 'active'
        ) {
          reactivated += 1;
        }
      } else if (!isCurated) {
        const streak = (sourceStreaks[place.id] ?? 0) + 1;
        sourceStreaks[place.id] = streak;

        const missingDays = daysBetween(place.lastSeen, input.now);
        if (streak >= staleThreshold && missingDays >= closedDays && place.status !== 'closed') {
          place = { ...place, status: 'closed', updatedAt: nowIso };
          markedClosed += 1;
        } else if (streak >= staleThreshold && place.status === 'active') {
          place = { ...place, status: 'stale', updatedAt: nowIso };
          markedStale += 1;
        }
      }
    }

    if (!prev) {
      added.push({
        id: place.id,
        name: place.name,
        category: place.category,
        neighborhood: place.neighborhood,
        sources: place.sources.map((s) => s.source),
      });
    } else {
      if (prev.status !== place.status) {
        statusChanged.push({
          id: place.id,
          name: place.name,
          from: prev.status,
          to: place.status,
          reason:
            place.status === 'stale'
              ? `${staleThreshold}+ ardışık çekimde görülmedi`
              : place.status === 'closed'
                ? `${closedDays}+ gündür kaynakta kapalı/kayıp`
                : 'Kaynakta tekrar doğrulandı',
        });
      }

      const changedFields = diffPlaceFields(prev, place);
      if (changedFields.length > 0) {
        updated.push({
          id: place.id,
          name: place.name,
          changedFields,
        });
      }
    }

    return place;
  });

  const changelog: ChangelogReport = {
    date: nowIso.slice(0, 10),
    generatedAt: nowIso,
    city: input.city,
    summary: {
      added: added.length,
      updated: updated.length,
      markedStale,
      markedClosed,
      reactivated,
      total: finalPlaces.length,
    },
    added,
    updated,
    statusChanged,
  };

  return {
    places: stripBootstrapNewBadges(finalPlaces, input.prevState.bootstrapAt),
    state: {
      city: input.city,
      updatedAt: nowIso,
      missingStreaks: nextStreaks,
      ...(input.prevState.bootstrapAt ? { bootstrapAt: { ...input.prevState.bootstrapAt } } : {}),
    },
    changelog,
  };
}
