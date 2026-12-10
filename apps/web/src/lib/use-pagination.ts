import { useEffect, useRef, useState } from 'preact/hooks';
import { clampPage, parsePageParam, totalPages } from './pagination';

export const LIST_PAGE_SIZE = 12;

export interface PaginationOptions {
  pageSize?: number;
  /** Sayfadaki ikinci bir liste `?s=` adresini paylaşmasın diye false verilir. */
  fromUrl?: boolean;
}

/**
 * Liste sayfalaması: ilk sayfa `?s=` adresinden okunur, filtre değişince 1'e döner.
 * `ready`: filtreler adresten okunduktan sonra true olur (ilk okuma sayfayı sıfırlamasın diye).
 */
export function usePagination<T>(
  items: readonly T[],
  filterKey: string,
  ready: boolean,
  { pageSize = LIST_PAGE_SIZE, fromUrl = true }: PaginationOptions = {},
) {
  const [rawPage, setPage] = useState(1);
  const topRef = useRef<HTMLDivElement | null>(null);
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (fromUrl) setPage(parsePageParam(window.location.search));
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (lastKey.current !== null && lastKey.current !== filterKey) setPage(1);
    lastKey.current = filterKey;
  }, [filterKey, ready]);

  const pages = totalPages(items.length, pageSize);
  const page = clampPage(rawPage, pages);

  function goToPage(next: number) {
    setPage(clampPage(next, pages));
    topRef.current?.scrollIntoView({ block: 'start' });
  }

  return {
    page,
    /** Adrese yazılacak sayfa; liste henüz yüklenirken kısılmaz. */
    rawPage,
    pages,
    visible: items.slice((page - 1) * pageSize, page * pageSize),
    topRef,
    goToPage,
    setPage,
  };
}
