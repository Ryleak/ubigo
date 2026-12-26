import type { ExplorePlace } from './data';
import { normalizeTurkish } from './search';

/** Dağınık alt türleri ("Cağ Kebabı", "Ocakbaşı") insanın aradığı yemek adında toplar. */
export interface Cuisine {
  id: string;
  label: string;
  match: RegExp;
  tag?: string;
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

/** Kahve sekmesindeki türler; etiketten de anlaşılabilen türde `tag` yeter. */
export const COFFEE_KINDS: readonly Cuisine[] = [
  {
    id: 'nitelikli',
    label: 'Nitelikli kahve',
    match: /\b(?:3 dalga|demleme|espresso|kavurmaci|cold (?:brew|drip))\b/,
  },
  { id: 'calisma', label: 'Ders & çalışma', match: /\bcalisma\b/, tag: 'sessiz-calisma' },
  { id: 'kitap', label: 'Kitap kafe', match: /\bkitap\b/ },
  { id: 'bahceli', label: 'Bahçeli', match: /\b(?:bahceli|bahcesi)\b/, tag: 'bahce-teras' },
  { id: 'turk-kahvesi', label: 'Türk kahvesi & çay', match: /\b(?:turk kahvesi|dibek|cay)\b/ },
  { id: 'kahvalti', label: 'Kahvaltı', match: /\b(?:kahvalti|kahvaltisi|brunch|pankek)\b/ },
  {
    id: 'tatli',
    label: 'Tatlı & Pastane',
    match: /\b(?:tatli|pastane|pasta|dondurma|waffle|cheesecake|nata)\b/,
  },
  {
    id: 'firin',
    label: 'Fırın & Sandviç',
    match: /\b(?:firin|kruvasan|simit|sandvic|bagel|tartin)\b/,
  },
];

/** Yemek sayfasının iki sekmesi. */
export type FoodKind = 'yemek' | 'kahve';
export const kindsFor = (kind: FoodKind): readonly Cuisine[] =>
  kind === 'kahve' ? COFFEE_KINDS : CUISINES;

type KindFields = Pick<ExplorePlace, 'subcategories'> &
  Partial<Pick<ExplorePlace, 'category' | 'tags' | 'workFriendly'>>;
const cache = new WeakMap<object, readonly string[]>();

export function cuisinesOf(place: KindFields): readonly string[] {
  let ids = cache.get(place);
  if (!ids) {
    const subs = place.subcategories.map(normalizeTurkish);
    ids = kindsFor(place.category === 'kahve' ? 'kahve' : 'yemek')
      .filter(
        (c) =>
          subs.some((s) => c.match.test(s)) ||
          (c.tag !== undefined && place.tags?.includes(c.tag) === true) ||
          (c.id === 'calisma' && place.workFriendly === true),
      )
      .map((c) => c.id);
    cache.set(place, ids);
  }
  return ids;
}

/** Yer seçili yemeklerden en az birini yapıyor mu? Seçim yoksa hepsi geçer. */
export function matchesCuisine(place: KindFields, picked: readonly string[]): boolean {
  return picked.length === 0 || cuisinesOf(place).some((id) => picked.includes(id));
}

/** URL'deki `mutfak` değerini bilinen yemek adlarıyla süzer. */
export function parseCuisineParam(raw: string, kind: FoodKind = 'yemek'): string[] {
  const known = kindsFor(kind);
  return [...new Set(raw.slice(0, 200).split(','))].filter((id) => known.some((c) => c.id === id));
}
