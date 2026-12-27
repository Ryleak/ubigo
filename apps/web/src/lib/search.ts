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
  categoryLabel?: string;
  address?: string;
  extra?: string;
}

interface NormalizedIndex {
  name: string;
  subcategories: string;
  location: string;
  tags: string;
  summary: string;
}

/**
 * Türkçe/İngilizce eş anlamlı ve sık yazım hatası grupları.
 * "cafe" -> "kafe"/"kahve", "worksop"/"workshop" -> "atölye", "brunc"/"brunch" -> "kahvaltı".
 */
const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['cafe', 'kafe', 'coffee', 'kahve', 'kahveci', 'roastery', 'espresso'],
  ['workshop', 'worksop', 'workshoplar', 'atolye', 'atolyeler', 'seramik', 'comlek', 'kurs'],
  [
    'calisma',
    'calismak',
    'calisilacak',
    'calismalik',
    'ders',
    'laptop',
    'wifi',
    'coworking',
    'sessiz',
  ],
  ['bar', 'pub', 'bira', 'kokteyl', 'cocktail'],
  ['meyhane', 'fasil', 'meze', 'raki'],
  ['yemek', 'restoran', 'restaurant', 'lokanta'],
  ['kahvalti', 'brunch', 'brunc', 'serpme', 'kahvaltilik', 'yumurta'],
  ['tatli', 'pastane', 'pasta', 'dessert', 'cheesecake', 'baklava'],
  ['sinema', 'film', 'movie', 'vizyon'],
  ['tiyatro', 'oyun', 'sahne', 'temsil'],
  ['konser', 'muzik', 'caz', 'jazz', 'rock'],
  ['standup', 'komedi', 'gosteri'],
  ['sergi', 'galeri', 'muze', 'sanat'],
  ['date', 'bulusma', 'romantik', 'sevgili'],
  ['bahce', 'teras', 'avlu'],
  ['ucuz', 'ekonomik', 'uygun'],
  ['kacis', 'escape'],
  ['kutu', 'board', 'frp'],
  ['gece', 'kulup', 'club', 'parti', 'dans'],
  ['kitap', 'kitapci', 'sahaf'],
  ['burger', 'hamburger'],
  ['pizza', 'italyan', 'makarna'],
  ['kebap', 'ocakbasi', 'ciger', 'doner', 'iskender'],
];

const SYNONYM_MAP = new Map<string, readonly string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    SYNONYM_MAP.set(word, group);
  }
}
const SYNONYM_KEYS = [...SYNONYM_MAP.keys()];

const TR_SUFFIX_RE = /(?:leri|lari|ler|lar|ci|cu|si|su|yi|yu|de|da|te|ta|li|lu)$/;

/** En fazla 1 harf farkı (ekleme, silme, değiştirme veya komşu yer değiştirme) var mı? */
function isWithinOneEdit(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return true;
  if (la === lb) {
    let diff = 0;
    for (let i = 0; i < la; i += 1) {
      if (a[i] !== b[i]) {
        if (i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          i += 1;
          diff += 1;
        } else {
          diff += 1;
        }
        if (diff > 1) return false;
      }
    }
    return diff === 1;
  }
  const [shorter, longer] = la < lb ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
    } else if (skipped) {
      return false;
    } else {
      skipped = true;
      j += 1;
    }
  }
  return true;
}

const fuzzySynonymCache = new Map<string, readonly string[]>();

/** Sorgu kelimesini eş anlamlıları, Türkçe gövdesi ve 1-harf yazım düzeltmesiyle genişletir. */
export function expandTokenSynonyms(token: string): readonly string[] {
  const exact = SYNONYM_MAP.get(token);
  if (exact) {
    return [token, ...exact.filter((w) => w !== token)];
  }
  if (token.length >= 6) {
    const stem = token.replace(TR_SUFFIX_RE, '');
    if (stem.length >= 3 && stem !== token) {
      const stemGroup = SYNONYM_MAP.get(stem);
      if (stemGroup) {
        return [token, stem, ...stemGroup.filter((w) => w !== token && w !== stem)];
      }
      return [token, stem];
    }
  }
  // 5+ harfli sözcüklerde tek harf yazım hatasını (brunc, cofee, konsre, worksop...) yakala
  if (token.length >= 5) {
    const cached = fuzzySynonymCache.get(token);
    if (cached) return cached;
    for (const key of SYNONYM_KEYS) {
      if (key.length >= 5 && isWithinOneEdit(token, key)) {
        const group = SYNONYM_MAP.get(key) ?? [key];
        const expanded = [token, key, ...group.filter((w) => w !== token && w !== key)];
        fuzzySynonymCache.set(token, expanded);
        return expanded;
      }
    }
    fuzzySynonymCache.set(token, [token]);
  }
  return [token];
}

export type NaturalTimeIntent = 'today' | 'tonight' | 'tomorrow' | 'weekend';

export const NATURAL_TIME_LABELS: Record<NaturalTimeIntent, string> = {
  today: 'Bugün',
  tonight: 'Bu akşam',
  tomorrow: 'Yarın',
  weekend: 'Hafta sonu',
};

