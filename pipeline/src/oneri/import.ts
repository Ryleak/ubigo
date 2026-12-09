import { normalizedNameSimilarity } from '../core/dedupe.js';
import { shortHash, slugifyTurkish } from '../core/text-tr.js';
import {
  DaytripSchema,
  EventSchema,
  PlaceSchema,
  RouteSchema,
  type CategoryId,
  type MoodTag,
  type Place,
} from '../schemas/index.js';
import {
  OTHER_NEIGHBORHOOD,
  PLACE_CATEGORIES,
  Q,
  SUBMISSION_TYPES,
  type FormQuestion,
  type FormSpec,
  type NeighborhoodOption,
  type SubmissionType,
} from './form-spec.js';
import { moderateResponse, type ProfanityList } from './moderation.js';

export type ReviewTarget = 'places' | 'events' | 'routes' | 'daytrips';
export type ReviewStatus = 'reddedildi' | 'taslak' | 'bildirim' | 'onaylandi' | 'kapatildi';

export interface ReviewItem {
  id: string;
  gonderim: string;
  tur: SubmissionType;
  durum: ReviewStatus;
  /** Moderasyon ret nedenleri. */
  nedenler: string[];
  /** Şemanın istediği ama yanıtta olmayan alanlar: onaydan önce doldurulmalı. */
  eksikler: string[];
  /** Onayı engellemeyen notlar (olası yinelenen kayıt, şehir dışı konum…). */
  uyarilar: string[];
  hedef?: ReviewTarget;
  taslak?: Record<string, unknown>;
  ipucu?: string;
  bildirim?: { tur: string; sayfa: string; aciklama: string };
}

export interface ImportContext {
  city: string;
  spec: FormSpec;
  neighborhoods: readonly NeighborhoodOption[];
  profanity: ProfanityList;
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  existing: {
    places: readonly Pick<Place, 'id' | 'name' | 'neighborhood'>[];
    events: readonly { id: string; name: string }[];
    routes: readonly { id: string; name: string }[];
    daytrips: readonly { id: string; name: string }[];
  };
}

const TIMESTAMP_HEADERS = ['Zaman damgası', 'Timestamp', 'Zaman Damgası'];
const MAPS_HOSTS = ['google.com', 'maps.google.com', 'maps.app.goo.gl'];
const COMMUNITY_SCORE = 60;
const TZ = '+03:00';

// ---------------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------------

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Parses Google Sheets date text: `20.12.2026`, `2026-12-20`, `12/20/2026`. */
export function parseDate(raw: string): { y: number; m: number; d: number } | null {
  const value = raw.trim();
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(value);
  if (m) return { d: Number(m[1]), m: Number(m[2]), y: Number(m[3]) };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value);
  if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(value);
  if (m) return { m: Number(m[1]), d: Number(m[2]), y: Number(m[3]) };
  return null;
}

export function parseTime(raw: string): { h: number; min: number } | null {
  const m = /(\d{1,2})[:.](\d{2})/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return { h, min };
}

function toIso(
  date: { y: number; m: number; d: number },
  time = { h: 0, min: 0 },
  sec = 0,
): string {
  return `${date.y}-${pad(date.m)}-${pad(date.d)}T${pad(time.h)}:${pad(time.min)}:${pad(sec)}${TZ}`;
}

/** `20.12.2026 19:20:11` → ISO in Europe/Istanbul (fixed UTC+3). */
export function parseTimestamp(raw: string): string | null {
  const date = parseDate(raw);
  if (!date) return null;
  const time = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(raw.replace(/^\S+\s*/, ''));
  return toIso(
    date,
    time ? { h: Number(time[1]), min: Number(time[2]) } : { h: 0, min: 0 },
    time?.[3] ? Number(time[3]) : 0,
  );
}

