import { describe, expect, it } from 'vitest';
import { decodeGlobalSearchIndex, searchGlobalIndex } from './global-search';

describe('Global Unified Search Index', () => {
  const sample = decodeGlobalSearchIndex(
    [
      [
        'g',
        'ders-calisma-kafeleri',
        'Ankara’da ders çalışılacak kafeler',
        'Kahve · 42 mekan',
        'sessiz calisma laptop kafe kahve',
      ],
      [
        'e',
        'terra-point-art-workshop',
        'Terra Point Art - Workshop',
        'Atölye · 26 Ara 12:00 · Terra Point Art Studio',
        'workshop atolye seramik',
        'cankaya-yildiz',
      ],
      [
        'p',
        'kakule-kahve-bahcelievler',
        'Kakule Kahve',
        '3. Dalga Kahve · Bahçelievler',
        'Kahve & Çalışma sessiz calisma ders laptop',
        'bahcelievler',
      ],
      // Güvensiz slug reddedilmeli
      ['p', '<script>alert(1)</script>', 'XSS', 'Bad', 'xss'],
    ],
    '',
    'ankara',
  );

  it('safely filters malformed or XSS slugs', () => {
    expect(sample).toHaveLength(3);
  });

  it('finds guides, workshops, and study cafes across sections for cafe/worksop/çalışma queries', () => {
    const workshopGroups = searchGlobalIndex(sample, 'worksop');
    expect(workshopGroups.some((g) => g.kind === 'e')).toBe(true);
    expect(workshopGroups.find((g) => g.kind === 'e')?.items[0]?.slug).toBe(
      'terra-point-art-workshop',
    );

    const studyGroups = searchGlobalIndex(sample, 'calisma cafe');
    expect(studyGroups.some((g) => g.kind === 'g')).toBe(true);
    expect(studyGroups.some((g) => g.kind === 'p')).toBe(true);

    // Semt filtresi mekan ve etkinlikleri o semte daraltır
    const filtered = searchGlobalIndex(sample, 'cafe', { neighborhood: 'bahcelievler' });
    expect(filtered.find((g) => g.kind === 'p')?.items.map((x) => x.slug)).toEqual([
      'kakule-kahve-bahcelievler',
    ]);
  });
});
