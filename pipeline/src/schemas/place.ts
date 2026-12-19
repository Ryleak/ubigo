import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import {
  BadgeSchema,
  BaseEntitySchema,
  CategoryIdSchema,
  GeoSchema,
  PriceLevelSchema,
  SlugSchema,
} from './common.js';

export const PlaceKindSchema = z.enum(['place', 'activity', 'sight']);
export type PlaceKind = z.infer<typeof PlaceKindSchema>;

export const PlaceFeaturesSchema = z.object({
  outdoor: z.boolean().optional(),
  parking: z.boolean().optional(),
  kids: z.boolean().optional(),
  pets: z.boolean().optional(),
  alcohol: z.boolean().optional(),
  lateNight: z.boolean().optional(),
  wifi: z.boolean().optional(),
  workFriendly: z.boolean().optional(),
});

export const PlaceLinksSchema = z.object({
  googleMaps: SafeHttpsUrlSchema(['google.com', 'maps.google.com', 'maps.app.goo.gl']),
  website: SafeHttpsUrlSchema().optional(),
  instagram: SafeHttpsUrlSchema(['instagram.com']).optional(),
  menu: SafeHttpsUrlSchema().optional(),
});

/** Fix menü ya da süreli kampanya. Kaynağı ve fiyatın yayımlandığı tarih zorunludur. */
export const PlaceOfferSchema = z
  .object({
    kind: z.enum(['fix-menu', 'kampanya']),
    title: SafeTextSchema(80),
    price: z.number().int().positive().max(100_000).optional(),
    priceMax: z.number().int().positive().max(100_000).optional(),
    unit: z.literal('kisi').optional(),
    drink: z.enum(['dahil', 'haric', 'kendin-getir']).optional(),
    days: SafeTextSchema(60).optional(),
    includes: SafeTextSchema(200).optional(),
    sourceName: SafeTextSchema(60),
    sourceUrl: SafeHttpsUrlSchema(),
    /** Kaynaktaki fiyatın tarihi; sitede gösterilir. */
    priceDate: z.iso.date(),
    /** Son geçerlilik günü; geçince sitede görünmez. */
    validUntil: z.iso.date().optional(),
    /** Kaynak sayfada sırayla aranan ifadeler; sonuncudan sonraki fiyat haftalık tazelenir. */
    match: z.array(SafeTextSchema(80)).min(1).max(3).optional(),
  })
  .refine((o) => o.kind !== 'fix-menu' || o.price !== undefined, 'Fix menüde fiyat zorunlu')
  .refine((o) => o.priceMax === undefined || (o.price ?? Infinity) < o.priceMax, 'Geçersiz aralık');
export type PlaceOffer = z.infer<typeof PlaceOfferSchema>;

/** Öne çıkan lezzetler ve gitme nedeni. Kaynağı ve tarihi zorunludur; bir yıldan eskisi sitede görünmez. */
export const PlaceHighlightsSchema = z.object({
  /** Kaynak yemek adı vermiyorsa boş kalır. */
  dishes: z.array(SafeTextSchema(60)).max(5),
  why: SafeTextSchema(200),
  sourceName: SafeTextSchema(60),
  sourceUrl: SafeHttpsUrlSchema(),
  /** Kaynağın yayım tarihi; işletme profilinde okunduğu gün. */
  date: z.iso.date(),
});
export type PlaceHighlights = z.infer<typeof PlaceHighlightsSchema>;

export const PlaceSchema = BaseEntitySchema.extend({
  kind: PlaceKindSchema,
  category: CategoryIdSchema,
  subcategories: z.array(SafeTextSchema(50)).min(1).max(8),
  summary: SafeTextSchema(240),
  district: SafeTextSchema(60),
  neighborhood: SlugSchema,
  neighborhoodLabel: SafeTextSchema(80),
  address: SafeTextSchema(220),
  geo: GeoSchema,
  priceLevel: PriceLevelSchema,
  openingHours: SafeTextSchema(180).optional(),
  editorNote: SafeTextSchema(260).optional(),
  score: z.number().min(0).max(100),
  badges: z.array(BadgeSchema).max(5).default([]),
  features: PlaceFeaturesSchema.default({}),
  links: PlaceLinksSchema,
  offers: z.array(PlaceOfferSchema).max(6).optional(),
  highlights: PlaceHighlightsSchema.optional(),
});

export type Place = z.infer<typeof PlaceSchema>;
export const PlaceListSchema = z.array(PlaceSchema);
