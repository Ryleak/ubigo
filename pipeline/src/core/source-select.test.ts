import { describe, expect, it } from 'vitest';
import { EVENT_SOURCE_CONFIGS } from '../collectors/events/configs.js';
import { homeMovieSources } from '../collectors/movies/index.js';
import { selectSource } from './source-select.js';

describe('selectSource', () => {
  it('seçim yoksa ev kaynaklarını atlar, ötekileri okur', () => {
    expect(selectSource('devtiyatro', undefined, undefined)).toBe(true);
    expect(selectSource('bubilet', 'home', undefined)).toBe(false);
  });

  it('home yalnız ev kaynaklarını, ad listesi yalnız adı geçenleri seçer', () => {
    expect(selectSource('bubilet', 'home', 'home')).toBe(true);
    expect(selectSource('devtiyatro', undefined, 'home')).toBe(false);
    expect(selectSource('bubilet', 'home', 'csoada, bubilet')).toBe(true);
    expect(selectSource('dansara', 'home', 'csoada, bubilet')).toBe(false);
  });

  it('GitHub sunucularını geri çeviren kaynaklar ev ağına ayrılmıştır', () => {
    const events = EVENT_SOURCE_CONFIGS.filter((c) => c.network === 'home').map((c) => c.name);
    expect(events.sort()).toEqual([
      'abb-kultur',
      'bubilet',
      'csoada',
      'dansara',
      'ifperformance',
      'ifturquie',
    ]);
    expect([...homeMovieSources()].sort()).toEqual(['biletiva', 'cinemapink']);
  });
});
