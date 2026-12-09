import {
  PROMO_SPAM_PATTERNS,
  RAW_XSS_PATTERNS,
  hasExcessiveUppercase,
  isDisallowedExternalUrl,
} from '../community/spam-filter.js';
import { normalizeTurkish } from '../core/text-tr.js';

/** `data/moderation/yasakli-kelimeler.json` biçimi. */
export interface ProfanityList {
  /** Normalize edilmiş (ASCII, küçük harf) kelimenin tam eşleşmesi. */
  tamKelime: string[];
  /** Bu köklerle başlayan kelimeler. Kısa ve masum kelimelere denk gelebilecek kök eklenmez. */
  kok: string[];
}

export interface ModerationResult {
  accepted: boolean;
  reasons: string[];
}

/** Google Haritalar kısa bağlantısı, genel `goo.gl` engelinden ayrı tutulur. */
const MAPS_SHORT_HOST = 'maps.app.goo.gl';

export function findProfanity(text: string, list: ProfanityList): string | null {
  const tokens = normalizeTurkish(text).split(/\s+/).filter(Boolean);
  const exact = new Set(list.tamKelime);
  for (const token of tokens) {
    if (exact.has(token)) return token;
    if (list.kok.some((root) => token.startsWith(root))) return token;
  }
  return null;
}

export function checkUrl(raw: string, allowedHosts?: readonly string[]): string | null {
  const value = raw.trim();
  if (!value) return null;
  let host: string;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return 'Yalnız https bağlantısı kabul edilir';
    host = parsed.hostname.toLowerCase();
  } catch {
    return 'Geçersiz bağlantı';
  }
  if (host !== MAPS_SHORT_HOST) {
    const issue = isDisallowedExternalUrl(value);
    if (issue) return issue;
  }
  if (allowedHosts && !allowedHosts.some((h) => host === h || host.endsWith(`.${h}`))) {
    return `Bu alana yalnız ${allowedHosts.join(', ')} bağlantısı girilebilir`;
  }
  return null;
}

/**
 * Screens one form response: HTML/script, profanity and insults, advertising spam,
 * shouting, link spam and unsafe links. Rejected responses never reach the data files.
 */
export function moderateResponse(
  texts: readonly string[],
  urls: readonly { value: string; allowedHosts?: readonly string[] }[],
  profanity: ProfanityList,
): ModerationResult {
  const reasons: string[] = [];
  const joined = texts.filter(Boolean).join('\n');

  if (RAW_XSS_PATTERNS.some((re) => re.test(joined))) {
    reasons.push('HTML veya script içeriyor');
  }
  const bad = findProfanity(joined, profanity);
  if (bad) reasons.push('Küfür veya hakaret içeriyor');

  const norm = normalizeTurkish(joined);
  if (PROMO_SPAM_PATTERNS.some((re) => re.test(norm) || re.test(joined))) {
    reasons.push('Reklam veya promosyon kalıbı içeriyor');
  }
  if (texts.some((t) => hasExcessiveUppercase(t))) {
    reasons.push('Büyük harfle bağırma');
  }
  if ((joined.match(/https?:\/\/\S+/gi)?.length ?? 0) >= 3) {
    reasons.push('Metin içinde çok fazla bağlantı');
  }
  if (/(?:http:\/\/|java\s*script:|vb\s*script:)/i.test(joined)) {
    reasons.push('Metinde güvensiz bağlantı var');
  }
  for (const url of urls) {
    const issue = checkUrl(url.value, url.allowedHosts);
    if (issue) reasons.push(`Bağlantı reddedildi: ${issue}`);
  }

  return { accepted: reasons.length === 0, reasons };
}
