import { describe, expect, it } from 'vitest';
import type { Place, PlaceOffer } from '../schemas/index.js';
import { parseOfferPage, refreshOffer, refreshPlaceOffers } from './offers-refresh.js';

const TODAY = '2026-12-10';
const offer = (rest: Partial<PlaceOffer> = {}): PlaceOffer => ({
  kind: 'fix-menu',
  title: 'Fix menü',
  price: 1500,
  unit: 'kisi',
  sourceName: 'Örnek',
  sourceUrl: 'https://example.com/',
  priceDate: '2026-06-13',
  match: ['@ornek', 'Fix Menü:'],
  ...rest,
});
const page = (body: string, modified = '2026-11-20') =>
  parseOfferPage(`<meta property="article:modified_time" content="${modified}T10:00:00+03:00">
    <p>Başka yer Fix Menü: 900 TL</p><a>@ornek</a><script>Fix Menü: 1 TL</script>${body}`);

describe('fix menü fiyat yenileme', () => {
  it('doğru mekanın fiyatını ve sayfanın tarihini alır', () => {
    const res = refreshOffer(offer(), page('<b>Fix Menü:</b> 1.750 TL'), TODAY);
    expect(res.offer).toMatchObject({ price: 1750, priceDate: '2026-11-20' });
  });

  it('fiyat değişip sayfa tarihi eski kaldıysa bugünü yazar', () => {
    const res = refreshOffer(offer(), page('Fix Menü: 1750 ₺', '2026-06-13'), TODAY);
    expect(res.offer.priceDate).toBe(TODAY);
  });

  it('fiyat aynıysa ve sayfa tarih vermiyorsa tarih değişmez', () => {
    const res = refreshOffer(offer(), parseOfferPage('@ornek Fix Menü: 1500 TL'), TODAY);
    expect(res).toEqual({ offer: offer(), found: true });
  });

  it('şüpheli, kayıp ya da uzak fiyatta eskisini korur', () => {
    for (const body of [
      'Fix Menü: 150.000 TL',
      'Fix Menü: sorunuz',
      'Menü kalktı',
      `Fix Menü: ${'x '.repeat(80)}1600 TL`,
    ]) {
      expect(refreshOffer(offer(), page(body), TODAY), body).toEqual({
        offer: offer(),
        found: false,
      });
    }
  });

  it('fiyat aralığının iki ucunu da okur', () => {
    const range = offer({ priceMax: 3000 });
    const res = refreshOffer(range, page('Fix Menü: 1.800 TL – 3500 TL arası'), TODAY);
    expect(res.offer).toMatchObject({ price: 1800, priceMax: 3500 });
    expect(refreshOffer(range, page('Fix Menü: 1.800 TL'), TODAY).found).toBe(false);
  });

  it('aynı sayfayı bir kez okur; sayfa açılmazsa eski bilgi kalır', async () => {
    const places = [{ name: 'A', offers: [offer(), offer({ days: 'Cuma' })] }] as Place[];
    let calls = 0;
    const res = await refreshPlaceOffers(
      places,
      () => {
        calls += 1;
        return Promise.reject(new Error('kapalı'));
      },
      TODAY,
    );
    expect(calls).toBe(1);
    expect(res.places).toEqual(places);
    expect(res).toMatchObject({ checked: 2, found: 0 });
  });
});
