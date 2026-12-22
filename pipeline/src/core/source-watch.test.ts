import { describe, expect, it } from 'vitest';
import type { Collector, CollectorContext, CollectorResult } from '../collectors/base.js';
import type { CitySourceMeta } from './shard.js';
import { collectWithRetry, silentDropMessage, withTypicalCount } from './source-watch.js';

const ctx = {} as CollectorContext;

function fakeCollector(errors: readonly (string | undefined)[]) {
  let calls = 0;
  const collector = {
    name: 'deneme',
    collect: async () => {
      const error = errors[calls];
      calls += 1;
      return { status: error ? 'error' : 'ok', error } as unknown as CollectorResult<string>;
    },
  } as unknown as Collector<string>;
  return { collector, calls: () => calls };
}

const source = (itemCount: number, extra: Partial<CitySourceMeta> = {}): CitySourceMeta => ({
  name: 'deneme',
  status: 'ok',
  lastFetchedAt: '2026-12-22T00:00:00Z',
  itemCount,
  ...extra,
});

describe('kaynak koruması', () => {
  it('geçici hatada bir kez daha dener, kalıcı redde ısrar etmez', async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => void waits.push(ms);

    const temporary = fakeCollector(['HTTP 504 yanıtı alındı', undefined]);
    expect((await collectWithRetry(temporary.collector, ctx, 10, sleep)).status).toBe('ok');
    expect(temporary.calls()).toBe(2);
    expect(waits).toEqual([10]);

    for (const error of [
      'HTTP 403 yanıtı alındı',
      'robots.txt tarafından engellendi: /a',
      'Ağ hatası: fetch failed (DEPTH_ZERO_SELF_SIGNED_CERT)',
    ]) {
      const refused = fakeCollector([error, undefined]);
      expect((await collectWithRetry(refused.collector, ctx, 10, sleep)).status).toBe('error');
      expect(refused.calls()).toBe(1);
    }
  });

  it('hata vermeden boşalan kaynağı bildirir, gerçek azalmada uyarı zamanla kapanır', () => {
    let meta = withTypicalCount(source(76), undefined);
    expect(silentDropMessage(meta)).toBeUndefined();

    meta = withTypicalCount(source(76, { status: 'error', error: 'x' }), meta);
    expect(meta.typicalItemCount).toBe(76);

    meta = withTypicalCount(source(8), meta);
    expect(silentDropMessage(meta)).toContain('8 kayıt; alışılmış 72');

    for (let i = 0; i < 25; i += 1) meta = withTypicalCount(source(8), meta);
    expect(silentDropMessage(meta)).toBeUndefined();

    // Zaten az kayıtlı kaynakta 1'den 0'a inmek olağandır.
    expect(silentDropMessage(withTypicalCount(source(0), source(3)))).toBeUndefined();
  });
});
