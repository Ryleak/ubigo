import { describe, expect, it } from 'vitest';
import type { EventItem } from './events';
import { eventsToMapItems } from './map-items';

function event(slug: string, venue: Partial<EventItem['venue']>): EventItem {
  return {
    id: slug,
    slug,
    name: `Etkinlik ${slug}`,
    eventType: 'konser',
    startsAt: '2026-12-20T20:00:00+03:00',
    sessions: [],
    venue: { name: 'Salon', district: 'Çankaya', ...venue },
  } as unknown as EventItem;
}

describe('eventsToMapItems', () => {
  const geo = { lat: 39.92, lng: 32.85 };

  it('aynı yerdeki etkinlikleri tek noktada toplar', () => {
    const items = eventsToMapItems(
      [event('a', { geo, placeId: 'salon' }), event('b', { geo, placeId: 'salon' })],
      '',
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.links?.map((l) => l.href)).toEqual([
      '/ankara/etkinlik/a/',
      '/ankara/etkinlik/b/',
    ]);
    expect(items[0]?.meta).toContain('2 etkinlik');
  });

  it('konumu olmayan etkinliği haritaya koymaz', () => {
    expect(eventsToMapItems([event('a', {})], '')).toEqual([]);
  });
});
