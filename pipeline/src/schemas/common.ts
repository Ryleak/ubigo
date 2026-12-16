import { z } from 'zod';
import { SafeHttpsUrlSchema, SafeTextSchema } from '../sanitize.js';

export const SlugSchema = z
  .string()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Geçersiz slug formatı');

export const CitySlugSchema = SlugSchema;
export type CitySlug = z.infer<typeof CitySlugSchema>;

export const EntityStatusSchema = z.enum(['active', 'closed', 'past', 'cancelled', 'stale']);
export type EntityStatus = z.infer<typeof EntityStatusSchema>;

export const CategoryIdSchema = z.enum([
  'yemek',
  'kahve',
  'gece-hayati',
  'etkinlik',
  'aktivite',
  'sinema',
  'gezilecek',
  'gunubirlik',
  'rota',
]);
export type CategoryId = z.infer<typeof CategoryIdSchema>;

export const MoodTagSchema = z.enum([
  'date-uygun',
  'romantik',
  'grup-uygun',
  'aile-dostu',
  'misafir-icin',
  'tek-basina',
  'yagmurlu-gun',
  'ekonomik',
  'gece-acik',
  'sessiz-calisma',
  'bahce-teras',
  'manzarali',
  'gizli-cevher',
  'dans',
  'canli-muzik',
  'alkolsuz',
  'alkollu',
  'otopark',
  'evcil-hayvan',
]);
export type MoodTag = z.infer<typeof MoodTagSchema>;

export const BadgeSchema = z.enum([
  'michelin',
  'editor-secimi',
  'mahalle-favorisi',
  'gizli-cevher',
  'topluluk-onerisi',
  'yeni',
  'ucretsiz',
]);
export type Badge = z.infer<typeof BadgeSchema>;

export const PriceLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type PriceLevel = z.infer<typeof PriceLevelSchema>;

export const IsoDateTimeSchema = z.string().datetime({ offset: true });

export const GeoSchema = z.object({
  lat: z.number().min(35.8).max(42.2),
  lng: z.number().min(25.6).max(44.9),
});
export type Geo = z.infer<typeof GeoSchema>;

export const SourceRefSchema = z.object({
  source: SafeTextSchema(60),
  externalId: SafeTextSchema(120),
  url: SafeHttpsUrlSchema(),
  fetchedAt: IsoDateTimeSchema,
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

export const BaseEntitySchema = z.object({
  id: SlugSchema,
  city: CitySlugSchema,
  name: SafeTextSchema(140),
  slug: SlugSchema,
  sources: z.array(SourceRefSchema).min(1).max(20),
  firstSeen: IsoDateTimeSchema,
  lastSeen: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  status: EntityStatusSchema,
  tags: z.array(MoodTagSchema).max(16).default([]),
  verified: z.boolean().default(false),
});
export type BaseEntity = z.infer<typeof BaseEntitySchema>;

/**
 * Returns true if the entity was first seen within the last `days` (default 7) — drives "YENİ" badge.
 */
export function isNewEntity(firstSeenIso: string, now = new Date(), days = 7): boolean {
  const first = Date.parse(firstSeenIso);
  if (Number.isNaN(first)) return false;
  const diffMs = now.getTime() - first;
  return diffMs >= 0 && diffMs <= days * 24 * 60 * 60 * 1000;
}

/**
 * Returns true if an event was announced within the last `hours` (default 48) — drives "Yeni duyuruldu" badge.
 */
export function isNewlyAnnounced(
  announcedAtIso: string | undefined,
  now = new Date(),
  hours = 48,
): boolean {
  if (!announcedAtIso) return false;
  const announced = Date.parse(announcedAtIso);
  if (Number.isNaN(announced)) return false;
  const diffMs = now.getTime() - announced;
  return diffMs >= 0 && diffMs <= hours * 60 * 60 * 1000;
}
