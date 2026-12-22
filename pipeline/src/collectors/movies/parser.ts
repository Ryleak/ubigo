import { normalizeTurkish, shortHash, slugifyTurkish } from '../../core/text-tr.js';
import {
  MovieSchema,
  type CityCinemaHall,
  type CitySlug,
  type Movie,
} from '../../schemas/index.js';
import { sanitizeHttpsUrl, sanitizeText } from '../../sanitize.js';
import { parseEventDateIso } from '../events/parser.js';
import {
  DISALLOWED_CINEMA_HOSTS,
  computeIsNewThisWeek,
  resolveAnkaraCinemaHall,
} from './configs.js';

export interface MovieParserContext {
  city: CitySlug;
  sourceName: string;
  sourceUrl: string;
  allowedHosts: readonly string[];
  disallowedPathPrefixes?: readonly string[];
  isIndependentDefault: boolean;
  fetchedAtIso: string;
  now: Date;
  cinemaHalls?: readonly CityCinemaHall[];
  /** Sayfa biçimi; varsayılan JSON-LD + `data-movie` HTML kartları. */
  format?: 'jsonld' | 'next-seances' | 'kult-takvim';
  /** Şehirde seansı olmayan filmleri atar. */
  requireCityShowtimes?: boolean;
  /** Kaynak özet metnini saklar (yalnızca lisansı uygun kaynaklar). */
  keepOverview?: boolean;
}

export interface RawShowtimeCandidate {
  cinemaName: string;
  cityHint?: string | undefined;
  startsAtRaw: string;
  formatRaw?: string | undefined;
  languageRaw?: string | undefined;
  ticketUrl?: string | undefined;
}

export interface RawMovieCandidate {
  externalId?: string | undefined;
  tmdbId?: number | undefined;
  title: string;
  originalTitle?: string | undefined;
  releaseDateTR?: string | undefined;
  genres?: string[] | undefined;
  runtimeMin?: number | undefined;
  posterUrl?: string | undefined;
  tmdbRating?: number | undefined;
  overview?: string | undefined;
  isIndependent?: boolean | undefined;
  url?: string | undefined;
  showtimes: RawShowtimeCandidate[];
}

export interface MovieParseOutcome {
  movies: Movie[];
  rawCount: number;
  skippedCount: number;
  warnings: string[];
}

const KNOWN_CITIES = [
  'ankara',
  'istanbul',
  'izmir',
  'bursa',
  'antalya',
  'adana',
  'eskisehir',
  'konya',
  'mersin',
  'trabzon',
] as const;

