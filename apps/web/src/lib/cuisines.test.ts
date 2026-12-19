import { describe, expect, it } from 'vitest';
import { cuisinesOf, matchesCuisine, parseCuisineParam } from './cuisines';

const place = (...subcategories: string[]) => ({ subcategories });

describe('yemek türleri', () => {
  it('dağınık alt türleri aranan yemek adında toplar', () => {
    expect(cuisinesOf(place('Cağ Kebabı'))).toEqual(['kebap']);
    expect(cuisinesOf(place('Ocakbaşı', 'Meze'))).toEqual(['kebap']);
    expect(cuisinesOf(place('Suşi', 'Japon Mutfağı'))).toEqual(['dunya']);
    expect(cuisinesOf(place('Pide', 'Lahmacun', 'Çorba'))).toEqual(['pide', 'corba']);
    expect(cuisinesOf(place('Lokanta'))).toEqual(['ev-yemegi']);
    expect(cuisinesOf(place('Sağlıklı Kase', 'Salata'))).toEqual(['saglikli']);
  });

  it('çiğ köfteyi köfteci, et lokantasını ev yemeği saymaz', () => {
    expect(cuisinesOf(place('Çiğ Köfte'))).toEqual(['sokak']);
    expect(cuisinesOf(place('Köfte'))).toEqual(['kofte']);
    expect(cuisinesOf(place('Et Lokantası'))).toEqual(['et']);
    expect(cuisinesOf(place('Restoran'))).toEqual([]);
  });

  it('birden çok seçimden birine uymak yeter; seçim yoksa hepsi geçer', () => {
    expect(matchesCuisine(place('Burger'), ['pizza', 'burger'])).toBe(true);
    expect(matchesCuisine(place('Burger'), ['pizza'])).toBe(false);
    expect(matchesCuisine(place('Restoran'), [])).toBe(true);
  });

  it('adresteki bilinmeyen değerleri atar', () => {
    expect(parseCuisineParam('kebap,<script>,kebap,balik')).toEqual(['kebap', 'balik']);
    expect(parseCuisineParam('')).toEqual([]);
  });

  it('kahveciyi kahve türlerine, etiketi varsa etiketinden ayırır', () => {
    const cafe = (subcategories: string[], tags: string[] = []) => ({
      category: 'kahve',
      subcategories,
      tags,
    });
    expect(cuisinesOf(cafe(['3. Dalga Kahve', 'Çalışma Kafesi']))).toEqual([
      'nitelikli',
      'calisma',
    ]);
    expect(cuisinesOf(cafe(['Kahve'], ['sessiz-calisma', 'bahce-teras']))).toEqual([
      'calisma',
      'bahceli',
    ]);
    expect(cuisinesOf(cafe(['Kavurmacı', 'Kruvasan']))).toEqual(['nitelikli', 'firin']);
    expect(cuisinesOf(cafe(['Kafe']))).toEqual([]);
    expect(parseCuisineParam('nitelikli,kebap', 'kahve')).toEqual(['nitelikli']);
    expect(parseCuisineParam('nitelikli,kebap')).toEqual(['kebap']);
  });
});
