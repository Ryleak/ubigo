export type PageItem = number | 'ellipsis';

export function totalPages(itemCount: number, pageSize: number): number {
  if (pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(itemCount / pageSize));
}

export function clampPage(page: number, pages: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), Math.max(1, pages));
}

/**
 * Numaralı sayfalama listesi: ilk, son, geçerli sayfa ve komşuları; aradaki boşluklar 'ellipsis'.
 * Örn. (5, 9) → [1, 'ellipsis', 4, 5, 6, 'ellipsis', 9]
 */
export function buildPageList(current: number, pages: number, siblings = 1): PageItem[] {
  if (pages <= 1) return [1];
  const cur = clampPage(current, pages);
  // Kısa listelerde hepsini göster (ilk + son + 2*komşu + geçerli + 2 boşluk yeri)
  if (pages <= 5 + siblings * 2) {
    return Array.from({ length: pages }, (_, i) => i + 1);
  }
  const width = siblings * 2 + 1;
  let start = Math.max(2, cur - siblings);
  let end = Math.min(pages - 1, cur + siblings);
  // Kenarlara yakınken orta pencere genişliğini sabit tut
  if (start === 2) end = Math.min(pages - 1, start + width - 1);
  if (end === pages - 1) start = Math.max(2, end - width + 1);
  const items: PageItem[] = [1];
  if (start > 2) items.push(start === 3 ? 2 : 'ellipsis');
  for (let p = start; p <= end; p++) items.push(p);
  if (end < pages - 1) items.push(end === pages - 2 ? pages - 1 : 'ellipsis');
  items.push(pages);
  return items;
}

export function parsePageParam(search: string): number {
  const raw = new URLSearchParams(search).get('s');
  if (!raw || !/^\d{1,4}$/.test(raw)) return 1;
  return Math.max(1, Number(raw));
}
