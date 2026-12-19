import { describe, expect, it } from 'vitest';
import type { UbigoEvent } from '../schemas/index.js';
import { reclassifyEvent, refineEventType, type EventTypeOverrides } from './event-classify.js';

const overrides: EventTypeOverrides = {
  names: [
    { match: 'Afife', type: 'tiyatro' },
    { match: 'Red Christmas*', type: 'parti' },
  ],
  venues: [{ match: 'Kite Ankara', type: 'parti' }],
};
const refine = (name: string, type: UbigoEvent['eventType'], venue = 'Salon') =>
  refineEventType(name, venue, type, overrides);

describe('etkinlik türü düzeltme', () => {
  it('konser görünen parti, stand-up, tiyatro ve pazarı ayırır', () => {
    expect(refine("90'lar Türkçe Pop Partisi", 'konser')).toBe('parti');
    expect(refine('Terapi Stand-Up', 'konser')).toBe('stand-up');
    expect(refine('Fındıkkıran Müzikali', 'klasik-muzik')).toBe('tiyatro');
    expect(refine('Christmas Market', 'konser')).toBe('festival');
    expect(refine('Çocuklar İçin Müzik ve Opera', 'opera-bale')).toBe('cocuk');
  });

  it('el listesinde tam ad ve ad başlangıcı ayrıdır', () => {
    expect(refine('Afife', 'konser')).toBe('tiyatro');
    expect(refine('Afife Jale Anma Konseri', 'konser')).toBe('konser');
    expect(refine('Red Christmas 6', 'konser')).toBe('parti');
  });

  it('kulübün konser kaydını parti sayar, tiyatrosuna dokunmaz', () => {
    expect(refine('Basswell', 'konser', 'Kite Ankara')).toBe('parti');
    expect(refine('Oyun', 'tiyatro', 'Kite Ankara')).toBe('tiyatro');
  });

  it('emin olunamayan kaydı ve dans gecesini olduğu gibi bırakır', () => {
    expect(refine('Duman', 'konser')).toBe('konser');
    expect(refine('Latin Party', 'dans-gecesi')).toBe('dans-gecesi');
  });

  it('tür değişince eski türün etiketleri de değişir, ücretsiz bilgisi kalır', () => {
    const ev = {
      name: 'Afife',
      venue: { name: 'Salon', district: 'Çankaya' },
      eventType: 'konser',
      tags: ['ekonomik', 'canli-muzik', 'date-uygun'],
      sessions: [{ startsAt: '2026-12-20T20:00:00+03:00', soldOut: false }],
    } as unknown as UbigoEvent;
    const next = reclassifyEvent(ev, overrides);
    expect(next.eventType).toBe('tiyatro');
    expect(next.tags).toEqual(['ekonomik', 'date-uygun', 'grup-uygun', 'yagmurlu-gun']);
    expect(reclassifyEvent(next, overrides)).toBe(next);
  });
});
