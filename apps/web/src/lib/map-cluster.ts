export interface ScreenPoint<T> {
  x: number;
  y: number;
  item: T;
}

/**
 * Ekranda `radius` pikselden yakın noktaları ilk noktanın çevresinde toplar.
 * Binlerce noktada hızlı kalmak için gruplar `radius` boyutlu ızgara hücrelerinde aranır
 * (sonuç, doğrusal aramayla aynıdır: en önce oluşan uygun grup seçilir).
 */
export function clusterPoints<T>(points: ReadonlyArray<ScreenPoint<T>>, radius: number): T[][] {
  const groups: Array<{ x: number; y: number; items: T[] }> = [];
  const cell = Math.max(1, radius);
  const grid = new Map<string, number[]>();
  for (const p of points) {
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    let best = -1;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bucket = grid.get(`${cx + dx}:${cy + dy}`);
        if (!bucket) continue;
        for (const gi of bucket) {
          if (best !== -1 && gi >= best) break;
          const g = groups[gi];
          if (g && Math.hypot(g.x - p.x, g.y - p.y) < radius) {
            best = gi;
            break;
          }
        }
      }
    }
    const target = best === -1 ? undefined : groups[best];
    if (target) {
      target.items.push(p.item);
    } else {
      groups.push({ x: p.x, y: p.y, items: [p.item] });
      const key = `${cx}:${cy}`;
      const bucket = grid.get(key);
      if (bucket) bucket.push(groups.length - 1);
      else grid.set(key, [groups.length - 1]);
    }
  }
  return groups.map((g) => g.items);
}
