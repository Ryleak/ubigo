import { describe, expect, it } from 'vitest';
import { activeOffers, formatOfferPrice, lowestFixMenuPrice, type PlaceOffer } from './offers';

const offer = (rest: Partial<PlaceOffer>): PlaceOffer => ({
  kind: 'fix-menu',
  title: 'Fix menü',
  sourceName: 'Örnek',
  sourceUrl: 'https://example.com/',
  priceDate: '2026-06-01',
  ...rest,
});

describe('fix menü ve kampanyalar', () => {
  const now = new Date('2026-12-31T22:30:00+03:00');

  it('süresi geçen kampanyayı İstanbul gününe göre düşürür', () => {
    const list = [offer({ validUntil: '2026-12-31' }), offer({ validUntil: '2026-12-30' })];
    expect(activeOffers(list, now)).toHaveLength(1);
    expect(activeOffers(list, new Date('2027-01-01T00:10:00+03:00'))).toHaveLength(0);
  });

  it('bir yıldan eski fiyatı göstermez', () => {
    expect(activeOffers([offer({ priceDate: '2025-12-30' })], now)).toHaveLength(0);
  });

  it('en düşük fix menü fiyatına kampanyayı katmaz', () => {
    const list = [offer({ price: 1500 }), offer({ price: 900, kind: 'kampanya' })];
    expect(lowestFixMenuPrice(list, now)).toBe(1500);
    expect(lowestFixMenuPrice(undefined, now)).toBeUndefined();
  });

  it('fiyatı ve aralığı yazar', () => {
    expect(formatOfferPrice(offer({ price: 1500, unit: 'kisi' }))).toBe('1.500 ₺ kişi başı');
    expect(formatOfferPrice(offer({ price: 2000, priceMax: 5000 }))).toBe('2.000 – 5.000 ₺');
    expect(formatOfferPrice(offer({}))).toBe('');
  });
});