function resolveCityCinemaHall(
  rawCinemaName: string,
  cinemaHalls: readonly CityCinemaHall[] | undefined,
): { cinemaId: string; name: string; isIndependent: boolean } | null {
  const norm = normalizeTurkish(rawCinemaName);
  if (!norm) return null;
  if (cinemaHalls && cinemaHalls.length > 0) {
    for (const hall of cinemaHalls) {
      const hNorm = normalizeTurkish(hall.name);
      if (norm === hNorm || norm === normalizeTurkish(hall.cinemaId) || norm.includes(hNorm)) {
        return hall;
      }
    }
  }
  return resolveAnkaraCinemaHall(rawCinemaName);
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function getString(rec: Record<string, unknown> | null, key: string): string | undefined {
  const val = rec?.[key];
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

function extractScriptJsonPayloads(html: string, openTagRe: RegExp): unknown[] {
  const results: unknown[] = [];
  for (const match of html.matchAll(openTagRe)) {
    const startIdx = (match.index ?? 0) + match[0].length;
    const closeRe = /<\/script>/gi;
    closeRe.lastIndex = startIdx;
    let closeMatch = closeRe.exec(html);
    while (closeMatch !== null) {
      const body = html
        .slice(startIdx, closeMatch.index)
        .trim()
        .replace(/^<!--/, '')
        .replace(/-->$/, '')
        .trim();
      if (!body) break;
      try {
        results.push(JSON.parse(body) as unknown);
        break;
      } catch {
        closeMatch = closeRe.exec(html);
      }
    }
  }
  return results;
}

/** `PT157M` / `PT2H5M` biçimindeki ISO 8601 süreyi dakikaya çevirir. */
export function parseIsoDurationMinutes(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const m = /^PT(?:(\d{1,2})H)?(?:(\d{1,3})M)?$/i.exec(raw.trim());
  if (!m || (!m[1] && !m[2])) return undefined;
  const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  return total > 0 && total <= 600 ? total : undefined;
}

/** Herhangi bir ISO zaman damgasını `+03:00` (Europe/Istanbul, DST yok) biçimine çevirir. */
export function toIstanbulIso(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const local = new Date(ms + 3 * 60 * 60 * 1000).toISOString().slice(0, 19);
  return `${local}+03:00`;
}

/** "110 dk" biçimindeki süreyi dakikaya çevirir. */
function parseDkMinutes(raw: string | undefined): number | undefined {
  const m = raw ? /(\d{1,3})\s*dk/i.exec(raw) : null;
  const total = m?.[1] ? Number(m[1]) : NaN;
  return Number.isFinite(total) && total > 0 && total <= 600 ? total : undefined;
}

function collectJsonLdIds(node: unknown, index: Map<string, Record<string, unknown>>): void {
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdIds(item, index);
    return;
  }
  const rec = asRecord(node);
  if (!rec) return;
  const id = getString(rec, '@id');
  if (id && getString(rec, 'name')) index.set(id, rec);
  if (Array.isArray(rec['@graph'])) collectJsonLdIds(rec['@graph'], index);
}

function parseCinemaFormat(raw: string | undefined): Movie['showtimes'][number]['format'] {
  const norm = normalizeTurkish(raw ?? '');
  if (norm.includes('imax')) return 'IMAX';
  if (norm.includes('4dx')) return '4DX';
  if (norm.includes('gold')) return 'Gold';
  if (norm.includes('3d')) return '3D';
  return '2D';
}

function parseCinemaLanguage(raw: string | undefined): Movie['showtimes'][number]['language'] {
  const norm = normalizeTurkish(raw ?? '');
  if (norm.includes('dublaj')) return 'TR-Dublaj';
  if (norm.includes('altyazi')) return 'TR-Altyazi';
  // "Türkçe" tek başına: yerli film, orijinal dilinde.
  if (norm === 'turkce' || norm === 'tr') return 'Orijinal';
  if (norm.includes('orijinal') || norm.includes('eng') || norm.includes('original'))
    return 'Orijinal';
  return 'TR-Altyazi';
}

function resolveMovieUrl(
  rawUrl: string | undefined,
  ctx: MovieParserContext,
): { url: string; disallowed: boolean } | null {
  if (!rawUrl) return { url: ctx.sourceUrl, disallowed: false };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { url: ctx.sourceUrl, disallowed: false };
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return null;

  let resolved = trimmed;
  if (trimmed.startsWith('/')) {
    try {
      const origin = new URL(ctx.sourceUrl).origin;
      resolved = `${origin}${trimmed}`;
    } catch {
      return null;
    }
  }

  let parsedHost = '';
  try {
    parsedHost = new URL(resolved).hostname.toLowerCase();
  } catch {
    return null;
  }

  if (DISALLOWED_CINEMA_HOSTS.some((b) => parsedHost === b || parsedHost.endsWith(`.${b}`))) {
    return { url: resolved, disallowed: true };
  }

  const safe = sanitizeHttpsUrl(resolved, ctx.allowedHosts);
  if (!safe) return null;

  if (ctx.disallowedPathPrefixes && ctx.disallowedPathPrefixes.length > 0) {
    const pathname = new URL(safe).pathname.toLowerCase();
    if (ctx.disallowedPathPrefixes.some((p) => pathname.startsWith(p.toLowerCase()))) {
      return { url: safe, disallowed: true };
    }
  }
  return { url: safe, disallowed: false };
}

function parseJsonLdMovieNode(
  node: unknown,
  out: RawMovieCandidate[],
  idIndex: ReadonlyMap<string, Record<string, unknown>> = new Map(),
): void {
  if (Array.isArray(node)) {
    for (const item of node) parseJsonLdMovieNode(item, out, idIndex);
    return;
  }
  const rec = asRecord(node);
  if (!rec) return;

  if (Array.isArray(rec['@graph'])) {
    parseJsonLdMovieNode(rec['@graph'], out, idIndex);
  }
  // WebPage > mainEntity > ItemList (ör. Paribu Cineverse vizyon listesi)
  if (rec['mainEntity'] && typeof rec['mainEntity'] === 'object') {
    parseJsonLdMovieNode(rec['mainEntity'], out, idIndex);
  }

  const rawType = rec['@type'];
  const types = Array.isArray(rawType)
    ? rawType.map(String)
    : typeof rawType === 'string'
      ? [rawType]
      : [];

  if (types.some((t) => t.toLowerCase() === 'itemlist') && Array.isArray(rec['itemListElement'])) {
    for (const el of rec['itemListElement']) {
      const elRec = asRecord(el);
      parseJsonLdMovieNode(elRec?.['item'] ?? el, out, idIndex);
    }
    return;
  }

  const isScreening = types.some((t) => t.toLowerCase().includes('screeningevent'));
  const isMovie = types.some((t) => t.toLowerCase() === 'movie');
  if (!isMovie && !isScreening) return;

  if (isScreening) {
    const rawWork = asRecord(rec['workPresented']);
    const workRef = getString(rawWork, '@id');
    // `workPresented` yalnızca `@id` referansı olabilir (aynı sayfadaki Movie düğümü).
    const work = getString(rawWork, 'name')
      ? rawWork
      : workRef
        ? (idIndex.get(workRef) ?? rawWork)
        : rawWork;
    const title = getString(work, 'name') ?? getString(rec, 'name');
    const startDate = getString(rec, 'startDate');
    const loc = asRecord(rec['location']);
    const addr = asRecord(loc?.['address']);
    const cinemaName = getString(loc, 'name');
    if (!title || !startDate || !cinemaName) return;

    const cityHint = getString(addr, 'addressLocality') ?? getString(addr, 'addressRegion');
    const url = getString(rec, 'url') ?? getString(work, 'url');
    const offerUrl = getString(asRecord(rec['offers']), 'url');
    const workRuntime = parseIsoDurationMinutes(getString(work, 'duration'));
    const tmdbRaw = getString(work, 'sameAs') ?? getString(rec, 'sameAs');
    const tmdbMatch = tmdbRaw ? /themoviedb\.org\/movie\/(\d+)/.exec(tmdbRaw) : null;
    const tmdbId = tmdbMatch?.[1] ? Number(tmdbMatch[1]) : undefined;
    const genres = Array.isArray(work?.['genre'])
      ? work['genre'].map(String)
      : typeof work?.['genre'] === 'string'
        ? [work['genre']]
        : undefined;

    out.push({
      ...(getString(work, 'identifier') ? { externalId: getString(work, 'identifier') } : {}),
      ...(tmdbId ? { tmdbId } : {}),
      title,
      ...(getString(work, 'alternateName')
        ? { originalTitle: getString(work, 'alternateName') }
        : {}),
      ...(getString(work, 'datePublished')
        ? { releaseDateTR: getString(work, 'datePublished') }
        : {}),
      ...(genres ? { genres } : {}),
      ...(workRuntime ? { runtimeMin: workRuntime } : {}),
      ...(getString(work, 'description') ? { overview: getString(work, 'description') } : {}),
      ...(getString(work, 'image') ? { posterUrl: getString(work, 'image') } : {}),
      ...(url ? { url } : {}),
      showtimes: [
        {
          cinemaName,
          ...(cityHint ? { cityHint } : {}),
          startsAtRaw: startDate,
          ...(getString(rec, 'videoFormat') ? { formatRaw: getString(rec, 'videoFormat') } : {}),
          ...(getString(rec, 'inLanguage') ? { languageRaw: getString(rec, 'inLanguage') } : {}),
          ...(offerUrl || url ? { ticketUrl: offerUrl ?? url } : {}),
        },
      ],
    });
    return;
  }

  // @type: Movie with subEvent/publication screening events
  const title = getString(rec, 'name');
  if (!title) return;

  const sameAs = getString(rec, 'sameAs');
  const tmdbMatch = sameAs ? /themoviedb\.org\/movie\/(\d+)/.exec(sameAs) : null;
  const tmdbId = tmdbMatch?.[1] ? Number(tmdbMatch[1]) : undefined;
  const genres = Array.isArray(rec['genre'])
    ? rec['genre'].map(String)
    : typeof rec['genre'] === 'string'
      ? [rec['genre']]
      : [];

  const subEvents = Array.isArray(rec['events'])
    ? rec['events']
    : Array.isArray(rec['subEvent'])
      ? rec['subEvent']
      : [];
  const showtimes: RawShowtimeCandidate[] = [];
  for (const sub of subEvents) {
    const subRec = asRecord(sub);
    const start = getString(subRec, 'startDate');
    const loc = asRecord(subRec?.['location']);
    const addr = asRecord(loc?.['address']);
    const cinemaName = getString(loc, 'name');
    if (!start || !cinemaName) continue;
    const cityHint = getString(addr, 'addressLocality') ?? getString(addr, 'addressRegion');
    const ticketUrl = getString(subRec, 'url');
    showtimes.push({
      cinemaName,
      ...(cityHint ? { cityHint } : {}),
      startsAtRaw: start,
      ...(getString(subRec, 'videoFormat') ? { formatRaw: getString(subRec, 'videoFormat') } : {}),
      ...(getString(subRec, 'inLanguage') ? { languageRaw: getString(subRec, 'inLanguage') } : {}),
      ...(ticketUrl ? { ticketUrl } : {}),
    });
  }

  out.push({
    ...(getString(rec, 'identifier') ? { externalId: getString(rec, 'identifier') } : {}),
    ...(tmdbId ? { tmdbId } : {}),
    title,
    ...(getString(rec, 'alternateName') ? { originalTitle: getString(rec, 'alternateName') } : {}),
    ...(getString(rec, 'datePublished') ? { releaseDateTR: getString(rec, 'datePublished') } : {}),
    ...(genres.length > 0 ? { genres } : {}),
    ...(parseIsoDurationMinutes(getString(rec, 'duration'))
      ? { runtimeMin: parseIsoDurationMinutes(getString(rec, 'duration')) }
      : {}),
    ...(getString(rec, 'description') ? { overview: getString(rec, 'description') } : {}),
    ...(getString(rec, 'image') ? { posterUrl: getString(rec, 'image') } : {}),
    ...(getString(rec, 'url') ? { url: getString(rec, 'url') } : {}),
    showtimes,
  });
}

function readAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(attrs);
  return (m?.[1] ?? m?.[2])?.trim();
}

