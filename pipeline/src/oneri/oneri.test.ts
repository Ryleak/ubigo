import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { generateAppsScript, PAGE_PLACEHOLDER } from './apps-script.js';
import { parseCsv } from './csv.js';
import { buildFormSpec, Q, type FormSpec } from './form-spec.js';
import { geoFromMapsUrl, importResponses, parseTimestamp, type ImportContext } from './import.js';
import { findProfanity } from './moderation.js';

const neighborhoods = [
  { slug: 'ayranci', name: 'Ayrancı', district: 'Çankaya' },
  { slug: 'ulus', name: 'Ulus', district: 'Altındağ' },
];
const subcategories = { yemek: ['Pide', 'Kebap'], kahve: ['3. Dalga Kahve'] };
const spec: FormSpec = buildFormSpec(neighborhoods, subcategories);
const profanity = { tamKelime: ['amk', 'salak'], kok: ['orospu'] };

function title(key: string): string {
  for (const s of spec.sections) for (const q of s.questions) if (q.key === key) return q.title;
  throw new Error(`soru yok: ${key}`);
}
function label(key: string, value: string): string {
  for (const s of spec.sections)
    for (const q of s.questions)
      if (q.key === key) {
        const c = q.choices?.find((ch) => ch.value === value);
        if (c) return c.label;
      }
  throw new Error(`seçenek yok: ${key}=${value}`);
}

const ctx: ImportContext = {
  city: 'ankara',
  spec,
  neighborhoods,
  profanity,
  bounds: { minLat: 39.55, maxLat: 40.25, minLng: 32.35, maxLng: 33.25 },
  existing: {
    places: [{ id: 'cermodern-ankara', name: 'CerModern', neighborhood: 'ulus' }],
    events: [],
    routes: [],
    daytrips: [],
  },
};

const MAPS = 'https://www.google.com/maps/place/X/@39.9001,32.8602,17z/data=!3d39.9011!4d32.8612';

function row(
  answers: Record<string, string>,
  stamp = '08.12.2026 19:20:11',
): Record<string, string> {
  return { 'Zaman damgası': stamp, ...answers };
}

describe('öneri formu tanımı', () => {
  it('soru başlıkları benzersiz ve onay kutusu seçenekleri virgül içermez', () => {
    const titles = spec.sections.flatMap((s) => s.questions.map((q) => q.title));
    expect(new Set(titles).size).toBe(titles.length);
    for (const s of spec.sections)
      for (const q of s.questions)
        if (q.type === 'checkbox')
          for (const c of q.choices ?? []) expect(c.label).not.toContain(',');
  });

  it('Apps Script tüm bölümleri, dallanmayı ve ön doldurma şablonunu kurar', () => {
    const gs = generateAppsScript(spec);
    for (const s of spec.sections.slice(1)) expect(gs).toContain(JSON.stringify(s.title));
    expect(gs).toContain('PageNavigationType.SUBMIT');
    expect(gs).toContain(PAGE_PLACEHOLDER);
    expect(gs).toContain('setCollectEmail(false)');
    // add*Item() zaten tipli öğe döndürür; as*Item() yalnız genel Item'da vardır
    expect(gs).not.toMatch(/\.as(?:MultipleChoice|Text)Item\(\)/);
    // Yalnız derler, çalıştırmaz
    expect(() => new Script(gs)).not.toThrow();
  });
});

describe('yardımcılar', () => {
  it('CSV tırnak içi virgül ve satır sonunu okur', () => {
    const rows = parseCsv('a,b\r\n"1, iki","satır\nsatır"\r\n');
    expect(rows).toEqual([{ a: '1, iki', b: 'satır\nsatır' }]);
  });

  it('Google Haritalar bağlantısından koordinat çıkarır, kısa bağlantıda null döner', () => {
    expect(geoFromMapsUrl(MAPS)).toEqual({ lat: 39.9011, lng: 32.8612 });
    expect(geoFromMapsUrl('https://maps.google.com/?q=39.92,32.85')).toEqual({
      lat: 39.92,
      lng: 32.85,
    });
    expect(geoFromMapsUrl('https://maps.app.goo.gl/abc')).toBeNull();
  });

  it('zaman damgasını İstanbul saatine çevirir', () => {
    expect(parseTimestamp('08.12.2026 19:20:11')).toBe('2026-12-08T19:20:11+03:00');
  });

  it('küfür tam kelime ve kökle yakalanır, masum kelime geçer', () => {
    expect(findProfanity('Çok SALAK bir yer', profanity)).toBe('salak');
    expect(findProfanity('orospucocugu', profanity)).toBe('orospucocugu');
    expect(findProfanity('Sıkıntı yok, salata güzel', profanity)).toBeNull();
  });
});

