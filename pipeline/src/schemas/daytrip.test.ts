import { describe, expect, it } from 'vitest';
import { DaytripSchema } from './daytrip.js';

const nowIso = '2026-12-09T09:00:00Z';

const base = {
  id: 'sorgun-goleti',
  city: 'ankara',
  kind: 'daytrip',
  name: 'Sorgun Göleti Tabiat Parkı',
  slug: 'sorgun-goleti',
  region: 'Güdül, Ankara',
  summary: 'Çam ormanıyla çevrili gölet.',
  geo: { lat: 40.3341, lng: 32.2189 },
  distanceKm: 104,
  driveMin: 105,
  bestSeasons: ['yaz'],
  whatToEat: ['Kamp yemeği'],
  whatToDo: ['Çadır kampı'],
  links: { googleMaps: 'https://www.google.com/maps/search/?api=1&query=Sorgun' },
  firstSeen: nowIso,
  lastSeen: nowIso,
  updatedAt: nowIso,
  status: 'active',
  sources: [
    {
      source: 'openstreetmap',
      externalId: 'way/185096940',
      url: 'https://www.openstreetmap.org/way/185096940',
      fetchedAt: nowIso,
    },
  ],
};

const camp = {
  types: ['resmi-kamp', 'karavan'],
  fee: 'dusuk',
  amenities: { water: 'var', electricity: 'yok', shower: 'bilinmiyor', wc: 'var' },
  reservation: 'gerekmez',
  dogs: 'tasmali',
  notes: ['Suyunu yanında getir.'],
};

describe('DaytripSchema kamp eki', () => {
  it('kamp bilgisi olmayan eski kayıtlar geçerli kalır', () => {
    expect(DaytripSchema.safeParse(base).success).toBe(true);
  });

  it('geçerli kamp bilgisini kabul eder ve notlardaki HTML’i temizler', () => {
    const res = DaytripSchema.safeParse({
      ...base,
      camp: { ...camp, notes: ['Not <script>alert(1)</script>'] },
    });
    expect(res.success).toBe(true);
    if (res.success) expect(res.data.camp?.notes?.[0]).not.toContain('<script');
  });

  it('bilinmeyen kamp türünü, ücret seviyesini ve boş tür listesini reddeder', () => {
    expect(DaytripSchema.safeParse({ ...base, camp: { ...camp, types: ['otel'] } }).success).toBe(
      false,
    );
    expect(DaytripSchema.safeParse({ ...base, camp: { ...camp, fee: 'bedava' } }).success).toBe(
      false,
    );
    expect(DaytripSchema.safeParse({ ...base, camp: { ...camp, types: [] } }).success).toBe(false);
  });

  it('resmî bilgi bağlantısında yalnız izinli alan adlarını kabul eder', () => {
    const ok = (officialUrl: string) =>
      DaytripSchema.safeParse({ ...base, links: { ...base.links, officialUrl } }).success;
    expect(ok('https://bolge9.tarimorman.gov.tr/Menu/44/Ankara-Eyriova-Tabiat-Parki')).toBe(true);
    expect(ok('https://www.ankara.bel.tr/haberler/x')).toBe(true);
    expect(ok('https://tr.wikipedia.org/wiki/G%C3%BCd%C3%BCl')).toBe(true);
    expect(ok('https://evil.example.com/gov.tr')).toBe(false);
    expect(ok(['javascript', 'alert(1)'].join(':'))).toBe(false);
    expect(ok('http://www.ankara.bel.tr/')).toBe(false);
  });
});
