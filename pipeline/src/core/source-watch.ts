import type { Collector, CollectorContext, CollectorResult } from '../collectors/base.js';
import type { CitySourceMeta } from './shard.js';

/** Kısa süre sonra yinelemekle düzelmeyecek hatalar: erişim reddi, robots yasağı, sertifika. */
const PERMANENT_ERROR = /HTTP 40[0-9]|reddetti|robots\.txt|CERT|VERIFY|günlük istek tavanı/i;

/** Geçici hatada (zaman aşımı, 5xx, kopan bağlantı) kaynağı bekleyip bir kez daha okur. */
export async function collectWithRetry<T>(
  collector: Collector<T>,
  ctx: CollectorContext,
  waitMs = 30_000,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<CollectorResult<T>> {
  const first = await collector.collect(ctx);
  if (first.status !== 'error' || PERMANENT_ERROR.test(first.error ?? '')) return first;
  await sleep(waitMs);
  return collector.collect(ctx);
}

/**
 * Kaynağın alışılmış kayıt sayısını taşır: artışa hemen uyar, düşüşe çalışma başına %5 iner.
 * Böylece hata vermeden boşalan kaynak günlerce görünür kalır, gerçek azalma kendiliğinden kapanır.
 */
export function withTypicalCount(
  next: CitySourceMeta,
  previous: CitySourceMeta | undefined,
): CitySourceMeta {
  const before = previous?.typicalItemCount ?? previous?.itemCount ?? 0;
  const typical =
    next.status === 'ok' ? Math.max(next.itemCount, Math.floor(before * 0.95)) : before;
  return { ...next, typicalItemCount: typical };
}

/** Hata vermediği halde alışılmışın %30'undan azını getiren kaynak: sayfa yapısı değişmiş olabilir. */
export function silentDropMessage(source: CitySourceMeta): string | undefined {
  const typical = source.typicalItemCount ?? 0;
  if (source.status !== 'ok' || typical < 5 || source.itemCount >= typical * 0.3) return undefined;
  return `Kaynak sessizce azaldı: ${source.name} (${source.itemCount} kayıt; alışılmış ${typical}). Sayfa yapısı değişmiş olabilir.`;
}
