import { describe, expect, it } from 'vitest';
import { renderUbigoIconPng } from './icons';
import { OG_HEIGHT, OG_WIDTH, getOgEntries, renderOgCardPng } from './og';

function readPngIhdr(png: Uint8Array): { width: number; height: number; colorType: number } {
  // PNG signature (8B) + IHDR length (4B) + "IHDR" (4B) -> data starts at byte 16
  expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  expect(String.fromCharCode(png[12] ?? 0, png[13] ?? 0, png[14] ?? 0, png[15] ?? 0)).toBe('IHDR');
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
    colorType: png[25] ?? 0,
  };
}

describe('Pure TS PNG generator for PWA icons & OG images', () => {
  it('renders valid RGBA PNG PWA icons at exact target dimensions', () => {
    const icon192 = renderUbigoIconPng(192);
    expect(readPngIhdr(icon192)).toEqual({ width: 192, height: 192, colorType: 6 });

    const maskable512 = renderUbigoIconPng(512, { maskable: true });
    expect(readPngIhdr(maskable512)).toEqual({ width: 512, height: 512, colorType: 6 });
  });

  it('renders valid 1200x630 indexed PNG OG cards with Turkish characters', () => {
    const png = renderOgCardPng({
      slug: 'test-tr',
      badge: 'Gizli Cevher',
      title: 'Ayrancı Taş Fırın Pide & Çiğ Börek',
      subtitle: 'ĞğİıÖöŞşÜüÇç — Ankara şehir rehberi test kartı.',
      footerMeta: 'Ayrancı · ₺₺ · Skor 92/100',
      tone: 'gem',
    });
    expect(readPngIhdr(png)).toEqual({ width: OG_WIDTH, height: OG_HEIGHT, colorType: 3 });
    expect(png.byteLength).toBeGreaterThan(1500);
    expect(png.byteLength).toBeLessThan(60_000);
  });

  it('produces unique OG card specifications for all hubs and entity detail pages', () => {
    const entries = getOgEntries();
    const slugs = new Set(entries.map((e) => e.slug));
    expect(slugs.size).toBe(entries.length);
    expect(entries.length).toBeGreaterThanOrEqual(158);
    expect(slugs.has('ankara')).toBe(true);
    expect(slugs.has('mekan/anitkabir')).toBe(true);
  });
});
