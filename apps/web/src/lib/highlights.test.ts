import { describe, expect, it } from 'vitest';
import { freshHighlights, type PlaceHighlights } from './highlights';

const highlights = (date: string): PlaceHighlights => ({
  dishes: ['Örnek kebap'],
  why: 'Örnek neden.',
  sourceName: 'Örnek',
  sourceUrl: 'https://example.com/',
  date,
});

describe('öne çıkan lezzetler', () => {
  const now = new Date('2026-12-16T12:00:00+03:00');

  it('bir yıldan eski bilgiyi göstermez', () => {
    expect(freshHighlights(highlights('2026-01-10'), now)?.dishes).toEqual(['Örnek kebap']);
    expect(freshHighlights(highlights('2025-12-01'), now)).toBeUndefined();
  });

  it('bilgi yoksa boş döner', () => {
    expect(freshHighlights(undefined, now)).toBeUndefined();
  });
});
