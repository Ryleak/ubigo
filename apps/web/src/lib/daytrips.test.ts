import { describe, expect, it } from 'vitest';
import type { DaytripItem } from './data';
import {
  DEFAULT_DAYTRIP_FILTER,
  buildDaytripQuery,
  countCampTypes,
  filterDaytrips,
  formatAmenities,
  parseDaytripQuery,
} from './daytrips';
import { ankaraDaytrips } from './data';

const SEASONS = new Set(['ilkbahar', 'yaz', 'sonbahar', 'kis']);

function trip(over: Partial<DaytripItem>): DaytripItem {
  return {
    id: 'x',
    name: 'X',
    slug: 'x',
    region: 'Ankara',
    summary: 'Özet',
    geo: { lat: 40, lng: 32.8 },
    distanceKm: 50,
    driveMin: 45,
    bestSeasons: ['yaz'],
    whatToEat: ['a'],
    whatToDo: ['b'],
    links: { googleMaps: 'https://www.google.com/maps/search/?api=1&query=x' },
    ...over,
  };
}

const camp = (
  types: NonNullable<DaytripItem['camp']>['types'],
  fee: NonNullable<DaytripItem['camp']>['fee'],
) => ({
  types,
  fee,
  amenities: { water: 'var', electricity: 'yok', shower: 'bilinmiyor', wc: 'var' } as const,
  reservation: 'gerekmez' as const,
  dogs: 'bilinmiyor' as const,
});

const SAMPLE = [
  trip({ id: 'gezi', slug: 'gezi', distanceKm: 120, driveMin: 90 }),
  trip({
    id: 'karavan',
    slug: 'karavan',
    distanceKm: 30,
    driveMin: 30,
    camp: camp(['karavan'], 'dusuk'),
  }),
  trip({
    id: 'dogal',
    slug: 'dogal',
    distanceKm: 90,
    driveMin: 100,
    bestSeasons: ['sonbahar'],
    camp: camp(['dogal-kamp'], 'ucretsiz'),
  }),
];

describe('günübirlik filtreleri', () => {
  it('varsayılan filtre tüm kayıtları mesafeye göre sıralar', () => {
    expect(filterDaytrips(SAMPLE, DEFAULT_DAYTRIP_FILTER).map((t) => t.id)).toEqual([
      'karavan',
      'dogal',
      'gezi',
    ]);
    expect(filterDaytrips(SAMPLE, DEFAULT_DAYTRIP_FILTER, 'drive').map((t) => t.id)).toEqual([
      'karavan',
      'gezi',
      'dogal',
    ]);
  });

  it('kamp kipi yalnız kamp bilgisi olanları, tür ve ücretsiz kısıtıyla gösterir', () => {
    const kamp = { ...DEFAULT_DAYTRIP_FILTER, mode: 'kamp' as const };
    expect(filterDaytrips(SAMPLE, kamp).map((t) => t.id)).toEqual(['karavan', 'dogal']);
    expect(filterDaytrips(SAMPLE, { ...kamp, campType: 'karavan' }).map((t) => t.id)).toEqual([
      'karavan',
    ]);
    expect(filterDaytrips(SAMPLE, { ...kamp, freeOnly: true }).map((t) => t.id)).toEqual(['dogal']);
    expect(filterDaytrips(SAMPLE, { ...kamp, season: 'yaz' }).map((t) => t.id)).toEqual([
      'karavan',
    ]);
  });

  it('kamp türlerini sayar ve olanakları kısa biçimde yazar', () => {
    expect(countCampTypes(SAMPLE)).toEqual([
      ['karavan', 1],
      ['dogal-kamp', 1],
    ]);
    expect(formatAmenities(camp(['karavan'], 'dusuk').amenities)).toBe(
      'Su: var · Elektrik: yok · Duş: ? · WC: var',
    );
  });

  it('URL sorgusu gidiş-dönüş korunur, tanınmayan değerler yok sayılır', () => {
    const f = {
      ...DEFAULT_DAYTRIP_FILTER,
      mode: 'kamp' as const,
      campType: 'karavan' as const,
      freeOnly: true,
      season: 'yaz' as const,
    };
    const qs = buildDaytripQuery(f, 'drive');
    expect(qs).toBe('mevsim=yaz&tur=kamp&kamp=karavan&ucretsiz=1&sirala=sure');
    expect(parseDaytripQuery(new URLSearchParams(qs), SEASONS)).toEqual({
      state: f,
      sortBy: 'drive',
    });

    const bad = parseDaytripQuery(
      new URLSearchParams('tur=kamp&kamp=<script>&mevsim=__proto__&mesafe=999&ucretsiz=evet'),
      SEASONS,
    );
    expect(bad.state).toEqual({ ...DEFAULT_DAYTRIP_FILTER, mode: 'kamp' });
    expect(parseDaytripQuery(new URLSearchParams('kamp=karavan'), SEASONS).state).toEqual(
      DEFAULT_DAYTRIP_FILTER,
    );
  });
});

describe('Ankara günübirlik verisi', () => {
  it('kimlikler tekil, kamp kayıtları tutarlı ve tüm dış bağlantılar HTTPS', () => {
    const ids = ankaraDaytrips.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ankaraDaytrips.length).toBeGreaterThanOrEqual(60);
    const camps = ankaraDaytrips.filter((t) => t.camp);
    expect(camps.length).toBeGreaterThanOrEqual(20);
    for (const t of camps) expect(t.camp?.types.length).toBeGreaterThan(0);
    for (const t of ankaraDaytrips) {
      for (const url of Object.values(t.links))
        if (url) expect(url.startsWith('https://')).toBe(true);
    }
  });
});
