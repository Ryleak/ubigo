import { z } from 'zod';
import { SafeTextSchema } from '../sanitize.js';
import { SlugSchema } from './common.js';

/** Elle sıralanmış "en iyi" listesi; rehber sayfası ve yemek sayfasındaki kısayol buradan çıkar. */
export const PlaceRankingSchema = z.object({
  slug: SlugSchema,
  /** Yemek sayfasındaki kısayolun adı. */
  label: SafeTextSchema(24),
  title: SafeTextSchema(80),
  seoTitle: SafeTextSchema(70),
  lede: SafeTextSchema(140),
  /** Kahve listesi yemek sayfasının Kahve sekmesinde durur; yazılmazsa yemektir. */
  category: z.enum(['yemek', 'kahve']).optional(),
  /** "Tümünü gör" bağlantısının açacağı yemek türü (`lib/cuisines.ts`). */
  cuisine: SlugSchema.optional(),
  /** Mekan kimlikleri, gösterim sırasıyla. */
  places: z.array(SlugSchema).min(5).max(20),
});
export type PlaceRanking = z.infer<typeof PlaceRankingSchema>;
export const PlaceRankingListSchema = z.array(PlaceRankingSchema);
