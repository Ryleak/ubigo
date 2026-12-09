import { describe, expect, it } from 'vitest';
import { normalizeTurkish, scoreSearchMatch, tokenizeQuery } from './search';

describe('Turkish search normalization', () => {
  it('folds all Turkish diacritics and dotted/dotless I consistently', () => {
    expect(normalizeTurkish('İncek Çayyolu Ümitköy Şişli Ğ')).toBe('incek cayyolu umitkoy sisli g');
    expect(normalizeTurkish('Ilgaz Ağaç ÖĞÜT ÇİBÖREK')).toBe('ilgaz agac ogut ciborek');
    expect(normalizeTurkish('Ayrancı Taş Fırın Pide & Lahmacun')).toBe(
      'ayranci tas firin pide lahmacun',
    );
  });

  it('tokenizes mixed whitespace and punctuation', () => {
    expect(tokenizeQuery('  Ayrancı, taş-fırın / pide!! ')).toEqual([
      'ayranci',
      'tas',
      'firin',
      'pide',
    ]);
  });

  it('matches multi-word queries across name, subcategories, and neighborhood with AND logic', () => {
    const ayranciPide = {
      name: 'Ayrancı Taş Fırın Pide & Lahmacun',
      subcategories: ['Pide', 'Lahmacun'],
      neighborhoodLabel: 'Ayrancı',
      neighborhood: 'ayranci',
      district: 'Çankaya',
      summary: 'Odun ateşinde çıtır lahmacun.',
      tags: ['ekonomik', 'alkolsuz'],
      tagLabels: ['Ekonomik', 'Alkolsüz'],
    };

    const tunaliBurger = {
      name: 'Tunalı Burger House',
      subcategories: ['Burger'],
      neighborhoodLabel: 'Tunalı / Kavaklıdere',
      neighborhood: 'tunali-kavaklidere',
      district: 'Çankaya',
      summary: 'Özel soslu burger.',
      tags: ['grup-uygun'],
      tagLabels: ['Gruba uygun'],
    };

    const tokens = tokenizeQuery('ayranci pide');
    expect(scoreSearchMatch(ayranciPide, tokens)).toBeGreaterThan(0);
    expect(scoreSearchMatch(tunaliBurger, tokens)).toBe(0);

    // ASCII query finds Turkish chars
    expect(scoreSearchMatch(ayranciPide, tokenizeQuery('tas firin'))).toBeGreaterThan(0);
    expect(scoreSearchMatch(ayranciPide, tokenizeQuery('ates'))).toBeGreaterThan(0);
  });

  it('ranks title matches above summary-only matches', () => {
    const titleMatch = {
      name: 'Pide Ustası',
      subcategories: ['Kebap'],
      neighborhoodLabel: 'Balgat',
      neighborhood: 'balgat',
      district: 'Çankaya',
      summary: 'Geleneksel lezzetler.',
      tags: [],
    };
    const summaryMatch = {
      name: 'Merkez Lokantası',
      subcategories: ['Ev Yemeği'],
      neighborhoodLabel: 'Balgat',
      neighborhood: 'balgat',
      district: 'Çankaya',
      summary: 'Öğlenleri taze pide de çıkar.',
      tags: [],
    };
    const tokens = tokenizeQuery('pide');
    expect(scoreSearchMatch(titleMatch, tokens)).toBeGreaterThan(
      scoreSearchMatch(summaryMatch, tokens),
    );
  });
});
