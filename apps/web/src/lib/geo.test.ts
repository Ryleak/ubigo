import { describe, expect, it } from 'vitest';
import { ANKARA_CENTER, buildDirectionsLinks, formatDistance, haversineKm } from './geo';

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
});
