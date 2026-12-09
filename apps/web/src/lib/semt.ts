/**
 * Çoklu semt seçimi. Filtre durumunda tek dize olarak tutulur: 'tumu' ya da virgülle
 * ayrılmış slug listesi ("ayranci,kizilay"). URL'de de aynı biçimde (`?semt=ayranci,kizilay`)
 * taşınır; eski tek semtli bağlantılar olduğu gibi çalışır.
 */
import type { NeighborhoodItem } from './data';

export const ALL_NEIGHBORHOODS = 'tumu';
const MAX_SELECTED = 30;

/** Seçili slug'ları döndürür; 'tumu' ya da boş için boş dizi. */
export function neighborhoodSlugs(value: string): string[] {
  if (!value || value === ALL_NEIGHBORHOODS) return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Slug listesini filtre değerine çevirir (boşsa 'tumu'). */
export function joinNeighborhoods(slugs: readonly string[]): string {
  const unique = [...new Set(slugs)].slice(0, MAX_SELECTED);
  return unique.length === 0 ? ALL_NEIGHBORHOODS : unique.join(',');
}

/** Kayıt seçili semtlerden birinde mi? Seçim yoksa her kayıt geçer. */
export function matchesNeighborhood(value: string, slug: string | undefined): boolean {
  const selected = neighborhoodSlugs(value);
  if (selected.length === 0) return true;
  return slug !== undefined && selected.includes(slug);
}

/** URL'den gelen ham değeri geçerli slug'larla süzer. */
export function parseNeighborhoodParam(raw: string, valid: ReadonlySet<string>): string {
  return joinNeighborhoods(neighborhoodSlugs(raw.slice(0, 600)).filter((s) => valid.has(s)));
}

/** Seçimin kısa etiketi: "Tüm semtler", "Ayrancı", "Ayrancı +2". */
export function neighborhoodSummary(
  value: string,
  neighborhoods: readonly NeighborhoodItem[],
): string {
  const selected = neighborhoodSlugs(value);
  if (selected.length === 0) return 'Tüm semtler';
  const first = neighborhoods.find((n) => n.slug === selected[0])?.name ?? selected[0] ?? '';
  return selected.length === 1 ? first : `${first} +${selected.length - 1}`;
}
