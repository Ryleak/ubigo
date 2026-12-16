/** Öne çıkan lezzetler ve gitme nedeni (`docs/DATA_MODEL.md`). */
export interface PlaceHighlights {
  dishes: string[];
  why: string;
  sourceName: string;
  sourceUrl: string;
  date: string;
}

/** Menü ve usta değişir; bundan eski bilgi gösterilmez. */
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export function freshHighlights(
  highlights: PlaceHighlights | undefined,
  now: Date = new Date(),
): PlaceHighlights | undefined {
  return highlights && now.getTime() - Date.parse(highlights.date) <= MAX_AGE_MS
    ? highlights
    : undefined;
}
