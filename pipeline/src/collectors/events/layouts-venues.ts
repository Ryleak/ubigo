import { decodeHtmlEntities } from './layouts.js';
import type { RawEventCandidate } from './parser.js';

/**
 * Tek mekânlı / çok şubeli kaynaklar için aday çıkarıcılar (Jolly Joker, IF Performance, Erimtan).
 *
 * Girdi güvenilmezdir: yalnız ad, tarih/saat, mekân, tür ve bağlantı okunur; açıklama ve görsel
 * alınmaz. Çok şehirli zincirlerde yalnız Ankara şubesi kayıtları tutulur.
 */

const MAX_HTML_BYTES = 3_000_000;
const MAX_ITEMS = 300;

function stripTags(s: string): string {
  return decodeHtmlEntities(s.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n: number | string): string {
  return String(n).padStart(2, '0');
}

// ---------------------------------------------------------------- Jolly Joker Ankara

/**
 * `ankara.jollyjoker.com.tr/etkinlikler` kartları:
 * `<a href=".../etkinlik/{kod}/{slug}/{YYYY-MM-DD}">…<span>Tür</span><span>Ad</span><span>Mekân</span>
 * <span>18 Aralık (Cum) · 22:30</span></a>`. Başka şube alt alanları ve Ankara dışı mekânlar elenir.
 */
export function extractJollyJokerCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const out: RawEventCandidate[] = [];
  const seen = new Set<string>();
  const re =
    /<a\b[^>]*href=["'](https:\/\/ankara\.jollyjoker\.com\.tr\/etkinlik\/([A-Z0-9]{3,10})\/([a-z0-9-]{1,120})\/(\d{4}-\d{2}-\d{2}))["'][^>]*>([\s\S]{0,3000}?)<\/a>/g;
  for (const m of html.matchAll(re)) {
    const [, url = '', code = '', , dayKey = '', inner = ''] = m;
    if (seen.has(url)) continue;
    const spans = [...inner.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)]
      .map((s) => stripTags(s[1] ?? ''))
      .filter(Boolean);
    if (spans.length < 4) continue;
    const [typeText = '', name = '', venueName = '', dateText = ''] = spans.slice(-4);
    if (!name || !/ankara/i.test(venueName)) continue;
    const dayNum = /^(\d{1,2})\s/.exec(dateText)?.[1];
    if (!dayNum || Number(dayNum) !== Number(dayKey.slice(8, 10))) continue;
    const time = /(\d{1,2}):(\d{2})\s*$/.exec(dateText);
    seen.add(url);
    out.push({
      externalId: `jollyjoker-${code}-${dayKey}`,
      name,
      eventTypeHint: `${typeText} ${name}`,
      ...(time && Number(time[1]) <= 23
        ? { startsAtRaw: `${dayKey}T${pad2(time[1] ?? '')}:${time[2]}:00+03:00` }
        : {
            startsAtRaw: `${dayKey}T00:00:00+03:00`,
            endsAtRaw: `${dayKey}T23:59:00+03:00`,
            allDay: true,
          }),
      venueName: 'Jolly Joker Ankara',
      venueCity: 'Ankara',
      url,
    });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

// ---------------------------------------------------------------- IF Performance

/**
 * `api.ifperformance.com/api/v1/event/calendars?page=N` yanıtındaki `"payload":{"events":[…]}`.
 * `event_location` "… / Ankara" olmayan (İstanbul şubesi) kayıtlar elenir.
 */
export function extractIfPerformanceCandidates(doc: string): RawEventCandidate[] {
  if (doc.length > MAX_HTML_BYTES) return [];
  let list: unknown;
  try {
    list = (JSON.parse(doc) as { payload?: { events?: unknown } } | null)?.payload?.events;
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out: RawEventCandidate[] = [];
  for (const item of list.slice(0, MAX_ITEMS)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const str = (k: string): string => (typeof rec[k] === 'string' ? (rec[k] as string) : '');
    const num = (k: string): number | undefined =>
      typeof rec[k] === 'number' && Number.isInteger(rec[k]) ? (rec[k] as number) : undefined;
    const name = stripTags(str('title'));
    const slug = str('slug');
    const eventId = num('event_id');
    const calendarId = num('calendar_id');
    const location = stripTags(str('event_location'));
    const dt = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(str('full_date'));
    if (
      !name ||
      !/^[a-z0-9][a-z0-9-]{0,160}$/i.test(slug) ||
      eventId === undefined ||
      calendarId === undefined ||
      !dt ||
      !/\/\s*ankara\s*$/i.test(location)
    ) {
      continue;
    }
    const branch = location.replace(/\s*\/\s*ankara\s*$/i, '').trim();
    out.push({
      externalId: `ifperformance-${calendarId}`,
      name,
      eventTypeHint: `${str('type_name')} ${name}`,
      startsAtRaw: `${dt[1]}T${dt[2]}:${dt[3]}:00+03:00`,
      venueName: /^tunu/i.test(branch) ? 'IF Performance Hall Tunus' : `IF Performance ${branch}`,
      venueCity: 'Ankara',
      url: `https://www.ifperformance.com/etkinlik/${eventId}/${slug}/${calendarId}`,
    });
  }
  return out;
}

// ---------------------------------------------------------------- Erimtan Müzesi

/**
 * Erimtan `/tr/takvim` (`<a><time datetime="YYYY-MM-DD HH:MM"><h3>dizi</h3><h2>ad</h2></a>`) ve
 * `/tr/sureli-sergiler` (`<time datetime>` – `<time datetime>` + `<h1>ad</h1>`, gün boyu) düzenleri.
 */
export function extractErimtanCandidates(html: string, pageUrl: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const out: RawEventCandidate[] = [];

  // Takvim kayıtları (saatli)
  const itemRe =
    /<a\b[^>]*href=["'](https:\/\/erimtanmuseum\.org\/tr\/[a-z0-9-]{1,160})["'][^>]*>\s*<time\b[^>]*datetime=["'](\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})["'][^>]*>[\s\S]{0,200}?<\/time>([\s\S]{0,1500}?)<\/a>/g;
  for (const m of html.matchAll(itemRe)) {
    const [, url = '', day = '', hh = '', mm = '', rest = ''] = m;
    const series = stripTags(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(rest)?.[1] ?? '');
    const name = stripTags(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(rest)?.[1] ?? '');
    if (!name) continue;
    const startsAtRaw = `${day}T${hh}:${mm}:00+03:00`;
    // Aynı gün aynı etkinliğin ikinci seansı ayrı kart değil, seans olarak eklenir.
    const prev = out.find((c) => c.url === url && c.startsAtRaw.slice(0, 10) === day);
    if (prev) {
      prev.sessionsRaw = [
        ...(prev.sessionsRaw ?? [{ startsAtRaw: prev.startsAtRaw }]),
        { startsAtRaw },
      ];
      continue;
    }
    out.push({
      externalId: `erimtan-${url.split('/').pop() ?? ''}-${day}`,
      name,
      eventTypeHint: `${series} ${name}`,
      startsAtRaw,
      venueName: 'Erimtan Arkeoloji ve Sanat Müzesi',
      venueCity: 'Ankara',
      url,
    });
    if (out.length >= MAX_ITEMS) return out;
  }

  // Süreli sergiler (tarih aralığı, saat yok)
  const rangeRe =
    /<time\b[^>]*datetime=["'](\d{4}-\d{2}-\d{2})["'][^>]*>[^<]{0,20}<\/time>(?:\s|&nbsp;)*[-–](?:\s|&nbsp;)*<time\b[^>]*datetime=["'](\d{4}-\d{2}-\d{2})["'][^>]*>[^<]{0,20}<\/time>\s*<h[12]\b[^>]*>([\s\S]{1,300}?)<\/h[12]>/g;
  for (const m of html.matchAll(rangeRe)) {
    const [, start = '', end = '', rawName = ''] = m;
    const name = stripTags(rawName);
    if (!name || end < start) continue;
    out.push({
      externalId: `erimtan-sergi-${start}-${name.slice(0, 40)}`,
      name,
      eventTypeHint: `sergi ${name}`,
      startsAtRaw: `${start}T00:00:00+03:00`,
      endsAtRaw: `${end}T23:59:00+03:00`,
      allDay: true,
      venueName: 'Erimtan Arkeoloji ve Sanat Müzesi',
      venueCity: 'Ankara',
      url: pageUrl,
    });
  }
  return out;
}

// ---------------------------------------------------------------- Institut français Ankara

/**
 * `ifturquie.org/etkinlik/{slug}/` sayfası: `<h1><span>ad</span></h1>` ve
 * `<div class="etkinlik_image_bottom_text"><strong>mekân</strong><br/>GG.AA.YYYY SS:DD<br/>[GG.AA.YYYY]`.
 * Ankara sayfası başka şehirlerin etkinliklerine de bağlantı verir; mekânda Ankara'ya ait bir
 * işaret yoksa kayıt alınmaz. Bitiş tarihi olanlar gün boyu aralık sayılır.
 */
const IFT_ANKARA_RE =
  /ankara|çankaya|congresium|yıldız|kavaklıdere|doğan taşdelen|atatürk sanat merkezi|cermodern|cso ada/i;

export function extractIfturquieCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const name = stripTags(/<h1\b[^>]*>([\s\S]{1,600}?)<\/h1>/i.exec(html)?.[1] ?? '');
  const url =
    /<link\b[^>]*rel=["']canonical["'][^>]*href=["'](https:\/\/www\.ifturquie\.org\/etkinlik\/[^"']{1,300})["']/i.exec(
      html,
    )?.[1];
  const box =
    /class=["']etkinlik_image_bottom_text["'][^>]*>\s*<strong>([\s\S]{1,300}?)<\/strong>\s*<br\s*\/?>\s*(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})\s*<br\s*\/?>\s*(?:(\d{2})\.(\d{2})\.(\d{4}))?/i.exec(
      html,
    );
  if (!name || !url || !box) return [];
  const [, rawVenue = '', d, m, y, hh, mm, ed, em, ey] = box;
  const place = stripTags(rawVenue);
  if (!IFT_ANKARA_RE.test(place)) return [];
  const day = `${y}-${m}-${d}`;
  const endDay = ed ? `${ey}-${em}-${ed}` : undefined;
  const isRange = endDay !== undefined && endDay > day;
  const slug = url.replace(/\/$/, '').split('/').pop() ?? '';
  return [
    {
      externalId: `ifturquie-${slug.slice(0, 80)}`,
      name,
      // Aralıklı kayıtlar sergi/fuar, tek günlükler gösteri ya da söyleşi
      eventTypeHint: isRange ? `sergi ${name}` : name,
      ...(isRange
        ? {
            startsAtRaw: `${day}T00:00:00+03:00`,
            endsAtRaw: `${endDay}T23:59:00+03:00`,
            allDay: true,
          }
        : { startsAtRaw: `${day}T${hh}:${mm}:00+03:00` }),
      venueName: /^ankara$/i.test(place) ? 'Ankara' : (place.split(',')[0]?.trim() ?? place),
      venueAddress: place,
      venueCity: 'Ankara',
      url,
    },
  ];
}

// ---------------------------------------------------------------- UNITE Ortak Mekan

const TR_WEEKDAY_WORDS = [
  'pazar',
  'pazartesi',
  'salı',
  'çarşamba',
  'perşembe',
  'cuma',
  'cumartesi',
] as const;
const TR_MONTH_WORDS = [
  'ocak',
  'şubat',
  'mart',
  'nisan',
  'mayıs',
  'haziran',
  'temmuz',
  'ağustos',
  'eylül',
  'ekim',
  'kasım',
  'aralık',
] as const;

interface DayHours {
  start: string;
  end?: string;
}

/**
 * "Cumartesi 16.00 – 19.00 · Salı 18.30 – 21.30" metninden verilen günün saatini seçer. Gün adı
 * yazılmamış saat her güne uyar; yalnız başka günlerin saati yazılıysa saat uydurulmaz.
 */
function uniteHoursFor(parts: readonly string[], weekday: number): DayHours | null {
  let general: DayHours | null = null;
  for (const part of parts) {
    const m = /^(.{0,40}?)\s*(\d{1,2})\.(\d{2})(?:\s*[–-]\s*(\d{1,2})\.(\d{2}))?$/u.exec(part);
    if (!m) continue;
    const [, rawLabel = '', h1 = '', m1 = '', h2, m2] = m;
    const hours: DayHours = {
      start: `${pad2(h1)}:${m1}`,
      ...(h2 && m2 ? { end: `${pad2(h2)}:${m2}` } : {}),
    };
    const label = rawLabel.trim().toLocaleLowerCase('tr');
    if (!label) general ??= hours;
    else if (label === TR_WEEKDAY_WORDS[weekday]) return hours;
    else if (label === 'hafta içi' && weekday >= 1 && weekday <= 5) return hours;
    else if (label === 'hafta sonu' && (weekday === 0 || weekday === 6)) return hours;
  }
  return general;
}

interface UniteLdInfo {
  type: string;
  startDay: string;
  endDay: string;
  price?: number;
}

/** Program sayfasındaki `ItemList` JSON-LD'sinden tür, tarih aralığı ve bilet fiyatı. */
function uniteLdInfo(html: string): Map<string, UniteLdInfo> {
  const out = new Map<string, UniteLdInfo>();
  const visit = (node: unknown, depth: number): void => {
    if (depth > 8 || typeof node !== 'object' || node === null) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, depth + 1);
      return;
    }
    const rec = node as Record<string, unknown>;
    const { url, startDate, endDate } = rec;
    if (typeof url === 'string' && typeof startDate === 'string') {
      const startDay = startDate.slice(0, 10);
      const offer = rec['offers'] as { price?: unknown } | undefined;
      const price = Number(offer?.price ?? Number.NaN);
      out.set(url, {
        type: typeof rec['@type'] === 'string' ? rec['@type'] : '',
        startDay,
        endDay: typeof endDate === 'string' ? endDate.slice(0, 10) : startDay,
        ...(Number.isFinite(price) && price >= 0 ? { price } : {}),
      });
      return;
    }
    for (const key of ['@graph', 'itemListElement', 'item']) visit(rec[key], depth + 1);
  };
  for (const m of html.matchAll(
    /<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      visit(JSON.parse(m[1] ?? ''), 0);
    } catch {
      // Bozuk JSON-LD: takvim ızgarası tek başına yeter.
    }
  }
  return out;
}

/**
 * UNITE `/program/?bx-ay=YYYY-MM` ay ızgarası. Her gün kutusunda o günün etkinlikleri
 * `<a class="afis-program-olay|serit" href data-ad="Ad · 18.00 – 20.00">` olarak durur; her gün ayrı
 * seans olur. Saati hiç yazmayan kayıt (sergi) gün boyu aralıktır. Açıklama metni alınmaz.
 */
export function extractUniteProgramCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const head = /afis-program-ay-ad["'][^>]*>\s*([^\s<]{3,10})\s+(\d{4})\s*</.exec(html);
  const month =
    TR_MONTH_WORDS.indexOf(
      (head?.[1] ?? '').toLocaleLowerCase('tr') as (typeof TR_MONTH_WORDS)[number],
    ) + 1;
  if (!head || month === 0) return [];
  const year = head[2] ?? '';

  const ld = uniteLdInfo(html);
  const byUrl = new Map<string, RawEventCandidate>();
  let day = 0;
  const re =
    /afis-program-gun-no["'][^>]*>(\d{1,2})<|<a class="afis-program-(?:olay|serit)(?: [a-z- ]{1,40})?" href="(https:\/\/uniteankara\.com\/etkinlik\/([a-z0-9-]{1,160})\/)" data-ad="([^"]{1,400})"/g;
  for (const m of html.matchAll(re)) {
    if (m[1]) {
      day = Number(m[1]);
      continue;
    }
    const [, , url = '', slug = '', rawLabel = ''] = m;
    if (day < 1 || day > 31) continue;
    const parts = stripTags(decodeHtmlEntities(rawLabel)).split(' · ');
    const isHours = (s: string): boolean => /\d{1,2}\.\d{2}$/.test(s);
    const name = parts.filter((s, i) => i === 0 || !isHours(s)).join(' · ');
    const hourParts = parts.slice(1).filter(isHours);
    if (!name) continue;

    const dayKey = `${year}-${pad2(month)}-${pad2(day)}`;
    const info = ld.get(url);
    const prev = byUrl.get(url);
    if (hourParts.length === 0) {
      if (prev) continue;
      byUrl.set(url, {
        externalId: `unite-${slug}`,
        name,
        eventTypeHint: `${info?.type ?? ''} ${name}`,
        startsAtRaw: `${info?.startDay ?? dayKey}T00:00:00+03:00`,
        endsAtRaw: `${info?.endDay ?? dayKey}T23:59:00+03:00`,
        allDay: true,
        venueName: 'UNITE Ortak Mekan',
        venueAddress: 'Cinnah Caddesi No:7/A, Çankaya',
        venueCity: 'Ankara',
        url,
      });
      continue;
    }

    const hours = uniteHoursFor(hourParts, new Date(`${dayKey}T12:00:00Z`).getUTCDay());
    if (!hours) continue;
    const session = {
      startsAtRaw: `${dayKey}T${hours.start}:00+03:00`,
      ...(hours.end ? { endsAtRaw: `${dayKey}T${hours.end}:00+03:00` } : {}),
    };
    if (prev) {
      if (!prev.sessionsRaw?.some((s) => s.startsAtRaw === session.startsAtRaw)) {
        prev.sessionsRaw = [...(prev.sessionsRaw ?? []), session];
      }
      continue;
    }
    if (byUrl.size >= MAX_ITEMS) break;
    byUrl.set(url, {
      externalId: `unite-${slug}`,
      name,
      eventTypeHint: info?.type === 'SaleEvent' ? 'festival' : `${info?.type ?? ''} ${name}`,
      startsAtRaw: session.startsAtRaw,
      sessionsRaw: [session],
      venueName: 'UNITE Ortak Mekan',
      venueAddress: 'Cinnah Caddesi No:7/A, Çankaya',
      venueCity: 'Ankara',
      url,
      ...(info?.price !== undefined ? { priceMin: info.price, priceMax: info.price } : {}),
    });
  }
  return [...byUrl.values()];
}

// ---------------------------------------------------------------- Tek sayfalık festival sitesi

/**
 * Yalnız kendi festivalini tanıtan sitelerin `@type: Festival` JSON-LD'si (ör. Ankara Kış Festivali).
 * Kaynak yalnız gün verdiği için kayıt gün boyu aralıktır; tanıtım metni alınmaz.
 */
export function extractFestivalLdCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const out: RawEventCandidate[] = [];
  for (const m of html.matchAll(
    /<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let node: Record<string, unknown>;
    try {
      node = JSON.parse(m[1] ?? '') as Record<string, unknown>;
    } catch {
      continue;
    }
    const day = (v: unknown): string =>
      typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '';
    const start = day(node['startDate']);
    const end = day(node['endDate']) || start;
    const { name, url } = node;
    if (node['@type'] !== 'Festival' || typeof name !== 'string' || !start || end < start) continue;
    const loc = node['location'] as
      | { name?: unknown; address?: { streetAddress?: unknown; addressRegion?: unknown } }
      | undefined;
    if (typeof loc?.name !== 'string') continue;
    const status = node['eventStatus'];
    out.push({
      externalId: `${stripTags(name)
        .toLocaleLowerCase('tr')
        .replace(/ı/g, 'i')
        .replace(/ş/g, 's')
        .replace(/[^a-z0-9]+/g, '-')}-${start.slice(0, 4)}`,
      name: stripTags(name),
      eventTypeHint: 'festival',
      startsAtRaw: `${start}T00:00:00+03:00`,
      endsAtRaw: `${end}T23:59:00+03:00`,
      allDay: true,
      venueName: stripTags(loc.name),
      ...(typeof loc.address?.streetAddress === 'string'
        ? { venueAddress: stripTags(loc.address.streetAddress) }
        : {}),
      ...(typeof loc.address?.addressRegion === 'string'
        ? { venueCity: stripTags(loc.address.addressRegion) }
        : {}),
      ...(typeof url === 'string' ? { url } : {}),
      ...(typeof status === 'string' && /cancelled/i.test(status) ? { cancelled: true } : {}),
    });
  }
  return out;
}
