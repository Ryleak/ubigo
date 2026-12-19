import { EventSchema, type EventType, type SourceRef, type UbigoEvent } from '../schemas/index.js';
import { normalizedNameSimilarity } from './dedupe.js';
import { haversineMeters } from './geo.js';
import { normalizeTurkish, shortHash, slugifyTurkish } from './text-tr.js';

export const EVENT_DEDUPE_NAME_THRESHOLD = 0.86;
export const EVENT_DEDUPE_VENUE_SIMILARITY = 0.84;
export const EVENT_DEDUPE_DISTANCE_METERS = 150;
export const EVENT_MERGE_WINDOW_DAYS = 45;

export interface EventMergeConflict {
  reason: 'venue-mismatch-same-minute' | 'type-mismatch';
  similarity: number;
  existingId: string;
  existingName: string;
  incomingName: string;
  incomingSources: SourceRef[];
  detectedAt: string;
}

export interface EventDedupeResult {
  events: UbigoEvent[];
  conflicts: EventMergeConflict[];
  matchedIncomingKeys: Set<string>;
  mergedCount: number;
  addedCount: number;
}

function sourceKey(ref: SourceRef): string {
  return `${ref.source}:${ref.externalId}`;
}

function mergeSources(existing: readonly SourceRef[], incoming: readonly SourceRef[]): SourceRef[] {
  const map = new Map<string, SourceRef>();
  for (const s of existing) map.set(sourceKey(s), s);
  for (const s of incoming) {
    const key = sourceKey(s);
    const prev = map.get(key);
    if (!prev || Date.parse(s.fetchedAt) >= Date.parse(prev.fetchedAt)) {
      map.set(key, s);
    }
  }
  const all = [...map.values()];
  if (all.length <= 20) return all;
  // Aylarca süren etkinlikte eski tarihlerin kaynak kayıtları yenileri dışarıda bırakmasın.
  return all.sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt)).slice(0, 20);
}

function mergeSessions(
  existing: UbigoEvent['sessions'],
  incoming: UbigoEvent['sessions'],
): UbigoEvent['sessions'] {
  const byKey = new Map<string, UbigoEvent['sessions'][number]>();
  const all = [...existing, ...incoming];
  // Salonu yazılmamış seans, aynı dakikadaki salonlu seansın kendisidir.
  const hallAt = new Map<string, string>();
  for (const s of all) if (s.hall) hallAt.set(s.startsAt.slice(0, 16), s.hall);
  for (const s of all) {
    const minute = s.startsAt.slice(0, 16);
    const key = `${minute}::${normalizeTurkish(s.hall ?? hallAt.get(minute) ?? '')}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, s);
    } else {
      const urls = [...new Set([...(prev.ticketUrls ?? []), ...(s.ticketUrls ?? [])])].slice(0, 8);
      const seen =
        prev.lastSeen && s.lastSeen
          ? latestIso(prev.lastSeen, s.lastSeen)
          : (prev.lastSeen ?? s.lastSeen);
      byKey.set(key, {
        startsAt: prev.startsAt,
        ...(prev.endsAt || s.endsAt ? { endsAt: prev.endsAt ?? s.endsAt } : {}),
        ...(prev.hall || s.hall ? { hall: prev.hall ?? s.hall } : {}),
        soldOut: prev.soldOut && s.soldOut,
        ...(urls.length > 0 ? { ticketUrls: urls } : {}),
        ...(seen ? { lastSeen: seen } : {}),
      });
    }
  }
  // Sınırı geçmiş seanslar doldurmasın: en geç tarihli 60 seans kalır.
  return [...byKey.values()]
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(-60);
}

/** Eski kayıtlarda seansın görülme zamanı yok; etkinliğinkiyle başlatılır. */
function stampSessions(ev: UbigoEvent): UbigoEvent['sessions'] {
  return ev.sessions.map((s) => (s.lastSeen ? s : { ...s, lastSeen: ev.lastSeen }));
}

/** Yalnız geçmiş tarihlere ait biletler düşer; hiçbir seansa bağlı olmayan bilet kalır. */
function dropPastTickets(
  tickets: UbigoEvent['tickets'],
  sessions: UbigoEvent['sessions'],
  nowMs: number,
): UbigoEvent['tickets'] {
  const past = new Set<string>();
  const upcoming = new Set<string>();
  for (const s of sessions) {
    const target = Date.parse(s.endsAt ?? s.startsAt) < nowMs ? past : upcoming;
    for (const url of s.ticketUrls ?? []) target.add(url);
  }
  const kept = tickets.filter((t) => upcoming.has(t.url) || !past.has(t.url));
  return kept.length > 0 ? kept : tickets;
}

function mergeTickets(
  existing: UbigoEvent['tickets'],
  incoming: UbigoEvent['tickets'],
): UbigoEvent['tickets'] {
  const byKey = new Map<string, UbigoEvent['tickets'][number]>();
  for (const t of [...existing, ...incoming]) {
    const key = `${normalizeTurkish(t.provider)}::${t.url}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, t);
    } else {
      const pMin =
        prev.priceMin !== undefined && t.priceMin !== undefined
          ? Math.min(prev.priceMin, t.priceMin)
          : (prev.priceMin ?? t.priceMin);
      const pMax =
        prev.priceMax !== undefined && t.priceMax !== undefined
          ? Math.max(prev.priceMax, t.priceMax)
          : (prev.priceMax ?? t.priceMax);
      byKey.set(key, {
        provider: prev.provider,
        url: prev.url,
        ...(pMin !== undefined ? { priceMin: pMin } : {}),
        ...(pMax !== undefined ? { priceMax: pMax } : {}),
        soldOut: prev.soldOut && t.soldOut,
        ...(prev.lowStock || t.lowStock ? { lowStock: true } : {}),
      });
    }
  }
  return [...byKey.values()];
}

