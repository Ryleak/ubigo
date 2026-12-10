import { describe, expect, it } from 'vitest';
import { searchGuides, type GuideCard } from './guide-search';

const card = (slug: string, title: string, keywords = ''): GuideCard => ({
  slug,
  title,
  lede: '',
  meta: '',
  topics: [],
  keywords,
});
const guides = [
  card('tunali', 'Tunalı mekanları', 'Meyhane Kafe'),
  card('meyhaneler', 'Ankara’da meyhaneler'),
  card('gece', 'Ankara gece hayatı', 'Meyhane Bar'),
];
const slugs = (q: string) => searchGuides(guides, q).map((g) => g.slug);

describe('rehber araması', () => {
  it('boş ya da yalnız "ankara" yazılınca hepsini gösterir', () => {
    expect(slugs('')).toHaveLength(3);
    expect(slugs('Ankara’da en iyi yerler')).toHaveLength(3);
  });

  it('başlıkta geçeni öne alır, Türkçe harfe takılmaz', () => {
    expect(slugs('MEYHANE')[0]).toBe('meyhaneler');
    expect(slugs('meyhaneleri')).toHaveLength(3);
    expect(slugs('ankara gece hayati meyhane')).toEqual(['gece']);
    expect(slugs('tunali')).toEqual(['tunali']);
  });

  it('eşleşme yoksa boş döner', () => {
    expect(slugs('plaj')).toEqual([]);
  });
});
