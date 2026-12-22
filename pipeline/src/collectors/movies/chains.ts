import type { SourceNetwork } from '../../core/source-select.js';
import { normalizeTurkish } from '../../core/text-tr.js';
import type { CityCinemaHall, Movie } from '../../schemas/index.js';
import type { Collector, CollectorContext, CollectorResult } from '../base.js';
import { DISALLOWED_CINEMA_PATH_PREFIXES } from './configs.js';
import {
  buildMoviesFromCandidates,
  decodeHtmlEntities,
  extractJsonLiteralAfter,
  type RawMovieCandidate,
  type RawShowtimeCandidate,
} from './parser.js';

/**
 * AVM zinciri salonlarının herkese açık JSON seans uç noktaları.
 * Her zincir: robots.txt izinli, günde düşük istek, yalnızca olgusal alanlar
 * (film adı, tür, süre, vizyon tarihi, salon, seans saati). Özet metni ve afiş alınmaz.
 */

export interface ChainHallTarget {
  /** Zincirin kendi salon kodu (ör. `ANKARA_365AVM_CINEMAPINK`, `37366`). */
  readonly code: string;
  /** Seanslarda kullanılacak salon adı (`resolveAnkaraCinemaHall` ile eşleşir). */
  readonly cinemaName: string;
  /** Kullanıcıya gösterilecek salon program sayfası. */
  readonly programUrl: string;
}

export interface ChainSourceConfig {
  readonly name: 'paribu-salonlar' | 'cinemapink' | 'biletiva' | 'worldcinezone' | 'cinefora';
  readonly sourceUrl: string;
  readonly allowedHosts: readonly string[];
  readonly license: string;
  readonly rateLimitPerDay: number;
  readonly minDelayMs: number;
  readonly halls: readonly ChainHallTarget[];
  /** Bugünden itibaren kaç günlük seans istenir (gün başına bir istek atan zincirler için). */
  readonly days: number;
  /** `home`: bulut sunucularını geri çeviren kaynak, ev ağından okunur (ADR 0009). */
  readonly network?: SourceNetwork;
}

