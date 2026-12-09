import { sanitizeHttpsUrl, sanitizeText } from '../../sanitize.js';

export interface Tier3DeepLink {
  provider: 'Biletix' | 'Passo';
  url: string;
  note: string;
}

/**
 * Generates login-free, ToS-safe Tier 3 deep links (NEVER scraped) for Biletix & Passo city listings.
 */
export function buildTier3DeepLinks(
  cityName = 'Ankara',
  biletixRegion = 'ANKARA',
  query?: string,
): Tier3DeepLink[] {
  const cleanQuery = query ? sanitizeText(query, 80) : '';
  const safeRegion = /^[A-Z0-9_]+$/.test(biletixRegion) ? biletixRegion : 'ANKARA';
  const biletixBase = `https://www.biletix.com/search/${safeRegion}/tr`;
  const biletixRaw = cleanQuery
    ? `${biletixBase}?q=${encodeURIComponent(cleanQuery)}`
    : biletixBase;
  const passoRaw = cleanQuery
    ? `https://www.passo.com.tr/tr/etkinlikler?arama=${encodeURIComponent(cleanQuery)}`
    : 'https://www.passo.com.tr/tr/etkinlikler';

  const biletixUrl = sanitizeHttpsUrl(biletixRaw, ['biletix.com']) ?? biletixBase;
  const passoUrl =
    sanitizeHttpsUrl(passoRaw, ['passo.com.tr']) ?? 'https://www.passo.com.tr/tr/etkinlikler';

  return [
    {
      provider: 'Biletix',
      url: biletixUrl,
      note: `Resmi ${cityName} etkinlik araması (kazıma yok, doğrudan link)`,
    },
    {
      provider: 'Passo',
      url: passoUrl,
      note: 'Resmi konser ve spor etkinlik listesi (kazıma yok, doğrudan link)',
    },
  ];
}

export function buildTier3AnkaraDeepLinks(query?: string): Tier3DeepLink[] {
  return buildTier3DeepLinks('Ankara', 'ANKARA', query);
}
