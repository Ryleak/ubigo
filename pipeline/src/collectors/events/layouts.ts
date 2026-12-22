import type { RawEventCandidate } from './parser.js';

/**
 * Kaynağa özgü sunucu HTML/JSON düzenleri için aday çıkarıcılar.
 *
 * Girdi her zaman güvenilmezdir: etiketler atılır, yalnız ad / tarih / saat / salon / tür / bağlantı
 * okunur; açıklama metni ve görseller alınmaz. Sonuçlar `parseEventDocument` içinde sanitize +
 * Zod'dan geçer.
 */

const MAX_HTML_BYTES = 3_000_000;
const MAX_ITEMS = 400;

const MONTHS: Record<string, number> = {
  ocak: 1,
  subat: 2,
  mart: 3,
  nisan: 4,
  mayis: 5,
  haziran: 6,
  temmuz: 7,
  agustos: 8,
  eylul: 9,
  ekim: 10,
  kasim: 11,
  aralik: 12,
};

function foldTr(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
}

export function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => safeCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_, d: string) => safeCodePoint(Number.parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function safeCodePoint(cp: number): string {
  if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return '';
  return String.fromCodePoint(cp);
}

function stripTags(s: string): string {
  return decodeHtmlEntities(s.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n: number | string): string {
  return String(n).padStart(2, '0');
}

/** "14 Aralık 2026" → "2026-12-14" */
function trDayToKey(raw: string): string | undefined {
  const m = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(\d{4})/.exec(raw);
  if (!m) return undefined;
  const month = MONTHS[foldTr(m[2] ?? '')];
  if (!month) return undefined;
  const key = `${m[3]}-${pad2(month)}-${pad2(m[1] ?? '')}`;
  return Number.isNaN(Date.parse(`${key}T00:00:00+03:00`)) ? undefined : key;
}

function safeHttpsHref(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const href = decodeHtmlEntities(raw).trim();
  try {
    const u = new URL(href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- CerModern

/**
 * CerModern `/etkinlikler` (`event-box`) ve `/sergiler` (`exhibition-box`) kartları.
 * Listede saat yok; kayıt gün boyu (`allDay`) olarak işaretlenir, saat uydurulmaz.
 */
/**
 * CerModern detay sayfasındaki "Tarihi:" satırından saat okur ("15.12.2026 / 20.30",
 * "14 Aralık / 20.00"). Satırdaki gün, kartın günüyle tutmazsa saat kullanılmaz.
 */
export function readCermodernDetailTime(detailHtml: string, dayKey: string): string | undefined {
  const li = /<strong>\s*Tarihi\s*:?\s*<\/strong>([\s\S]{0,200}?)<\/li>/i.exec(detailHtml);
  const text = stripTags(li?.[1] ?? '');
  const time = /\/\s*(\d{1,2})[.:](\d{2})(?!\d)/.exec(text);
  if (!time) return undefined;
  const day = Number(dayKey.slice(8, 10));
  const month = Number(dayKey.slice(5, 7));
  const dmy = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(text);
  const dm = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)/.exec(text);
  const sameDay = dmy
    ? `${dmy[3]}-${pad2(dmy[2] ?? '')}-${pad2(dmy[1] ?? '')}` === dayKey
    : dm
      ? Number(dm[1]) === day && MONTHS[foldTr(dm[2] ?? '')] === month
      : false;
  const hh = Number(time[1]);
  if (!sameDay || hh > 23) return undefined;
  return `${dayKey}T${pad2(hh)}:${time[2]}:00+03:00`;
}

export function extractCermodernCandidates(
  html: string,
  detailDocs?: ReadonlyMap<string, string>,
): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const parts = html.split(/<div\b[^>]*class=["'](?=(?:event|exhibition)-box["'])/i).slice(1);
  const out: RawEventCandidate[] = [];
  for (const part of parts.slice(0, MAX_ITEMS)) {
    const isExhibition = part.startsWith('exhibition-box');
    const href = safeHttpsHref(/<a\b[^>]*href=["']([^"']+)["']/i.exec(part)?.[1]);
    const name = stripTags(/<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(part)?.[1] ?? '');
    const category = stripTags(
      /class=["']category["'][^>]*>([\s\S]*?)<\/span>/i.exec(part)?.[1] ?? '',
    );
    const dateIdx = part.search(/class=["']date["']/i);
    const dateText =
      dateIdx >= 0 ? stripTags(part.slice(dateIdx, dateIdx + 400).replace(/^[^>]*>/, '')) : '';
    const days = [...dateText.matchAll(/\d{1,2}\s+[A-Za-zÇĞİÖŞÜçğıöşü]+\s+\d{4}/g)]
      .map((m) => trDayToKey(m[0]))
      .filter((k): k is string => Boolean(k));
    const startKey = days[0];
    const endKey = days[1] ?? startKey;
    if (!href || !name || !startKey || !endKey || endKey < startKey) continue;
    const slug = new URL(href).pathname.replace(/^\/+|\/+$/g, '').slice(0, 100);

    const detail = !isExhibition && startKey === endKey ? detailDocs?.get(href) : undefined;
    const timed = detail ? readCermodernDetailTime(detail, startKey) : undefined;

    out.push({
      externalId: `cermodern-${slug}`,
      name,
      eventTypeHint: isExhibition ? `sergi ${name}` : `${category} ${name}`,
      ...(timed
        ? { startsAtRaw: timed }
        : {
            startsAtRaw: `${startKey}T00:00:00+03:00`,
            endsAtRaw: `${endKey}T23:59:00+03:00`,
            allDay: true,
          }),
      venueName: 'CerModern',
      venueCity: 'Ankara',
      url: href,
    });
  }
  return out;
}

// ---------------------------------------------------------------- CSO Ada Ankara

/** CSO Ada `/tr/Event` takvimi: `data-date="14 ARALIK 2026"` + `data-events='[{title,url,time}]'`. */
export function extractCsoCalendarCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const out: RawEventCandidate[] = [];
  const seen = new Set<string>();
  const re = /data-date=["']([^"']{6,40})["'][^>]*?data-events='([^']{2,20000})'/gi;
  for (const m of html.matchAll(re)) {
    const dayKey = trDayToKey(decodeHtmlEntities(m[1] ?? ''));
    if (!dayKey) continue;
    let list: unknown;
    try {
      list = JSON.parse(decodeHtmlEntities(m[2] ?? ''));
    } catch {
      continue;
    }
    if (!Array.isArray(list)) continue;
    for (const item of list.slice(0, 40)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      // Konuk topluluk eki ("… - Ankara DT", "… - Ankara DOB") ad değil; kaldırılınca aynı oyunun
      // Devlet Tiyatroları / DOB kaydıyla tek kartta birleşir.
      const title = typeof rec['title'] === 'string' ? stripTags(rec['title']) : '';
      const company = /\s+[-–]\s+[A-Za-zÇĞİÖŞÜçğıöşü]+\s+(DT|DOB)$/u.exec(title);
      const name = company ? title.slice(0, company.index) : title;
      // Topluluk eki türü de söyler: DT → tiyatro, DOB → opera/bale.
      const typeHint =
        company?.[1] === 'DT' ? 'tiyatro' : company?.[1] === 'DOB' ? 'opera bale' : '';
      const url = safeHttpsHref(typeof rec['url'] === 'string' ? rec['url'] : undefined);
      const time =
        typeof rec['time'] === 'string' ? /^(\d{1,2})[:.](\d{2})$/.exec(rec['time'].trim()) : null;
      if (!name || !url || !time) continue;
      const startsAtRaw = `${dayKey}T${pad2(time[1] ?? '')}:${time[2]}:00+03:00`;
      const idMatch = /\/event\/detail\/(\d{1,9})\/(\d{1,9})\//i.exec(url);
      const key = `${url}|${startsAtRaw}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...(idMatch ? { externalId: `csoada-${idMatch[2]}-${dayKey}` } : {}),
        name,
        eventTypeHint: `${typeHint} ${name}`,
        startsAtRaw,
        venueName: 'CSO Ada Ankara',
        venueCity: 'Ankara',
        url: url.replace(/^http:/, 'https:'),
      });
      if (out.length >= MAX_ITEMS) return out;
    }
  }
  return out;
}

// ---------------------------------------------------------------- ABB Kültür Sanat

/** `kultursanat.ankara.bel.tr/event` listesi: `schedule-one__single` blokları. */
export function extractAbbScheduleCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const parts = html.split(/<div\b[^>]*class=["']schedule-one__single["'][^>]*>/i).slice(1);
  const out: RawEventCandidate[] = [];
  for (const block of parts.slice(0, MAX_ITEMS)) {
    const title =
      /schedule-one__title["'][^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(
        block,
      );
    const url = safeHttpsHref(title?.[1]);
    const name = stripTags(title?.[2] ?? '');
    const dt = /<p>\s*(\d{2})\.(\d{2})\.(\d{4})\s*<br\s*\/?>\s*(\d{1,2}):(\d{2})/i.exec(block);
    const badge = stripTags(
      /class=["']event-badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block)?.[1] ?? '',
    );
    const venueRaw = /icon-pin[\s\S]*?<p>([\s\S]*?)<\/p>/i.exec(block)?.[1] ?? '';
    const venueParts = venueRaw
      .split(/<br\s*\/?>/i)
      .map(stripTags)
      .filter(Boolean);
    let venueName = venueParts[0] ?? '';
    if (!url || !name || !dt || !venueName) continue;
    if (/kocatepe/i.test(name) && /^k[üu]lt[üu]r ve sanat merkezi$/i.test(venueName)) {
      venueName = 'Kocatepe Kültür Merkezi';
    }
    const slug = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
    out.push({
      externalId: `abb-${slug.slice(0, 100)}`,
      name,
      eventTypeHint: `${badge} ${name}`,
      startsAtRaw: `${dt[3]}-${dt[2]}-${dt[1]}T${pad2(dt[4] ?? '')}:${dt[5]}:00+03:00`,
      venueName,
      venueCity: venueParts[1] ?? 'Ankara',
      url,
    });
  }
  return out;
}

// ---------------------------------------------------------------- Devlet Opera ve Balesi

/** `apimain.operabale.gov.tr/v1/web/temsil/mudurluk/listele/{id}` JSON temsil listesi. */
export function extractDobTemsilCandidates(doc: string): RawEventCandidate[] {
  if (doc.length > MAX_HTML_BYTES) return [];
  let data: unknown;
  try {
    data = JSON.parse(doc);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: RawEventCandidate[] = [];
  for (const item of data.slice(0, MAX_ITEMS)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const str = (k: string): string => (typeof rec[k] === 'string' ? (rec[k] as string) : '');
    const name = stripTags(str('eserAdi'));
    const dateRaw = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(str('oyunTarihi'));
    const venueName = stripTags(str('sahneAdi'));
    const seo = str('seoUrl');
    if (!name || !dateRaw || !venueName || !/^[a-z0-9][a-z0-9-]{1,160}$/i.test(seo)) continue;
    const hours = Array.isArray(rec['oyunSaatleri'])
      ? (rec['oyunSaatleri'] as unknown[])
          .map((h) => (typeof h === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(h.trim()) : null))
          .filter((h): h is RegExpExecArray => h !== null)
      : [];
    const sessions = (hours.length > 0 ? hours : [null]).map((h) => ({
      startsAtRaw: h
        ? `${dateRaw[1]}T${pad2(h[1] ?? '')}:${h[2]}:00+03:00`
        : `${dateRaw[1]}T${dateRaw[2]}:${dateRaw[3]}:00+03:00`,
    }));
    const ticket = safeHttpsHref(str('seoFullUrl'));
    out.push({
      externalId: `dob-${seo}-${dateRaw[1]}`,
      name,
      eventTypeHint: `${str('eserAnaGrupAdi')} ${str('eserGrupAdi')} ${name}`,
      startsAtRaw: sessions[0]?.startsAtRaw ?? `${dateRaw[1]}T${dateRaw[2]}:${dateRaw[3]}:00+03:00`,
      sessionsRaw: sessions,
      venueName,
      venueCity: 'Ankara',
      url: `https://www.operabale.gov.tr/eser/${seo}`,
      ...(ticket && /^https:\/\/(www\.)?biletinial\.com\//i.test(ticket)
        ? { ticketUrl: ticket }
        : {}),
    });
  }
  return out;
}

// ---------------------------------------------------------------- Bubilet (Next.js RSC)

/** Dengeli köşeli/süslü parantezle biten JSON dilimini döndürür (dizgi içi parantezleri atlar). */
export function sliceBalanced(s: string, start: number, maxLen = 2_000_000): string | undefined {
  const open = s[start];
  const close = open === '[' ? ']' : open === '{' ? '}' : undefined;
  if (!close) return undefined;
  let depth = 0;
  let inStr = false;
  const end = Math.min(s.length, start + maxLen);
  for (let i = start; i < end; i += 1) {
    const ch = s[i];
    if (inStr) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '[' || ch === '{') depth += 1;
    else if (ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return undefined;
}

/**
 * Bubilet şehir sayfası: RSC yükündeki `"citySlug":"ankara","events":[...]` listesi
 * (ad, slug, seans tarihleri, salon, başlangıç fiyatı). Görsel ve sanatçı listesi alınmaz.
 */
export function extractBubiletRscCandidates(
  html: string,
  citySlug = 'ankara',
): RawEventCandidate[] {
  if (html.length > 4_000_000) return [];
  // RSC yükü JS dizgisi içindedir; ad içindeki tırnaklar (\\\") JSON kaçışı olarak kalmalı.
  const doc = html.replace(/\\(["\\])/g, '$1');
  const out: RawEventCandidate[] = [];
  const seen = new Set<string>();
  // Şehir ve kategori sayfalarındaki etkinlik dizileri aynı biçimdedir.
  const marker = '"events":[';
  let from = 0;
  for (;;) {
    const at = doc.indexOf(marker, from);
    if (at < 0) break;
    from = at + marker.length;
    const arr = sliceBalanced(doc, from - 1);
    if (!arr) continue;
    let list: unknown;
    try {
      list = JSON.parse(arr);
    } catch {
      continue;
    }
    if (!Array.isArray(list)) continue;
    for (const item of list.slice(0, MAX_ITEMS)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const name = typeof rec['name'] === 'string' ? stripTags(rec['name']) : '';
      const slug = typeof rec['slug'] === 'string' ? rec['slug'] : '';
      if (!name || !/^[a-z0-9][a-z0-9-]{1,160}$/i.test(slug) || seen.has(slug)) continue;
      const dates = Array.isArray(rec['dates'])
        ? (rec['dates'] as unknown[]).filter(
            (d): d is string =>
              typeof d === 'string' &&
              /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(d),
          )
        : [];
      const venues = Array.isArray(rec['venues']) ? (rec['venues'] as unknown[]) : [];
      const v0 =
        venues[0] && typeof venues[0] === 'object'
          ? (venues[0] as Record<string, unknown>)
          : undefined;
      const venueName = typeof v0?.['name'] === 'string' ? stripTags(v0['name']) : '';
      if (dates.length === 0 || !venueName) continue;
      // Birden çok salonda hangi tarihin nerede olduğu listede yazmaz; yanlış yer gösterilmez.
      if (venues.length > 1 && dates.length > 1) continue;
      seen.add(slug);
      const price =
        typeof rec['price'] === 'number' && rec['price'] >= 0 ? rec['price'] : undefined;
      const tags = Array.isArray(rec['tags'])
        ? (rec['tags'] as unknown[])
            .map((t) =>
              t && typeof t === 'object' ? (t as Record<string, unknown>)['name'] : undefined,
            )
            .filter((t): t is string => typeof t === 'string')
            .join(' ')
        : '';
      out.push({
        externalId: `bubilet-${typeof rec['id'] === 'number' ? rec['id'] : slug}`,
        name,
        eventTypeHint: `${tags} ${name}`,
        startsAtRaw: dates[0] ?? '',
        sessionsRaw: dates.slice(0, 60).map((d) => ({ startsAtRaw: d })),
        venueName,
        venueCity: 'Ankara',
        ...(rec['isFreeTicket'] === true ? { isFree: true } : {}),
        ...(price !== undefined && rec['isFreeTicket'] !== true ? { priceMin: price } : {}),
        ...(rec['isSoldOut'] === true ? { soldOut: true } : {}),
        url: `https://www.bubilet.com.tr/${citySlug}/etkinlik/${slug}`,
      });
    }
  }
  return out;
}