export const CHAIN_SOURCE_CONFIGS: readonly ChainSourceConfig[] = [
  {
    // Sunucuda işlenen `/sinemalar/{salon}?tarih=GG-AA-YYYY` sayfası; robots.txt yalnızca
    // `/biletleme/`, `/en/ticketing/` ve mobil kanal sorgusunu yasaklar. Bilet adımı URL'leri kullanılmaz.
    name: 'paribu-salonlar',
    sourceUrl: 'https://www.paribucineverse.com/sinemalar/',
    allowedHosts: ['paribucineverse.com'],
    license: 'Paribu Cineverse kamuya açık salon program sayfaları (olgusal alanlar)',
    rateLimitPerDay: 30,
    minDelayMs: 3000,
    days: 3,
    halls: [
      {
        code: 'ankamall',
        cinemaName: 'Paribu Cineverse ANKAmall',
        programUrl: 'https://www.paribucineverse.com/sinemalar/ankamall',
      },
      {
        code: 'panora',
        cinemaName: 'Paribu Cineverse Panora',
        programUrl: 'https://www.paribucineverse.com/sinemalar/panora',
      },
      {
        code: 'armada',
        cinemaName: 'Paribu Cineverse Armada',
        programUrl: 'https://www.paribucineverse.com/sinemalar/armada',
      },
      {
        code: 'cepa',
        cinemaName: 'Paribu Cineverse Cepa',
        programUrl: 'https://www.paribucineverse.com/sinemalar/cepa',
      },
      {
        code: 'atakule',
        cinemaName: 'Paribu Cineverse Atakule',
        programUrl: 'https://www.paribucineverse.com/sinemalar/atakule',
      },
      {
        code: 'antares',
        cinemaName: 'Paribu Cineverse Antares AVM',
        programUrl: 'https://www.paribucineverse.com/sinemalar/antares',
      },
      {
        code: 'atlantis',
        cinemaName: 'Paribu Cineverse Atlantis Batıkent',
        programUrl: 'https://www.paribucineverse.com/sinemalar/atlantis',
      },
      {
        code: 'metromall',
        cinemaName: 'Paribu Cineverse Metromall',
        programUrl: 'https://www.paribucineverse.com/sinemalar/metromall',
      },
      {
        code: 'ankara-podium',
        cinemaName: 'Paribu Cineverse Podium Ankara',
        programUrl: 'https://www.paribucineverse.com/sinemalar/ankara-podium',
      },
    ],
  },
  {
    // AngularJS sayfasının çağırdığı `/placeevents/{salon}/{YYYY-MM-DD}` JSON'u; robots.txt yok (404).
    name: 'cinemapink',
    network: 'home',
    sourceUrl: 'https://www.cinemapinkbymaximum.com.tr/placeevents/',
    allowedHosts: ['cinemapinkbymaximum.com.tr'],
    license: 'Cinemapink kamuya açık salon seans JSON’u (olgusal alanlar)',
    rateLimitPerDay: 12,
    minDelayMs: 2000,
    days: 3,
    halls: [
      {
        code: 'ANKARA_365AVM_CINEMAPINK',
        cinemaName: 'Cinemapink 365 AVM',
        programUrl: 'https://www.cinemapinkbymaximum.com.tr/sinema/ANKARA_365AVM_CINEMAPINK',
      },
      {
        code: 'ANKARA_FORUM_CINEMAPINK',
        cinemaName: 'Cinemapink Forum Ankara',
        programUrl: 'https://www.cinemapinkbymaximum.com.tr/sinema/ANKARA_FORUM_CINEMAPINK',
      },
    ],
  },
  {
    // Cinemapink'in de altyapısı olan bilet sağlayıcısı; salon sayfasının çağırdığı
    // `/place/{salon}/{YYYY-MM-DD}?type=1` JSON'u. robots.txt `/place/` yolunu yasaklamaz.
    name: 'biletiva',
    network: 'home',
    sourceUrl: 'https://www.biletiva.com/place/',
    allowedHosts: ['biletiva.com'],
    license: 'Biletiva kamuya açık salon seans JSON’u (olgusal alanlar)',
    rateLimitPerDay: 12,
    minDelayMs: 2500,
    days: 3,
    halls: [
      {
        code: 'ARCADIUM_SINEMALARI',
        cinemaName: 'Arcadium Sineması',
        programUrl: 'https://www.biletiva.com/place/ARCADIUM_SINEMALARI',
      },
      {
        code: 'TAURUS_CINEMARINE',
        cinemaName: 'Cinemarine Taurus',
        programUrl: 'https://www.biletiva.com/place/TAURUS_CINEMARINE',
      },
      {
        code: 'BEYPAZARI_BELEDIYESI_CANKARA_SINEMASI',
        cinemaName: 'Beypazarı Cankara Sineması',
        programUrl: 'https://www.biletiva.com/place/BEYPAZARI_BELEDIYESI_CANKARA_SINEMASI',
      },
    ],
  },
  {
    // Statik `assets/data.js` içindeki canlı seans nesnesi (`WCZ_CANLI`); robots.txt: Allow /.
    name: 'worldcinezone',
    sourceUrl: 'https://www.worldcinezone.com.tr/assets/data.js',
    allowedHosts: ['worldcinezone.com.tr'],
    license: 'WorldCineZone kamuya açık seans verisi (olgusal alanlar; metin/afiş alınmaz)',
    rateLimitPerDay: 4,
    minDelayMs: 2000,
    days: 7,
    halls: [
      {
        code: '37366',
        cinemaName: 'WorldCineZone Gordion AVM',
        programUrl: 'https://www.worldcinezone.com.tr/sube.html?id=37366',
      },
    ],
  },
  {
    // React uygulamasının çağırdığı `/api/showtimes?branch_id=&show_date=` ve `/api/movies/with-showtimes`;
    // robots.txt: Allow /.
    name: 'cinefora',
    sourceUrl: 'https://www.cinefora.com.tr/api/movies/with-showtimes',
    allowedHosts: ['cinefora.com.tr'],
    license: 'Cinefora kamuya açık seans API’si (olgusal alanlar)',
    rateLimitPerDay: 12,
    minDelayMs: 2000,
    days: 3,
    halls: [
      {
        code: '693b4d7d5cbdc16e73175670',
        cinemaName: 'Cinefora Keçiören',
        programUrl: 'https://cinefora.com.tr/',
      },
    ],
  },
];

export function getChainSourceConfig(name: string): ChainSourceConfig | undefined {
  return CHAIN_SOURCE_CONFIGS.find((c) => c.name === name);
}

