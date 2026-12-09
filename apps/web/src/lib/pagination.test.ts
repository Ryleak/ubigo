import { describe, expect, it } from 'vitest';
import { buildPageList, clampPage, parsePageParam, totalPages } from './pagination';

describe('pagination', () => {
  it('sayfa sayısını hesaplar', () => {
    expect(totalPages(0, 12)).toBe(1);
    expect(totalPages(12, 12)).toBe(1);
    expect(totalPages(100, 12)).toBe(9);
  });

  it('sayfayı sınırlar', () => {
    expect(clampPage(0, 9)).toBe(1);
    expect(clampPage(20, 9)).toBe(9);
    expect(clampPage(Number.NaN, 9)).toBe(1);
  });

  it('kısa listede tüm sayfaları verir', () => {
    expect(buildPageList(1, 1)).toEqual([1]);
    expect(buildPageList(2, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('uzun listede boşluk koyar', () => {
    expect(buildPageList(1, 9)).toEqual([1, 2, 3, 4, 'ellipsis', 9]);
    expect(buildPageList(5, 9)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 9]);
    expect(buildPageList(9, 9)).toEqual([1, 'ellipsis', 6, 7, 8, 9]);
    expect(buildPageList(4, 9)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 9]);
  });

  it('URL parametresini güvenle okur', () => {
    expect(parsePageParam('?s=3')).toBe(3);
    expect(parsePageParam('?s=-2')).toBe(1);
    expect(parsePageParam('?s=<script>')).toBe(1);
    expect(parsePageParam('')).toBe(1);
  });
});
