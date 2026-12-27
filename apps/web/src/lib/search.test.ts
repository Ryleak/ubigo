import { describe, expect, it } from 'vitest';
import {
  expandTokenSynonyms,
  matchesQuery,
  normalizeTurkish,
  parseNaturalQuery,
  scoreSearchMatch,
  tokenizeQuery,
} from './search';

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

  it('expands Turkish/English synonyms for cafe, workshop/worksop, and study queries', () => {
    expect(expandTokenSynonyms('cafe')).toContain('kahve');
    expect(expandTokenSynonyms('worksop')).toContain('atolye');
    expect(expandTokenSynonyms('laptop')).toContain('calisma');

    const studyCafe = {
      name: 'Kakule Kahve',
      subcategories: ['3. Dalga Kahve', 'Ders Çalışma'],
      categoryLabel: 'Kahve & Çalışma',
      neighborhoodLabel: 'Bahçelievler',
      neighborhood: 'bahcelievler',
      district: 'Çankaya',
      summary: 'Sakin kahveci.',
      tags: ['sessiz-calisma'],
      tagLabels: ['Sessiz çalışma'],
    };

    expect(scoreSearchMatch(studyCafe, tokenizeQuery('cafe'))).toBeGreaterThan(0);
    expect(scoreSearchMatch(studyCafe, tokenizeQuery('calisma cafe'))).toBeGreaterThan(0);
    expect(scoreSearchMatch(studyCafe, tokenizeQuery('laptop'))).toBeGreaterThan(0);

    const ceramicStudio = {
      name: 'Ayrancı Seramik Atölyesi',
      subcategories: ['Seramik Atölyesi'],
      categoryLabel: 'Aktivite',
      neighborhoodLabel: 'Ayrancı',
      neighborhood: 'ayranci',
      district: 'Çankaya',
      summary: 'Hafta sonu çömlek ve seramik deneyimi.',
      tags: [],
    };
    expect(scoreSearchMatch(ceramicStudio, tokenizeQuery('workshop'))).toBeGreaterThan(0);
    expect(scoreSearchMatch(ceramicStudio, tokenizeQuery('worksop'))).toBeGreaterThan(0);
    expect(matchesQuery('worksop', ['Çikolata Atölyesi', 'Atölye'])).toBe(true);

    // Doğal zamanlı ve yazım hatalı sorgular ("yarın brunc istiyorum", "cofee", "konsre")
    const parsed = parseNaturalQuery('yarın brunc istiyorum');
    expect(parsed.timeIntent).toBe('tomorrow');
    expect(parsed.tokens).toEqual(['brunc']);
    expect(expandTokenSynonyms('brunc')).toContain('kahvalti');
    expect(expandTokenSynonyms('cofee')).toContain('kahve');
    expect(expandTokenSynonyms('konsre')).toContain('konser');
    expect(matchesQuery('yarın brunc istiyorum', ['Serpme Kahvaltı', 'Bahçelievler'])).toBe(true);
  });
});