const TR_MONTHS: Readonly<Record<string, string>> = {
  ocak: '01',
  subat: '02',
  mart: '03',
  nisan: '04',
  mayis: '05',
  haziran: '06',
  temmuz: '07',
  agustos: '08',
  eylul: '09',
  ekim: '10',
  kasim: '11',
  aralik: '12',
};

/** "4 Aralık 2026" → "2026-12-04". */
export function parseTurkishDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const m = /^(\d{1,2})\s+(\S+)\s+(\d{4})$/.exec(raw.trim());
  if (!m?.[1] || !m[2] || !m[3]) return undefined;
  const month = TR_MONTHS[normalizeTurkish(m[2])];
  if (!month) return undefined;
  return `${m[3]}-${month}-${m[1].padStart(2, '0')}`;
}

/** "2s 17dk" → 137. */
function parseHourMinute(raw: string | undefined): number | undefined {
  const m = raw ? /(?:(\d{1,2})\s*s)?\s*(?:(\d{1,3})\s*dk)?/i.exec(raw.trim()) : null;
  if (!m || (!m[1] && !m[2])) return undefined;
  const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  return total > 0 && total <= 600 ? total : undefined;
}

/**
 * Seans günü + "HH:MM" → ISO (+03:00). Sinema programlarında gece yarısından sonraki
 * (05:00 öncesi) seanslar bir önceki günün programında listelenir; takvim günü bir artırılır.
 */
export function buildIstanbulStart(dateKey: string, hhmm: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m?.[1] || !m[2]) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return undefined;
  let day = dateKey;
  if (hour < 5) {
    const next = new Date(Date.parse(`${dateKey}T00:00:00Z`) + 24 * 60 * 60 * 1000);
    day = next.toISOString().slice(0, 10);
  }
  return `${day}T${String(hour).padStart(2, '0')}:${m[2]}:00+03:00`;
}

