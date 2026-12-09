import type { RawEventCandidate } from './parser.js';

/**
 * `<div class="concert">` blokları halinde sunucu tarafında üretilen konser listeleri için
 * (ör. Bilkent Konser Salonu `ticket.bilkent.edu.tr/live`) aday çıkarıcı.
 *
 * HTML güvenilmez kabul edilir: etiketler atılır, yalnız ad / salon / tarih / bilet linki okunur;
 * sonuçlar `parseEventDocument` içinde sanitize + Zod'dan geçer. Program metni kopyalanmaz.
 */

const MAX_HTML_BYTES = 3_000_000;
const MAX_BLOCKS = 300;

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  ocak: 1,
  subat: 2,
  şubat: 2,
  mart: 3,
  nisan: 4,
  mayis: 5,
  mayıs: 5,
  haziran: 6,
  temmuz: 7,
  agustos: 8,
  ağustos: 8,
  eylul: 9,
  eylül: 9,
  ekim: 10,
  kasim: 11,
  kasım: 11,
  aralik: 12,
  aralık: 12,
};

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function classText(block: string, cls: string): string | undefined {
  const re = new RegExp(`<div\\b[^>]*class=["']${cls}["'][^>]*>([\\s\\S]*?)<\\/div>`, 'i');
  const m = re.exec(block);
  const text = m?.[1] ? stripTags(m[1]) : '';
  return text || undefined;
}

/** "19 December 2026 - Saturday, 20:00" / "19 Aralık 2026 - Cumartesi, 20:00" → ISO (+03:00). */
export function parseConcertDate(raw: string): string | undefined {
  const m = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(\d{4})[^\d]*(\d{1,2})[:.](\d{2})/.exec(raw);
  if (!m) return undefined;
  const [, d = '', monthWord = '', y = '', hh = '', mm = ''] = m;
  const month = MONTHS[monthWord.toLocaleLowerCase('tr')] ?? MONTHS[monthWord.toLowerCase()];
  if (!month) return undefined;
  const iso = `${y}-${String(month).padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm}:00+03:00`;
  return Number.isNaN(Date.parse(iso)) ? undefined : iso;
}

export function extractConcertBlockCandidates(html: string): RawEventCandidate[] {
  if (html.length > MAX_HTML_BYTES) return [];
  const parts = html.split(/<div\b[^>]*class=["']concert["'][^>]*>/i).slice(1, MAX_BLOCKS + 1);
  const out: RawEventCandidate[] = [];

  for (const block of parts) {
    const name = classText(block, 'concert-name');
    const venueName = classText(block, 'concert-place');
    const dateText = classText(block, 'concert-date');
    const startsAtRaw = dateText ? parseConcertDate(dateText) : undefined;
    const href = /<a\b[^>]*href=["']([^"']*\/bilet\/(\d{1,8})[^"']*)["']/i.exec(block);
    if (!name || !venueName || !startsAtRaw || !href?.[1] || !href[2]) continue;

    const typeText = classText(block, 'concert-type');
    const soldOut = /t[uü]kendi|sold\s*out/i.test(stripTags(block));

    out.push({
      externalId: `bilet-${href[2]}`,
      name,
      eventTypeHint: `${typeText ?? ''} klasik ${name}`,
      startsAtRaw,
      venueName,
      venueCity: 'Ankara',
      ...(soldOut ? { soldOut: true } : {}),
      url: href[1],
    });
  }
  return out;
}