/** Extracts coordinates from a full Google Maps link. Short links return null. */
export function geoFromMapsUrl(raw: string): { lat: number; lng: number } | null {
  const value = decodeURIComponent(raw.trim());
  const patterns = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
  ];
  for (const re of patterns) {
    const m = re.exec(value);
    if (m) return { lat: Number(Number(m[1]).toFixed(6)), lng: Number(Number(m[2]).toFixed(6)) };
  }
  return null;
}

function lines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^[\s\-•*]+/, '')
        .replace(/^\d{1,2}[.)]\s+/, '')
        .trim(),
    )
    .filter(Boolean);
}

function num(raw: string): number | undefined {
  const cleaned = raw.replace(/[^\d.,]/g, '').replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function clampInt(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n)));
}

function choiceValue(q: FormQuestion | undefined, label: string): string | undefined {
  if (!q || !label) return undefined;
  return q.choices?.find((c) => c.label === label.trim())?.value;
}

/** Checkbox answers are joined with ", "; unknown parts are the free "Diğer" text. */
function checkboxValues(
  q: FormQuestion | undefined,
  raw: string,
): { known: string[]; other: string[] } {
  const known: string[] = [];
  const other: string[] = [];
  if (!q || !raw.trim()) return { known, other };
  let rest = raw;
  // Longest labels first so labels containing other labels are matched whole
  const choices = [...(q.choices ?? [])].sort((a, b) => b.label.length - a.label.length);
  const found: { value: string; at: number }[] = [];
  for (const c of choices) {
    const at = rest.indexOf(c.label);
    if (at >= 0) {
      found.push({ value: c.value, at });
      // Keep positions stable for the remaining labels
      rest = rest.slice(0, at) + ' '.repeat(c.label.length) + rest.slice(at + c.label.length);
    }
  }
  known.push(...found.sort((x, y) => x.at - y.at).map((f) => f.value));
  for (const part of rest.split(',')) {
    const t = part.trim();
    if (t) other.push(t);
  }
  return { known, other };
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i += 1) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${shortHash(base)}`;
}

function similarName(
  name: string,
  pool: readonly { id: string; name: string }[],
): string | undefined {
  return pool.find((p) => normalizedNameSimilarity(p.name, name) >= 0.88)?.id;
}

// ---------------------------------------------------------------------------
// Draft builders
// ---------------------------------------------------------------------------

interface Answers {
  get(key: string): string;
  q(key: string): FormQuestion | undefined;
}

function sourceRef(id: string, url: string | undefined, at: string) {
  return url ? [{ source: 'ubigo-community', externalId: id, url, fetchedAt: at }] : [];
}

function baseFields(city: string, slug: string, name: string, at: string) {
  return {
    id: slug,
    city,
    name,
    slug,
    firstSeen: at,
    lastSeen: at,
    updatedAt: at,
    status: 'active',
    verified: false,
  };
}

function inBounds(ctx: ImportContext, geo: { lat: number; lng: number }): boolean {
  const b = ctx.bounds;
  return geo.lat >= b.minLat && geo.lat <= b.maxLat && geo.lng >= b.minLng && geo.lng <= b.maxLng;
}

function buildPlace(a: Answers, ctx: ImportContext, id: string, at: string, warn: string[]) {
  const name = a.get(Q.mekanAd);
  const catId = choiceValue(a.q(Q.mekanKategori), a.get(Q.mekanKategori)) as CategoryId | undefined;
  const cat = PLACE_CATEGORIES.find((c) => c.id === catId);
  const subs = cat ? checkboxValues(a.q(Q.mekanTur(cat.id)), a.get(Q.mekanTur(cat.id))) : null;
  const semtSlug = choiceValue(a.q(Q.mekanSemt), a.get(Q.mekanSemt));
  const semt = ctx.neighborhoods.find((n) => n.slug === semtSlug);
  if (semtSlug === OTHER_NEIGHBORHOOD.value) warn.push('Semt listede yok; en yakın semti seç.');

  const maps = a.get(Q.mekanHarita);
  const geo = geoFromMapsUrl(maps);
  if (geo && !inBounds(ctx, geo)) warn.push('Konum şehir sınırları dışında görünüyor.');

  const mood = checkboxValues(a.q(Q.mekanOrtam), a.get(Q.mekanOrtam)).known;
  const tags = mood.filter((m): m is MoodTag => m !== 'wifi');
  const has = (v: string) => mood.includes(v);
  const features: Record<string, boolean> = {};
  if (has('bahce-teras')) features['outdoor'] = true;
  if (has('otopark')) features['parking'] = true;
  if (has('aile-dostu')) features['kids'] = true;
  if (has('evcil-hayvan')) features['pets'] = true;
  if (has('alkollu')) features['alcohol'] = true;
  if (has('gece-acik')) features['lateNight'] = true;
  if (has('wifi')) features['wifi'] = true;
  if (has('sessiz-calisma')) features['workFriendly'] = true;

  const slug = uniqueId(slugifyTurkish(name), new Set(ctx.existing.places.map((p) => p.id)));
  const dup = ctx.existing.places.find(
    (p) =>
      normalizedNameSimilarity(p.name, name) >= 0.88 && (!semt || p.neighborhood === semt.slug),
  );
  if (dup) warn.push(`Benzer kayıt zaten var: ${dup.id}`);

  const price = choiceValue(a.q(Q.mekanFiyat), a.get(Q.mekanFiyat));
  const links: Record<string, string> = {};
  if (maps) links['googleMaps'] = maps;
  if (a.get(Q.mekanWeb)) links['website'] = a.get(Q.mekanWeb);
  if (a.get(Q.mekanInstagram)) links['instagram'] = a.get(Q.mekanInstagram);
  if (a.get(Q.mekanMenu)) links['menu'] = a.get(Q.mekanMenu);

  const draft: Record<string, unknown> = {
    ...baseFields(ctx.city, slug, name, at),
    sources: sourceRef(id, maps || links['website'], at),
    tags,
    kind: cat?.kind,
    category: cat?.id,
    subcategories: subs ? [...subs.known, ...subs.other].slice(0, 8) : [],
    summary: a.get(Q.mekanAciklama),
    district: semt?.district,
    neighborhood: semt?.slug,
    neighborhoodLabel: semt?.name,
    address: a.get(Q.mekanAdres) || undefined,
    geo: geo ?? undefined,
    priceLevel: price ? Number(price) : undefined,
    openingHours: a.get(Q.mekanSaat) || undefined,
    score: COMMUNITY_SCORE,
    badges: ['topluluk-onerisi'],
    features,
    links,
  };
  return draft;
}

function buildEvent(a: Answers, ctx: ImportContext, id: string, at: string, warn: string[]) {
  const name = a.get(Q.etkAd);
  const date = parseDate(a.get(Q.etkTarih));
  const start = parseTime(a.get(Q.etkSaat));
  const end = parseTime(a.get(Q.etkBitis));
  const startsAt = date ? toIso(date, start ?? { h: 20, min: 0 }) : undefined;
  if (date && !start) warn.push('Başlangıç saati okunamadı; 20:00 varsayıldı.');
  let endsAt: string | undefined;
  if (date && end) {
    const endDate = new Date(`${date.y}-${pad(date.m)}-${pad(date.d)}T00:00:00Z`);
    if (start && end.h * 60 + end.min <= start.h * 60 + start.min) {
      endDate.setUTCDate(endDate.getUTCDate() + 1);
    }
    endsAt = toIso(
      { y: endDate.getUTCFullYear(), m: endDate.getUTCMonth() + 1, d: endDate.getUTCDate() },
      end,
    );
  }

  const sessions: { startsAt: string; endsAt?: string; soldOut: boolean }[] = [];
  if (startsAt) sessions.push({ startsAt, ...(endsAt ? { endsAt } : {}), soldOut: false });
  for (const line of lines(a.get(Q.etkSeanslar))) {
    const d = parseDate(line);
    const t = parseTime(line.replace(/^\S+/, ''));
    if (d && t) sessions.push({ startsAt: toIso(d, t), soldOut: false });
    else warn.push(`Seans okunamadı: "${line}"`);
  }

  const semtSlug = choiceValue(a.q(Q.etkSemt), a.get(Q.etkSemt));
  const semt = ctx.neighborhoods.find((n) => n.slug === semtSlug);
  const venueName = a.get(Q.etkMekan);
  const venuePlace = ctx.existing.places.find(
    (p) => normalizedNameSimilarity(p.name, venueName) >= 0.88,
  );
  const geo = geoFromMapsUrl(a.get(Q.etkHarita));
  const isFree = choiceValue(a.q(Q.etkUcretsiz), a.get(Q.etkUcretsiz)) === 'evet';
  const priceMin = isFree ? undefined : num(a.get(Q.etkFiyatMin));
  const priceMax = isFree ? undefined : (num(a.get(Q.etkFiyatMax)) ?? priceMin);
  const ticketUrl = a.get(Q.etkBilet);
  const provider = a.get(Q.etkSatici) || hostOf(ticketUrl) || 'Resmi duyuru';

  const slugBase = slugifyTurkish(`${name}${date ? ` ${date.y}` : ''}`);
  const slug = uniqueId(slugBase, new Set(ctx.existing.events.map((e) => e.id)));
  const dup = similarName(name, ctx.existing.events);
  if (dup) warn.push(`Benzer etkinlik zaten var: ${dup}`);

  return {
    ...baseFields(ctx.city, slug, name, at),
    sources: sourceRef(id, ticketUrl, at),
    tags: isFree ? ['ekonomik'] : [],
    kind: 'event',
    eventType: choiceValue(a.q(Q.etkTur), a.get(Q.etkTur)),
    summary: a.get(Q.etkAciklama) || undefined,
    startsAt,
    endsAt,
    announcedAt: at,
    sessions,
    venue: {
      name: venueName,
      ...(venuePlace ? { placeId: venuePlace.id } : {}),
      district: semt?.district,
      ...(semt ? { neighborhood: semt.slug } : {}),
      ...(geo ? { geo } : {}),
    },
    isFree,
    ...(priceMin !== undefined ? { priceMin } : {}),
    ...(priceMax !== undefined ? { priceMax } : {}),
    currency: 'TRY',
    tickets: ticketUrl
      ? [
          {
            provider,
            url: ticketUrl,
            ...(priceMin !== undefined ? { priceMin } : {}),
            ...(priceMax !== undefined ? { priceMax } : {}),
            soldOut: false,
          },
        ]
      : [],
  } as Record<string, unknown>;
}

function buildRoute(a: Answers, ctx: ImportContext, id: string, at: string, warn: string[]) {
  const name = a.get(Q.rotaAd);
  const hours = num(a.get(Q.rotaSure));
  const stops = lines(a.get(Q.rotaDuraklar)).map((line, i) => {
    const [stopName = '', link = '', stay = '', ...tipParts] = line.split('|').map((p) => p.trim());
    const geo = geoFromMapsUrl(link);
    if (link && !geo) warn.push(`${i + 1}. durağın konumu bağlantıdan okunamadı: ${stopName}`);
    const place = ctx.existing.places.find(
      (p) => normalizedNameSimilarity(p.name, stopName) >= 0.88,
    );
    const stayMin = num(stay);
    return {
      order: i + 1,
      name: stopName,
      ...(place ? { placeId: place.id } : {}),
      geo: geo ?? undefined,
      stayMin: clampInt(stayMin ?? 30, 10, 360),
      tip: tipParts.join(' | ') || undefined,
    };
  });
  const slug = uniqueId(slugifyTurkish(name), new Set(ctx.existing.routes.map((r) => r.id)));
  const dup = similarName(name, ctx.existing.routes);
  if (dup) warn.push(`Benzer rota zaten var: ${dup}`);
  const mapsLink = a.get(Q.rotaDuraklar).match(/https:\/\/\S+/)?.[0];

  return {
    ...baseFields(ctx.city, slug, name, at),
    sources: sourceRef(id, mapsLink, at),
    tags: [],
    kind: 'route',
    subtitle: a.get(Q.rotaAciklama),
    theme: choiceValue(a.q(Q.rotaTema), a.get(Q.rotaTema)),
    durationMin: hours !== undefined ? clampInt(hours * 60, 60, 960) : undefined,
    mode: choiceValue(a.q(Q.rotaUlasim), a.get(Q.rotaUlasim)),
    bestTime: a.get(Q.rotaZaman),
    guestFriendly: choiceValue(a.q(Q.rotaMisafir), a.get(Q.rotaMisafir)) !== 'hayir',
    stops,
  } as Record<string, unknown>;
}

function buildDaytrip(a: Answers, ctx: ImportContext, id: string, at: string, warn: string[]) {
  const name = a.get(Q.gbAd);
  const maps = a.get(Q.gbHarita);
  const geo = geoFromMapsUrl(maps);
  const km = num(a.get(Q.gbKm));
  const dk = num(a.get(Q.gbDakika));
  const slug = uniqueId(slugifyTurkish(name), new Set(ctx.existing.daytrips.map((d) => d.id)));
  const dup = similarName(name, ctx.existing.daytrips);
  if (dup) warn.push(`Benzer gezi zaten var: ${dup}`);
  const links: Record<string, string> = {};
  if (maps) links['googleMaps'] = maps;
  if (a.get(Q.gbParkur)) links['trailUrl'] = a.get(Q.gbParkur);
  if (a.get(Q.gbUlasim)) links['transitUrl'] = a.get(Q.gbUlasim);

  return {
    ...baseFields(ctx.city, slug, name, at),
    sources: sourceRef(id, maps, at),
    tags: [],
    kind: 'daytrip',
    region: a.get(Q.gbBolge),
    summary: a.get(Q.gbAciklama),
    geo: geo ?? undefined,
    distanceKm: km !== undefined ? clampInt(km, 10, 350) : undefined,
    driveMin: dk !== undefined ? clampInt(dk, 15, 300) : undefined,
    bestSeasons: checkboxValues(a.q(Q.gbMevsim), a.get(Q.gbMevsim)).known,
    whatToEat: lines(a.get(Q.gbYemek)).slice(0, 6),
    whatToDo: lines(a.get(Q.gbYapilacak)).slice(0, 8),
    links,
  } as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const SCHEMAS = {
  places: PlaceSchema,
  events: EventSchema,
  routes: RouteSchema,
  daytrips: DaytripSchema,
} as const;

/** Validates a draft against the entity schema; returns missing/invalid field paths. */
export function validateDraft(
  target: ReviewTarget,
  draft: Record<string, unknown>,
): { ok: true; data: unknown } | { ok: false; missing: string[] } {
  const result = SCHEMAS[target].safeParse(draft);
  if (result.success) return { ok: true, data: result.data };
  const missing = [
    ...new Set(
      result.error.issues.map((issue) => {
        const path = issue.path.join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      }),
    ),
  ];
  return { ok: false, missing };
}

const TARGET_BY_TYPE: Record<Exclude<SubmissionType, 'bildirim'>, ReviewTarget> = {
  mekan: 'places',
  etkinlik: 'events',
  rota: 'routes',
  gunubirlik: 'daytrips',
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** Maps Google Sheets headers (question titles) to spec keys. */
function headerIndex(spec: FormSpec): Map<string, FormQuestion> {
  const map = new Map<string, FormQuestion>();
  for (const s of spec.sections) for (const q of s.questions) map.set(q.title, q);
  return map;
}

/**
 * Converts raw Google Form rows into review items: moderated, typed and drafted
 * against the target schema. Items already present in `known` (by id) are skipped.
 */
export function importResponses(
  rows: readonly Record<string, string>[],
  ctx: ImportContext,
  known: ReadonlySet<string> = new Set(),
): ReviewItem[] {
  const byTitle = headerIndex(ctx.spec);
  const typeQ = byTitle.get('Ne göndermek istiyorsun?');
  const items: ReviewItem[] = [];

  for (const row of rows) {
    const answers = new Map<string, string>();
    let stamp = '';
    for (const [header, value] of Object.entries(row)) {
      if (TIMESTAMP_HEADERS.includes(header)) {
        stamp = value;
        continue;
      }
      const q = byTitle.get(header);
      if (q && value.trim()) answers.set(q.key, value.trim());
    }

    const id = `oneri-${shortHash(`${stamp}|${JSON.stringify([...answers.entries()])}`, 8)}`;
    if (known.has(id)) continue;

    const gonderim = parseTimestamp(stamp) ?? new Date().toISOString();
    const tur = (choiceValue(typeQ, answers.get(Q.tur) ?? '') ?? '') as SubmissionType;
    if (!SUBMISSION_TYPES.includes(tur)) continue;

    const a: Answers = {
      get: (key) => answers.get(key) ?? '',
      q: (key) => [...byTitle.values()].find((q) => q.key === key),
    };

    // Moderation over every free-text answer and every link field
    const texts: string[] = [];
    const urls: { value: string; allowedHosts?: readonly string[] }[] = [];
    for (const [key, value] of answers) {
      const q = a.q(key);
      if (!q) continue;
      if (q.type === 'url') {
        const allowed =
          key.endsWith('.harita') || key === Q.rotaDuraklar
            ? MAPS_HOSTS
            : key === Q.mekanInstagram
              ? ['instagram.com']
              : key === Q.gbParkur
                ? ['komoot.com', 'wikiloc.com', 'alltrails.com']
                : key === Q.gbUlasim
                  ? ['rome2rio.com']
                  : undefined;
        urls.push({ value, ...(allowed ? { allowedHosts: allowed } : {}) });
      } else if (q.type === 'text' || q.type === 'paragraph' || q.allowOther) {
        texts.push(value);
      }
    }
    for (const link of (answers.get(Q.rotaDuraklar) ?? '').match(/https?:\/\/[^\s|]+/g) ?? []) {
      urls.push({ value: link, allowedHosts: MAPS_HOSTS });
    }
    const moderation = moderateResponse(texts, urls, ctx.profanity);
    if (!moderation.accepted) {
      // Rejected content is not stored: only the reason.
      items.push({
        id,
        gonderim,
        tur,
        durum: 'reddedildi',
        nedenler: moderation.reasons,
        eksikler: [],
        uyarilar: [],
      });
      continue;
    }

    if (tur === 'bildirim') {
      items.push({
        id,
        gonderim,
        tur,
        durum: 'bildirim',
        nedenler: [],
        eksikler: [],
        uyarilar: [],
        bildirim: {
          tur: answers.get(Q.bilTur) ?? '',
          sayfa: answers.get(Q.bilSayfa) ?? '',
          aciklama: answers.get(Q.bilAciklama) ?? '',
        },
      });
      continue;
    }

    const warn: string[] = [];
    const target = TARGET_BY_TYPE[tur];
    const draft =
      tur === 'mekan'
        ? buildPlace(a, ctx, id, gonderim, warn)
        : tur === 'etkinlik'
          ? buildEvent(a, ctx, id, gonderim, warn)
          : tur === 'rota'
            ? buildRoute(a, ctx, id, gonderim, warn)
            : buildDaytrip(a, ctx, id, gonderim, warn);
    const check = validateDraft(target, draft);
    const tip = answers.get(Q.mekanNot);

    items.push({
      id,
      gonderim,
      tur,
      durum: 'taslak',
      nedenler: [],
      eksikler: check.ok ? [] : check.missing,
      uyarilar: warn,
      hedef: target,
      taslak: JSON.parse(JSON.stringify(draft)) as Record<string, unknown>,
      ...(tip ? { ipucu: tip } : {}),
    });
  }

  return items;
}
