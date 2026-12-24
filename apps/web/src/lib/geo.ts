export interface Geo {
  lat: number;
  lng: number;
}

/** Kızılay center fallback when neither GPS nor a neighborhood is selected. */
export const ANKARA_CENTER: Geo = { lat: 39.9208, lng: 32.8541 };

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Calculates great-circle distance in kilometers between two coordinates. */
export function haversineKm(a: Geo, b: Geo): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, h));

  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
}

/** Formats a distance in kilometers for Turkish UI display (e.g. "350 m", "2,4 km"). */
export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 1) {
    const meters = km < 0.01 ? 0 : Math.round((km * 1000) / 10) * 10;
    return `${meters} m`;
  }
  if (km < 10) {
    return `${km.toFixed(1).replace('.', ',')} km`;
  }
  return `${Math.round(km)} km`;
}

export interface DirectionsLinks {
  google: string;
  apple: string;
  yandex: string;
}

const STREET_PATTERN =
  /(?:^|[\s,])(?:cad|cd|cadde|caddesi|sok|sk|sokak|sokağı|bulv|blv|bulvar|bulvarı)(?=[\s.,/]|$)/iu;

/**
 * Google'da mekanı bulduran "ad, adres" metni. Adreste cadde/sokak yoksa `null`: yalnız ad ve
 * ilçeyle Google benzer adlı başka bir yere götürebiliyor.
 */
function googlePlaceText(name: string, address: string | undefined): string | null {
  return address && STREET_PATTERN.test(address) ? `${name}, ${address}` : null;
}

/** Mekanın Google sayfası (puan, yorum, fotoğraf); adres yoksa ad, konumun çevresinde aranır. */
export function buildGooglePlaceUrl(geo: Geo, name: string, address?: string): string {
  const text = googlePlaceText(name, address);
  if (text) {
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: text }).toString()}`;
  }
  return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${geo.lat},${geo.lng},18z`;
}

/**
 * Builds sanitized HTTPS directions links for Google, Apple, and Yandex Maps.
 * `address` cadde/sokak içeriyorsa Google hedefi mekanın adıyla açılır, yoksa koordinatla.
 */
export function buildDirectionsLinks(geo: Geo, name: string, address?: string): DirectionsLinks {
  const coords = `${geo.lat},${geo.lng}`;

  const googleParams = new URLSearchParams({
    api: '1',
    destination: googlePlaceText(name, address) ?? coords,
  });

  const appleParams = new URLSearchParams({
    daddr: coords,
    q: name,
  });

  const yandexParams = new URLSearchParams({
    rtext: `~${coords}`,
  });

  return {
    google: `https://www.google.com/maps/dir/?${googleParams.toString()}`,
    apple: `https://maps.apple.com/?${appleParams.toString()}`,
    yandex: `https://yandex.com.tr/maps/?${yandexParams.toString()}`,
  };
}
