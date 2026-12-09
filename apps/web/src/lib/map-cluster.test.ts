import { describe, expect, it } from 'vitest';
import { clusterPoints } from './map-cluster';

const pt = (item: string, x: number, y = 0) => ({ item, x, y });

describe('clusterPoints', () => {
  it('yakın noktaları toplar, uzaktakini ayrı bırakır', () => {
    expect(clusterPoints([pt('a', 0), pt('b', 10), pt('c', 100)], 36)).toEqual([['a', 'b'], ['c']]);
  });

  it('yarıçap 0 iken hiçbir noktayı birleştirmez', () => {
    expect(clusterPoints([pt('a', 0), pt('b', 0)], 0)).toEqual([['a'], ['b']]);
  });
});