function extractHtmlMovieCards(html: string): RawMovieCandidate[] {
  const candidates: RawMovieCandidate[] = [];
  const articleRe = /<article\b([^>]*\bdata-movie\b[^>]*)>([\s\S]*?)<\/article>/gi;

  for (const match of html.matchAll(articleRe)) {
    const attrs = match[1] ?? '';
    const block = match[2] ?? '';
    const externalId = readAttr(attrs, 'data-movie-id');
    const tmdbAttr = readAttr(attrs, 'data-tmdb-id');
    const tmdbId = tmdbAttr && /^\d+$/.test(tmdbAttr) ? Number(tmdbAttr) : undefined;
    const cityAttr = readAttr(attrs, 'data-city');
    const releaseAttr = readAttr(attrs, 'data-release');
    const runtimeAttr = readAttr(attrs, 'data-runtime');
    const runtimeMin = runtimeAttr && /^\d+$/.test(runtimeAttr) ? Number(runtimeAttr) : undefined;
    const indieAttr = readAttr(attrs, 'data-independent');

    const titleMatch =
      /<h[1-6]\b[^>]*class=["'][^"']*movie-title[^"']*["'][^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(block);
    const title = titleMatch?.[1]?.trim() ?? '';
    if (!title) continue;

    const origMatch =
      /class=["'][^"']*movie-original-title[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i.exec(block);
    const genresMatch = /class=["'][^"']*movie-genres[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i.exec(
      block,
    );
    const overviewMatch = /class=["'][^"']*movie-overview[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i.exec(
      block,
    );
    const posterAttr = readAttr(attrs, 'data-poster');
    const linkMatch = /<a\b[^>]*href=["']([^"']+)["'][^>]*>/i.exec(block);

    const showtimes: RawShowtimeCandidate[] = [];
    const showRe = /<li\b([^>]*\bdata-showtime\b[^>]*)>([\s\S]*?)<\/li>/gi;
    for (const sMatch of block.matchAll(showRe)) {
      const sAttrs = sMatch[1] ?? '';
      const sBody = sMatch[2] ?? '';
      const cinemaName = readAttr(sAttrs, 'data-cinema') ?? '';
      const startsAtRaw = readAttr(sAttrs, 'data-starts-at') ?? '';
      if (!cinemaName || !startsAtRaw) continue;
      const sCity = readAttr(sAttrs, 'data-city') ?? cityAttr;
      const formatRaw = readAttr(sAttrs, 'data-format');
      const languageRaw = readAttr(sAttrs, 'data-language');
      const sLink =
        /<a\b[^>]*href=["']([^"']+)["'][^>]*>/i.exec(sBody)?.[1] ?? readAttr(sAttrs, 'data-url');
      showtimes.push({
        cinemaName,
        ...(sCity ? { cityHint: sCity } : {}),
        startsAtRaw,
        ...(formatRaw ? { formatRaw } : {}),
        ...(languageRaw ? { languageRaw } : {}),
        ...(sLink ? { ticketUrl: sLink } : {}),
      });
    }

    candidates.push({
      ...(externalId ? { externalId } : {}),
      ...(tmdbId ? { tmdbId } : {}),
      title,
      ...(origMatch?.[1] ? { originalTitle: origMatch[1].trim() } : {}),
      ...(releaseAttr ? { releaseDateTR: releaseAttr } : {}),
      ...(genresMatch?.[1]
        ? {
            genres: genresMatch[1]
              .split(',')
              .map((g) => g.trim())
              .filter(Boolean),
          }
        : {}),
      ...(runtimeMin ? { runtimeMin } : {}),
      ...(posterAttr ? { posterUrl: posterAttr } : {}),
      ...(overviewMatch?.[1] ? { overview: overviewMatch[1].trim() } : {}),
      ...(indieAttr === 'true' ? { isIndependent: true } : {}),
      ...(linkMatch?.[1] ? { url: linkMatch[1] } : {}),
      showtimes,
    });
  }

  return candidates;
}

const HTML_ENTITY_MAP: Readonly<Record<string, string>> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return HTML_ENTITY_MAP[code.toLowerCase()] ?? whole;
  });
}

