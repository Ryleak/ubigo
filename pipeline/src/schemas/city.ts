import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';
import { GeoSchema, SlugSchema } from './common.js';

export const CityBoundsSchema = z
  .object({
    minLat: z.number().min(35.8).max(42.2),
    maxLat: z.number().min(35.8).max(42.2),
    minLng: z.number().min(25.6).max(44.9),
    maxLng: z.number().min(25.6).max(44.9),
  })
  .refine((b) => b.maxLat > b.minLat && b.maxLng > b.minLng, {
    message: 'Geçersiz şehir sınır koordinatları',
  });
export type CityBounds = z.infer<typeof CityBoundsSchema>;

export const CityCinemaHallSchema = z.object({
  cinemaId: SlugSchema,
  name: SafeTextSchema(120),
  district: SafeTextSchema(60),
  neighborhood: SlugSchema,
  neighborhoodLabel: SafeTextSchema(80),
  placeId: SlugSchema.optional(),
  isIndependent: z.boolean(),
  website: SafeHttpsUrlSchema(),
});
export type CityCinemaHall = z.infer<typeof CityCinemaHallSchema>;

const GeoPointPairSchema = z.tuple([
  z.number().min(35.8).max(42.2),
  z.number().min(25.6).max(44.9),
]);

export const CityMapDecorationsSchema = z.object({
  waterBodies: z
    .array(
      z.object({
        id: SlugSchema,
        points: z.array(GeoPointPairSchema).min(3).max(40),
      }),
    )
    .max(12)
    .default([]),
  arterials: z
    .array(
      z.object({
        id: SlugSchema,
        points: z.array(GeoPointPairSchema).min(2).max(20),
      }),
    )
    .max(16)
    .default([]),
});
export type CityMapDecorations = z.infer<typeof CityMapDecorationsSchema>;

export const CityConfigSchema = z.object({
  slug: SlugSchema,
  name: SafeTextSchema(60),
  tagline: SafeTextSchema(120),
  heroLead: SafeTextSchema(320),
  center: GeoSchema,
  bounds: CityBoundsSchema,
  biletixRegion: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9_]+$/),
  routesFile: SafeTextSchema(120).optional(),
  cinemaHalls: z.array(CityCinemaHallSchema).max(40).default([]),
  mapDecorations: CityMapDecorationsSchema.optional(),
  enabled: z.boolean().default(true),
});
export type CityConfig = z.infer<typeof CityConfigSchema>;

export const CityRegistrySchema = z
  .object({
    defaultCity: SlugSchema,
    cities: z.array(CityConfigSchema).min(1).max(81),
  })
  .refine((reg) => reg.cities.some((c) => c.slug === reg.defaultCity && c.enabled), {
    message: 'defaultCity aktif şehirler listesinde bulunmalıdır',
  });
export type CityRegistry = z.infer<typeof CityRegistrySchema>;