function earliestIso(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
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

function sameVenue(a: UbigoEvent['venue'], b: UbigoEvent['venue']): boolean {
  if (a.placeId && b.placeId && a.placeId === b.placeId) return true;
  if (normalizedNameSimilarity(a.name, b.name) >= EVENT_DEDUPE_VENUE_SIMILARITY) return true;
  if (a.geo && b.geo && haversineMeters(a.geo, b.geo) <= EVENT_DEDUPE_DISTANCE_METERS) {
    return true;
  }
  return false;
}

/**
 * Aynı kaynak kendi etkinlik ve salon adlarını hep aynı yazar; küçük fark başka etkinlik ya da başka
 * şube demektir (ör. IF Tunus / IF Tepe Prime, "90'lar" / "2000'ler" partisi).
 */
const SAME_SOURCE_NAME_THRESHOLD = 0.97;

function sharesSource(a: UbigoEvent, b: UbigoEvent): boolean {
  return a.sources.some((x) => b.sources.some((y) => x.source === y.source));
}

function sameVenueSpelling(a: UbigoEvent['venue'], b: UbigoEvent['venue']): boolean {
  if (a.placeId && b.placeId) return a.placeId === b.placeId;
  return normalizeTurkish(a.name) === normalizeTurkish(b.name);
}

function withinSessionMergeWindow(a: UbigoEvent, b: UbigoEvent): boolean {
  const maxMs = EVENT_MERGE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  for (const sa of a.sessions) {
    const tA = Date.parse(sa.startsAt);
    for (const sb of b.sessions) {
      const tB = Date.parse(sb.startsAt);
      if (!Number.isNaN(tA) && !Number.isNaN(tB) && Math.abs(tA - tB) <= maxMs) {
        return true;
      }
    }
  }
  return false;
}

function compatibleEventType(a: EventType, b: EventType): boolean {
  if (a === b) return true;
  const musicPair = new Set<EventType>(['konser', 'klasik-muzik', 'festival', 'parti']);
  if (musicPair.has(a) && musicPair.has(b)) return true;
  const stagePair = new Set<EventType>(['tiyatro', 'opera-bale', 'stand-up', 'cocuk']);
  if (stagePair.has(a) && stagePair.has(b)) return true;
  return false;
}

function mergeEventPair(existing: UbigoEvent, incoming: UbigoEvent, nowIso: string): UbigoEvent {
  // Gün boyu (saatsiz) kayıt, aynı etkinliğin saatli kaydıyla birleşince saatli seanslar esas alınır;
  // ikisi de gün boyuysa öyle kalır.
  const timedOnly = Boolean(existing.allDay) !== Boolean(incoming.allDay);
  const allDay = Boolean(existing.allDay) && Boolean(incoming.allDay);
  const sessions = timedOnly
    ? stampSessions(existing.allDay ? incoming : existing)
    : mergeSessions(stampSessions(existing), stampSessions(incoming));
  const tickets = dropPastTickets(
    mergeTickets(existing.tickets, incoming.tickets),
    sessions,
    Date.parse(nowIso),
  ).slice(0, 24);
  const sources = mergeSources(existing.sources, incoming.sources);

  const nowMs = Date.parse(nowIso);
  const upcomingSession =
    sessions.find((s) => Date.parse(s.endsAt ?? s.startsAt) >= nowMs) ?? sessions[0];
  const lastSession = sessions[sessions.length - 1];

  const allPriceMins = [
    existing.priceMin,
    incoming.priceMin,
    ...tickets.map((t) => t.priceMin),
  ].filter((n): n is number => n !== undefined && Number.isFinite(n));
  const allPriceMaxs = [
    existing.priceMax,
    incoming.priceMax,
    ...tickets.map((t) => t.priceMax),
  ].filter((n): n is number => n !== undefined && Number.isFinite(n));

  const priceMin = allPriceMins.length > 0 ? Math.min(...allPriceMins) : undefined;
  const priceMax = allPriceMaxs.length > 0 ? Math.max(...allPriceMaxs) : priceMin;
  const isFree =
    existing.isFree ||
    incoming.isFree ||
    (priceMin === 0 && (priceMax === undefined || priceMax === 0));

  const lowStock =
    Boolean(existing.lowStock || incoming.lowStock || tickets.some((t) => t.lowStock)) || undefined;

  const summary =
    existing.summary && existing.summary.length >= (incoming.summary?.length ?? 0)
      ? existing.summary
      : (incoming.summary ?? existing.summary);

  const tags = [...new Set([...existing.tags, ...incoming.tags])].slice(0, 16);
  const venue = {
    name: existing.venue.name,
    ...(existing.venue.placeId || incoming.venue.placeId
      ? { placeId: existing.venue.placeId ?? incoming.venue.placeId }
      : {}),
    district: existing.venue.district,
    ...(existing.venue.neighborhood || incoming.venue.neighborhood
      ? { neighborhood: existing.venue.neighborhood ?? incoming.venue.neighborhood }
      : {}),
    ...(existing.venue.geo || incoming.venue.geo
      ? { geo: existing.venue.geo ?? incoming.venue.geo }
      : {}),
  };

  const announcedAt = earliestIso(existing.announcedAt, incoming.announcedAt);
  const firstSeen = earliestIso(existing.firstSeen, incoming.firstSeen) ?? existing.firstSeen;
  const lastSeen = latestIso(existing.lastSeen, incoming.lastSeen);
  const endsAt = timedOnly
    ? lastSession?.endsAt
    : (lastSession?.endsAt ?? existing.endsAt ?? incoming.endsAt);

  const existingRest: Partial<UbigoEvent> = { ...existing };
  delete existingRest.allDay;
  delete existingRest.endsAt;
  return EventSchema.parse({
    ...existingRest,
    ...(allDay ? { allDay: true } : {}),
    ...(summary ? { summary } : {}),
    startsAt: upcomingSession?.startsAt ?? existing.startsAt,
    ...(endsAt ? { endsAt } : {}),
    ...(announcedAt ? { announcedAt } : {}),
    sessions,
    venue,
    isFree,
    ...(priceMin !== undefined ? { priceMin } : {}),
    ...(priceMax !== undefined ? { priceMax } : {}),
    ...(lowStock ? { lowStock } : {}),
    tickets,
    sources,
    tags,
    firstSeen,
    lastSeen,
    updatedAt: nowIso,
    status:
      incoming.status === 'cancelled' && existing.sources.length === 1
        ? 'cancelled'
        : existing.status,
  });
}

/**
 * Aynı ad, aynı mekân ve aynı dakika tek etkinliktir; iki kaynak türünü farklı yazsa da
 * (ör. Devlet Tiyatroları "tiyatro", CSO Ada "klasik müzik") ilk kayıtta birleşir.
 */
function mergeTwins(events: readonly UbigoEvent[], nowIso: string): UbigoEvent[] {
  const out: UbigoEvent[] = [];
  for (const ev of events) {
    const name = normalizeTurkish(ev.name);
    const starts = new Set(ev.sessions.map((s) => Date.parse(s.startsAt)));
    const i = out.findIndex(
      (o) =>
        normalizeTurkish(o.name) === name &&
        Boolean(o.allDay) === Boolean(ev.allDay) &&
        (sharesSource(o, ev) ? sameVenueSpelling : sameVenue)(o.venue, ev.venue) &&
        o.sessions.some((s) => starts.has(Date.parse(s.startsAt))),
    );
    const twin = out[i];
    if (twin) out[i] = mergeEventPair(twin, ev, nowIso);
    else out.push(ev);
  }
  return out;
}

function makeStableEventId(ev: UbigoEvent): string {
  const base = slugifyTurkish(`${ev.name}-${ev.venue.name}`, 80);
  const hash = shortHash(`${ev.city}:${ev.name}:${ev.venue.name}:${ev.startsAt.slice(0, 7)}`, 6);
  return `${base}-${hash}`;
}

/**
 * Deduplicates and merges multi-session & multi-ticketer events into unified `UbigoEvent` cards.
 */
export function dedupeEvents(
  existing: readonly UbigoEvent[],
  incoming: readonly UbigoEvent[],
  nowIso: string,
): EventDedupeResult {
  const working = existing.map((e) => EventSchema.parse(e));
  const conflicts: EventMergeConflict[] = [];
  const matchedIncomingKeys = new Set<string>();
  let mergedCount = 0;
  let addedCount = 0;

  for (const rawInc of incoming) {
    const inc = EventSchema.parse(rawInc);
    const incKeys = inc.sources.map(sourceKey);

    let matchIdx = working.findIndex((w) => w.id === inc.id);
    if (matchIdx === -1) {
      matchIdx = working.findIndex((w) => w.sources.some((s) => incKeys.includes(sourceKey(s))));
    }

    if (matchIdx === -1) {
      for (let i = 0; i < working.length; i += 1) {
        const cand = working[i];
        if (!cand) continue;
        const nameSim = normalizedNameSimilarity(cand.name, inc.name);
        const oneSource = sharesSource(cand, inc);
        if (nameSim < (oneSource ? SAME_SOURCE_NAME_THRESHOLD : EVENT_DEDUPE_NAME_THRESHOLD)) {
          continue;
        }
        if (oneSource && !sameVenueSpelling(cand.venue, inc.venue)) continue;

        if (sameVenue(cand.venue, inc.venue) && withinSessionMergeWindow(cand, inc)) {
          if (!compatibleEventType(cand.eventType, inc.eventType)) {
            conflicts.push({
              reason: 'type-mismatch',
              similarity: Number(nameSim.toFixed(3)),
              existingId: cand.id,
              existingName: cand.name,
              incomingName: inc.name,
              incomingSources: inc.sources,
              detectedAt: nowIso,
            });
            continue;
          }
          matchIdx = i;
          break;
        }

        if (
          !sameVenue(cand.venue, inc.venue) &&
          Math.abs(Date.parse(cand.startsAt) - Date.parse(inc.startsAt)) <= 60 * 60 * 1000
        ) {
          conflicts.push({
            reason: 'venue-mismatch-same-minute',
            similarity: Number(nameSim.toFixed(3)),
            existingId: cand.id,
            existingName: cand.name,
            incomingName: inc.name,
            incomingSources: inc.sources,
            detectedAt: nowIso,
          });
        }
      }
    }

    if (matchIdx >= 0) {
      const target = working[matchIdx];
      if (target) {
        working[matchIdx] = mergeEventPair(target, inc, nowIso);
        matchedIncomingKeys.add(target.id);
        mergedCount += 1;
        continue;
      }
    }

    const usedIds = new Set(working.map((w) => w.id));
    let nextId = inc.id;
    if (usedIds.has(nextId)) {
      nextId = makeStableEventId(inc);
    }
    const created: UbigoEvent = {
      ...inc,
      id: nextId,
      slug: nextId,
    };
    working.push(created);
    matchedIncomingKeys.add(created.id);
    addedCount += 1;
  }

  return {
    events: mergeTwins(working, nowIso),
    conflicts,
    matchedIncomingKeys,
    mergedCount,
    addedCount,
  };
}
