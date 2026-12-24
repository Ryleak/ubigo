import { describe, expect, it } from 'vitest';
import {
  ANKARA_CENTER,
  buildDirectionsLinks,
  buildGooglePlaceUrl,
  formatDistance,
  haversineKm,
} from './geo';

describe('haversineKm & geo utilities', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineKm(ANKARA_CENTER, ANKARA_CENTER)).toBe(0);
  });

  it('computes accurate distance between Kızılay and Ayrancı (~2.4 km)', () => {
    const ayranci = { lat: 39.8995, lng: 32.8565 };
    const dist = haversineKm(ANKARA_CENTER, ayranci);
    expect(dist).toBeGreaterThan(2.1);
    expect(dist).toBeLessThan(2.7);
  });

  it('computes accurate distance between Kızılay and Gölbaşı (~14-15 km)', () => {
    const golbasi = { lat: 39.7918, lng: 32.8058 };
    const dist = haversineKm(ANKARA_CENTER, golbasi);
    expect(dist).toBeGreaterThan(13.5);
    expect(dist).toBeLessThan(16.5);
  });

  it('formats distances cleanly in meters and kilometers', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(0.347)).toBe('350 m');
    expect(formatDistance(0.084)).toBe('80 m');
    expect(formatDistance(1.46)).toBe('1,5 km');
    expect(formatDistance(14.6)).toBe('15 km');
  });

  it('builds safe HTTPS direction links for Google, Apple, and Yandex', () => {
    const links = buildDirectionsLinks({ lat: 39.8978, lng: 32.8548 }, 'Ayrancı Pide & Kebap');
    expect(links.google).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?/);
    expect(links.google).toContain('39.8978');
    expect(links.apple).toMatch(/^https:\/\/maps\.apple\.com\/\?/);
    expect(links.apple).toContain('Ayranc');
    expect(links.yandex).toMatch(/^https:\/\/yandex\.com\.tr\/maps\/\?/);
    expect(links.yandex).toContain('39.8978');
  });

  it('cadde/sokak adresi olan mekanı Google’da adıyla, yalnız ilçesi bilineni konumuyla açar', () => {
    const geo = { lat: 39.8978, lng: 32.8548 };
    const destination = (address?: string) =>
      new URL(buildDirectionsLinks(geo, 'Biso Cafe', address).google).searchParams.get(
        'destination',
      );
    expect(destination('336. Sokak No:10/A, Çankaya/Ankara')).toBe(
      'Biso Cafe, 336. Sokak No:10/A, Çankaya/Ankara',
    );
    expect(destination('Akdeniz Cad. Çankaya/Ankara')).toContain('Biso Cafe');
    expect(destination('435. Cadde, Birlik Mahallesi, Çankaya/Ankara')).toContain('Biso Cafe');
    expect(destination('Etimesgut, Etimesgut/Ankara')).toBe('39.8978,32.8548');
    // "Sokullu", "Çağdaş Sk" gibi adlarda yalnız tam sözcük sayılır.
    expect(destination('Sokullu, Çankaya/Ankara')).toBe('39.8978,32.8548');
    expect(destination()).toBe('39.8978,32.8548');

    const near = buildGooglePlaceUrl(geo, 'Çay & Simit / 2?', 'Çankaya/Ankara');
    expect(near).toBe(
      'https://www.google.com/maps/search/%C3%87ay%20%26%20Simit%20%2F%202%3F/@39.8978,32.8548,18z',
    );
    expect(
      new URL(buildGooglePlaceUrl(geo, 'Biso', '336. Sokak, Ankara')).searchParams.get('query'),
    ).toBe('Biso, 336. Sokak, Ankara');
  });
});