/**
 * Next.js App Router sayfalarındaki `self.__next_f.push([1,"..."])` yüklerini birleştirir.
 * Yükler JS dize sabitidir; `JSON.parse` ile güvenle çözülür (kod çalıştırılmaz).
 */
export function extractNextFlightText(html: string): string {
  const parts: string[] = [];
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  for (const m of html.matchAll(re)) {
    try {
      const decoded = JSON.parse(m[1] ?? '""') as unknown;
      if (typeof decoded === 'string') parts.push(decoded);
    } catch {
      // bozuk parça atlanır
    }
  }
  return parts.join('');
}

/** Metin içindeki `"key":[ ... ]` JSON dizisini köşeli parantez dengesine göre çıkarır. */
function extractJsonArrayAfterKey(text: string, key: string): unknown[] {
  const results: unknown[] = [];
  const keyRe = new RegExp(`"${key}"\\s*:\\s*\\[`, 'g');
  let from = 0;
  while (from < text.length) {
    keyRe.lastIndex = from;
    const found = keyRe.exec(text);
    if (!found) break;
    const start = found.index + found[0].length - 1;
    let depth = 0;
    let inStr = false;
    let end = -1;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inStr) {
        if (ch === '\\') i += 1;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end === -1) break;
    try {
      const arr = JSON.parse(text.slice(start, end + 1)) as unknown;
      if (Array.isArray(arr)) results.push(...arr);
    } catch {
      // geçersiz dizi atlanır
    }
    from = end + 1;
  }
  return results;
}

