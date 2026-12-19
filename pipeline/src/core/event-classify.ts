import { z } from 'zod';
import { EventTypeSchema, type EventType, type UbigoEvent } from '../schemas/event.js';
import type { MoodTag } from '../schemas/common.js';
import { normalizeTurkish } from './text-tr.js';

/**
 * Adından türü anlaşılamayan etkinlikler ve tek tür program yapan mekanlar için el listesi
 * (`data/<şehir>/events/type-overrides.json`). `match` tam ad, sonu `*` ise ad başlangıcıdır.
 */
const OverrideRuleSchema = z.strictObject({
  match: z.string().min(2).max(120),
  type: EventTypeSchema,
});
export const EventTypeOverridesSchema = z.strictObject({
  names: z.array(OverrideRuleSchema).max(500),
  venues: z.array(OverrideRuleSchema).max(100),
});
export type EventTypeOverrides = z.infer<typeof EventTypeOverridesSchema>;

export const NO_OVERRIDES: EventTypeOverrides = { names: [], venues: [] };

function findRule(
  rules: EventTypeOverrides['names'],
  normalizedText: string,
): EventType | undefined {
  return rules.find((r) => {
    const needle = normalizeTurkish(r.match);
    if (!needle) return false;
    if (r.match.endsWith('*')) {
      return normalizedText === needle || normalizedText.startsWith(`${needle} `);
    }
    return normalizedText === needle;
  })?.type;
}

const FAIR_RE = /\b(?:pazari|fuari|market)\b/;
const STAND_UP_RE = /\bstand ?up\b/;
const KIDS_RE = /\bcocuk(?:lar)?\b/;
const MUSICAL_RE = /\bmuzikali?\b/;
const PARTY_RE = /\b(?:parti|partisi|party|dj|clubbing|after ?party)\b/;
const CLASSICAL_RE =
  /\b(?:senfoni|filarmoni|mozart|beethoven|bach|brahms|liszt|chopin|vivaldi|quartet|coksesli koro\w*)\b/;
const POPULAR_RE = /\b(?:turku\w*|tribute|sarki|sarkilar\w*|anma konseri)\b/;

/**
 * Kaynağın kabaca "konser" dediği kaydı adına ve mekanına bakarak gerçek türüne ayırır.
 * Emin olunamayan kayıt olduğu gibi kalır.
 */
export function refineEventType(
  name: string,
  venueName: string,
  type: EventType,
  overrides: EventTypeOverrides = NO_OVERRIDES,
): EventType {
  const n = normalizeTurkish(name);
  const byName = findRule(overrides.names, n);
  if (byName) return byName;

  if (FAIR_RE.test(n)) return 'festival';
  if (STAND_UP_RE.test(n)) return 'stand-up';
  if (type === 'konser' || type === 'klasik-muzik' || type === 'opera-bale') {
    if (KIDS_RE.test(n)) return 'cocuk';
    if (type !== 'opera-bale' && MUSICAL_RE.test(n)) return 'tiyatro';
  }
  if (type === 'konser') {
    if (PARTY_RE.test(n)) return 'parti';
    if (CLASSICAL_RE.test(n)) return 'klasik-muzik';
    return findRule(overrides.venues, normalizeTurkish(venueName)) ?? type;
  }
  if (type === 'klasik-muzik' && POPULAR_RE.test(n) && !CLASSICAL_RE.test(n)) return 'konser';
  return type;
}

/** Türün getirdiği ruh hali etiketleri (saat, ücret ve ada bağlı olanlar ayrıca eklenir). */
export function eventTypeTags(type: EventType): MoodTag[] {
  switch (type) {
    case 'dans-gecesi':
      return ['dans', 'date-uygun', 'gece-acik'];
    case 'parti':
      return ['dans', 'grup-uygun', 'gece-acik'];
    case 'konser':
      return ['canli-muzik', 'date-uygun'];
    case 'klasik-muzik':
    case 'opera-bale':
      return ['canli-muzik', 'date-uygun', 'misafir-icin'];
    case 'tiyatro':
    case 'stand-up':
      return ['date-uygun', 'grup-uygun', 'yagmurlu-gun'];
    case 'sergi':
    case 'soylesi':
    case 'atolye':
      return ['tek-basina', 'yagmurlu-gun'];
    case 'cocuk':
      return ['aile-dostu'];
    default:
      return [];
  }
}

/** Türü düzeltilen etkinliğin eski türden gelen etiketleri de yenisiyle değişir. */
export function reclassifyEvent(ev: UbigoEvent, overrides: EventTypeOverrides): UbigoEvent {
  const eventType = refineEventType(ev.name, ev.venue.name, ev.eventType, overrides);
  if (eventType === ev.eventType) return ev;
  const stale = new Set<MoodTag>(eventTypeTags(ev.eventType));
  const late = ev.sessions.some((s) => Number(/T(\d{2}):/.exec(s.startsAt)?.[1] ?? 0) >= 21);
  const kept = ev.tags.filter((t) => !stale.has(t) || (t === 'gece-acik' && late));
  return {
    ...ev,
    eventType,
    tags: [...new Set([...kept, ...eventTypeTags(eventType)])].slice(0, 12),
  };
}
