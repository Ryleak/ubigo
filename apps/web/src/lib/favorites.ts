export const FAVORITES_STORAGE_KEY = 'ubigo:favorites:v1';
export const FAVORITES_CHANGE_EVENT = 'ubigo:favorites-changed';

export function getFavoritesStorageKey(city = 'ankara'): string {
  return city === 'ankara' ? FAVORITES_STORAGE_KEY : `${FAVORITES_STORAGE_KEY}:${city}`;
}

const SAFE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_FAVORITES = 500;
const MAX_JSON_BYTES = 200_000;

function isSafeSlug(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 2 &&
    value.length <= 120 &&
    SAFE_SLUG_RE.test(value)
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type FavoritesParseResult =
  { ok: true; slugs: string[]; ignoredCount: number } | { ok: false; error: string };

/**
 * Parses and strictly validates untrusted JSON text for favorite place imports.
 * Only slugs passing strict slug syntax and present in `validSlugs` are kept.
 */
export function parseFavoritesJson(
  rawJson: string,
  validSlugs: ReadonlySet<string>,
  city = 'ankara',
): FavoritesParseResult {
  if (rawJson.length > MAX_JSON_BYTES) {
    return { ok: false, error: 'Dosya boyutu çok büyük (en fazla 200 KB).' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Geçersiz JSON dosyası.' };
  }

  let rawList: unknown;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (isPlainObject(parsed)) {
    if (parsed.version !== undefined && parsed.version !== 1) {
      return { ok: false, error: 'Desteklenmeyen favori dosyası sürümü.' };
    }
    if (parsed.city !== undefined && parsed.city !== city) {
      return { ok: false, error: 'Bu favori dosyası başka bir şehre ait.' };
    }
    if ('slugs' in parsed) {
      rawList = parsed.slugs;
    } else if ('favorites' in parsed) {
      rawList = parsed.favorites;
    } else {
      return { ok: false, error: 'Dosya formatı Ubigo favori listesiyle uyuşmuyor.' };
    }
  } else {
    return { ok: false, error: 'Dosya formatı Ubigo favori listesiyle uyuşmuyor.' };
  }

  if (!Array.isArray(rawList) || rawList.length > MAX_FAVORITES) {
    return { ok: false, error: 'Dosya formatı Ubigo favori listesiyle uyuşmuyor.' };
  }

  const unique = new Set<string>();
  let ignoredCount = 0;

  for (const item of rawList) {
    if (!isSafeSlug(item)) {
      return { ok: false, error: 'Dosya formatı Ubigo favori listesiyle uyuşmuyor.' };
    }
    if (validSlugs.has(item)) {
      unique.add(item);
    } else {
      ignoredCount += 1;
    }
  }

  return { ok: true, slugs: [...unique], ignoredCount };
}

/** Builds a clean, portable JSON export string for favorite slugs. */
export function serializeFavoritesExport(
  slugs: readonly string[],
  now = new Date(),
  city = 'ankara',
): string {
  const uniqueSlugs = [...new Set(slugs)].filter((s) => isSafeSlug(s));
  return JSON.stringify(
    {
      version: 1,
      city,
      exportedAt: now.toISOString(),
      slugs: uniqueSlugs,
    },
    null,
    2,
  );
}

/** Reads validated favorite slugs from browser localStorage safely. */
export function readFavorites(validSlugs?: ReadonlySet<string>, city = 'ankara'): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getFavoritesStorageKey(city));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > MAX_FAVORITES) return [];
    const unique = new Set<string>();
    for (const item of parsed) {
      if (!isSafeSlug(item)) continue;
      if (!validSlugs || validSlugs.has(item)) {
        unique.add(item);
      }
    }
    return [...unique];
  } catch {
    return [];
  }
}

/** Persists validated favorite slugs to localStorage and notifies same-tab listeners. */
export function writeFavorites(slugs: readonly string[], city = 'ankara'): string[] {
  const clean = [...new Set(slugs)].filter((s) => isSafeSlug(s)).slice(0, MAX_FAVORITES);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getFavoritesStorageKey(city), JSON.stringify(clean));
      window.dispatchEvent(
        new CustomEvent(FAVORITES_CHANGE_EVENT, { detail: { city, slugs: clean } }),
      );
    } catch {
      // Ignore storage quota or private-mode restrictions gracefully
    }
  }
  return clean;
}

/** Toggles a place slug in browser localStorage and returns the updated list. */
export function toggleFavorite(
  slug: string,
  validSlugs?: ReadonlySet<string>,
  city = 'ankara',
): string[] {
  const current = readFavorites(validSlugs, city);
  const exists = current.includes(slug);
  const next = exists ? current.filter((s) => s !== slug) : [...current, slug];
  return writeFavorites(next, city);
}
