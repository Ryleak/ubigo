import { normalizedNameSimilarity } from '../core/dedupe.js';
import { normalizeTurkish } from '../core/text-tr.js';
import { sanitizeHttpsUrl } from '../sanitize.js';
import type { Place, SpamReasonCode } from '../schemas/index.js';
import type { ParsedCommunityIssue } from './parser.js';

export interface SafetyEvaluationResult {
  accepted: boolean;
  reasons: SpamReasonCode[];
  primaryReason?: SpamReasonCode;
  flags: string[];
  duplicatePlaceSlug?: string;
}

export const RAW_XSS_PATTERNS: readonly RegExp[] = [
  /<\s*(?:script|iframe|svg|img|object|embed|style|math|link|meta|body)\b/i,
  /<\s*\/\s*script\s*>/i,
  /\bon(?:error|load|click|mouseover|focus|mouseenter|animationstart)\s*=/i,
  /(?:java\s*script|vb\s*script|data\s*:\s*text\/html)\s*:/i,
  /&lt;\s*(?:script|iframe|svg|img)/i,
  /&#0*60;\s*(?:script|iframe|svg|img)/i,
  /&#x0*3c;\s*(?:script|iframe|svg|img)/i,
];

const BLOCKED_LINK_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'cutt.ly',
  'rb.gy',
  'ow.ly',
  'is.gd',
  'rebrand.ly',
  'goo.gl',
  't.me',
  'telegram.me',
  'wa.me',
  'chat.whatsapp.com',
  'discord.gg',
]);