/**
 * Metindeki `marker` dizgesinin son geçtiği yerde başlayan JSON nesnesini (marker `{` ile biter)
 * parantez dengesine göre kesip `JSON.parse` ile çözer; kod çalıştırılmaz. Bulunamazsa `null`.
 */
export function extractJsonLiteralAfter(text: string, marker: string): unknown {
  if (!marker.endsWith('{')) return null;
  const at = text.lastIndexOf(marker);
  if (at === -1) return null;
  const start = at + marker.length - 1;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Büyülü Fener salon sayfası: Next.js yükündeki `seances` dizisi
 * (`filmName`, `date`, `branchName`, `city`, `version`, `filmGenre`, `filmDuration`).
 */
function extractNextSeances(html: string): RawMovieCandidate[] {
  const text = extractNextFlightText(html);
  const out: RawMovieCandidate[] = [];
  const seen = new Set<string>();
  for (const item of extractJsonArrayAfterKey(text, 'seances')) {
    const rec = asRecord(item);
    const title = getString(rec, 'filmName');
    const date = getString(rec, 'date');
    const branch = getString(rec, 'branchName');
    if (!title || !date || !branch) continue;
    const key = getString(rec, 'id') ?? `${title}|${date}|${branch}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const genres = (getString(rec, 'filmGenre') ?? '')
      .split(',')
      .map((g) => g.trim())
      .filter((g) => g.length > 0 && normalizeTurkish(g) !== 'imax');
    const runtimeMin = parseDkMinutes(getString(rec, 'filmDuration'));
    const filmId = rec?.['filmId'];
    const city = getString(rec, 'city');
    const version = getString(rec, 'version');
    out.push({
      ...(typeof filmId === 'number' || typeof filmId === 'string'
        ? { externalId: `film-${String(filmId)}` }
        : {}),
      title,
      ...(genres.length > 0 ? { genres } : {}),
      ...(runtimeMin ? { runtimeMin } : {}),
      showtimes: [
        {
          cinemaName: branch,
          ...(city ? { cityHint: city } : {}),
          startsAtRaw: date,
          ...(version ? { languageRaw: version } : {}),
          ...(getString(rec, 'hallName') ? { formatRaw: getString(rec, 'hallName') } : {}),
        },
      ],
    });
  }
  return out;
}

const KULT_VENUE_NAMES: Readonly<Record<string, string>> = {
  kavaklidere: 'Kült Kavaklıdere',
  'kult teras': 'Kült Teras',
};

/**
 * Kült Kavaklıdere takvimi: her kart `<h3><a href="/etkinlik/...">`, `<time dateTime>`,
 * mekan düğmesi (`aria-label="..., mekan bilgileri"`) ve kategori içerir. Yalnızca "Sinema" alınır.
 */
function extractKultTakvim(html: string): RawMovieCandidate[] {
  const body = html.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const out: RawMovieCandidate[] = [];
  const cards = body.split(/<h3\b/i).slice(1);
  for (const card of cards) {
    const link = /href="(\/etkinlik\/[^"]+)"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/i.exec(card);
    const time = /<time\b[^>]*dateTime="([^"]+)"/i.exec(card);
    const venue = /aria-label="([^"]+?), mekan bilgileri"/i.exec(card);
    const category = /<span class="truncate">([^<]+)<\/span>/i.exec(card);
    if (!link?.[1] || !link[2] || !time?.[1] || !venue?.[1]) continue;
    if (normalizeTurkish(decodeHtmlEntities(category?.[1] ?? '')) !== 'sinema') continue;

    const venueRaw = decodeHtmlEntities(venue[1]);
    const cinemaName = KULT_VENUE_NAMES[normalizeTurkish(venueRaw)] ?? venueRaw;
    const ticketPath = link[1].replace(/&amp;/g, '&');
    const moviePath = ticketPath.split('?')[0] ?? ticketPath;
    const title = decodeHtmlEntities(link[2].replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    out.push({
      externalId: moviePath.replace(/^\/etkinlik\//, ''),
      title,
      url: moviePath,
      showtimes: [
        {
          cinemaName,
          cityHint: 'Ankara',
          startsAtRaw: time[1],
          ticketUrl: ticketPath,
        },
      ],
    });
  }
  return out;
}

/**
 * Parses Başka Sinema & Ankara cinema HTML/JSON-LD pages into validated `Movie` records.
 */
export function parseMovieDocument(html: string, ctx: MovieParserContext): MovieParseOutcome {
  let rawCandidates: RawMovieCandidate[];
  if (ctx.format === 'next-seances') {
    rawCandidates = extractNextSeances(html);
  } else if (ctx.format === 'kult-takvim') {
    rawCandidates = extractKultTakvim(html);
  } else {
    const jsonLdOpenRe = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>/gi;
    const payloads = extractScriptJsonPayloads(html, jsonLdOpenRe);
    const idIndex = new Map<string, Record<string, unknown>>();
    for (const payload of payloads) collectJsonLdIds(payload, idIndex);
    const jsonCandidates: RawMovieCandidate[] = [];
    for (const payload of payloads) {
      parseJsonLdMovieNode(payload, jsonCandidates, idIndex);
    }
    rawCandidates = [...jsonCandidates, ...extractHtmlMovieCards(html)];
  }
  return buildMoviesFromCandidates(rawCandidates, ctx);
}

/**
 * Ham film/seans adaylarını temizler, şehir ve URL kapılarından geçirir ve `MovieSchema` ile doğrular.
 * JSON uç noktası kullanan zincir collector'ları da bu işlevi kullanır.
 */
export function buildMoviesFromCandidates(
  rawCandidates: readonly RawMovieCandidate[],
  ctx: MovieParserContext,
): MovieParseOutcome {
  const warnings: string[] = [];
  let skippedCount = 0;
  // Hedef şehir dışındaki adaylar doğrulama hatası değildir; anomali oranına katılmaz.
  let outOfScopeCount = 0;

  // Group candidates by normalized title inside the same page (e.g. multiple ScreeningEvents for one film)
  const grouped = new Map<string, Movie>();

  for (const raw of rawCandidates) {
    const cleanTitle = sanitizeText(raw.title, 140);
    if (cleanTitle.length < 2) {
      skippedCount += 1;
      warnings.push(`[${ctx.sourceName}] Geçersiz veya boş film adı atlandı.`);
      continue;
    }

    const urlRes = resolveMovieUrl(raw.url, ctx);
    if (!urlRes || urlRes.disallowed) {
      skippedCount += 1;
      warnings.push(
        `[${ctx.sourceName}] ${urlRes?.disallowed ? 'robots.txt/ToS yasaklı yol' : 'Güvensiz URL'} atlandı: ${cleanTitle}`,
      );
      continue;
    }

    const validShowtimes: Movie['showtimes'] = [];
    let rejectedByCityOrUrl = false;
    let otherCityCount = 0;

    for (const s of raw.showtimes) {
      const cityNorm = normalizeTurkish(`${s.cityHint ?? ''} ${s.cinemaName}`);
      const targetNorm = normalizeTurkish(ctx.city);
      // Açık şehir bilgisi varsa (schema.org addressLocality) hedef şehir olmalı;
      // yoksa salon adında başka bir bilinen şehir geçmemeli.
      const hintNorm = normalizeTurkish(s.cityHint ?? '');
      const isOtherCity =
        !cityNorm.includes(targetNorm) &&
        (hintNorm.length > 0 ||
          KNOWN_CITIES.some(
            (other) => other !== targetNorm && new RegExp(`\\b${other}\\b`).test(cityNorm),
          ));
      if (isOtherCity) {
        rejectedByCityOrUrl = true;
        otherCityCount += 1;
        continue;
      }

      const parsedStart = parseEventDateIso(s.startsAtRaw);
      if (!parsedStart) continue;
      const startsAt = toIstanbulIso(parsedStart);

      // Tanımadığımız ama düzgün https bilet sitesi seansı düşürmez: bağlantı filmin kendi
      // sayfasına verilir (bilet düğmesi orada). Güvensiz ve yasaklı bağlantılar yine elenir.
      const unknownTicketHost =
        s.ticketUrl !== undefined &&
        resolveMovieUrl(s.ticketUrl, ctx) === null &&
        sanitizeHttpsUrl(s.ticketUrl) !== null;
      const ticketRes = unknownTicketHost
        ? urlRes
        : resolveMovieUrl(s.ticketUrl ?? urlRes.url, ctx);
      if (!ticketRes || ticketRes.disallowed) {
        rejectedByCityOrUrl = true;
        warnings.push(
          `[${ctx.sourceName}] ${ticketRes?.disallowed ? 'robots.txt yasaklı bilet yolu (/kino/ vb.)' : 'Güvensiz bilet URL'} atlandı: ${cleanTitle} [${s.cinemaName} | ${s.cityHint ?? '-'} | ${s.ticketUrl ?? '-'}]`,
        );
        continue;
      }

      const hall = resolveCityCinemaHall(s.cinemaName, ctx.cinemaHalls);
      const cinemaName = hall?.name ?? sanitizeText(s.cinemaName, 100);
      const cinemaId = hall?.cinemaId ?? slugifyTurkish(cinemaName, 100);

      validShowtimes.push({
        cinemaId,
        cinemaName,
        startsAt,
        format: parseCinemaFormat(s.formatRaw),
        language: parseCinemaLanguage(s.languageRaw),
        ticketUrl: ticketRes.url,
      });
    }

    if (raw.showtimes.length > 0 && validShowtimes.length === 0) {
      if (otherCityCount === raw.showtimes.length) outOfScopeCount += 1;
      else skippedCount += 1;
      if (rejectedByCityOrUrl) {
        warnings.push(
          `[${ctx.sourceName}] ${ctx.city} dışı veya yasaklı seans atlandı: ${cleanTitle}`,
        );
      }
      continue;
    }

    const safePoster = raw.posterUrl
      ? (sanitizeHttpsUrl(raw.posterUrl, ['image.tmdb.org']) ?? undefined)
      : undefined;
    const cleanOverview =
      ctx.keepOverview && raw.overview ? sanitizeText(raw.overview, 400) : undefined;
    const cleanOrig = raw.originalTitle ? sanitizeText(raw.originalTitle, 180) : cleanTitle;
    const genres = (raw.genres ?? ['Dram'])
      .map((g) => sanitizeText(g, 40))
      .filter((g) => g.length > 0)
      .slice(0, 6);
    // Vizyon tarihi yoksa ilk seans günü (İstanbul) kullanılır; ön satıştaki filmler
    // böylece "bugün vizyona girdi" gibi görünmez.
    const firstShowDate = validShowtimes.map((st) => st.startsAt.slice(0, 10)).sort()[0];
    const releaseDateTR =
      raw.releaseDateTR && /^\d{4}-\d{2}-\d{2}$/.test(raw.releaseDateTR)
        ? raw.releaseDateTR
        : (firstShowDate ?? toIstanbulIso(ctx.now.toISOString()).slice(0, 10));

    const syntheticTmdb =
      raw.tmdbId && Number.isInteger(raw.tmdbId) && raw.tmdbId > 0
        ? raw.tmdbId
        : Number.parseInt(shortHash(`fallback:${normalizeTurkish(cleanTitle)}`, 7), 16) +
          900_000_000;

    const normKey = normalizeTurkish(cleanTitle);
    const existingGroup = grouped.get(normKey);
    if (existingGroup) {
      const mergedShows = [...existingGroup.showtimes, ...validShowtimes].sort(
        (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
      );
      grouped.set(normKey, {
        ...existingGroup,
        showtimes: mergedShows,
      });
      continue;
    }

    const slugBase = slugifyTurkish(cleanTitle, 80);
    const id = `${slugBase}-${shortHash(`${ctx.city}:${normKey}`, 6)}`;
    const isIndependent =
      raw.isIndependent ??
      (ctx.isIndependentDefault ||
        validShowtimes.some(
          (st) => resolveCityCinemaHall(st.cinemaName, ctx.cinemaHalls)?.isIndependent === true,
        ));

    const parsed = MovieSchema.safeParse({
      id,
      city: ctx.city,
      kind: 'movie',
      name: cleanTitle,
      slug: id,
      tmdbId: syntheticTmdb,
      originalTitle: cleanOrig || cleanTitle,
      releaseDateTR,
      genres: genres.length > 0 ? genres : ['Dram'],
      ...(raw.runtimeMin ? { runtimeMin: raw.runtimeMin } : {}),
      ...(safePoster ? { posterUrl: safePoster } : {}),
      ...(raw.tmdbRating !== undefined ? { tmdbRating: raw.tmdbRating } : {}),
      ...(cleanOverview ? { overview: cleanOverview } : {}),
      isNewThisWeek: computeIsNewThisWeek(releaseDateTR, ctx.now),
      isIndependent,
      showtimes: validShowtimes,
      sources: [
        {
          source: ctx.sourceName,
          externalId: sanitizeText(
            raw.externalId ?? `${ctx.sourceName}-${shortHash(cleanTitle, 6)}`,
            120,
          ),
          url: urlRes.url,
          fetchedAt: ctx.fetchedAtIso,
        },
      ],
      firstSeen: ctx.fetchedAtIso,
      lastSeen: ctx.fetchedAtIso,
      updatedAt: ctx.fetchedAtIso,
      status: 'active',
      tags: [],
      verified: false,
    });

    if (!parsed.success) {
      skippedCount += 1;
      warnings.push(`[${ctx.sourceName}] MovieSchema doğrulaması başarısız: ${cleanTitle}`);
      continue;
    }

    grouped.set(normKey, parsed.data);
  }

  let movies = [...grouped.values()];
  if (ctx.requireCityShowtimes) {
    const withShows = movies.filter((m) => m.showtimes.length > 0);
    outOfScopeCount += movies.length - withShows.length;
    movies = withShows;
  }

  return {
    movies,
    rawCount: Math.max(0, rawCandidates.length - outOfScopeCount),
    skippedCount,
    warnings,
  };
}