/** İstanbul gününe göre bugünden başlayan `count` günlük `YYYY-MM-DD` listesi. */
export function istanbulDateKeys(now: Date, count: number): string[] {
  const base = Date.parse(
    `${new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10)}T00:00:00Z`,
  );
  return Array.from({ length: Math.max(1, count) }, (_, i) =>
    new Date(base + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
}

/**
 * Kaynak dil etiketi yoksa ya da yalnızca "Türkçe" ise: animasyon ya da ayrı özgün adı olan
 * (yabancı) filmlerde dublaj, yerli filmde orijinal dil kabul edilir.
 */
export function inferLanguage(
  raw: string | undefined,
  isForeign: boolean,
  genres: readonly string[],
): string | undefined {
  const norm = normalizeTurkish(raw ?? '');
  if (norm.includes('altyazi') || norm.includes('orijinal')) return 'Türkçe Altyazılı';
  if (norm.includes('dublaj')) return 'Türkçe Dublaj';
  const isAnimation = genres.some((g) => normalizeTurkish(g).includes('animasyon'));
  if (isAnimation) return 'Türkçe Dublaj';
  if (isForeign) return norm.includes('turkce') ? 'Türkçe Dublaj' : undefined;
  return 'Türkçe';
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function str(rec: Record<string, unknown> | null, key: string): string | undefined {
  const v = rec?.[key];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/* ---------------------------- Paribu Cineverse ---------------------------- */

/** "YYYY-MM-DD" → "GG-AA-YYYY" (Paribu `?tarih=` biçimi). */
function paribuDateParam(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d}-${m}-${y}`;
}

export function paribuHallUrl(hall: ChainHallTarget, dateKey: string): string {
  return `${hall.programUrl}?tarih=${paribuDateParam(dateKey)}`;
}

function paribuRuntime(raw: string | undefined): number | undefined {
  const m = raw ? /(?:(\d{1,2})\s*sa)?\s*(?:(\d{1,3})\s*dk)?/i.exec(raw.trim()) : null;
  if (!m || (!m[1] && !m[2])) return undefined;
  const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  return total > 0 && total <= 600 ? total : undefined;
}

/**
 * Paribu salon sayfasını (seçili gün) aday filmlere çevirir. Sayfadaki etkin takvim kartının
 * günü (`calendar-card active` + `data-full-date-reverse`) istenen günle eşleşmezse boş döner.
 */
export function parseParibuHallPage(
  html: string,
  hall: ChainHallTarget,
  dateKey: string,
): RawMovieCandidate[] {
  const active =
    /data-full-date-reverse="(\d{2})-(\d{2})-(\d{4})"[^>]*class="card calendar-card active/.exec(
      html,
    );
  if (active && `${active[3]}-${active[2]}-${active[1]}` !== dateKey) return [];
  const blocks = html.split(/<div class="row" id="movieRow"/).slice(1);
  const out: RawMovieCandidate[] = [];
  for (const block of blocks) {
    const titleRaw = /^[^>]*data-movie-title="([^"]+)"/.exec(block)?.[1];
    if (!titleRaw) continue;
    const title = decodeHtmlEntities(titleRaw).trim();
    const orig = decodeHtmlEntities(
      /class="cinema-detail-original-title">([^<]*)</.exec(block)?.[1] ?? '',
    ).trim();
    const genres = decodeHtmlEntities(/id="movieGenre">([^<]*)</.exec(block)?.[1] ?? '')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);
    const runtimeMin = paribuRuntime(
      decodeHtmlEntities(/id="movieRuntime"[^>]*>([^<]*)</.exec(block)?.[1] ?? ''),
    );
    const showtimes: RawShowtimeCandidate[] = [];
    for (const row of block.split(/class="col-lg-12 d-flex row-area"/).slice(1)) {
      const tech = decodeHtmlEntities(
        /cinema-detail-tech-text">([^<]*)</.exec(row)?.[1] ?? '',
      ).trim();
      const icon = /cinema_types\/([A-Za-z0-9-]+)\.svg/.exec(row)?.[1];
      const iconLabel = icon ? icon.replace(/-/g, ' ').toUpperCase() : '';
      const formatRaw = [iconLabel, tech].filter(Boolean).join(' ');
      for (const m of row.matchAll(/class="cinema-list-item"[^>]*\btitle="(\d{1,2}:\d{2})"/g)) {
        const start = m[1] ? buildIstanbulStart(dateKey, m[1]) : undefined;
        if (!start) continue;
        showtimes.push({
          cinemaName: hall.cinemaName,
          cityHint: 'Ankara',
          startsAtRaw: start,
          ...(formatRaw ? { formatRaw } : {}),
          ticketUrl: hall.programUrl,
          languageRaw: inferLanguage(tech, Boolean(orig && orig !== title), genres),
        });
      }
    }
    if (showtimes.length === 0) continue;
    out.push({
      title,
      ...(orig && orig !== title ? { originalTitle: orig } : {}),
      ...(genres.length > 0 ? { genres } : {}),
      ...(runtimeMin ? { runtimeMin } : {}),
      url: hall.programUrl,
      showtimes,
    });
  }
  return out;
}

/* ------------------------------ Cinemapink ------------------------------ */

/** `/placeevents/{salon}/{gün}` yanıtını aday filmlere çevirir. */
export function parseCinemapinkEvents(
  payload: unknown,
  hall: ChainHallTarget,
  dateKey: string,
): RawMovieCandidate[] {
  const root = asRecord(payload);
  // Cinemapink: `STAGE_EVENTS`; Biletiva salon uç noktası: `events` (aynı kayıt yapısı).
  const rawEvents = root?.['STAGE_EVENTS'] ?? root?.['events'];
  const events = Array.isArray(rawEvents) ? rawEvents : [];
  const out: RawMovieCandidate[] = [];
  for (const ev of events) {
    const rec = asRecord(ev);
    const fullTitle = str(rec, 'EVENT_DESCRIPTION');
    if (!fullTitle) continue;
    const [trTitle, origTitle] = fullTitle.split(' / ').map((t) => t.trim());
    const title = trTitle ?? fullTitle;
    const genres = (Array.isArray(rec?.['TURLER']) ? rec['TURLER'] : [])
      .map((g) => str(asRecord(g), 'DESCRIPTION'))
      .filter((g): g is string => Boolean(g));
    const showtimes: RawShowtimeCandidate[] = [];
    const salons = Array.isArray(rec?.['SALONLAR']) ? rec['SALONLAR'] : [];
    for (const salon of salons) {
      const sRec = asRecord(salon);
      const language = inferLanguage(str(sRec, 'LANGUAGE'), Boolean(origTitle), genres);
      const format = str(sRec, 'DISTRIBUTION_METHOD');
      const seanslar = Array.isArray(sRec?.['SEANSLAR']) ? sRec['SEANSLAR'] : [];
      for (const seans of seanslar) {
        const start = buildIstanbulStart(dateKey, str(asRecord(seans), 'seans') ?? '');
        if (!start) continue;
        showtimes.push({
          cinemaName: hall.cinemaName,
          cityHint: 'Ankara',
          startsAtRaw: start,
          ...(language ? { languageRaw: language } : {}),
          ...(format ? { formatRaw: format } : {}),
          ticketUrl: hall.programUrl,
        });
      }
    }
    const runtimeMin = parseHourMinute(str(rec, 'SURE'));
    const releaseDateTR = parseTurkishDate(str(rec, 'VIZYON_TARIHI'));
    out.push({
      ...(str(rec, 'EVENT_CODE') ? { externalId: `cinemapink-${str(rec, 'EVENT_CODE')}` } : {}),
      title,
      ...(origTitle ? { originalTitle: origTitle } : {}),
      ...(genres.length > 0 ? { genres } : {}),
      ...(runtimeMin ? { runtimeMin } : {}),
      ...(releaseDateTR ? { releaseDateTR } : {}),
      url: hall.programUrl,
      showtimes,
    });
  }
  return out;
}

/* ---------------------------- WorldCineZone ----------------------------- */

/**
 * `data.js` içindeki `({"t":..,"s":{filmId:[[şube, gün, saat, "Salon 7 Altyazılı", seansId]]},"f":[...]})`
 * nesnesini (kod çalıştırmadan) çözer ve hedef şubelerin seanslarını döndürür.
 */
export function parseWorldCineZoneData(
  script: string,
  halls: readonly ChainHallTarget[],
): RawMovieCandidate[] {
  const live = asRecord(extractJsonLiteralAfter(script, '})({'));
  const sessions = asRecord(live?.['s']);
  if (!sessions) return [];
  const films = new Map<string, Record<string, unknown>>();
  for (const f of Array.isArray(live?.['f']) ? live['f'] : []) {
    const rec = asRecord(f);
    const id = rec?.['id'];
    if (rec && (typeof id === 'number' || typeof id === 'string')) films.set(String(id), rec);
  }
  const hallByCode = new Map(halls.map((h) => [h.code, h]));
  const out: RawMovieCandidate[] = [];
  for (const [filmId, list] of Object.entries(sessions)) {
    const film = films.get(filmId);
    const title = str(film ?? null, 'ad');
    if (!title || /^\s*festival\b/i.test(title)) continue;
    const showtimes: RawShowtimeCandidate[] = [];
    for (const row of Array.isArray(list) ? list : []) {
      if (!Array.isArray(row)) continue;
      const hall = hallByCode.get(String(row[0]));
      if (!hall || typeof row[1] !== 'string' || typeof row[2] !== 'string') continue;
      const start = buildIstanbulStart(row[1], row[2]);
      if (!start) continue;
      const label = typeof row[3] === 'string' ? row[3] : '';
      showtimes.push({
        cinemaName: hall.cinemaName,
        cityHint: 'Ankara',
        startsAtRaw: start,
        languageRaw: label,
        formatRaw: label,
        ticketUrl: hall.programUrl,
      });
    }
    if (showtimes.length === 0) continue;
    const genres = (str(film ?? null, 'tur') ?? '')
      .split(',')
      .map((g) => g.trim())
      .filter((g) => g && !/^(IMAX|3 ?Boyutlu|2 ?Boyutlu|3D|2D|4DX|Atmos|Dolby.*)$/i.test(g));
    // Aynı filmin altyazılı seansı varsa film yabancıdır; etiketsiz seansları dublajdır.
    const isForeign = showtimes.some((s) => /altyaz/i.test(s.languageRaw ?? ''));
    for (const s of showtimes) s.languageRaw = inferLanguage(s.languageRaw, isForeign, genres);
    const vt = str(film ?? null, 'vt');
    out.push({
      externalId: `worldcinezone-${filmId}`,
      title,
      ...(genres.length > 0 ? { genres } : {}),
      ...(vt && /^\d{4}-\d{2}-\d{2}$/.test(vt) ? { releaseDateTR: vt } : {}),
      url: showtimes[0]?.ticketUrl,
      showtimes,
    });
  }
  return out;
}

/* ------------------------------- Cinefora ------------------------------- */

export function parseCineforaShowtimes(
  moviesPayload: unknown,
  showtimesPayload: unknown,
  hall: ChainHallTarget,
): { candidates: RawMovieCandidate[]; unknownMovieIds: number } {
  const movies = new Map<string, Record<string, unknown>>();
  for (const m of Array.isArray(moviesPayload) ? moviesPayload : []) {
    const rec = asRecord(m);
    const id = str(rec, '_id');
    if (rec && id) movies.set(id, rec);
  }
  const byMovie = new Map<string, RawShowtimeCandidate[]>();
  let unknownMovieIds = 0;
  for (const s of Array.isArray(showtimesPayload) ? showtimesPayload : []) {
    const rec = asRecord(s);
    if (!rec || rec['is_active'] === false) continue;
    if (str(rec, 'branch_id') !== hall.code) continue;
    const movieId = str(rec, 'movie_id');
    if (!movieId) continue;
    if (!movies.has(movieId)) {
      unknownMovieIds += 1;
      continue;
    }
    const start = buildIstanbulStart(str(rec, 'show_date') ?? '', str(rec, 'show_time') ?? '');
    if (!start) continue;
    const list = byMovie.get(movieId) ?? [];
    const language = str(rec, 'language');
    const format = str(rec, 'format');
    list.push({
      cinemaName: hall.cinemaName,
      cityHint: 'Ankara',
      startsAtRaw: start,
      ...(language ? { languageRaw: language } : {}),
      ...(format ? { formatRaw: format } : {}),
      ticketUrl: hall.programUrl,
    });
    byMovie.set(movieId, list);
  }
  const candidates: RawMovieCandidate[] = [];
  for (const [movieId, showtimes] of byMovie) {
    const m = movies.get(movieId) ?? null;
    const title = str(m, 'title');
    if (!title) continue;
    const orig = str(m, 'original_title');
    const genres = Array.isArray(m?.['genres'])
      ? m['genres']
          .filter((g): g is string => typeof g === 'string')
          .map((g) => (g === 'Drama' ? 'Dram' : g))
      : [];
    const duration = m?.['duration'];
    const releaseDateTR = parseTurkishDate(str(m, 'release_date'));
    candidates.push({
      externalId: `cinefora-${movieId}`,
      title,
      ...(orig && orig !== title ? { originalTitle: orig } : {}),
      ...(genres.length > 0 ? { genres } : {}),
      ...(typeof duration === 'number' && duration > 0 && duration <= 600
        ? { runtimeMin: duration }
        : {}),
      ...(releaseDateTR ? { releaseDateTR } : {}),
      url: hall.programUrl,
      showtimes,
    });
  }
  return { candidates, unknownMovieIds };
}

/* ------------------------------- Collector ------------------------------ */

export interface ChainCollectorOptions {
  /** URL → yanıt gövdesi; ağsız testler için. Verilirse ağ kullanılmaz. */
  fixtures?: Readonly<Record<string, string>> | undefined;
  cinemaHalls?: readonly CityCinemaHall[] | undefined;
}

/** Cinemapink `/placeevents/{salon}/{gün}` ve Biletiva `/place/{salon}/{gün}?type=1`. */
export function placeEventsUrl(config: ChainSourceConfig, hall: ChainHallTarget, dateKey: string) {
  return config.name === 'biletiva'
    ? `${config.sourceUrl}${hall.code}/${dateKey}?type=1`
    : `${config.sourceUrl}${hall.code}/${dateKey}`;
}

function chainRequestUrls(config: ChainSourceConfig, now: Date): string[] {
  const days = istanbulDateKeys(now, config.days);
  if (config.name === 'paribu-salonlar') {
    return config.halls.flatMap((h) => days.map((d) => paribuHallUrl(h, d)));
  }
  if (config.name === 'cinemapink' || config.name === 'biletiva') {
    return config.halls.flatMap((h) => days.map((d) => placeEventsUrl(config, h, d)));
  }
  if (config.name === 'cinefora') {
    return [
      config.sourceUrl,
      ...config.halls.flatMap((h) =>
        days.map(
          (d) =>
            `https://www.cinefora.com.tr/api/showtimes?branch_id=${encodeURIComponent(h.code)}&show_date=${d}`,
        ),
      ),
    ];
  }
  return [config.sourceUrl];
}