describe('yanıtları içe aktarma', () => {
  it('eksiksiz mekan önerisi doğrudan onaya hazır taslak olur', () => {
    const [item] = importResponses(
      [
        row({
          [title(Q.tur)]: label(Q.tur, 'mekan'),
          [title(Q.mekanAd)]: 'Ayrancı Gece Pidecisi',
          [title(Q.mekanKategori)]: label(Q.mekanKategori, 'yemek'),
          [title(Q.mekanTur('yemek'))]: 'Pide, Ev yemekleri',
          [title(Q.mekanSemt)]: 'Ayrancı',
          [title(Q.mekanAdres)]: 'Hoşdere Cd. No:1',
          [title(Q.mekanHarita)]: MAPS,
          [title(Q.mekanFiyat)]: label(Q.mekanFiyat, '2'),
          [title(Q.mekanAciklama)]: 'Odun fırınında gece geç saate kadar pide.',
          [title(Q.mekanOrtam)]: 'Arkadaş grubuyla, Gece geç saate kadar açık, Wi-Fi var',
        }),
      ],
      ctx,
    );
    expect(item?.durum).toBe('taslak');
    expect(item?.hedef).toBe('places');
    expect(item?.eksikler).toEqual([]);
    expect(item?.taslak).toMatchObject({
      id: 'ayranci-gece-pidecisi',
      kind: 'place',
      category: 'yemek',
      subcategories: ['Pide', 'Ev yemekleri'],
      neighborhood: 'ayranci',
      district: 'Çankaya',
      priceLevel: 2,
      geo: { lat: 39.9011, lng: 32.8612 },
      tags: ['grup-uygun', 'gece-acik'],
      features: { lateNight: true, wifi: true },
      badges: ['topluluk-onerisi'],
      verified: false,
    });
  });

  it('konumu okunamayan mekan eksik alanla bekler', () => {
    const [item] = importResponses(
      [
        row({
          [title(Q.tur)]: label(Q.tur, 'mekan'),
          [title(Q.mekanAd)]: 'Kısa Link Kafe',
          [title(Q.mekanKategori)]: label(Q.mekanKategori, 'kahve'),
          [title(Q.mekanTur('kahve'))]: '3. Dalga Kahve',
          [title(Q.mekanSemt)]: 'Ulus',
          [title(Q.mekanHarita)]: 'https://maps.app.goo.gl/abc123',
          [title(Q.mekanFiyat)]: label(Q.mekanFiyat, '1'),
          [title(Q.mekanAciklama)]: 'Sakin bir kahveci.',
        }),
      ],
      ctx,
    );
    expect(item?.durum).toBe('taslak');
    expect(item?.eksikler.some((e) => e.startsWith('geo'))).toBe(true);
    expect(item?.eksikler.some((e) => e.startsWith('address'))).toBe(true);
  });

  it('küfürlü ya da reklamlı yanıt reddedilir ve içeriği saklanmaz', () => {
    const items = importResponses(
      [
        row({
          [title(Q.tur)]: label(Q.tur, 'mekan'),
          [title(Q.mekanAd)]: 'amk burası',
          [title(Q.mekanAciklama)]: 'x',
        }),
        row(
          {
            [title(Q.tur)]: label(Q.tur, 'mekan'),
            [title(Q.mekanAd)]: 'Promo Kafe',
            [title(Q.mekanAciklama)]: '%50 indirim kupon kodu',
          },
          '08.12.2026 19:21:00',
        ),
      ],
      ctx,
    );
    expect(items.map((i) => i.durum)).toEqual(['reddedildi', 'reddedildi']);
    expect(items[0]?.taslak).toBeUndefined();
    expect(items[0]?.nedenler).toContain('Küfür veya hakaret içeriyor');
  });

  it('etkinlik seansları, ücret ve mekan eşleşmesiyle taslağa dönüşür', () => {
    const [item] = importResponses(
      [
        row({
          [title(Q.tur)]: label(Q.tur, 'etkinlik'),
          [title(Q.etkAd)]: 'Kış Caz Gecesi',
          [title(Q.etkTur)]: label(Q.etkTur, 'konser'),
          [title(Q.etkTarih)]: '20.12.2026',
          [title(Q.etkSaat)]: '21:00:00',
          [title(Q.etkBitis)]: '00:30:00',
          [title(Q.etkSeanslar)]: '21.12.2026 20:00',
          [title(Q.etkMekan)]: 'CerModern',
          [title(Q.etkSemt)]: 'Ulus',
          [title(Q.etkUcretsiz)]: 'Hayır',
          [title(Q.etkFiyatMin)]: '250',
          [title(Q.etkBilet)]: 'https://www.biletix.com/etkinlik/kis-caz',
        }),
      ],
      ctx,
    );
    expect(item?.eksikler).toEqual([]);
    expect(item?.taslak).toMatchObject({
      kind: 'event',
      eventType: 'konser',
      startsAt: '2026-12-20T21:00:00+03:00',
      endsAt: '2026-12-21T00:30:00+03:00',
      venue: { name: 'CerModern', placeId: 'cermodern-ankara', district: 'Altındağ' },
      priceMin: 250,
      tickets: [{ provider: 'biletix.com', priceMin: 250 }],
    });
    expect((item?.taslak?.['sessions'] as unknown[]).length).toBe(2);
  });

  it('rota durakları satır satır okunur', () => {
    const [item] = importResponses(
      [
        row({
          [title(Q.tur)]: label(Q.tur, 'rota'),
          [title(Q.rotaAd)]: 'Kale Turu',
          [title(Q.rotaAciklama)]: 'Kale ve çevresi',
          [title(Q.rotaTema)]: label(Q.rotaTema, 'tarih'),
          [title(Q.rotaUlasim)]: label(Q.rotaUlasim, 'walking'),
          [title(Q.rotaSure)]: '3',
          [title(Q.rotaZaman)]: 'Hafta sonu sabah',
          [title(Q.rotaDuraklar)]:
            'Ankara Kalesi | https://maps.google.com/?q=39.941,32.864 | 60 | Surlara çık\n' +
            'CerModern | https://maps.google.com/?q=39.932,32.849 | 45 | Kafesi güzel',
        }),
      ],
      ctx,
    );
    expect(item?.eksikler).toEqual([]);
    expect(item?.taslak).toMatchObject({
      kind: 'route',
      durationMin: 180,
      mode: 'walking',
      stops: [
        { order: 1, name: 'Ankara Kalesi', stayMin: 60, tip: 'Surlara çık' },
        { order: 2, name: 'CerModern', placeId: 'cermodern-ankara' },
      ],
    });
  });

  it('günübirlik gezi ve hata bildirimi ayrılır', () => {
    const items = importResponses(
      [
        row({
          [title(Q.tur)]: label(Q.tur, 'gunubirlik'),
          [title(Q.gbAd)]: 'Beypazarı',
          [title(Q.gbBolge)]: 'Ankara, Beypazarı',
          [title(Q.gbAciklama)]: 'Konakları ve kurusuyla bir gün.',
          [title(Q.gbHarita)]: 'https://maps.google.com/?q=40.167,31.921',
          [title(Q.gbKm)]: '100',
          [title(Q.gbDakika)]: '90',
          [title(Q.gbMevsim)]: 'İlkbahar, Sonbahar',
          [title(Q.gbYemek)]: 'Beypazarı kurusu\nGüveç',
          [title(Q.gbYapilacak)]: 'Çarşıyı gez',
        }),
        row(
          {
            [title(Q.tur)]: label(Q.tur, 'bildirim'),
            [title(Q.bilTur)]: label(Q.bilTur, 'kapandi'),
            [title(Q.bilSayfa)]: '/ankara/mekan/ornek/',
            [title(Q.bilAciklama)]: 'Geçen ay kapandı.',
          },
          '08.12.2026 20:00:00',
        ),
      ],
      ctx,
    );
    expect(items[0]?.eksikler).toEqual([]);
    expect(items[0]?.taslak).toMatchObject({
      bestSeasons: ['ilkbahar', 'sonbahar'],
      whatToEat: ['Beypazarı kurusu', 'Güveç'],
    });
    expect(items[1]).toMatchObject({
      durum: 'bildirim',
      bildirim: { sayfa: '/ankara/mekan/ornek/' },
    });
  });

  it('aynı yanıt ikinci kez içe aktarılmaz', () => {
    const r = row({
      [title(Q.tur)]: label(Q.tur, 'bildirim'),
      [title(Q.bilSayfa)]: 'x',
      [title(Q.bilAciklama)]: 'y',
    });
    const first = importResponses([r], ctx);
    expect(importResponses([r], ctx, new Set(first.map((i) => i.id)))).toEqual([]);
  });
});
