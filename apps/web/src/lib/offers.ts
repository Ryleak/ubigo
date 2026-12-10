import { getIstanbulDateKey } from './events';

/** Mekanın fix menüsü ya da süreli kampanyası (`docs/DATA_MODEL.md`). */
export interface PlaceOffer {
  kind: 'fix-menu' | 'kampanya';
  title: string;
  price?: number;
  priceMax?: number;
  unit?: 'kisi';
  drink?: 'dahil' | 'haric' | 'kendin-getir';
  days?: string;
  includes?: string;
  sourceName: string;
  sourceUrl: string;
  priceDate: string;
  validUntil?: string;
}

/** Veride tutulmaz; fix menü fiyatı olan mekana keşif süzgeci için eklenir. */
export const FIX_MENU_TAG = 'fix-menu';

/** Bundan eski fiyat yanıltır, gösterilmez. */
const MAX_PRICE_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export const DRINK_LABELS: Record<NonNullable<PlaceOffer['drink']>, string> = {
  dahil: 'İçki dahil',
  haric: 'İçki hariç',
  'kendin-getir': 'İçkini sen getir',
};

export function activeOffers(offers: readonly PlaceOffer[] | undefined, now: Date): PlaceOffer[] {
  const today = getIstanbulDateKey(now.toISOString());
  const oldest = getIstanbulDateKey(new Date(now.getTime() - MAX_PRICE_AGE_MS).toISOString());
  return (offers ?? []).filter(
    (o) => (!o.validUntil || o.validUntil >= today) && o.priceDate >= oldest,
  );
}

export function lowestFixMenuPrice(
  offers: readonly PlaceOffer[] | undefined,
  now: Date = new Date(),
): number | undefined {
  const prices = activeOffers(offers, now).flatMap((o) =>
    o.kind === 'fix-menu' && o.price !== undefined ? [o.price] : [],
  );
  return prices.length > 0 ? Math.min(...prices) : undefined;
}

export const formatTl = (n: number): string => `${n.toLocaleString('tr-TR')} ₺`;

export function formatOfferPrice(o: PlaceOffer): string {
  if (o.price === undefined) return '';
  const from = o.priceMax === undefined ? '' : `${o.price.toLocaleString('tr-TR')} – `;
  return `${from}${formatTl(o.priceMax ?? o.price)}${o.unit === 'kisi' ? ' kişi başı' : ''}`;
}

export function formatFixMenuFrom(price: number): string {
  return `Fix menü ${formatTl(price)}’den`;
}

export function formatOfferDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00+03:00`).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Istanbul',
  });
}
