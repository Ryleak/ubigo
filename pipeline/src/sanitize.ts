import { z } from 'zod';

const HTML_TAG_RE = /<[^>]*>?/g;
const CLOSED_BLOCK_RE = /<(script|style|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?<\/\1>/gi;
const UNCLOSED_SCRIPT_RE = /<(script|style)\b[^>]*>[\s\S]*$/gi;
const MULTISPACE_RE = /\s+/g;
const DANGEROUS_SCHEME_RE = /^(?:java\s*script|vb\s*script|data)\s*:/i;

const BASIC_HTML_ENTITIES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(lt|gt|amp|quot|apos|nbsp|#39);/gi, (m) => BASIC_HTML_ENTITIES[m.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function hasControlChar(str: string): boolean {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if ((code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function stripControlChars(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if ((code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f) {
      continue;
    }
    out += str[i];
  }
  return out;
}

/**
 * Strips all HTML/script blocks, encoded tags, and unsafe control characters from untrusted external text.
 * Every scraped or URL-derived string MUST pass through this before entering JSON or UI state.
 */
export function sanitizeText(input: string, maxLength = 500): string {
  let current = stripControlChars(input);

  // Iterate until fixed point (up to 4 passes) to defeat nested (<scr<script>ipt>) or entity-encoded tags.
  for (let pass = 0; pass < 4; pass += 1) {
    const decoded = decodeHtmlEntities(current);
    const withoutClosedBlocks = decoded.replace(CLOSED_BLOCK_RE, ' ');
    const withoutUnclosedScript = withoutClosedBlocks.replace(UNCLOSED_SCRIPT_RE, ' ');
    const withoutTags = withoutUnclosedScript.replace(HTML_TAG_RE, ' ');
    if (withoutTags === current) break;
    current = withoutTags;
  }

  const cleaned = current.replace(/[<>]/g, '').replace(MULTISPACE_RE, ' ').trim();

  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trimEnd() : cleaned;
}

/**
 * Validates that a URL strictly uses https: (rejecting javascript:, data:, vbscript:, http:, etc.)
 * and optionally enforces a hostname allowlist.
 */
export function sanitizeHttpsUrl(rawUrl: string, allowedHosts?: readonly string[]): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (hasControlChar(trimmed)) return null;

  const decodedSchemeProbe = decodeHtmlEntities(trimmed).replace(/\s+/g, '');
  if (DANGEROUS_SCHEME_RE.test(decodedSchemeProbe)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local')) return null;

  if (allowedHosts && allowedHosts.length > 0) {
    const allowed = allowedHosts.some((h) => {
      const target = h.toLowerCase();
      return host === target || host.endsWith(`.${target}`);
    });
    if (!allowed) return null;
  }

  return parsed.toString();
}

export const SafeTextSchema = (maxLength = 300) =>
  z
    .string()
    .transform((v) => sanitizeText(v, maxLength))
    .refine((v) => v.length > 0, { message: 'Boş veya geçersiz metin' });

export const SafeHttpsUrlSchema = (allowedHosts?: readonly string[]) =>
  z
    .string()
    .transform((v) => sanitizeHttpsUrl(v, allowedHosts))
    .refine((v): v is string => v !== null, {
      message: 'Yalnızca güvenli HTTPS adresleri kabul edilir',
    });
