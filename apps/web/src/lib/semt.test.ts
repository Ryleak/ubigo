import { describe, expect, it } from 'vitest';
import {
  joinNeighborhoods,
  matchesNeighborhood,
  neighborhoodSlugs,
  neighborhoodSummary,
  parseNeighborhoodParam,
} from './semt';
import { matchesQuery } from './search';

const NB = [
  {
    slug: 'ayranci',
    name: 'Ayrancı',
    district: 'Çankaya',
    geo: { lat: 0, lng: 0 },
    neighbors: [],
    vibe: '',
  },
  {
    slug: 'kizilay',
    name: 'Kızılay',
    district: 'Çankaya',
    geo: { lat: 0, lng: 0 },
    neighbors: [],
    vibe: '',
  },
];

describe('çoklu semt seçimi', () => {
  it('tümü ve boş seçim her kaydı geçirir', () => {
    expect(neighborhoodSlugs('tumu')).toEqual([]);
    expect(matchesNeighborhood('tumu', 'ayranci')).toBe(true);
    expect(joinNeighborhoods([])).toBe('tumu');
  });

  it('birden çok semtten herhangi birine uyan kayıt geçer', () => {
    const v = joinNeighborhoods(['ayranci', 'kizilay', 'ayranci']);
    expect(v).toBe('ayranci,kizilay');
    expect(matchesNeighborhood(v, 'kizilay')).toBe(true);
    expect(matchesNeighborhood(v, 'ulus')).toBe(false);
    expect(matchesNeighborhood(v, undefined)).toBe(false);
  });

  it('URL değerini geçerli semtlerle süzer, eski tek semtli bağlantı çalışır', () => {
    const valid = new Set(['ayranci', 'kizilay']);
    expect(parseNeighborhoodParam('ayranci', valid)).toBe('ayranci');
    expect(parseNeighborhoodParam('ayranci,<script>,kizilay', valid)).toBe('ayranci,kizilay');
    expect(parseNeighborhoodParam('', valid)).toBe('tumu');
  });

  it('kısa etiket üretir', () => {
    expect(neighborhoodSummary('tumu', NB)).toBe('Tüm semtler');
    expect(neighborhoodSummary('kizilay', NB)).toBe('Kızılay');
    expect(neighborhoodSummary('ayranci,kizilay', NB)).toBe('Ayrancı +1');
  });
});

describe('liste araması', () => {
  it('Türkçe harf duyarsız, tüm kelimeler eşleşmeli', () => {
    expect(matchesQuery('hamamonu', ['Hamamönü Yürüyüşü'])).toBe(true);
    expect(matchesQuery('ulus kale', ['Ulus', 'Ankara Kalesi'])).toBe(true);
    expect(matchesQuery('ulus göl', ['Ulus', 'Ankara Kalesi'])).toBe(false);
    expect(matchesQuery('  ', ['x'])).toBe(true);
  });
});