export function createChainCollector(
  config: ChainSourceConfig,
  options: ChainCollectorOptions = {},
): Collector<Movie> {
  return {
    name: config.name,
    kind: 'movies',
    sourceUrl: config.sourceUrl,
    license: config.license,
    rateLimitPerDay: config.rateLimitPerDay,
    minDelayMs: config.minDelayMs,
    isFullSnapshot: true,

    async collect(ctx: CollectorContext): Promise<CollectorResult<Movie>> {
      const fetchedAt = ctx.now.toISOString();
      const warnings: string[] = [];
      let lastError = '';
      const bodies = new Map<string, string>();

      for (const url of chainRequestUrls(config, ctx.now)) {
        if (options.fixtures) {
          const body = options.fixtures[url];
          if (body !== undefined) bodies.set(url, body);
          continue;
        }
        try {
          const res = await ctx.http.requestText(url, {
            method: 'GET',
            headers: {
              Accept: 'application/json,text/javascript;q=0.9,text/html;q=0.8,*/*;q=0.5',
            },
            allowedHosts: config.allowedHosts,
          });
          if (res.data) bodies.set(url, res.data);
        } catch (err: unknown) {
          lastError = err instanceof Error ? err.message : String(err);
          warnings.push(`[${config.name}] ${url} alınamadı: ${lastError}`);
        }
      }

      if (bodies.size === 0) {
        return {
          source: config.name,
          status: 'error',
          fetchedAt,
          items: [],
          rawCount: 0,
          skippedCount: 0,
          warnings,
          error: `${config.name}: hiçbir seans yanıtı alınamadı. ${lastError}`.trim(),
        };
      }

      const candidates: RawMovieCandidate[] = [];
      const days = istanbulDateKeys(ctx.now, config.days);
      if (config.name === 'paribu-salonlar') {
        for (const hall of config.halls) {
          for (const d of days) {
            const body = bodies.get(paribuHallUrl(hall, d));
            if (body) candidates.push(...parseParibuHallPage(body, hall, d));
          }
        }
      } else if (config.name === 'cinemapink' || config.name === 'biletiva') {
        for (const hall of config.halls) {
          for (const d of days) {
            const body = bodies.get(placeEventsUrl(config, hall, d));
            if (body) candidates.push(...parseCinemapinkEvents(safeJson(body), hall, d));
          }
        }
      } else if (config.name === 'worldcinezone') {
        const body = bodies.get(config.sourceUrl) ?? '';
        const lastDay = days[days.length - 1] ?? '';
        for (const c of parseWorldCineZoneData(body, config.halls)) {
          // Yalnızca istenen gün penceresi (veri birkaç haftalık olabilir).
          const shows = c.showtimes.filter((s) => s.startsAtRaw.slice(0, 10) <= lastDay);
          if (shows.length > 0) candidates.push({ ...c, showtimes: shows });
        }
      } else {
        const moviesPayload = safeJson(bodies.get(config.sourceUrl) ?? '[]');
        for (const hall of config.halls) {
          for (const d of days) {
            const url = `https://www.cinefora.com.tr/api/showtimes?branch_id=${encodeURIComponent(hall.code)}&show_date=${d}`;
            const body = bodies.get(url);
            if (!body) continue;
            const parsed = parseCineforaShowtimes(moviesPayload, safeJson(body), hall);
            candidates.push(...parsed.candidates);
            if (parsed.unknownMovieIds > 0) {
              warnings.push(
                `[cinefora] ${d}: film listesinde olmayan ${parsed.unknownMovieIds} seans atlandı.`,
              );
            }
          }
        }
      }

      const programHosts = [
        ...config.allowedHosts,
        ...config.halls.map((h) => new URL(h.programUrl).hostname.replace(/^www\./, '')),
      ];
      const outcome = buildMoviesFromCandidates(candidates, {
        city: ctx.city,
        sourceName: config.name,
        sourceUrl: config.halls[0]?.programUrl ?? config.sourceUrl,
        allowedHosts: [...new Set(programHosts)],
        // Bilet adımı ve API yolları kullanıcıya bağlantı olarak verilmez.
        disallowedPathPrefixes: [
          ...DISALLOWED_CINEMA_PATH_PREFIXES,
          '/biletleme/',
          '/en/ticketing/',
          '/api/',
        ],
        isIndependentDefault: false,
        fetchedAtIso: fetchedAt,
        now: ctx.now,
        requireCityShowtimes: true,
        ...(options.cinemaHalls ? { cinemaHalls: options.cinemaHalls } : {}),
      });

      return {
        source: config.name,
        status: 'ok',
        fetchedAt,
        items: outcome.movies,
        rawCount: outcome.rawCount,
        skippedCount: outcome.skippedCount,
        warnings: [...warnings, ...outcome.warnings],
      };
    },
  };
}
