import { createHash } from 'node:crypto';

const TURKISH_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  I: 'i',
  İ: 'i',
  i: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
  â: 'a',
  Â: 'a',
  î: 'i',
  Î: 'i',
  û: 'u',
  Û: 'u',
};

const COMBINING_MARKS_RE = /[\u0300-\u036f]/g;
const NON_ALNUM_RE = /[^a-z0-9]+/g;

/**
 * Normalizes Turkish and ASCII text into lowercase ASCII tokens for fuzzy matching and dedupe.
 */
export function normalizeTurkish(input: string): string {
  let mapped = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i] ?? '';
    mapped += TURKISH_CHAR_MAP[ch] ?? ch;
  }

  return mapped
    .normalize('NFD')
    .replace(COMBINING_MARKS_RE, '')
    .toLowerCase()
    .replace(NON_ALNUM_RE, ' ')
    .trim();
}

/**
 * Generates a SlugSchema-compatible slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`) from Turkish text.
 */
export function slugifyTurkish(input: string, maxLength = 96): string {
  const normalized = normalizeTurkish(input)
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');
  const trimmed =
    normalized.length > maxLength ? normalized.slice(0, maxLength).replace(/-+$/g, '') : normalized;
  return trimmed.length >= 2 ? trimmed : 'mekan';
}

/**
 * Computes a short deterministic hex digest (default 6 chars) for collision-free entity IDs.
 */
export function shortHash(input: string, length = 6): string {
  return createHash('sha256').update(input).digest('hex').slice(0, length);
}
