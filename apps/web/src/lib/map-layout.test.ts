import { describe, expect, it } from 'vitest';
import { contains, layoutPins, thinDots, type LayoutOptions, type PinPoint } from './map-layout';

const at = (x: number, y: number, labelWidth = 80): PinPoint => ({ x: x + 300, y, labelWidth });
const options: LayoutOptions = { allowBare: false, spacing: 0, maxPins: 100, width: 10_000 };
const place = (points: readonly PinPoint[], patch: Partial<LayoutOptions> = {}) =>
  layoutPins(points, { ...options, ...patch }).placed;

describe('layoutPins', () => {
  it('uzak yerlerin hepsini adıyla yazar', () => {
    expect(place([at(0, 0), at(300, 0)])).toEqual([
      { index: 0, side: 'sag' },
      { index: 1, side: 'sag' },
    ]);
  });

  it('üst üste gelen yerlerden listede önde olanı seçer', () => {
    expect(place([at(0, 0), at(5, 5)]).map((p) => p.index)).toEqual([0]);
  });

  it('sağ doluysa adı sola, o da doluysa alta yazar', () => {
    expect(place([at(0, 0), at(-40, 0)])[1]).toEqual({ index: 1, side: 'sol' });
    expect(place([at(0, 0), at(-180, 0), at(-40, 0)])[2]).toEqual({ index: 2, side: 'alt' });
  });

  it('adı sığmayan yeri yalnız istenirse simgeyle gösterir', () => {
    const crowded = [at(0, 0), at(-180, 0), at(-40, 30), at(-40, 0)];
    expect(place(crowded).some((p) => p.index === 3)).toBe(false);
    expect(place(crowded, { allowBare: true })).toContainEqual({ index: 3, side: null });
  });

  it('kenardan taşacak adı içeri yazar', () => {
    expect(place([{ x: 350, y: 50, labelWidth: 80 }], { width: 375 })).toEqual([
      { index: 0, side: 'sol' },
    ]);
  });

  it('düğmelerin altına ad yazmaz', () => {
    const point = { x: 200, y: 20, labelWidth: 80 };
    expect(place([point], { reserved: [[230, 0, 375, 60]] })[0]?.side).toBe('sol');
  });

  it('istenen boşluk arttıkça daha az ad yazar', () => {
    const grid = Array.from({ length: 60 }, (_, i) => at((i % 6) * 130, Math.floor(i / 6) * 32));
    expect(place(grid, { spacing: 16 }).length).toBeLessThan(place(grid, { spacing: 2 }).length);
  });

  it('kalabalıkta hiçbir alan ötekine binmez', () => {
    const points = Array.from({ length: 400 }, (_, i) =>
      at((i * 97) % 900, (i * 61) % 500, 40 + ((i * 13) % 130)),
    );
    const { taken } = layoutPins(points, { ...options, allowBare: true, spacing: 4 });
    for (const [i, a] of taken.entries()) {
      for (const b of taken.slice(i + 1)) {
        expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).toBe(false);
      }
    }
  });

  it('yakınlaştıkça daha çok ad sığar', () => {
    const zoomed = (scale: number) =>
      Array.from({ length: 50 }, (_, i) =>
        at((i % 10) * 20 * scale, Math.floor(i / 10) * 8 * scale),
      );
    expect(place(zoomed(3)).length).toBeGreaterThan(place(zoomed(1)).length);
    expect(place(zoomed(8))).toHaveLength(50);
  });

  it('işaret sayısını sınırlar', () => {
    const points = Array.from({ length: 20 }, (_, i) => at(i * 300, 0));
    expect(place(points, { maxPins: 5 })).toHaveLength(5);
  });
});

describe('thinDots', () => {
  it('üst üste binen noktalardan ilkini bırakır', () => {
    const dots = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 12, y: 0 },
      { x: -4, y: -4 },
    ];
    expect(thinDots(dots, 8)).toEqual([dots[0], dots[2]]);
  });
});

describe('contains', () => {
  it('alanın içini ve payını bilir', () => {
    expect(contains([0, 0, 10, 10], 5, 5)).toBe(true);
    expect(contains([0, 0, 10, 10], 13, 5)).toBe(false);
    expect(contains([0, 0, 10, 10], 13, 5, 4)).toBe(true);
  });
});
