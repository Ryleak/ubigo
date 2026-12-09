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
 * Normalizes Turkish and ASCII text for accent/case-insensitive client search:
 * folds ı/i/İ/I, ş/s, ğ/g, ç/c, ö/o, ü/u and collapses punctuation.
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

/** Splits a user query into normalized search tokens. */
export function tokenizeQuery(query: string): string[] {
  const normalized = normalizeTurkish(query);
  if (!normalized) return [];
  return normalized.split(' ').filter((token) => token.length > 0);
}

export interface SearchableFields {
  name: string;
  subcategories: string[];
  neighborhoodLabel: string;
  neighborhood: string;
  district: string;
  summary: string;
  tags: string[];
  tagLabels?: string[];
  address?: string;
}

interface NormalizedIndex {
  name: string;
  subcategories: string;
  location: string;
  tags: string;
  summary: string;
}

const indexCache = new WeakMap<SearchableFields, NormalizedIndex>();

function getNormalizedIndex(item: SearchableFields): NormalizedIndex {
  const cached = indexCache.get(item);
  if (cached) return cached;

  const built: NormalizedIndex = {
    name: normalizeTurkish(item.name),
    subcategories: normalizeTurkish(item.subcategories.join(' ')),
    location: normalizeTurkish(
      `${item.neighborhoodLabel} ${item.neighborhood} ${item.district} ${item.address ?? ''}`,
    ),
    tags: normalizeTurkish(`${item.tags.join(' ')} ${(item.tagLabels ?? []).join(' ')}`),
    summary: normalizeTurkish(item.summary),
  };
  indexCache.set(item, built);
  return built;
}

function scoreFieldMatch(field: string, token: string, weight: number): number {
  if (!field) return 0;
  const words = field.split(' ');
  for (const w of words) {
    if (w === token) return weight * 1.6;
    if (w.startsWith(token)) return weight * 1.25;
  }
  return field.includes(token) ? weight : 0;
}

/**
 * Scores a place against normalized query tokens using AND semantics across all tokens.
 * Returns 0 if any token fails to match.
 */
export function scoreSearchMatch(item: SearchableFields, tokens: string[]): number {
  if (tokens.length === 0) return 1;
  const idx = getNormalizedIndex(item);
  let total = 0;

  for (const token of tokens) {
    const tokenScore =
      scoreFieldMatch(idx.name, token, 10) +
      scoreFieldMatch(idx.subcategories, token, 8) +
      scoreFieldMatch(idx.location, token, 6) +
      scoreFieldMatch(idx.tags, token, 5) +
      scoreFieldMatch(idx.summary, token, 3);

    if (tokenScore === 0) return 0;
    total += tokenScore;
  }

  return total;
}

/**
 * Basit liste araması: tüm sorgu kelimeleri verilen alanların birleşiminde geçmeli
 * (Türkçe harf ve büyük/küçük harf duyarsız). Boş sorgu her kaydı geçirir.
 */
export function matchesQuery(query: string, fields: readonly (string | undefined)[]): boolean {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return true;
  const hay = normalizeTurkish(fields.filter(Boolean).join(' '));
  return tokens.every((t) => hay.includes(t));
}