const IPV4_HOST_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export const PROMO_SPAM_PATTERNS: readonly RegExp[] = [
  /%\s*\d{1,3}\s*indirim/i,
  /\bindirim\s*kodu\b/i,
  /\bkupon\s*kodu\b/i,
  /\bpromosyon\s*kodu\b/i,
  /\bhemen\s*(?:satin\s*al|tikla|siparis)\b/i,
  /\bfirsati\s*kacirma\b/i,
  /\bsponsorlu\b/i,
  /\breklam\s*(?:isbirligi|verin)\b/i,
  /\btanitim\s*yazisi\b/i,
  /\bucretsiz\s*kargo\b/i,
  /\bcasino\b/i,
  /\bcanli\s*bahis\b/i,
  /\bdeneme\s*bonusu\b/i,
  /\bfreespin\b/i,
  /\bkripto\s*sinyal\b/i,
  /\bforex\b/i,
  /\btakipci\s*satin\b/i,
  /\bseo\s*hizmeti\b/i,
  /\bbacklink\b/i,
  /\bwhatsapp\s*(?:hatti|siparis)\b/i,
  /\bdm['’]?den\s*ulas/i,
  /!{4,}/,
];

const INSECURE_BODY_LINK_RE =
  /(?:http:\/\/|java\s*script:|vb\s*script:|https?:\/\/(?:bit\.ly|tinyurl\.com|t\.co|t\.me|wa\.me)\/)/i;

export function hasExcessiveUppercase(text: string): boolean {
  const letters = text.match(/[A-Za-zÇĞİÖŞÜçğıöşü]/g);
  if (!letters || letters.length < 25) return false;
  const upperCount = letters.filter((ch) => ch === ch.toLocaleUpperCase('tr-TR')).length;
  return upperCount / letters.length > 0.65;
}

export function isDisallowedExternalUrl(rawUrl: string): string | null {
  const safe = sanitizeHttpsUrl(rawUrl);
  if (!safe) return 'Yalnızca geçerli HTTPS bağlantıları kabul edilir';

  let parsed: URL;
  try {
    parsed = new URL(safe);
  } catch {
    return 'Geçersiz URL biçimi';
  }

  const host = parsed.hostname.toLowerCase();
  if (IPV4_HOST_RE.test(host)) {
    return 'Doğrudan IP adresi içeren bağlantılar engellenir';
  }
  for (const blocked of BLOCKED_LINK_HOSTS) {
    if (host === blocked || host.endsWith(`.${blocked}`)) {
      return `Kısaltılmış veya yönlendirme/sohbet spam bağlantısı (${blocked}) engellendi`;
    }
  }
  return null;
}

function looksLikeUrlCandidate(value: string): boolean {
  const trimmed = value.trim();
  return /^(?:https?:\/\/|http:\/\/|ftp:\/\/|javascript:|vbscript:|data:|www\.)/i.test(trimmed);
}

/**
 * Evaluates a parsed community Issue Form submission for XSS/HTML injection,
 * unsafe/shortener URLs, promotional/gambling/SEO spam, and incomplete/duplicate entries.
 */
export function evaluateCommunitySafety(
  parsed: ParsedCommunityIssue,
  existingPlaces: readonly Place[] = [],
): SafetyEvaluationResult {
  const reasons = new Set<SpamReasonCode>();
  const flags: string[] = [];

  // 1. Inspect raw fields for XSS / HTML / dangerous scheme payloads
  const rawValues = Object.values(parsed.rawFields).filter(Boolean);
  for (const raw of rawValues) {
    if (RAW_XSS_PATTERNS.some((re) => re.test(raw))) {
      reasons.add('xss-or-html');
      flags.push('Ham HTML, script etiketi veya tehlikeli URI şeması tespit edildi');
      break;
    }
  }

  // 2. Validate provided URLs strictly
  const rawLink = parsed.rawFields.link.trim();
  if (rawLink) {
    const urlIssue = isDisallowedExternalUrl(rawLink);
    if (urlIssue) {
      reasons.add('unsafe-url');
      flags.push(urlIssue);
    }
  }

  const rawPageUrl = parsed.rawFields.pageUrl.trim();
  if (parsed.kind === 'hata-bildirimi' && rawPageUrl && looksLikeUrlCandidate(rawPageUrl)) {
    const pageUrlIssue = isDisallowedExternalUrl(rawPageUrl);
    if (pageUrlIssue) {
      reasons.add('unsafe-url');
      flags.push(`Bildirim bağlantısı reddedildi: ${pageUrlIssue}`);
    }
  }

  const bodyText =
    parsed.kind === 'mekan-onerisi'
      ? `${parsed.rawFields.title} ${parsed.rawFields.placeName} ${parsed.rawFields.reason}`
      : `${parsed.rawFields.title} ${parsed.rawFields.details}`;

  if (INSECURE_BODY_LINK_RE.test(bodyText)) {
    reasons.add('unsafe-url');
    flags.push('Açıklama içinde HTTP, tehlikeli şema veya kısaltılmış spam bağlantısı bulundu');
  }

  // 3. Detect advertising, coupon, gambling, crypto, or shouting spam
  const normBody = normalizeTurkish(bodyText);
  if (
    PROMO_SPAM_PATTERNS.some((re) => re.test(normBody) || re.test(bodyText)) ||
    hasExcessiveUppercase(parsed.clean.reason || parsed.clean.details)
  ) {
    reasons.add('advertisement-spam');
    flags.push('Reklam, promosyon, kupon, bahis veya aşırı büyük harf spam kalıbı tespit edildi');
  }

  const embeddedHttpsCount = bodyText.match(/https?:\/\/\S+/gi)?.length ?? 0;
  if (embeddedHttpsCount >= 3) {
    reasons.add('advertisement-spam');
    flags.push('Metin içinde aşırı sayıda dış bağlantı (link spam)');
  }

  // 4. Completeness & duplicate checks
  let duplicatePlaceSlug: string | undefined;
  if (parsed.kind === 'mekan-onerisi') {
    if (parsed.clean.placeName.length < 2 || parsed.clean.neighborhoodText.length < 2) {
      reasons.add('duplicate-or-incomplete');
      flags.push('Mekan adı veya semt bilgisi eksik/yetersiz');
    } else if (parsed.clean.reason.length < 12) {
      reasons.add('duplicate-or-incomplete');
      flags.push('Öneri gerekçesi en az 12 karakter olmalı');
    }

    const normNeighborhood = normalizeTurkish(parsed.clean.neighborhoodText);
    for (const existing of existingPlaces) {
      const sim = normalizedNameSimilarity(parsed.clean.placeName, existing.name);
      const sameNeighborhood =
        normNeighborhood.includes(normalizeTurkish(existing.neighborhoodLabel)) ||
        normNeighborhood.includes(normalizeTurkish(existing.neighborhood));
      if (sim >= 0.9 && (sameNeighborhood || sim >= 0.96)) {
        duplicatePlaceSlug = existing.slug;
        reasons.add('duplicate-or-incomplete');
        flags.push(`Mevcut kayıt ile yinelenen öneri adayı: ${existing.slug}`);
        break;
      }
    }
  } else {
    if (parsed.clean.pageUrlOrLabel.length < 2 || parsed.clean.details.length < 10) {
      reasons.add('duplicate-or-incomplete');
      flags.push('Bildirim için ilgili sayfa/kayıt adı veya detay açıklaması yetersiz');
    }
  }

  const orderedReasons = [...reasons];
  const primaryReason = orderedReasons[0];

  return {
    accepted: orderedReasons.length === 0,
    reasons: orderedReasons,
    ...(primaryReason ? { primaryReason } : {}),
    flags,
    ...(duplicatePlaceSlug ? { duplicatePlaceSlug } : {}),
  };
}
