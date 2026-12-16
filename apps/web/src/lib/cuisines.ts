import type { ExplorePlace } from './data';
import { normalizeTurkish } from './search';

/** Dağınık alt türleri ("Cağ Kebabı", "Ocakbaşı") insanın aradığı yemek adında toplar. */
export interface Cuisine {
  id: string;
  label: string;
  match: RegExp;
}

export const CUISINES: readonly Cuisine[] = [
  { id: 'kebap', label: 'Kebap', match: /\b(?:kebap|kebabi|ocakbasi|ciger|adana|beyti)\b/ },
  { id: 'doner', label: 'Döner', match: /\b(?:doner|doneri|iskender|durum|aspava|savurma)\b/ },
  { id: 'pide', label: 'Pide & Lahmacun', match: /\b(?:pide|pidesi|lahmacun|etli ekmek)\b/ },
  { id: 'burger', label: 'Burger', match: /\bburger\b/ },
  {
    id: 'pizza',
    label: 'Pizza & İtalyan',
    match: /\b(?:pizza|pizzasi|italyan|makarna|risotto)\b/,
  },
  {
    id: 'ev-yemegi',
    label: 'Ev yemeği & lokanta',
    match:
      /\b(?:esnaf|ev yemegi|yoresel|manti|hingel|ankara tava|turk mutfagi|zeytinyagli)\b|^lokanta$/,
  },
  { id: 'kofte', label: 'Köfte', match: /^(?!cig ).*\bkofte\b/ },
  { id: 'et', label: 'Et & Steak', match: /\b(?:et|steak|steakhouse|izgara)\b/ },
  { id: 'balik', label: 'Balık', match: /\b(?:balik|deniz urunleri)\b/ },
  { id: 'kahvalti', label: 'Kahvaltı', match: /\b(?:kahvalti|kahvaltisi|brunch|mihlama)\b/ },
  { id: 'corba', label: 'Çorba', match: /\b(?:corba|iskembe|kelle|tarhana|beyran)\b/ },
  {
    id: 'dunya',
    label: 'Dünya mutfağı',
    match:
      /\b(?:uzak dogu|asya|cin|susi|sushi|ramen|japon|wok|meksika|hint|uygur|lagman|azerbaycan|dunya)\b/,
  },
  {
    id: 'sokak',
    label: 'Sokak lezzeti',
    match:
      /\b(?:sokak|kokorec|midye|tantuni|kumpir|cig kofte|sandvic|tost|falafel|humus|tavuk|bagel)\b/,
  },
  {
    id: 'saglikli',
    label: 'Sağlıklı',
    match: /\b(?:saglikli|salata|bowl|smoothie)\b/,
  },
  { id: 'vegan', label: 'Vegan', match: /\b(?:vegan|vejetaryen)\b/ },
  {
    id: 'tatli',
    label: 'Tatlı & Pastane',
    match:
      /\b(?:tatli|tatlici|pastane|baklava|kunefe|dondurma|waffle|katmer|helva|kadayif|sufle|cheesecake)\b/,
  },
  {
    id: 'firin',
    label: 'Fırın & Börek',
    match: /\b(?:firin|borek|simit|gozleme|ciborek|kruvasan)\b/,
  },
];

const IDS = new Set(CUISINES.map((c) => c.id));
const cache = new WeakMap<object, readonly string[]>();

export function cuisinesOf(place: Pick<ExplorePlace, 'subcategories'>): readonly string[] {
  let ids = cache.get(place);
  if (!ids) {
    const subs = place.subcategories.map(normalizeTurkish);
    ids = CUISINES.filter((c) => subs.some((s) => c.match.test(s))).map((c) => c.id);
    cache.set(place, ids);
  }
  return ids;
}

/** Yer seçili yemeklerden en az birini yapıyor mu? Seçim yoksa hepsi geçer. */
export function matchesCuisine(
  place: Pick<ExplorePlace, 'subcategories'>,
  picked: readonly string[],
): boolean {
  return picked.length === 0 || cuisinesOf(place).some((id) => picked.includes(id));
}

/** URL'deki `mutfak` değerini bilinen yemek adlarıyla süzer. */
export function parseCuisineParam(raw: string): string[] {
  return [...new Set(raw.slice(0, 200).split(','))].filter((id) => IDS.has(id));
}