const INTENT_FILLER_WORDS = new Set([
  'istiyorum',
  'ariyorum',
  'nerede',
  'nereye',
  'gideyim',
  'gidelim',
  'yapalim',
  'yapsak',
  'var',
  'mi',
  'mu',
  'icin',
  'ankarada',
  'ankara',
  'guzel',
  'iyi',
  'en',
  'bir',
  'yer',
  'yerler',
  'yerleri',
  'mekan',
  'mekanlar',
  'mekanlari',
]);

export interface ParsedNaturalQuery {
  /** Temizlenmiş anlamlı arama kelimeleri. */
  tokens: string[];
  /** "yarın", "bugün", "bu akşam", "hafta sonu" gibi algılanan zaman niyeti. */
  timeIntent: NaturalTimeIntent | null;
  /** Temizlenmiş arama metni (URL'e aktarmak için). */
  cleanQuery: string;
}

/**
 * Doğal Türkçe sorguları ("yarın brunc istiyorum", "bu akşam konser", "hafta sonu workshop")
 * zaman niyeti + çekirdek arama kelimelerine ayırır.
 */
export function parseNaturalQuery(query: string): ParsedNaturalQuery {
  const rawTokens = tokenizeQuery(query);
  if (rawTokens.length === 0) return { tokens: [], timeIntent: null, cleanQuery: '' };

  let timeIntent: NaturalTimeIntent | null = null;
  const remaining: string[] = [];

  for (let i = 0; i < rawTokens.length; i += 1) {
    const t = rawTokens[i] ?? '';
    const next = rawTokens[i + 1] ?? '';

    if (t === 'bu' && next === 'aksam') {
      timeIntent = 'tonight';
      i += 1;
      continue;
    }
    if (t === 'hafta' && (next === 'sonu' || next === 'sonunda')) {
      timeIntent = 'weekend';
      i += 1;
      continue;
    }
    if (t === 'yarin' || t === 'yarinki') {
      timeIntent = 'tomorrow';
      continue;
    }
    if (t === 'bugun' || t === 'bugunku') {
      if (!timeIntent) timeIntent = 'today';
      continue;
    }
    if (t === 'haftasonu' || t === 'cumartesi' || t === 'pazar') {
      if (!timeIntent) timeIntent = 'weekend';
      continue;
    }
    if (t === 'aksam' || t === 'aksami') {
      if (!timeIntent) timeIntent = 'tonight';
      continue;
    }
    remaining.push(t);
  }

  const meaningful = remaining.filter((t) => !INTENT_FILLER_WORDS.has(t));
  const tokens = meaningful.length > 0 ? meaningful : remaining;
  return {
    tokens,
    timeIntent,
    cleanQuery: tokens.join(' '),
  };
}

const indexCache = new WeakMap<SearchableFields, NormalizedIndex>();

function getNormalizedIndex(item: SearchableFields): NormalizedIndex {
  const cached = indexCache.get(item);
  if (cached) return cached;

  const built: NormalizedIndex = {
    name: normalizeTurkish(item.name),
    subcategories: normalizeTurkish(`${item.subcategories.join(' ')} ${item.categoryLabel ?? ''}`),
    location: normalizeTurkish(
      `${item.neighborhoodLabel} ${item.neighborhood} ${item.district} ${item.address ?? ''}`,
    ),
    tags: normalizeTurkish(`${item.tags.join(' ')} ${(item.tagLabels ?? []).join(' ')}`),
    summary: normalizeTurkish(`${item.summary} ${item.extra ?? ''}`),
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

function scoreIndexForSingleTerm(idx: NormalizedIndex, term: string): number {
  return (
    scoreFieldMatch(idx.name, term, 10) +
    scoreFieldMatch(idx.subcategories, term, 8) +
    scoreFieldMatch(idx.location, term, 6) +
    scoreFieldMatch(idx.tags, term, 5) +
    scoreFieldMatch(idx.summary, term, 3)
  );
}

/**
 * Scores a place against normalized query tokens using AND semantics across all tokens.
 * Supports Turkish/English synonyms (e.g. cafe ↔ kafe/kahve, workshop ↔ atölye, çalışma ↔ ders/sessiz).
 * Returns 0 if any token fails to match.
 */
export function scoreSearchMatch(item: SearchableFields, tokens: string[]): number {
  if (tokens.length === 0) return 1;
  const idx = getNormalizedIndex(item);
  let total = 0;

  for (const token of tokens) {
    const direct = scoreIndexForSingleTerm(idx, token);
    let best = direct;
    if (best === 0) {
      const variants = expandTokenSynonyms(token);
      for (let i = 1; i < variants.length; i += 1) {
        const alt = scoreIndexForSingleTerm(idx, variants[i] ?? '') * 0.85;
        if (alt > best) best = alt;
      }
    }

    if (best === 0) return 0;
    total += best;
  }

  return total;
}

/**
 * Basit liste araması: tüm sorgu kelimeleri (ya da eş anlamlıları) verilen alanların birleşiminde geçmeli
 * (Türkçe harf ve büyük/küçük harf duyarsız). Boş sorgu her kaydı geçirir.
 */
export function matchesQuery(query: string, fields: readonly (string | undefined)[]): boolean {
  const { tokens } = parseNaturalQuery(query);
  if (tokens.length === 0) return true;
  const hay = normalizeTurkish(fields.filter(Boolean).join(' '));
  return tokens.every((t) => expandTokenSynonyms(t).some((variant) => hay.includes(variant)));
}
