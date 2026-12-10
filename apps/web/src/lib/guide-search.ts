import { normalizeTurkish, tokenizeQuery } from './search';

export interface GuideCard {
  slug: string;
  title: string;
  lede: string;
  /** Kartın üst satırı: "Gece hayatı · 81 mekan". */
  meta: string;
  topics: string[];
  /** Aramada bakılan ek sözcükler (mekan türleri, semt adı). */
  keywords: string;
}

// Her rehber Ankara'yla ilgili: bu sözcükler sonucu daraltmamalı.
const STOP_WORDS = new Set(
  'ankara ankarada ankaranin da de en iyi guzel icin ve yer yerler yerleri mekan mekanlar mekanlari nerede nereye'.split(
    ' ',
  ),
);

/** Çekim ekini yoklar: "meyhaneleri" sorgusu "meyhane" yazısını bulur. */
function matchesToken(hay: string, token: string): boolean {
  return hay.includes(token) || (token.length > 8 && hay.includes(token.slice(0, -4)));
}

/** Tüm sözcükleri geçen rehberler; başlıkta geçen öne gelir. */
export function searchGuides(guides: readonly GuideCard[], query: string): GuideCard[] {
  const tokens = tokenizeQuery(query).filter((t) => !STOP_WORDS.has(t));
  if (tokens.length === 0) return [...guides];
  return guides
    .map((guide) => {
      const fields: [string, number][] = [
        [normalizeTurkish(guide.title), 5],
        [normalizeTurkish(`${guide.lede} ${guide.meta}`), 2],
        [normalizeTurkish(guide.keywords), 1],
      ];
      let score = 0;
      for (const t of tokens) {
        const hit = fields.reduce((s, [hay, w]) => s + (matchesToken(hay, t) ? w : 0), 0);
        if (hit === 0) return { guide, score: 0 };
        score += hit;
      }
      return { guide, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.guide);
}
