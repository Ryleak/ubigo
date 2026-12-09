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
});

export type Place = z.infer<typeof PlaceSchema>;
export const PlaceListSchema = z.array(PlaceSchema);
