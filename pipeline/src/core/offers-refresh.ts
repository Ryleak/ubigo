import { sanitizeText } from '../sanitize.js';
import type { Place, PlaceOffer } from '../schemas/index.js';

/** Son aranan ifadeden sonra fiyatın beklendiği uzaklık (karakter). */
const PRICE_WINDOW = 120;
const PRICE_RE = /(\d{1,3}(?:\.\d{3})+|\d{3,6})\s?(?:TL|₺)/g;
const MODIFIED_RE =
  /(?:article:modified_time"\s+content="|"dateModified"\s*:\s*")(\d{4}-\d{2}-\d{2})/;
/** Bundan büyük oynama yanlış yeri okumuş olabilir: eski fiyat korunur. */
const MAX_RATIO = 2.5;

export interface OfferPage {
  text: string;
  /** Sayfanın kendi bildirdiği son güncelleme günü (YYYY-AA-GG). */
  modified?: string;
}

export function parseOfferPage(html: string): OfferPage {
  const modified = MODIFIED_RE.exec(html)?.[1];
  return { text: sanitizeText(html, 400_000), ...(modified ? { modified } : {}) };
}

/** `match` ifadelerini sırayla bulur; sonuncunun bittiği yeri verir, biri yoksa -1. */
function findAfter(text: string, match: readonly string[]): number {
  let pos = 0;
  for (const part of match) {
    const at = text.indexOf(part, pos);
    if (at < 0) return -1;
    pos = at + part.length;
  }
  return pos;
}

export interface OfferRefreshResult {
  offer: PlaceOffer;
  found: boolean;
}

/** Tek teklifi sayfadaki güncel hâliyle karşılaştırır; emin olunmayan değişiklik uygulanmaz. */
export function refreshOffer(
  offer: PlaceOffer,
  page: OfferPage,
  today: string,
): OfferRefreshResult {
  const miss = { offer, found: false };
  if (!offer.match || offer.match.length === 0) return miss;
  const pos = findAfter(page.text, offer.match);
  if (pos < 0) return miss;

  const modified = page.modified && page.modified <= today ? page.modified : undefined;
  if (offer.price === undefined) {
    return { offer: { ...offer, priceDate: modified ?? today }, found: true };
  }

  const prices = [...page.text.slice(pos, pos + PRICE_WINDOW).matchAll(PRICE_RE)].map((m) =>
    Number((m[1] ?? '').replace(/\./g, '')),
  );
  const price = prices[0];
  if (price === undefined || price > offer.price * MAX_RATIO || price < offer.price / MAX_RATIO) {
    return miss;
  }
  const next: PlaceOffer = { ...offer, price };
  let changed = price !== offer.price;
  if (offer.priceMax !== undefined) {
    const max = prices[1];
    if (max === undefined || max <= price || max > offer.priceMax * MAX_RATIO) return miss;
    changed ||= max !== offer.priceMax;
    next.priceMax = max;
  }

  // Fiyat değiştiyse sayfanın tarihi eski kalsa da bugün görülmüştür.
  const seen = modified ?? offer.priceDate;
  next.priceDate = changed && seen <= offer.priceDate ? today : seen;
  if (next.priceDate < offer.priceDate) next.priceDate = offer.priceDate;
  return { offer: next, found: true };
}

export interface OffersRefreshSummary {
  places: Place[];
  checked: number;
  found: number;
  changed: string[];
  problems: string[];
}

/** Kaynak sayfaları birer kez okuyup `match` tanımlı teklifleri tazeler. Sayfa okunamazsa eskisi kalır. */
export async function refreshPlaceOffers(
  places: readonly Place[],
  fetchHtml: (url: string) => Promise<string | null>,
  today: string,
): Promise<OffersRefreshSummary> {
  const pages = new Map<string, OfferPage | null>();
  const summary: OffersRefreshSummary = {
    places: [],
    checked: 0,
    found: 0,
    changed: [],
    problems: [],
  };

  for (const place of places) {
    const offers: PlaceOffer[] = [];
    for (const offer of place.offers ?? []) {
      if (!offer.match || (offer.validUntil && offer.validUntil < today)) {
        offers.push(offer);
        continue;
      }
      if (!pages.has(offer.sourceUrl)) {
        try {
          const html = await fetchHtml(offer.sourceUrl);
          pages.set(offer.sourceUrl, html ? parseOfferPage(html) : null);
        } catch {
          pages.set(offer.sourceUrl, null);
        }
      }
      summary.checked += 1;
      const page = pages.get(offer.sourceUrl);
      const res = page ? refreshOffer(offer, page, today) : { offer, found: false };
      const label = `${place.name}: ${offer.title}${offer.days ? ` (${offer.days})` : ''}`;
      if (!res.found) summary.problems.push(label);
      else summary.found += 1;
      if (res.offer.price !== offer.price || res.offer.priceMax !== offer.priceMax) {
        summary.changed.push(`${label} ${offer.price ?? '-'} → ${res.offer.price ?? '-'}`);
      }
      offers.push(res.offer);
    }
    summary.places.push(place.offers ? { ...place, offers } : place);
  }
  return summary;
}
